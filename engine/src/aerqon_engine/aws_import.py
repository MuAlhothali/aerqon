"""Convert a read-only collector file (collector/aerqon_collect.py) into evidence.

The collector document is untrusted input. This module maps raw AWS
responses onto AERQON evidence objects and never decides PASS or FAIL:
evaluation stays in ``evaluate.py``. Mapping rules:

* Security groups: one observation per IPv4/IPv6 range in each ingress
  permission. Rules that reference only other security groups carry no
  address range; a group whose complete rule set has no address ranges
  yields one ``noAddressIngress`` observation. Managed prefix lists are not
  expanded, so a prefix-list rule yields an observation without ``cidr``
  and the network checks report PARTIAL_EVIDENCE instead of guessing.
* S3: the documented "not configured" errors are complete observations
  (``NoSuchPublicAccessBlockConfiguration`` -> block disabled,
  ``NoSuchBucketPolicy`` -> not public, ``ServerSideEncryptionConfigurationNotFoundError``
  -> no default encryption). ``AccessDenied`` -> ACCESS_DENIED. Any other
  error -> UNAVAILABLE.
* RDS: ``PubliclyAccessible`` and ``StorageEncrypted`` per DB instance.
"""

from __future__ import annotations

import re
from typing import Any

from .evaluate import canonical, evaluate_assessment, resource_identity
from .jsonsafe import is_timestamp

SOURCE_ID = "owner-aws-readonly"
LIMITATIONS = ["OWNER ACCOUNT", "READ-ONLY COLLECTION", "POINT-IN-TIME CONFIGURATION SNAPSHOT"]
_ACCOUNT = re.compile(r"^\d{12}$")
_DENIED = {"AccessDenied", "AccessDeniedException", "UnauthorizedOperation", "AuthFailure", "UnauthorizedAccess"}
_NOT_CONFIGURED = {
    "GetPublicAccessBlock": ("NoSuchPublicAccessBlockConfiguration", {"publicAccessBlockEnabled": False}),
    "GetBucketPolicyStatus": ("NoSuchBucketPolicy", {"isPublic": False}),
    "GetBucketEncryption": ("ServerSideEncryptionConfigurationNotFoundError", {"defaultEncryptionEnabled": False}),
}
_API_NAME = {"GetBucketEncryption": "GetEncryptionConfiguration"}  # AERQON rule contract name
_PAB_FLAGS = ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets")


class CollectorFormatError(ValueError):
    """The collector document does not have the expected shape."""


def mask_account(account: str) -> str:
    """Keep only the last four digits of the account ID in evidence and reports."""
    return "********" + account[-4:]


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise CollectorFormatError(message)


def import_collector(document: object, assessment_id: str) -> tuple[list[dict[str, Any]], list[str]]:
    """Return (evidence, notes). Notes explain anything that could not be collected."""
    _require(isinstance(document, dict), "Collector file must be a JSON object.")
    assert isinstance(document, dict)
    _require(document.get("collector") == "aerqon-readonly-collector", "Not an AERQON collector file.")
    account = document.get("account")
    _require(isinstance(account, str) and bool(_ACCOUNT.match(account)), "Account must be a 12-digit AWS account ID.")
    collected_at = document.get("collectedAt")
    _require(is_timestamp(collected_at), "collectedAt must be an ISO-8601 UTC timestamp with milliseconds.")
    regions = document.get("regions")
    _require(isinstance(regions, dict), "regions must be an object.")
    s3 = document.get("s3")
    _require(isinstance(s3, dict) and isinstance(s3.get("buckets"), dict), "s3.buckets must be an object.")
    assert isinstance(account, str) and isinstance(collected_at, str) and isinstance(regions, dict) and isinstance(s3, dict)

    masked = mask_account(account)
    evidence: list[dict[str, Any]] = []
    notes: list[str] = []

    def add(service: str, resource_type: str, resource_id: str, name: str, region: str, api: str, fields: dict[str, Any],
            key: str, retrieval: str = "RETRIEVED", completeness: str = "COMPLETE", extra: list[str] | None = None) -> None:
        evidence.append({
            "evidenceId": canonical([assessment_id, SOURCE_ID, resource_id, api, key, collected_at]),
            "assessmentId": assessment_id, "sourceId": SOURCE_ID, "service": service, "resourceType": resource_type,
            "resourceId": resource_id, "resourceName": name or resource_id, "accountPlaceholder": masked, "region": region,
            "sourceApi": api, "observedAt": collected_at, "observedFields": fields, "expectedFields": sorted(fields),
            "completeness": completeness, "retrievalState": retrieval, "validationState": "VALID",
            "limitations": LIMITATIONS + (extra or []),
        })

    for region in sorted(regions):
        data = regions[region]
        _require(isinstance(data, dict), f"Region {region} must be an object.")
        groups = data.get("DescribeSecurityGroups", {})
        if "error" in groups:
            notes.append(f"{region}: security groups not collected ({groups['error']}).")
        else:
            for group in groups.get("ok", {}).get("SecurityGroups", []):
                _security_group(group, region, add)
        dbs = data.get("DescribeDBInstances", {})
        if "error" in dbs:
            notes.append(f"{region}: RDS instances not collected ({dbs['error']}).")
        else:
            for db in dbs.get("ok", {}).get("DBInstances", []):
                _require(isinstance(db.get("DBInstanceIdentifier"), str), "DB instance without identifier.")
                fields = {k: db[src] for k, src in (("publiclyAccessible", "PubliclyAccessible"), ("storageEncrypted", "StorageEncrypted"))
                          if isinstance(db.get(src), bool)}
                complete = "COMPLETE" if len(fields) == 2 else "PARTIAL"
                add("RDS", "AWS::RDS::DBInstance", db["DBInstanceIdentifier"], db["DBInstanceIdentifier"], region,
                    "DescribeDBInstances", fields, "instance", completeness=complete)

    listing = s3.get("ListBuckets", {})
    if isinstance(listing, dict) and "error" in listing:
        notes.append(f"S3 buckets not listed ({listing['error']}).")
    for name in sorted(s3["buckets"]):
        calls = s3["buckets"][name]
        _require(isinstance(calls, dict), f"Bucket {name} must be an object.")
        location = calls.get("GetBucketLocation", {})
        if "ok" in location:
            region = location["ok"].get("LocationConstraint") or "us-east-1"
        else:
            region = "unknown"
            notes.append(f"s3://{name}: region unknown ({location.get('error', 'missing')}).")
        for api in ("GetPublicAccessBlock", "GetBucketPolicyStatus", "GetBucketEncryption"):
            _bucket_call(name, region, api, calls.get(api), add)
    return evidence, notes


def _security_group(group: dict[str, Any], region: str, add: Any) -> None:
    group_id = group.get("GroupId")
    _require(isinstance(group_id, str), "Security group without GroupId.")
    name = group.get("GroupName") or group_id
    permissions = group.get("IpPermissions", [])
    _require(isinstance(permissions, list), "IpPermissions must be a list.")
    address_rules = 0
    for index, permission in enumerate(permissions):
        protocol = permission.get("IpProtocol")
        base: dict[str, Any] = {"protocol": protocol}
        if "FromPort" in permission and protocol not in ("-1", -1):
            base["fromPort"] = permission["FromPort"]
            base["toPort"] = permission.get("ToPort", permission["FromPort"])
        ranges = [r.get("CidrIp") for r in permission.get("IpRanges", [])] + [r.get("CidrIpv6") for r in permission.get("Ipv6Ranges", [])]
        for offset, cidr in enumerate(ranges):
            address_rules += 1
            add("EC2", "AWS::EC2::SecurityGroup", group_id, name, region, "DescribeSecurityGroups", {**base, "cidr": cidr}, f"{index}:{offset}")
        if permission.get("PrefixListIds"):
            address_rules += 1
            add("EC2", "AWS::EC2::SecurityGroup", group_id, name, region, "DescribeSecurityGroups", dict(base), f"{index}:prefix-list",
                completeness="PARTIAL", extra=["Managed prefix list not expanded; its address ranges are unverified."])
    if address_rules == 0:
        add("EC2", "AWS::EC2::SecurityGroup", group_id, name, region, "DescribeSecurityGroups", {"noAddressIngress": True}, "rule-set",
            extra=["Complete ingress rule set has no IPv4/IPv6 address-range sources."])


def _bucket_call(name: str, region: str, api: str, call: object, add: Any) -> None:
    rule_api = _API_NAME.get(api, api)
    args = ("S3", "AWS::S3::Bucket", name, name, region, rule_api)
    if not isinstance(call, dict) or not ("ok" in call or "error" in call):
        add(*args, {}, "call", retrieval="UNAVAILABLE", completeness="INSUFFICIENT", extra=[f"{api} was not collected."])
        return
    if "error" in call:
        code = str(call["error"])
        missing_code, fields = _NOT_CONFIGURED[api]
        if code == missing_code:
            add(*args, dict(fields), "call", extra=[f"{api} returned {code}: not configured."])
        elif code in _DENIED:
            add(*args, {}, "call", retrieval="ACCESS_DENIED", completeness="INSUFFICIENT", extra=[f"{api} was denied ({code})."])
        else:
            add(*args, {}, "call", retrieval="UNAVAILABLE", completeness="INSUFFICIENT", extra=[f"{api} failed ({code})."])
        return
    body = call["ok"]
    if api == "GetPublicAccessBlock":
        config = body.get("PublicAccessBlockConfiguration", {})
        values = [config.get(flag) for flag in _PAB_FLAGS]
        if all(isinstance(v, bool) for v in values):
            add(*args, {"publicAccessBlockEnabled": all(values)}, "call")
        else:
            add(*args, {}, "call", completeness="PARTIAL", extra=["Public access block flags incomplete."])
    elif api == "GetBucketPolicyStatus":
        value = body.get("PolicyStatus", {}).get("IsPublic")
        add(*args, {"isPublic": value} if isinstance(value, bool) else {}, "call", completeness="COMPLETE" if isinstance(value, bool) else "PARTIAL")
    else:
        rules = body.get("ServerSideEncryptionConfiguration", {}).get("Rules")
        add(*args, {"defaultEncryptionEnabled": bool(rules)} if isinstance(rules, list) else {}, "call",
            completeness="COMPLETE" if isinstance(rules, list) else "PARTIAL")


PLAIN_NAMES = {
    "SG-001": "Open SSH access", "SG-002": "Open all-traffic access", "SG-003": "Open database ports",
    "S3-001": "Public storage bucket", "S3-002": "Missing bucket encryption",
    "RDS-001": "Publicly accessible database", "RDS-002": "Unencrypted database storage",
}


def evaluate_owner_evidence(evidence: list[dict[str, Any]], assessment_id: str, evaluated_at: str,
                            rule_ids: list[str]) -> list[dict[str, Any]]:
    """Evaluate each resource separately so large accounts stay within per-call bounds."""
    groups: dict[str, list[dict[str, Any]]] = {}
    for item in evidence:
        groups.setdefault(canonical(resource_identity(item)), []).append(item)
    evaluations: list[dict[str, Any]] = []
    for key in sorted(groups):
        evaluations.extend(evaluate_assessment(groups[key], assessment_id, evaluated_at, rule_ids=rule_ids))
    return evaluations
