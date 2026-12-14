"""Command-line entry point: ``aerqon-engine``.

    aerqon-engine rules
    aerqon-engine assess evidence.json --assessment ID --at 2026-09-09T01:00:00.000Z
    aerqon-engine serve --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .evaluate import EvaluationContextError, evaluate_assessment
from .jsonsafe import BoundedJsonError, parse_bounded
from .metrics import compute_metrics
from .rules import RULE_PACKS, RULES

MAX_FILE_BYTES = 1_048_576


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="aerqon-engine", description="AERQON evidence engine (synthetic prototype).")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("rules", help="Print the versioned rule manifest.")
    assess = commands.add_parser("assess", help="Evaluate an evidence file (JSON array of evidence objects).")
    assess.add_argument("file", type=Path)
    assess.add_argument("--assessment", required=True)
    assess.add_argument("--at", required=True, help="Evaluation time, e.g. 2026-09-09T01:00:00.000Z")
    assess.add_argument("--pack", choices=sorted(RULE_PACKS), help="Pin the assessment to a rule pack (default: all rules).")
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
            evidence = parse_bounded(args.file.read_bytes()[: MAX_FILE_BYTES + 1], MAX_FILE_BYTES)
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
    try:
        import uvicorn
    except ImportError:
        print("aerqon-engine: install the 'api' extra to serve HTTP.", file=sys.stderr)
        return 2
    uvicorn.run("aerqon_engine.api:app", host=args.host, port=args.port, server_header=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
