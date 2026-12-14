"""Importer tests built on real AWS response shapes.

The security-group response is Example 1 of the AWS CLI reference for
``describe-security-groups`` (docs.aws.amazon.com/cli/latest/reference/ec2/
describe-security-groups.html). S3 error codes are the documented ones.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from aerqon_engine.aws_import import CollectorFormatError, evaluate_owner_evidence, import_collector, mask_account
from aerqon_engine.cli import main
from aerqon_engine.rules import RULE_PACKS
from aerqon_engine.sql_export import export_sql, literal

AWS_DOC_EXAMPLE_GROUP = {
    "IpPermissionsEgress": [{"IpProtocol": "-1", "IpRanges": [{"CidrIp": "0.0.0.0/0"}], "UserIdGroupPairs": [], "PrefixListIds": []}],
    "Description": "My security group",
    "Tags": [{"Value": "SG1", "Key": "Name"}],
    "IpPermissions": [
        {"IpProtocol": "-1", "IpRanges": [], "UserIdGroupPairs": [{"UserId": "123456789012", "GroupId": "sg-903004f8"}], "PrefixListIds": []},
        {"PrefixListIds": [], "FromPort": 22, "IpRanges": [{"Description": "Access from NY office", "CidrIp": "203.0.113.0/24"}],
         "ToPort": 22, "IpProtocol": "tcp", "UserIdGroupPairs": []},
    ],
    "GroupName": "MySecurityGroup", "VpcId": "vpc-1a2b3c4d", "OwnerId": "123456789012", "GroupId": "sg-903004f8",
}
# Shape of the default group every new VPC gets: all traffic from itself only.
DEFAULT_GROUP = {
    "GroupId": "sg-0default", "GroupName": "default", "OwnerId": "123456789012", "VpcId": "vpc-0default",
    "IpPermissions": [{"IpProtocol": "-1", "IpRanges": [], "Ipv6Ranges": [], "PrefixListIds": [],
                       "UserIdGroupPairs": [{"GroupId": "sg-0default", "UserId": "123456789012"}]}],
}
OPEN_GROUP = {
    "GroupId": "sg-0open", "GroupName": "launch-wizard-1",
    "IpPermissions": [
        {"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22, "IpRanges": [{"CidrIp": "0.0.0.0/0"}], "Ipv6Ranges": [{"CidrIpv6": "::/0"}]},
        {"IpProtocol": "tcp", "FromPort": 5432, "ToPort": 5432, "IpRanges": [{"CidrIp": "0.0.0.0/0"}]},
    ],
}
PREFIX_GROUP = {
    "GroupId": "sg-0prefix", "GroupName": "via-prefix-list",
    "IpPermissions": [{"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22, "IpRanges": [], "PrefixListIds": [{"PrefixListId": "pl-123"}]}],
}


def document(**overrides: object) -> dict:
    base = {
        "collector": "aerqon-readonly-collector", "collectorVersion": "1.0.0", "collectedAt": "2026-12-15T10:00:00.000Z",
        "account": "123456789012",
        "regions": {
            "me-central-1": {
                "DescribeSecurityGroups": {"ok": {"SecurityGroups": [AWS_DOC_EXAMPLE_GROUP, DEFAULT_GROUP, OPEN_GROUP, PREFIX_GROUP]}},
                "DescribeDBInstances": {"ok": {"DBInstances": [
                    {"DBInstanceIdentifier": "app-db", "PubliclyAccessible": True, "StorageEncrypted": False},
                    {"DBInstanceIdentifier": "safe-db", "PubliclyAccessible": False, "StorageEncrypted": True},
                ]}},
            },
            "ap-east-1": {"DescribeSecurityGroups": {"error": "AuthFailure"}, "DescribeDBInstances": {"error": "AuthFailure"}},
        },
        "s3": {"ListBuckets": {"ok": True}, "buckets": {
            "new-bucket": {
                "GetBucketLocation": {"ok": {"LocationConstraint": "me-central-1"}},
                "GetPublicAccessBlock": {"ok": {"PublicAccessBlockConfiguration": {
                    "BlockPublicAcls": True, "IgnorePublicAcls": True, "BlockPublicPolicy": True, "RestrictPublicBuckets": True}}},
                "GetBucketPolicyStatus": {"error": "NoSuchBucketPolicy"},
                "GetBucketEncryption": {"ok": {"ServerSideEncryptionConfiguration": {"Rules": [
                    {"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}, "BucketKeyEnabled": True}]}}},
            },
            "public-site": {
                "GetBucketLocation": {"ok": {"LocationConstraint": None}},
                "GetPublicAccessBlock": {"error": "NoSuchPublicAccessBlockConfiguration"},
                "GetBucketPolicyStatus": {"ok": {"PolicyStatus": {"IsPublic": True}}},
                "GetBucketEncryption": {"error": "AccessDenied"},
            },
        }},
    }
    base.update(overrides)
    return base


def states(doc: dict | None = None) -> dict[tuple[str, str], str]:
    evidence, _ = import_collector(doc or document(), "owner-test")
    evaluations = evaluate_owner_evidence(evidence, "owner-test", "2026-12-15T10:05:00.000Z", list(RULE_PACKS["aerqon-core-1.5"]))
    return {(e["resource"]["resourceId"], e["ruleId"]): e["evaluationState"] for e in evaluations}


def test_aws_documentation_example_group_passes_network_checks() -> None:
    result = states()
    # Self-reference plus SSH from one office /24: nothing open to the internet.
    assert result[("sg-903004f8", "SG-001")] == "PASS"
    assert result[("sg-903004f8", "SG-002")] == "PASS"
    assert result[("sg-903004f8", "SG-003")] == "PASS"


def test_default_group_with_no_address_sources_is_pass_not_missing() -> None:
    result = states()
    assert {result[("sg-0default", r)] for r in ("SG-001", "SG-002", "SG-003")} == {"PASS"}


def test_open_group_fails_ssh_and_database_ports() -> None:
    result = states()
    assert result[("sg-0open", "SG-001")] == "FAIL"
    assert result[("sg-0open", "SG-003")] == "FAIL"
    assert result[("sg-0open", "SG-002")] == "PASS"


def test_prefix_lists_are_not_guessed() -> None:
    result = states()
    assert result[("sg-0prefix", "SG-001")] == "PARTIAL_EVIDENCE"


def test_s3_documented_codes() -> None:
    result = states()
    assert result[("new-bucket", "S3-001")] == "PASS"            # block on, no bucket policy
    assert result[("new-bucket", "S3-002")] == "PASS"            # SSE-S3 default encryption
    assert result[("public-site", "S3-001")] == "FAIL"           # no block, public policy
    assert result[("public-site", "S3-002")] == "ACCESS_DENIED"  # denied is never FAIL


def test_rds_flags() -> None:
    result = states()
    assert result[("app-db", "RDS-001")] == "FAIL" and result[("app-db", "RDS-002")] == "FAIL"
    assert result[("safe-db", "RDS-001")] == "PASS" and result[("safe-db", "RDS-002")] == "PASS"


def test_account_is_masked_everywhere() -> None:
    evidence, notes = import_collector(document(), "owner-test")
    assert all(item["accountPlaceholder"] == "********9012" for item in evidence)
    assert "123456789012" not in json.dumps([item["accountPlaceholder"] for item in evidence])
    assert any("ap-east-1" in note for note in notes)
    assert mask_account("000011112222") == "********2222"


@pytest.mark.parametrize("mutate", [
    lambda d: d.update(collector="other"),
    lambda d: d.update(account="12345"),
    lambda d: d.update(collectedAt="yesterday"),
    lambda d: d.update(regions=[]),
    lambda d: d["s3"].update(buckets=None),
])
def test_rejects_malformed_collector_files(mutate) -> None:  # type: ignore[no-untyped-def]
    doc = copy.deepcopy(document())
    mutate(doc)
    with pytest.raises(CollectorFormatError):
        import_collector(doc, "owner-test")


def test_cli_report(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    source = tmp_path / "collected.json"
    source.write_text(json.dumps(document()), encoding="utf-8")
    assert main(["import-aws", str(source), "--assessment", "owner-test", "--at", "2026-12-15T10:05:00.000Z",
                 "--evidence-out", str(tmp_path / "evidence.json")]) == 0
    report = json.loads(capsys.readouterr().out)
    assert report["account"] == "********9012"
    assert "REAL CONFIGURATION DATA" in report["labels"] and "DEMO DATA" not in report["labels"]
    assert {f["check"] for f in report["findings"]} == {
        "Open SSH access", "Open database ports", "Public storage bucket", "Publicly accessible database", "Unencrypted database storage"}
    assert (tmp_path / "evidence.json").exists()


def test_recheck_evidence_ids_never_reuse_baseline_ids() -> None:
    first, _ = import_collector(document(), "owner-test")
    second, _ = import_collector(document(collectedAt="2026-12-16T10:00:00.000Z"), "owner-test")
    assert not {e["evidenceId"] for e in first} & {e["evidenceId"] for e in second}


def fixed_open_group(doc: dict) -> dict:
    doc = copy.deepcopy(doc)
    groups = doc["regions"]["me-central-1"]["DescribeSecurityGroups"]["ok"]["SecurityGroups"]
    for group in groups:
        if group["GroupId"] == "sg-0open":
            for permission in group["IpPermissions"]:
                permission["IpRanges"] = [{"CidrIp": "10.0.0.0/16"}]
                permission["Ipv6Ranges"] = []
    return doc


def test_export_sql_resolves_only_with_passing_recheck() -> None:
    sql = export_sql(document(), fixed_open_group(document(collectedAt="2026-12-15T11:00:00.000Z")), "owner-test", "Test account")
    assert "'OWNER_ACCOUNT'" in sql and "123456789012" not in sql
    assert sql.count("'VERIFIED_RESOLVED'") == 2   # open SSH and open database ports on sg-0open
    assert "'STILL_OPEN'" in sql                    # database and bucket findings were not fixed


def test_export_sql_refuses_mismatched_snapshots() -> None:
    with pytest.raises(ValueError):
        export_sql(document(), document(), "owner-test", "x")  # recheck not later
    with pytest.raises(ValueError):
        export_sql(document(), document(account="000000000000", collectedAt="2026-12-16T00:00:00.000Z"), "owner-test", "x")
    assert literal("a'b") == "'a''b'" and literal(None) == "NULL" and literal([]) == "ARRAY[]::text[]"
