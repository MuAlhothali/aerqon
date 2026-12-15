"""Render an owner-account baseline and recheck as SQL for the AERQON database.

    aerqon-engine export-sql --baseline before.json --recheck after.json \\
        --assessment owner-review-1 --workspace "My AWS account" > owner.sql

The output inserts one OWNER_ACCOUNT assessment into the schema of
db/init/001_schema.sql (after the catalogue in 002_seed.sql). The database
re-checks every finding with its own triggers: a finding needs a FAIL, and
RESOLVED needs a later PASS of the same rule on the same resource.
"""

from __future__ import annotations

from typing import Any

from .aws_import import PLAIN_NAMES, SOURCE_ID, evaluate_owner_evidence, import_collector, mask_account
from .evaluate import canonical, resource_identity
from .rules import RULE_PACKS

PACK = "aerqon-core-1.5"
OFFSET = 100_000  # keeps owner rows clear of the synthetic seed's surrogate keys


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


def _insert(table: str, columns: list[str], rows: list[list[str]]) -> str:
    if not rows:
        return ""
    return f"INSERT INTO {table} ({', '.join(columns)}) VALUES\n" + ",\n".join("  (" + ", ".join(row) + ")" for row in rows) + ";\n\n"


def export_sql(baseline: dict[str, Any], recheck: dict[str, Any], assessment_id: str, workspace: str) -> str:
    if baseline.get("account") != recheck.get("account"):
        raise ValueError("Baseline and recheck must come from the same account.")
    if str(recheck.get("collectedAt")) <= str(baseline.get("collectedAt")):
        raise ValueError("The recheck must be collected after the baseline.")
    rule_ids = list(RULE_PACKS[PACK])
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

    def resource_pk(identity: dict[str, str]) -> int:
        key = canonical(identity)
        if key not in resources:
            resources[key] = OFFSET + len(resources) + 1
            resource_rows.append([literal(v) for v in (resources[key], identity["service"], identity["resourceType"], identity["resourceId"],
                                                       names.get(key, identity["resourceId"]), identity["accountPlaceholder"], identity["region"])])
        return resources[key]

    for name, document, evidence, evaluations, _ in snapshots:
        for item in evidence:
            names[canonical(resource_identity(item))] = item["resourceName"]
        source_pk = OFFSET + len(source_rows) + 1
        source_rows.append([literal(v) for v in (source_pk, assessment_id, SOURCE_ID, name, "OWNER_AWS_READONLY", "AERQON read-only collector",
                                                 document.get("collectorVersion", "unknown"), "1.6.0", document["collectedAt"])])
        evidence_pk: dict[str, int] = {}
        for item in evidence:
            pk = OFFSET + len(evidence_rows) + 1
            evidence_pk[item["evidenceId"]] = pk
            evidence_rows.append([literal(pk), literal(item["evidenceId"]), literal(source_pk), literal(resource_pk(resource_identity(item))),
                                  literal(item["sourceApi"]), literal(item["observedAt"]), literal(canonical(item["observedFields"])) + "::jsonb",
                                  literal(item["completeness"]), literal(item["retrievalState"])])
        for evaluation in evaluations:
            pk = OFFSET + len(evaluation_rows) + 1
            evaluation_pk[evaluation["evaluationId"]] = pk
            evaluation_by_id[evaluation["evaluationId"]] = evaluation | {"snapshot": name}
            evaluation_rows.append([literal(v) for v in (
                pk, evaluation["evaluationId"], assessment_id, name, evaluation["ruleId"], evaluation["ruleVersion"],
                resource_pk(evaluation["resource"]), evaluation["evaluationState"], evaluation["severity"], evaluation["confidence"],
                evaluation["diagnosticCode"], evaluation["rationale"], evaluation["evaluatedAt"])])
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
        pk = OFFSET + len(finding_rows) + 1
        title = f"{PLAIN_NAMES[evaluation['ruleId']]} on {names.get(canonical(evaluation['resource']), evaluation['resource']['resourceId'])}"
        finding_rows.append([literal(v) for v in (
            pk, canonical(["finding", evaluation["evaluationId"]]), evaluation_pk[evaluation["evaluationId"]], title, evaluation["severity"],
            evaluation["confidence"], "P1", "RESOLVED" if verified else "OPEN", verification,
            evaluation_pk[later["evaluationId"]] if verified and later else None, evaluation["evaluatedAt"],
            later["evaluatedAt"] if later else evaluation["evaluatedAt"], later["evaluatedAt"] if verified and later else None)])
        action_rows.append([literal(v) for v in (OFFSET + len(action_rows) + 1, pk, "Account owner", "IN_PROGRESS",
                                                 "Restrict the rule to approved internal ranges.", "A fresh read-only recheck returns PASS.")])
        events = [("DETECTED", evaluation["evaluatedAt"], "SYSTEM", "Read-only baseline evidence confirmed the rule condition.", evaluation["evidenceIds"])]
        if later:
            events.append(("RECHECKED", later["evaluatedAt"], "SYSTEM", f"Fresh read-only recheck returned {later['evaluationState']}.", later["evidenceIds"]))
        if verified and later:
            events.append(("RESOLVED", later["evaluatedAt"], "SYSTEM", "Fresh matching PASS evidence verified resolution.", later["evidenceIds"]))
        for event_type, at, actor, text, ids in events:
            event_rows.append([literal(v) for v in (OFFSET + len(event_rows) + 1, pk, event_type, at, actor, text, list(ids))])

    regions = sorted({e["region"] for e in snapshots[0][2]})
    out = [
        "-- GENERATED by aerqon-engine export-sql from a read-only collection of the owner's own AWS account.\n",
        "-- OWNER ACCOUNT / READ-ONLY COLLECTION / REAL CONFIGURATION DATA. Account ID is masked.\n",
        "SET search_path = aerqon, public;\nBEGIN;\n\n",
        _insert("assessment", COLUMNS["assessment"], [[literal(v) for v in (
            assessment_id, workspace, PACK, "OWNER_ACCOUNT", mask_account(baseline["account"]), regions, "Owner read-only review",
            "Security groups, S3 buckets and RDS instances; read-only APIs only.", baseline["collectedAt"])]]),
        _insert("evidence_source", COLUMNS["evidence_source"], source_rows),
        _insert("resource", COLUMNS["resource"], resource_rows),
        _insert("evidence", COLUMNS["evidence"], evidence_rows),
        _insert("evaluation", COLUMNS["evaluation"], evaluation_rows),
        _insert("evidence_binding", COLUMNS["evidence_binding"], binding_rows),
        _insert("finding", COLUMNS["finding"], finding_rows),
        _insert("remediation_action", COLUMNS["remediation_action"], action_rows),
        _insert("timeline_event", COLUMNS["timeline_event"], event_rows),
        "COMMIT;\n",
    ]
    return "".join(out)
