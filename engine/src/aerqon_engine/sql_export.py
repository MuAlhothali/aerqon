"""Render an owner-account baseline and recheck as SQL for the AERQON database.

    aerqon-engine export-sql --baseline before.json --recheck after.json \\
        --assessment owner-review-1 --workspace "My AWS account" > owner.sql

The output inserts one OWNER_ACCOUNT assessment into the schema of
db/init/001_schema.sql (after the catalogue in 002_seed.sql). The database
re-checks every finding with its own triggers: a finding needs a FAIL, and
RESOLVED needs a later PASS of the same rule on the same resource.
"""

from __future__ import annotations

import hashlib
from typing import Any

from .aws_import import PLAIN_NAMES, SOURCE_ID, evaluate_owner_evidence, import_collector, mask_account
from .evaluate import canonical, resource_identity
from .rules import RULE_PACKS, RULES

PACK = "aerqon-core-1.5"
# Surrogate keys: each assessment gets its own block of KEY_BLOCK keys, chosen
# from its ID, so several owner assessments can live in one database. The
# blocks start above the synthetic seed's keys and stay within INTEGER. Two IDs
# that land on the same block make the load fail as a whole (it runs in one
# transaction); rename the assessment in that case.
KEY_BLOCK = 100_000
_KEY_FLOOR = 1_000_000
_KEY_BLOCKS = 20_000


def key_base(assessment_id: str) -> int:
    digest = int.from_bytes(hashlib.sha256(assessment_id.encode("utf-8")).digest()[:8], "big")
    return _KEY_FLOOR + (digest % _KEY_BLOCKS) * KEY_BLOCK


COLUMNS: dict[str, list[str]] = {
    "assessment": [
        "assessment_id", "workspace_name", "pack_id", "classification", "account_placeholder", "regions",
        "trigger_reason", "scope", "assessed_at",
    ],
    "evidence_source": [
        "source_pk", "assessment_id", "source_id", "snapshot", "source_type", "source_name",
        "source_version", "importer_version", "collected_at",
    ],
    "resource": [
        "resource_pk", "service", "resource_type", "resource_id", "resource_name", "account", "region",
    ],
    "evidence": [
        "evidence_pk", "evidence_id", "source_pk", "resource_pk", "source_api", "observed_at",
        "observed_fields", "completeness", "retrieval_state",
    ],
    "evaluation": [
        "evaluation_pk", "evaluation_id", "assessment_id", "snapshot", "rule_id", "rule_version",
        "resource_pk", "state", "severity", "confidence", "diagnostic_code", "rationale", "evaluated_at",
    ],
    "evidence_binding": [
        "evaluation_pk", "evidence_pk", "source_pk",
    ],
    "finding": [
        "finding_pk", "finding_id", "evaluation_pk", "title", "severity", "confidence", "priority_band",
        "remediation_state", "verification", "resolving_evaluation_pk", "first_seen_at", "last_seen_at",
        "resolved_at",
    ],
    "remediation_action": [
        "action_pk", "finding_pk", "owner", "status", "action_description", "verification_condition",
    ],
    "timeline_event": [
        "event_pk", "finding_pk", "event_type", "event_at", "actor_type", "description",
        "supporting_evidence_ids",
    ],
}


_SEVERITY_RANK = {"CRITICAL": 5, "HIGH": 4, "MEDIUM": 3, "LOW": 2, "INFO": 1}
_CONFIDENCE_RANK = {"HIGH": 3, "MEDIUM": 2, "LOW": 1}


def priority_band(severity: str, confidence: str) -> str:
    """The band src/domain/prioritize.ts gives a confirmed failure with no extra context."""
    score = _SEVERITY_RANK[severity] + _CONFIDENCE_RANK[confidence]
    return "P0" if score >= 11 else "P1" if score >= 9 else "P2" if score >= 6 else "P3"


def literal(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, list):
        return "ARRAY[]::text[]" if not value else "ARRAY[" + ", ".join(literal(str(item)) for item in value) + "]"
    text = str(value)
    if "\x00" in text:
        raise ValueError("NUL byte in SQL text.")
    return "'" + text.replace("'", "''") + "'"


def _insert(table: str, columns: list[str], rows: list[list[str]], suffix: str = "") -> str:
    if not rows:
        return ""
    if len(rows) >= KEY_BLOCK:
        raise ValueError(f"Too many {table} rows for one assessment ({len(rows)}).")
    return (f"INSERT INTO {table} ({', '.join(columns)}) VALUES\n" + ",\n".join("  (" + ", ".join(row) + ")" for row in rows)
            + (f"\n{suffix}" if suffix else "") + ";\n\n")


def _resource_ref(identity: dict[str, str]) -> str:
    """The resource's key looked up by its natural identity, so a resource that an
    earlier assessment of the same account already stored is reused."""
    # Every value goes through literal(); the statement text itself is fixed.
    return ("(SELECT resource_pk FROM resource WHERE service = " + literal(identity["service"])  # noqa: S608
            + " AND resource_type = " + literal(identity["resourceType"]) + " AND resource_id = " + literal(identity["resourceId"])
            + " AND account = " + literal(identity["accountPlaceholder"]) + " AND region = " + literal(identity["region"]) + ")")


def export_sql(baseline: dict[str, Any], recheck: dict[str, Any], assessment_id: str, workspace: str) -> str:
    if baseline.get("account") != recheck.get("account"):
        raise ValueError("Baseline and recheck must come from the same account.")
    if str(recheck.get("collectedAt")) <= str(baseline.get("collectedAt")):
        raise ValueError("The recheck must be collected after the baseline.")
    rule_ids = list(RULE_PACKS[PACK])
    base = key_base(assessment_id)
    snapshots = []
    for name, document in (("BASELINE", baseline), ("RECHECK", recheck)):
        evidence, notes = import_collector(document, assessment_id)
        evaluations = evaluate_owner_evidence(evidence, assessment_id, document["collectedAt"], rule_ids)
        snapshots.append((name, document, evidence, evaluations, notes))

    resources: dict[str, int] = {}
    resource_rows: list[list[str]] = []
    source_rows: list[list[str]] = []
    evidence_rows: list[list[str]] = []
    evaluation_rows: list[list[str]] = []
    binding_rows: list[list[str]] = []
    evaluation_pk: dict[str, int] = {}
    evaluation_by_id: dict[str, dict[str, Any]] = {}
    names: dict[str, str] = {}

    def resource_pk(identity: dict[str, str]) -> str:
        key = canonical(identity)
        if key not in resources:
            resources[key] = base + len(resources) + 1
            resource_rows.append([literal(v) for v in (resources[key], identity["service"], identity["resourceType"], identity["resourceId"],
                                                       names.get(key, identity["resourceId"]), identity["accountPlaceholder"], identity["region"])])
        return _resource_ref(identity)

    for name, document, evidence, evaluations, _ in snapshots:
        for item in evidence:
            names[canonical(resource_identity(item))] = item["resourceName"]
        source_pk = base + len(source_rows) + 1
        source_rows.append([literal(v) for v in (source_pk, assessment_id, SOURCE_ID, name, "OWNER_AWS_READONLY", "AERQON read-only collector",
                                                 document.get("collectorVersion", "unknown"), "1.6.0", document["collectedAt"])])
        evidence_pk: dict[str, int] = {}
        for item in evidence:
            pk = base + len(evidence_rows) + 1
            evidence_pk[item["evidenceId"]] = pk
            evidence_rows.append([literal(pk), literal(item["evidenceId"]), literal(source_pk), resource_pk(resource_identity(item)),
                                  literal(item["sourceApi"]), literal(item["observedAt"]), literal(canonical(item["observedFields"])) + "::jsonb",
                                  literal(item["completeness"]), literal(item["retrievalState"])])
        for evaluation in evaluations:
            pk = base + len(evaluation_rows) + 1
            evaluation_pk[evaluation["evaluationId"]] = pk
            evaluation_by_id[evaluation["evaluationId"]] = evaluation | {"snapshot": name}
            row = [literal(v) for v in (
                pk, evaluation["evaluationId"], assessment_id, name, evaluation["ruleId"], evaluation["ruleVersion"],
                None, evaluation["evaluationState"], evaluation["severity"], evaluation["confidence"],
                evaluation["diagnosticCode"], evaluation["rationale"], evaluation["evaluatedAt"])]
            row[6] = resource_pk(evaluation["resource"])
            evaluation_rows.append(row)
            for binding in evaluation["evidenceBindings"]:
                binding_rows.append([literal(pk), literal(evidence_pk[binding["evidenceId"]]), literal(source_pk)])

    baseline_evals, recheck_evals = snapshots[0][3], snapshots[1][3]
    current = {(e["ruleId"], canonical(e["resource"])): e for e in recheck_evals}
    finding_rows: list[list[str]] = []
    action_rows: list[list[str]] = []
    event_rows: list[list[str]] = []
    for evaluation in baseline_evals:
        if evaluation["evaluationState"] != "FAIL":
            continue
        later = current.get((evaluation["ruleId"], canonical(evaluation["resource"])))
        verified = later is not None and later["evaluationState"] == "PASS" and later["ruleVersion"] == evaluation["ruleVersion"]
        verification = "VERIFIED_RESOLVED" if verified else "STILL_OPEN" if later and later["evaluationState"] == "FAIL" else "UNABLE_TO_VERIFY"
        pk = base + len(finding_rows) + 1
        title = f"{PLAIN_NAMES[evaluation['ruleId']]} on {names.get(canonical(evaluation['resource']), evaluation['resource']['resourceId'])}"
        finding_rows.append([literal(v) for v in (
            pk, canonical(["finding", evaluation["evaluationId"]]), evaluation_pk[evaluation["evaluationId"]], title, evaluation["severity"],
            evaluation["confidence"], priority_band(evaluation["severity"], evaluation["confidence"]), "RESOLVED" if verified else "OPEN", verification,
            evaluation_pk[later["evaluationId"]] if verified and later else None, evaluation["evaluatedAt"],
            later["evaluatedAt"] if later else evaluation["evaluatedAt"], later["evaluatedAt"] if verified and later else None)])
        rule = RULES[evaluation["ruleId"]]
        # An action never claims RESOLVED (the database refuses it): verification
        # decides that. IN_PROGRESS records an observed change; without one the
        # action stays OPEN instead of claiming work nobody reported.
        action_rows.append([literal(v) for v in (base + len(action_rows) + 1, pk, "Account owner", "IN_PROGRESS" if verified else "OPEN",
                                                 rule["remediationGuidance"], rule["verificationCondition"])])
        events = [("DETECTED", evaluation["evaluatedAt"], "SYSTEM", "Read-only baseline evidence confirmed the rule condition.", evaluation["evidenceIds"])]
        if later:
            events.append(("RECHECKED", later["evaluatedAt"], "SYSTEM", f"Fresh read-only recheck returned {later['evaluationState']}.", later["evidenceIds"]))
        if verified and later:
            events.append(("RESOLVED", later["evaluatedAt"], "SYSTEM", "Fresh matching PASS evidence verified resolution.", later["evidenceIds"]))
        for event_type, at, actor, text, ids in events:
            event_rows.append([literal(v) for v in (base + len(event_rows) + 1, pk, event_type, at, actor, text, list(ids))])

    regions = sorted({e["region"] for e in snapshots[0][2]})
    out = [
        "-- GENERATED by aerqon-engine export-sql from a read-only collection of the owner's own AWS account.\n",
        "-- OWNER ACCOUNT / READ-ONLY COLLECTION / REAL CONFIGURATION DATA. Account ID is masked.\n",
        "SET search_path = aerqon, public;\nBEGIN;\n\n",
        _insert("assessment", COLUMNS["assessment"], [[literal(v) for v in (
            assessment_id, workspace, PACK, "OWNER_ACCOUNT", mask_account(baseline["account"]), regions, "Owner read-only review",
            "Security groups, S3 buckets and RDS instances; read-only APIs only.", baseline["collectedAt"])]]),
        _insert("evidence_source", COLUMNS["evidence_source"], source_rows),
        _insert("resource", COLUMNS["resource"], resource_rows,
                "ON CONFLICT (service, resource_type, resource_id, account, region) DO NOTHING"),
        _insert("evidence", COLUMNS["evidence"], evidence_rows),
        _insert("evaluation", COLUMNS["evaluation"], evaluation_rows),
        _insert("evidence_binding", COLUMNS["evidence_binding"], binding_rows),
        _insert("finding", COLUMNS["finding"], finding_rows),
        _insert("remediation_action", COLUMNS["remediation_action"], action_rows),
        _insert("timeline_event", COLUMNS["timeline_event"], event_rows),
        "COMMIT;\n",
    ]
    return "".join(out)
