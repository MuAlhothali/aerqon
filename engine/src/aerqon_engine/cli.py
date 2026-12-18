"""Command-line entry point: ``aerqon-engine``.

    aerqon-engine rules
    aerqon-engine assess evidence.json --assessment ID --at 2026-09-09T01:00:00.000Z
    aerqon-engine import-aws aerqon-evidence-123456789012-*.json --assessment my-review
    aerqon-engine serve --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path
from typing import Any

from .aws_import import PLAIN_NAMES, CollectorFormatError, evaluate_owner_evidence, import_collector, mask_account
from .evaluate import EvaluationContextError, evaluate_assessment
from .jsonsafe import BoundedJsonError, parse_bounded
from .metrics import compute_metrics
from .rules import RULE_PACKS, RULES
from .sql_export import export_sql

MAX_FILE_BYTES = 1_048_576
MAX_COLLECTOR_BYTES = 16 * 1_048_576


def _read_limited(path: Path, limit: int) -> bytes:
    """Read at most limit + 1 bytes, so an oversized file is detected without loading it."""
    with path.open("rb") as handle:
        return handle.read(limit + 1)


def _load_collector(path: Path) -> Any:
    raw = _read_limited(path, MAX_COLLECTOR_BYTES)
    if len(raw) > MAX_COLLECTOR_BYTES:
        raise CollectorFormatError(f"{path.name} exceeds 16 MiB.")
    try:
        return json.loads(raw.decode("utf-8"))
    except RecursionError as error:
        raise CollectorFormatError(f"{path.name} is nested too deeply.") from error


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="aerqon-engine", description="AERQON evidence engine (synthetic prototype).")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("rules", help="Print the versioned rule manifest.")
    assess = commands.add_parser("assess", help="Evaluate an evidence file (JSON array of evidence objects).")
    assess.add_argument("file", type=Path)
    assess.add_argument("--assessment", required=True)
    assess.add_argument("--at", required=True, help="Evaluation time, e.g. 2026-09-09T01:00:00.000Z")
    assess.add_argument("--pack", choices=sorted(RULE_PACKS), help="Pin the assessment to a rule pack (default: all rules).")
    owner = commands.add_parser("import-aws", help="Evaluate a read-only collector file from your own AWS account.")
    owner.add_argument("file", type=Path)
    owner.add_argument("--assessment", required=True)
    owner.add_argument("--at", help="Evaluation time (default: now, UTC).")
    owner.add_argument("--pack", choices=sorted(RULE_PACKS), default="aerqon-core-1.5")
    owner.add_argument("--evidence-out", type=Path, help="Also write the normalised evidence objects to this file.")
    export = commands.add_parser("export-sql", help="Render an owner-account baseline and recheck as SQL for the AERQON database.")
    export.add_argument("--baseline", type=Path, required=True)
    export.add_argument("--recheck", type=Path, required=True)
    export.add_argument("--assessment", required=True)
    export.add_argument("--workspace", default="Owner AWS account")
    serve = commands.add_parser("serve", help="Run the HTTP service (requires the 'api' extra).")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    args = parser.parse_args(argv)

    if args.command == "rules":
        print(json.dumps({key: {"version": rule["version"], "title": rule["title"]} for key, rule in sorted(RULES.items())},
                         indent=2, ensure_ascii=False))
        return 0
    if args.command == "assess":
        try:
            evidence = parse_bounded(_read_limited(args.file, MAX_FILE_BYTES), MAX_FILE_BYTES)
            evaluations = evaluate_assessment(evidence, args.assessment, args.at,
                                              rule_ids=RULE_PACKS[args.pack] if args.pack else None)
        except (OSError, BoundedJsonError, EvaluationContextError) as error:
            print(f"aerqon-engine: {error}", file=sys.stderr)
            return 2
        findings = [{"severity": e["severity"], "remediationState": "OPEN", "detectedAt": e["evaluatedAt"],
                     "evidenceFreshness": "FRESH", "origin": "BASELINE"}
                    for e in evaluations if e["evaluationState"] == "FAIL"]
        report = {"labels": ["DEMO DATA", "SYNTHETIC ENVIRONMENT", "NOT CUSTOMER DATA", "NO LIVE AWS"],
                  "evaluations": [{k: e[k] for k in ("ruleId", "ruleVersion", "evaluationState", "diagnosticCode")}
                                  | {"resourceId": e.get("resource", {}).get("resourceId")} for e in evaluations],
                  "metrics": compute_metrics(evaluations, findings)}
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return 0
    if args.command == "import-aws":
        return _import_aws(args)
    if args.command == "export-sql":
        try:
            documents = [_load_collector(path) for path in (args.baseline, args.recheck)]
            if not all(isinstance(item, dict) for item in documents):
                raise CollectorFormatError("Collector file must be a JSON object.")
            print(export_sql(documents[0], documents[1], args.assessment, args.workspace), end="")
        except (OSError, UnicodeDecodeError, json.JSONDecodeError, ValueError, EvaluationContextError) as error:
            print(f"aerqon-engine: {error}", file=sys.stderr)
            return 2
        return 0
    try:
        import uvicorn
    except ImportError:
        print("aerqon-engine: install the 'api' extra to serve HTTP.", file=sys.stderr)
        return 2
    uvicorn.run("aerqon_engine.api:app", host=args.host, port=args.port, server_header=False)
    return 0


def _import_aws(args: argparse.Namespace) -> int:
    try:
        document = _load_collector(args.file)
        evidence, notes = import_collector(document, args.assessment)
        at = args.at or dt.datetime.now(dt.UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        evaluations = evaluate_owner_evidence(evidence, args.assessment, at, list(RULE_PACKS[args.pack]))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, CollectorFormatError, EvaluationContextError) as error:
        print(f"aerqon-engine: {error}", file=sys.stderr)
        return 2
    if args.evidence_out:
        args.evidence_out.write_text(json.dumps(evidence, indent=1, ensure_ascii=False), encoding="utf-8")
    names = {(e["resourceId"], e["region"]): e["resourceName"] for e in evidence}
    rows = [{"check": PLAIN_NAMES[e["ruleId"]], "ruleId": e["ruleId"], "state": e["evaluationState"],
             "resource": names.get((e["resource"]["resourceId"], e["resource"]["region"]), e["resource"]["resourceId"]),
             "resourceId": e["resource"]["resourceId"], "region": e["resource"]["region"], "diagnostic": e["diagnosticCode"]}
            for e in evaluations if e["evaluationState"] != "NOT_APPLICABLE"]
    findings = [{"severity": e["severity"], "remediationState": "OPEN", "detectedAt": e["evaluatedAt"],
                 "evidenceFreshness": "FRESH", "origin": "BASELINE"} for e in evaluations if e["evaluationState"] == "FAIL"]
    states: dict[str, int] = {}
    for row in rows:
        states[row["state"]] = states.get(row["state"], 0) + 1
    report = {"labels": ["OWNER ACCOUNT", "READ-ONLY COLLECTION", "REAL CONFIGURATION DATA", "NOT A COMPLIANCE CERTIFICATION"],
              "account": mask_account(document["account"]), "collectedAt": document["collectedAt"], "evaluatedAt": at,
              "rulePack": args.pack, "evidenceCount": len(evidence), "resourceCount": len(names), "states": dict(sorted(states.items())),
              "findings": [row for row in rows if row["state"] == "FAIL"], "notes": notes, "evaluations": rows,
              "metrics": compute_metrics(evaluations, findings)}
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
