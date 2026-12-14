import math

import pytest

from aerqon_engine import EvaluationContextError, MetricsError, compute_metrics, evaluate_assessment, evaluate_rule
from aerqon_engine.evaluate import cidr_range, covers_address_family
from aerqon_engine.jsonsafe import BoundedJsonError, copy_bounded_json, is_timestamp, parse_bounded, utf16_length
from aerqon_engine.rules import RULE_PACKS, RULES

CONTEXT = {"assessmentId": "a-1", "evaluatedAt": "2026-09-09T01:00:00.000Z", "inScope": True}


def sg(cidr: str, evidence_id: str = "e1", **fields: object) -> dict:
    return {
        "evidenceId": evidence_id, "assessmentId": "a-1", "sourceId": "s-1", "service": "EC2",
        "resourceType": "AWS::EC2::SecurityGroup", "resourceId": "sg-1", "resourceName": "sg-1",
        "accountPlaceholder": "000000000000", "region": "us-east-1", "sourceApi": "DescribeSecurityGroups",
        "observedAt": "2026-09-09T00:00:00.000Z",
        "observedFields": {"protocol": "tcp", "fromPort": 22, "toPort": 22, "cidr": cidr, **fields},
        "expectedFields": ["protocol", "cidr"], "completeness": "COMPLETE", "retrievalState": "RETRIEVED",
        "validationState": "VALID", "limitations": ["DEMO DATA"],
    }


class TestBoundedJson:
    def test_rejects_non_finite_and_huge_integers(self) -> None:
        for value in (math.nan, math.inf, 2**60):
            with pytest.raises(BoundedJsonError):
                copy_bounded_json(value)

    def test_rejects_prototype_keys_and_excess_depth(self) -> None:
        with pytest.raises(BoundedJsonError):
            copy_bounded_json({"__proto__": 1})
        deep: object = 1
        for _ in range(20):
            deep = [deep]
        with pytest.raises(BoundedJsonError):
            copy_bounded_json(deep)

    def test_normalizes_integral_floats_like_javascript(self) -> None:
        assert copy_bounded_json({"port": 22.0}) == {"port": 22}
        assert isinstance(copy_bounded_json(22.0), int)

    def test_counts_text_in_utf16_units(self) -> None:
        assert utf16_length("𝔸") == 2
        with pytest.raises(BoundedJsonError):
            copy_bounded_json("𝔸" * 5_001)

    def test_parse_refuses_oversized_and_nan_bodies(self) -> None:
        with pytest.raises(BoundedJsonError):
            parse_bounded(b"[" + b"1," * 600 + b"1]", 1_000)
        with pytest.raises(BoundedJsonError):
            parse_bounded(b'{"a": NaN}', 1_000)

    @pytest.mark.parametrize("value, valid", [
        ("2026-09-09T00:00:00.000Z", True), ("2024-02-29T23:59:59.999Z", True), ("2026-02-29T00:00:00.000Z", False),
        ("2026-09-09T24:00:00.000Z", False), ("2026-09-09T00:00:00Z", False), ("2026-09-09T00:00:00.000Z\n", False),
        ("２０２６-09-09T00:00:00.000Z", False),
    ])
    def test_timestamps(self, value: str, valid: bool) -> None:
        assert is_timestamp(value) is valid


class TestSecurityGroupCoverage:
    def test_split_ranges_cover_the_internet(self) -> None:
        ranges = [cidr_range("0.0.0.0/1"), cidr_range("128.0.0.0/1")]
        assert covers_address_family([r for r in ranges if r])

    def test_unicode_digits_are_not_cidr_digits(self) -> None:
        assert cidr_range("0.0.0.0/٠") is None

    def test_split_world_ssh_fails(self) -> None:
        result = evaluate_rule("SG-001", [sg("0.0.0.0/1"), sg("128.0.0.0/1", "e2")], CONTEXT)
        assert result["evaluationState"] == "FAIL"
        assert result["ruleVersion"] == "1.3.0"

    def test_restricted_ssh_passes_and_ids_are_deterministic(self) -> None:
        first = evaluate_rule("SG-001", [sg("10.0.0.0/8")], CONTEXT)
        assert first["evaluationState"] == "PASS"
        assert first == evaluate_rule("SG-001", [sg("10.0.0.0/8")], CONTEXT)


class TestTrustInvariants:
    def test_access_denied_is_not_fail(self) -> None:
        denied = {**sg("0.0.0.0/0"), "retrievalState": "ACCESS_DENIED", "completeness": "INSUFFICIENT"}
        assert evaluate_rule("SG-001", [denied], CONTEXT)["evaluationState"] == "ACCESS_DENIED"

    def test_missing_evidence_is_not_pass(self) -> None:
        assert evaluate_rule("SG-001", [], CONTEXT)["evaluationState"] == "UNKNOWN"

    def test_complete_flag_alone_cannot_pass(self) -> None:
        item = sg("0.0.0.0/0")
        item["observedFields"] = {}
        assert evaluate_rule("SG-001", [item], CONTEXT)["evaluationState"] == "PARTIAL_EVIDENCE"

    def test_vendor_labels_are_rejected_fields(self) -> None:
        assert evaluate_rule("SG-001", [{**sg("0.0.0.0/0"), "status": "PASS"}], CONTEXT)["diagnosticCode"] == "INVALID_EVIDENCE"

    def test_invalid_context_raises(self) -> None:
        with pytest.raises(EvaluationContextError):
            evaluate_rule("SG-001", [], {**CONTEXT, "evaluatedAt": "yesterday"})
        with pytest.raises(EvaluationContextError):
            evaluate_rule("XX-999", [], CONTEXT)

    def test_assessment_withholds_conclusions_when_any_observation_is_invalid(self) -> None:
        with pytest.raises(EvaluationContextError):
            evaluate_assessment([sg("0.0.0.0/0"), {"bad": True}], "a-1", CONTEXT["evaluatedAt"])


class TestNorthstar:
    def test_assessment_reproduces_the_documented_baseline(self, northstar_evidence: list[dict]) -> None:
        evaluations = evaluate_assessment(northstar_evidence, "assessment-northstar-baseline", "2026-09-09T01:00:00.000Z",
                                          rule_ids=RULE_PACKS["aerqon-core-1.4"])
        failed = sorted((e["ruleId"], e["resource"]["resourceId"]) for e in evaluations if e["evaluationState"] == "FAIL")
        assert failed == [
            ("RDS-001", "northstar-demo-prod-db"), ("RDS-002", "northstar-demo-legacy-db"),
            ("S3-001", "northstar-demo-public-assets"), ("SG-001", "sg-demo-admin"),
            ("SG-001", "sg-demo-all"), ("SG-002", "sg-demo-all"),
        ]


class TestMetrics:
    def test_rejects_resolution_before_detection(self) -> None:
        finding = {"severity": "HIGH", "remediationState": "RESOLVED", "detectedAt": "2026-01-02T00:00:00.000Z",
                   "resolvedAt": "2026-01-01T00:00:00.000Z", "evidenceFreshness": "FRESH", "origin": "BASELINE"}
        with pytest.raises(MetricsError):
            compute_metrics([], [finding])

    def test_empty_ratios_are_null_not_zero(self) -> None:
        metrics = compute_metrics([], [])
        assert metrics["conclusiveCoverage"]["percent"] is None
        assert metrics["meanHoursToVerifiedResolution"] is None


class TestDatabasePorts:
    def test_full_catalog_also_flags_database_exposure_on_the_all_protocol_group(self, northstar_evidence: list[dict]) -> None:
        evaluations = evaluate_assessment(northstar_evidence, "assessment-northstar-baseline", "2026-09-09T01:00:00.000Z")
        failed = {(e["ruleId"], e["resource"]["resourceId"]) for e in evaluations if e["evaluationState"] == "FAIL"}
        assert ("SG-003", "sg-demo-all") in failed
        assert not any(rule == "SG-003" and resource != "sg-demo-all" for rule, resource in failed)

    def test_split_ranges_never_combine_across_ports(self) -> None:
        a = {**sg("0.0.0.0/1"), "evidenceId": "a", "observedFields": {"protocol": "tcp", "fromPort": 5432, "cidr": "0.0.0.0/1"}}
        b = {**sg("128.0.0.0/1"), "evidenceId": "b", "observedFields": {"protocol": "tcp", "fromPort": 3306, "cidr": "128.0.0.0/1"}}
        assert evaluate_rule("SG-003", [a, b], CONTEXT)["evaluationState"] == "PASS"
        b["observedFields"]["fromPort"] = 5432
        assert evaluate_rule("SG-003", [a, b], CONTEXT)["evaluationState"] == "FAIL"

    def test_pinned_manifest_is_validated(self, northstar_evidence: list[dict]) -> None:
        for bad in ([], ["SG-001", "SG-001"], ["XX-1"]):
            with pytest.raises(EvaluationContextError):
                evaluate_assessment(northstar_evidence, "a", CONTEXT["evaluatedAt"], rule_ids=bad)

    def test_packs_mirror_the_catalog(self) -> None:
        assert sorted(RULE_PACKS["aerqon-core-1.5"]) == sorted(RULES)
        assert "SG-003" not in RULE_PACKS["aerqon-core-1.4"]

