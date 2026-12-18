#!/usr/bin/env python3
"""AERQON read-only evidence collector.

Run it in AWS CloudShell (or anywhere boto3 has credentials) for an account
you own or are authorised to assess:

    python3 aerqon_collect.py                 # all enabled regions
    python3 aerqon_collect.py --regions me-central-1 eu-central-1

It calls only the read-only APIs listed in READ_ONLY_OPERATIONS, never
changes anything, and writes one JSON file containing the raw AWS responses.
No credentials are written to the file. Import it with:

    aerqon-engine import-aws aerqon-evidence-*.json --assessment my-review

Minimum IAM permissions: ec2:DescribeRegions, ec2:DescribeSecurityGroups,
rds:DescribeDBInstances, s3:ListAllMyBuckets, s3:GetBucketLocation,
s3:GetBucketPublicAccessBlock, s3:GetBucketPolicyStatus,
s3:GetEncryptionConfiguration, s3:GetBucketAcl, sts:GetCallerIdentity
(the AWS managed policy SecurityAudit covers all of them).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from collections.abc import Callable
from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

COLLECTOR = "aerqon-readonly-collector"
VERSION = "1.1.0"
READ_ONLY_OPERATIONS = frozenset({
    "GetCallerIdentity", "DescribeRegions", "DescribeSecurityGroups", "DescribeDBInstances",
    "ListBuckets", "GetBucketLocation", "GetPublicAccessBlock", "GetBucketPolicyStatus", "GetBucketEncryption", "GetBucketAcl",
})
CONFIG = Config(retries={"max_attempts": 5, "mode": "standard"}, user_agent_extra=f"{COLLECTOR}/{VERSION}")


def _jsonable(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _jsonable(item) for key, item in value.items() if key != "ResponseMetadata"}
    if isinstance(value, list):
        return [_jsonable(item) for item in value]
    if isinstance(value, (dt.datetime, dt.date)):
        return value.isoformat()
    return value


def call(operation: str, fn: Callable[..., Any], **kwargs: Any) -> dict[str, Any]:
    """Run one read-only call and record either the response or the error code."""
    if operation not in READ_ONLY_OPERATIONS:
        raise RuntimeError(f"{operation} is not on the read-only allowlist")
    try:
        return {"ok": _jsonable(fn(**kwargs))}
    except ClientError as error:
        return {"error": error.response.get("Error", {}).get("Code", "ClientError")}
    except BotoCoreError as error:
        return {"error": type(error).__name__}


def paginate(client: Any, method: str, key: str, **kwargs: Any) -> dict[str, Any]:
    operation = "".join(part.capitalize() for part in method.split("_"))
    operation = {"DescribeDbInstances": "DescribeDBInstances"}.get(operation, operation)
    if operation not in READ_ONLY_OPERATIONS:
        raise RuntimeError(f"{operation} is not on the read-only allowlist")
    items: list[Any] = []
    try:
        for page in client.get_paginator(method).paginate(**kwargs):
            items.extend(page.get(key, []))
    except ClientError as error:
        return {"error": error.response.get("Error", {}).get("Code", "ClientError")}
    except BotoCoreError as error:
        return {"error": type(error).__name__}
    return {"ok": {key: _jsonable(items)}}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Collect read-only AWS evidence for AERQON.")
    parser.add_argument("--regions", nargs="*", help="Regions to collect (default: every enabled region).")
    parser.add_argument("--out", help="Output file name.")
    args = parser.parse_args(argv)

    session = boto3.session.Session()
    identity = call("GetCallerIdentity", session.client("sts", config=CONFIG).get_caller_identity)
    if "error" in identity:
        print(f"Cannot read caller identity: {identity['error']}", file=sys.stderr)
        return 2
    account = identity["ok"]["Account"]
    started = dt.datetime.now(dt.timezone.utc)

    regions = args.regions
    if not regions:
        found = call("DescribeRegions", session.client("ec2", region_name="us-east-1", config=CONFIG).describe_regions, AllRegions=False)
        if "error" in found:
            print(f"Cannot list regions: {found['error']}", file=sys.stderr)
            return 2
        regions = sorted(region["RegionName"] for region in found["ok"]["Regions"])

    collected: dict[str, Any] = {}
    for region in regions:
        print(f"  {region}: security groups, RDS instances", file=sys.stderr)
        ec2 = session.client("ec2", region_name=region, config=CONFIG)
        rds = session.client("rds", region_name=region, config=CONFIG)
        collected[region] = {
            "DescribeSecurityGroups": paginate(ec2, "describe_security_groups", "SecurityGroups"),
            "DescribeDBInstances": paginate(rds, "describe_db_instances", "DBInstances"),
        }

    s3 = session.client("s3", config=CONFIG)
    listing = call("ListBuckets", s3.list_buckets)
    buckets: dict[str, Any] = {}
    for bucket in listing.get("ok", {}).get("Buckets", []):
        name = bucket["Name"]
        print(f"  s3: {name}", file=sys.stderr)
        location = call("GetBucketLocation", s3.get_bucket_location, Bucket=name)
        # LocationConstraint is null for us-east-1 and the legacy "EU" for eu-west-1.
        constraint = location.get("ok", {}).get("LocationConstraint") if "ok" in location else None
        region = ({"EU": "eu-west-1"}.get(constraint, constraint) or "us-east-1") if "ok" in location else None
        regional = session.client("s3", region_name=region, config=CONFIG) if region else s3
        buckets[name] = {
            "GetBucketLocation": location,
            "GetPublicAccessBlock": call("GetPublicAccessBlock", regional.get_public_access_block, Bucket=name),
            "GetBucketPolicyStatus": call("GetBucketPolicyStatus", regional.get_bucket_policy_status, Bucket=name),
            "GetBucketEncryption": call("GetBucketEncryption", regional.get_bucket_encryption, Bucket=name),
            "GetBucketAcl": call("GetBucketAcl", regional.get_bucket_acl, Bucket=name),
        }

    document = {
        "collector": COLLECTOR, "collectorVersion": VERSION,
        "collectedAt": started.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "account": account, "regions": collected,
        "s3": {"ListBuckets": {"error": listing["error"]} if "error" in listing else {"ok": True}, "buckets": buckets},
    }
    out = args.out or f"aerqon-evidence-{account}-{started.strftime('%Y%m%dT%H%M%SZ')}.json"
    with open(out, "w", encoding="utf-8") as handle:
        json.dump(document, handle, indent=1, sort_keys=True)
    groups = sum(len(r["DescribeSecurityGroups"].get("ok", {}).get("SecurityGroups", [])) for r in collected.values())
    dbs = sum(len(r["DescribeDBInstances"].get("ok", {}).get("DBInstances", [])) for r in collected.values())
    print(f"Wrote {out}: {len(regions)} regions, {groups} security groups, {len(buckets)} buckets, {dbs} DB instances.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
