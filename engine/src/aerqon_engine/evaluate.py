"""Deterministic rule evaluation, mirroring ``src/domain/evaluate.ts``.

Every evaluation state keeps its distinct meaning: ACCESS_DENIED is not FAIL,
missing evidence is not PASS, and source-native labels are never decisions.
No wall clock or randomness is used, so identical input yields identical IDs.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any, Final, Literal

from .evidence import Evidence, validate_evidence
from .jsonsafe import LIMITS, is_integer, is_number, is_timestamp, js_trim, stringify, utf16_key
from .rules import RULES

State = Literal["PASS", "FAIL", "UNKNOWN", "NOT_EVALUATED", "ACCESS_DENIED", "PARTIAL_EVIDENCE", "NOT_APPLICABLE"]
EVALUATION_STATES: Final[tuple[State, ...]] = (
    "PASS", "FAIL", "UNKNOWN", "NOT_EVALUATED", "ACCESS_DENIED", "PARTIAL_EVIDENCE", "NOT_APPLICABLE",
)
_RESOURCE_KEYS: Final = ("service", "resourceType", "resourceId", "accountPlaceholder", "region")
_DECIMAL: Final = re.compile(r"0|[1-9][0-9]{0,2}")
_PROTOCOL_NUMBER: Final = re.compile(r"-1|0|[1-9][0-9]{0,2}")
_HEX_ADDRESS: Final = re.compile(r"[0-9a-fA-F:]+")
_HEX_GROUP: Final = re.compile(r"[0-9a-fA-F]{1,4}")
_PROTOCOL_NAMES: Final = {"tcp": 6, "udp": 17, "icmp": 1, "icmpv6": 58}
_FAMILY_BITS: Final = {4: 32, 6: 128}
_MISSING: Final = object()


class EvaluationContextError(ValueError):
    """The caller supplied an invalid assessment, timestamp or scope."""


def resource_identity(evidence: Evidence) -> dict[str, str]:
    return {key: evidence[key] for key in _RESOURCE_KEYS}


def same_resource(a: Evidence, b: Evidence) -> bool:
    return all(a[key] == b[key] for key in _RESOURCE_KEYS)


def canonical(value: Any) -> str:
    """Canonical text for duplicate detection (sorted keys, JSON scalars)."""
    if isinstance(value, list):
        return "[" + ",".join(canonical(item) for item in value) + "]"
    if isinstance(value, dict):
        keys = sorted(value, key=utf16_key)
        return "{" + ",".join(stringify(key) + ":" + canonical(value[key]) for key in keys) + "}"
    return stringify(value)


def _protocol_number(value: Any) -> int | None:
    if is_number(value):
        return value if is_integer(value) and -1 <= value <= 255 else None
    if not isinstance(value, str):
        return None
    name = value.lower()
    if name in _PROTOCOL_NAMES:
        return _PROTOCOL_NAMES[name]
    if not _PROTOCOL_NUMBER.fullmatch(value):
        return None
    number = int(value)
    return number if number <= 255 else None


@dataclass(frozen=True)
class CidrRange:
    family: int
    start: int
    end: int


def cidr_range(value: Any) -> CidrRange | None:
    """Parse standard IPv4/IPv6 CIDR notation into an inclusive interval.

    Unsupported spellings return ``None`` (uncertainty), never "restricted".
    Host bits are masked to the network, never widened.
    """
    if not isinstance(value, str):
        return None
    parts = value.split("/")
    if len(parts) != 2 or not _DECIMAL.fullmatch(parts[1]):
        return None
    ip, prefix_text = parts
    prefix = int(prefix_text)
    address = 0
    if "." in ip:
        octets = ip.split(".")
        if len(octets) != 4 or prefix > 32 or not all(_DECIMAL.fullmatch(o) and int(o) <= 255 for o in octets):
            return None
        family = 4
        for octet in octets:
            address = (address << 8) | int(octet)
    else:
        if ":" not in ip or prefix > 128 or not _HEX_ADDRESS.fullmatch(ip):
            return None
        halves = ip.split("::")
        if len(halves) > 2:
            return None
        head = [] if halves[0] == "" else halves[0].split(":")
        tail = halves[1].split(":") if len(halves) == 2 and halves[1] != "" else []
        groups = head + tail
        if not all(_HEX_GROUP.fullmatch(group) for group in groups):
            return None
        if (len(groups) != 8) if len(halves) == 1 else (len(groups) >= 8):
            return None
        family = 6
        for group in head + ["0"] * (8 - len(groups)) + tail:
            address = (address << 16) | int(group, 16)
    host_bits = _FAMILY_BITS[family] - prefix
    start = (address >> host_bits) << host_bits
    return CidrRange(family, start, start + (1 << host_bits) - 1)


def covers_address_family(ranges: Sequence[CidrRange]) -> bool:
    """True only when the union of ranges covers all of IPv4 or all of IPv6."""
    for family, bits in _FAMILY_BITS.items():
        following = 0
        covered = True
        for item in sorted((r for r in ranges if r.family == family), key=lambda r: r.start):
            if item.start > following:
                covered = False
                break
            following = max(following, item.end + 1)
        if covered and following == 1 << bits:
            return True
    return False


# Ports each network rule inspects. SG-002 inspects all-protocol ingress only.
# SG-003 uses the database ports in the AWS Security Hub EC2.19 high-risk list.
DATABASE_PORTS: tuple[int, ...] = (1433, 1434, 3306, 5432)
_INSPECTED_PORTS: dict[str, tuple[int, ...]] = {"SG-001": (22,), "SG-002": (), "SG-003": DATABASE_PORTS}


def _ingress_check(rule_id: str, fields: dict[str, Any]) -> str | tuple[CidrRange, tuple[int, ...]]:
    """Return INVALID, MISSING, IRRELEVANT, EMPTY or the source range and inspected ports a record exposes."""
    # A complete rule-set observation with no address-range sources (for
    # example a default group that only trusts itself). Anything else
    # alongside the marker is contradictory.
    if "noAddressIngress" in fields:
        return "EMPTY" if fields["noAddressIngress"] is True and not ({"protocol", "cidr", "fromPort", "toPort"} & fields.keys()) else "INVALID"
    if "protocol" not in fields or "cidr" not in fields:
        return "MISSING"
    protocol = _protocol_number(fields["protocol"])
    source = cidr_range(fields["cidr"])
    if protocol is None or source is None:
        return "INVALID"
    targets = _INSPECTED_PORTS[rule_id]
    if protocol == -1:
        return (source, (-1,) if rule_id == "SG-002" else targets)
    if rule_id == "SG-002" or protocol != 6:
        return "IRRELEVANT"
    if "fromPort" not in fields:
        return "MISSING"
    # Legacy single-port shape: fromPort with no toPort denotes one port.
    low = fields["fromPort"]
    high = fields.get("toPort", low)
    if not (is_integer(low) and is_integer(high)) or low < 0 or high > 65535 or low > high:
        return "INVALID"
    ports = tuple(port for port in targets if low <= port <= high)
    return (source, ports) if ports else "IRRELEVANT"


def _scalar(evidence: list[Evidence], api: str, key: str) -> bool | str:
    """Scalar observations of one API must agree; disagreement is INVALID."""
    records = [item for item in evidence if item["sourceApi"] == api]
    if not records:
        return "MISSING"
    values = [item["observedFields"].get(key, _MISSING) for item in records]
    if any(value is not _MISSING and not isinstance(value, bool) for value in values):
        return "INVALID"
    if True in values and False in values:
        return "INVALID"
    if any(value is _MISSING for value in values):
        return "MISSING"
    return bool(values[0])


def evaluate_rule(rule_id: str, items: object, context: dict[str, Any]) -> dict[str, Any]:
    """Evaluate one rule against evidence for one assessment/account/region/resource."""
    if rule_id not in RULES:
        raise EvaluationContextError("Unsupported rule.")
    in_scope = context.get("inScope") if isinstance(context, dict) else None
    if (
        not isinstance(context, dict)
        or not isinstance(context.get("assessmentId"), str)
        or not js_trim(context["assessmentId"])
        or not is_timestamp(context.get("evaluatedAt"))
        or ("inScope" in context and not isinstance(in_scope, bool))
    ):
        raise EvaluationContextError("Invalid evaluation context.")
    rule = RULES[rule_id]
    assessment_id: str = context["assessmentId"]
    evaluated_at: str = context["evaluatedAt"]
    evidence: list[Evidence] = []
    resource: dict[str, str] | None = None

    def result(state: State, code: str, rationale: str) -> dict[str, Any]:
        conclusive = state in ("PASS", "FAIL")
        bindings = sorted(
            ({"evidenceId": item["evidenceId"], "sourceId": item["sourceId"]} for item in evidence),
            key=lambda b: (utf16_key(b["evidenceId"]), utf16_key(b["sourceId"])),
        )
        output: dict[str, Any] = {
            "evaluationId": stringify([assessment_id, rule_id, rule["version"], evaluated_at, resource, bindings]),
            "assessmentId": assessment_id, "ruleId": rule_id, "ruleVersion": rule["version"],
            "evidenceIds": [b["evidenceId"] for b in bindings], "evidenceBindings": bindings,
            "sourceIds": sorted({b["sourceId"] for b in bindings}, key=utf16_key),
            "evaluatedAt": evaluated_at, "evaluationState": state, "rationale": rationale,
            "severity": rule["defaultSeverity"], "severityRationale": rule["severityRationale"],
            "confidence": "HIGH" if conclusive else "LOW",
            "confidenceRationale": "Complete validated rule-required observations support this conclusion."
            if conclusive else "Evidence cannot support a definitive control conclusion.",
            "evidenceCompleteness": "COMPLETE" if conclusive else "PARTIAL" if state == "PARTIAL_EVIDENCE" else "INSUFFICIENT",
            "diagnosticCode": code, "findingEligible": state == "FAIL",
        }
        if resource is not None:
            output["resource"] = resource
        return output

    if not isinstance(items, list) or len(items) > LIMITS["array"]:
        return result("UNKNOWN", "INVALID_EVIDENCE", "Evidence must be a bounded array.")
    parsed: list[Evidence] = []
    for item in items:
        valid = validate_evidence(item)
        if valid is None:
            return result("UNKNOWN", "INVALID_EVIDENCE", "Evidence failed runtime validation.")
        parsed.append(valid)
    unique: dict[str, Evidence] = {}
    for valid in parsed:
        previous = unique.get(valid["evidenceId"])
        if previous is not None and canonical(previous) != canonical(valid):
            return result("UNKNOWN", "CONFLICTING_EVIDENCE_ID", "One evidence ID identifies different observations.")
        unique[valid["evidenceId"]] = valid
    evidence = sorted(unique.values(), key=lambda e: utf16_key(e["evidenceId"]))
    if any(item["assessmentId"] != assessment_id for item in evidence):
        return result("UNKNOWN", "CROSS_ASSESSMENT_EVIDENCE", "Evidence belongs to a different assessment.")
    if evidence and not all(same_resource(item, evidence[0]) for item in evidence):
        return result("UNKNOWN", "MIXED_RESOURCES", "Evidence must describe one account, region, service and resource.")
    if evidence:
        resource = resource_identity(evidence[0])
    if any(item["observedAt"] > evaluated_at for item in evidence):
        return result("UNKNOWN", "FUTURE_OBSERVATION", "Observation is later than evaluation time.")

    # API names alone never establish applicability.
    evidence = [
        item for item in evidence
        if item["service"] == rule["service"] and item["resourceType"] == rule["applicableResourceType"]
        and item["sourceApi"] in rule["requiredEvidence"]
    ]
    if any(item["retrievalState"] == "ACCESS_DENIED" for item in evidence):
        return result("ACCESS_DENIED", "ACCESS_DENIED", "Required API evidence was denied; this is not a security failure.")
    if any(item["retrievalState"] == "UNAVAILABLE" or item["completeness"] != "COMPLETE" for item in evidence):
        return result("PARTIAL_EVIDENCE", "INCOMPLETE_EVIDENCE",
                      "Required evidence is incomplete or unavailable; the control cannot be verified.")
    if in_scope is False:
        return result("NOT_EVALUATED", "OUT_OF_SCOPE", "Rule is outside the current evaluation scope.")
    if not parsed:
        return result("UNKNOWN", "MISSING_EVIDENCE", "No evidence was supplied.")
    if not evidence:
        return result("NOT_APPLICABLE", "IRRELEVANT_EVIDENCE",
                      "No supplied observation matches this rule's service, resource type and required API contract.")

    check: str
    if rule_id in ("SG-001", "SG-002", "SG-003"):
        checks = [_ingress_check(rule_id, item["observedFields"]) for item in evidence]
        relevant = [c for c in checks if isinstance(c, tuple)]
        # Coverage is computed per inspected port: ranges on different ports never combine.
        ports = sorted({port for _, exposed in relevant for port in exposed})
        violation = any(covers_address_family([r for r, exposed in relevant if port in exposed]) for port in ports)
        contradictory = "EMPTY" in checks and any(c != "EMPTY" for c in checks)
        check = ("INVALID" if "INVALID" in checks or contradictory else "MISSING" if "MISSING" in checks
                 else "VIOLATION" if violation else "COMPLIANT")
    elif rule_id == "S3-001":
        pab = _scalar(evidence, "GetPublicAccessBlock", "publicAccessBlockEnabled")
        policy = _scalar(evidence, "GetBucketPolicyStatus", "isPublic")
        # ACL grants matter only when Public Access Block does not ignore them.
        acl = _scalar(evidence, "GetBucketAcl", "aclPublic")
        if "INVALID" in (pab, policy, acl):
            check = "INVALID"
        elif "MISSING" in (pab, policy):
            check = "MISSING"
        elif pab and policy:
            # Enabled PAB with a public policy is inconsistent: treat conservatively.
            check = "INVALID"
        elif policy:
            check = "VIOLATION"
        elif pab:
            check = "COMPLIANT"
        elif acl == "MISSING":
            check = "MISSING"
        else:
            check = "VIOLATION" if acl else "COMPLIANT"
    else:
        key = {"S3-002": "defaultEncryptionEnabled", "RDS-001": "publiclyAccessible"}.get(rule_id, "storageEncrypted")
        value = _scalar(evidence, rule["requiredEvidence"][0], key)
        if value in ("MISSING", "INVALID"):
            check = str(value)
        else:
            check = "VIOLATION" if value == (rule_id == "RDS-001") else "COMPLIANT"

    if check == "INVALID":
        return result("UNKNOWN", "INVALID_REQUIRED_FIELDS", "Required observations are malformed or inconsistent.")
    if check == "MISSING":
        return result("PARTIAL_EVIDENCE", "MISSING_REQUIRED_FIELDS", "Rule-required fields or API observations are missing.")
    if check == "VIOLATION":
        return result("FAIL", "CONFIRMED_VIOLATION",
                      "Configured as publicly accessible; end-to-end network reachability was not established."
                      if rule_id == "RDS-001" else "Complete validated evidence demonstrates the control condition is violated.")
    return result("PASS", "CONFIRMED_COMPLIANCE", "Complete validated evidence establishes that the failure condition is absent.")


def evaluate_assessment(
    items: object, assessment_id: str, evaluated_at: str,
    excluded: Callable[[str, str], bool] = lambda rule_id, resource_id: False,
    rule_ids: Sequence[str] | None = None,
) -> list[dict[str, Any]]:
    """Group validated evidence by resource and evaluate every rule for each group.

    Mirrors the TypeScript pipeline: if any observation is invalid, no
    conclusions are issued, because dropping bad evidence could falsely pass.
    """
    if not isinstance(items, list) or len(items) > LIMITS["array"]:
        raise EvaluationContextError("Evidence must be a bounded array.")
    pinned = sorted(RULES if rule_ids is None else rule_ids, key=utf16_key)
    if not pinned or len(set(pinned)) != len(pinned) or any(rule_id not in RULES for rule_id in pinned):
        raise EvaluationContextError("Invalid pinned rule manifest.")
    validated = [validate_evidence(item) for item in items]
    if any(item is None for item in validated):
        raise EvaluationContextError("At least one observation failed validation; conclusions are withheld.")
    groups: dict[str, list[Evidence]] = {}
    for item in validated:
        assert item is not None
        groups.setdefault(stringify(resource_identity(item)), []).append(item)
    if not groups:
        groups["no-observed-resources"] = []
    evaluations = []
    for key in sorted(groups, key=utf16_key):
        group = groups[key]
        for rule_id in pinned:
            resource_id = group[0]["resourceId"] if group else ""
            evaluations.append(evaluate_rule(rule_id, group, {
                "assessmentId": assessment_id, "evaluatedAt": evaluated_at, "inScope": not excluded(rule_id, resource_id),
            }))
    return evaluations
