"""Versioned rule definitions, mirroring ``src/domain/rules.ts``.

Generated from the TypeScript source and checked by the parity contract.
A semantic change to one rule bumps only that rule's version.
"""

from __future__ import annotations

from typing import Any, Final

CONFIDENCE_POLICY: Final = "HIGH only when required evidence is complete and retrieved."
REFERENCES: Final = ("SYNTHETIC DEMO RULE",)

RULES: Final[dict[str, dict[str, Any]]] = {
    "SG-001": {
        "ruleId": "SG-001",
        "title": "Unrestricted SSH ingress",
        "service": "EC2",
        "applicableResourceType": "AWS::EC2::SecurityGroup",
        "category": "NETWORK",
        "description": "Detects TCP/22 ingress whose combined IPv4 or IPv6 source CIDRs cover the entire address family.",
        "requiredEvidence": [
            "DescribeSecurityGroups"
        ],
        "evaluationContract": "Complete ingress evidence is required.",
        "defaultSeverity": "HIGH",
        "severityRationale": "Administrative SSH exposure can increase attack surface.",
        "remediationGuidance": "Restrict SSH to approved management CIDRs or remove the rule.",
        "verificationCondition": "A recheck shows no TCP/22 ingress from 0.0.0.0/0, ::/0, or split ranges that together cover either address space.",
        "knownLimitations": [
            "Does not prove workload attachment or end-to-end Internet reachability.",
            "Completeness of the supplied ingress-rule set is not independently established."
        ],
        "version": "1.3.0"
    },
    "SG-002": {
        "ruleId": "SG-002",
        "title": "Unrestricted all protocols",
        "service": "EC2",
        "applicableResourceType": "AWS::EC2::SecurityGroup",
        "category": "NETWORK",
        "description": "Detects all-protocol ingress whose combined IPv4 or IPv6 source CIDRs cover the entire address family.",
        "requiredEvidence": [
            "DescribeSecurityGroups"
        ],
        "evaluationContract": "Complete ingress evidence is required.",
        "defaultSeverity": "HIGH",
        "severityRationale": "Unrestricted all-protocol ingress expands attack surface.",
        "remediationGuidance": "Restrict protocol and CIDR ranges to the minimum required.",
        "verificationCondition": "A recheck shows no all-protocol ingress from 0.0.0.0/0, ::/0, or split ranges that together cover either address space.",
        "knownLimitations": [
            "Does not prove workload attachment or end-to-end reachability.",
            "Completeness of the supplied ingress-rule set is not independently established."
        ],
        "version": "1.3.0"
    },
    "SG-003": {
        "ruleId": "SG-003",
        "title": "Unrestricted database-port ingress",
        "service": "EC2",
        "applicableResourceType": "AWS::EC2::SecurityGroup",
        "category": "NETWORK",
        "description": (
            "Detects TCP or all-protocol ingress to a database port (1433, 1434, 3306, 5432) "
            "whose combined IPv4 or IPv6 source CIDRs cover the entire address family for that port."
        ),
        "requiredEvidence": [
            "DescribeSecurityGroups"
        ],
        "evaluationContract": "Complete ingress evidence is required; coverage is computed separately for each database port.",
        "defaultSeverity": "HIGH",
        "severityRationale": "Database listeners reachable from any source can increase exposure of stored data.",
        "remediationGuidance": "Restrict database ports to application subnets or referenced security groups; never to 0.0.0.0/0 or ::/0.",
        "verificationCondition": (
            "A recheck shows that no database port (1433, 1434, 3306, 5432) admits TCP or all-protocol ingress "
            "from 0.0.0.0/0, ::/0, or split ranges that together cover either address space."
        ),
        "knownLimitations": [
            "Covers the database subset of the AWS Security Hub EC2.19 high-risk port list only.",
            "Does not prove a database listens on the port, workload attachment, or end-to-end reachability.",
            "Completeness of the supplied ingress-rule set is not independently established."
        ],
        "version": "1.0.0"
    },
    "S3-001": {
        "ruleId": "S3-001",
        "title": "Public exposure indicators",
        "service": "S3",
        "applicableResourceType": "AWS::S3::Bucket",
        "category": "DATA_EXPOSURE",
        "description": (
            "Evaluates bucket-policy status and bucket ACL grants for public exposure; "
            "ACL grants count unless Public Access Block is fully enabled."
        ),
        "requiredEvidence": [
            "GetPublicAccessBlock",
            "GetBucketPolicyStatus",
            "GetBucketAcl"
        ],
        "evaluationContract": (
            "Policy status is required to reach PASS or FAIL; ACL grants are also required for PASS "
            "unless Public Access Block is fully enabled."
        ),
        "defaultSeverity": "HIGH",
        "severityRationale": "Public buckets may expose data.",
        "remediationGuidance": "Review bucket policy, bucket ACL grants and public access controls.",
        "verificationCondition": (
            "A recheck returns IsPublic false and no public ACL grant left effective by Public Access Block, "
            "with complete evidence."
        ),
        "knownLimitations": [
            "Public Access Block disabled alone is a configuration signal, not confirmed public access.",
            "Object ACLs, access points and account-level Public Access Block are not evaluated; "
            "a partly enabled Public Access Block counts as disabled."
        ],
        "version": "1.3.0"
    },
    "S3-002": {
        "ruleId": "S3-002",
        "title": "Default encryption configuration",
        "service": "S3",
        "applicableResourceType": "AWS::S3::Bucket",
        "category": "DATA_PROTECTION",
        "description": "Checks default bucket encryption configuration.",
        "requiredEvidence": [
            "GetEncryptionConfiguration"
        ],
        "evaluationContract": "Complete encryption configuration evidence is required.",
        "defaultSeverity": "MEDIUM",
        "severityRationale": "Default encryption supports data-protection expectations.",
        "remediationGuidance": "Configure default bucket encryption.",
        "verificationCondition": "A recheck observes default encryption enabled.",
        "knownLimitations": [
            "This is a SHOULD_HAVE control."
        ],
        "version": "1.2.0"
    },
    "RDS-001": {
        "ruleId": "RDS-001",
        "title": "RDS public-access configuration enabled",
        "service": "RDS",
        "applicableResourceType": "AWS::RDS::DBInstance",
        "category": "NETWORK",
        "description": "Checks the PubliclyAccessible configuration flag.",
        "requiredEvidence": [
            "DescribeDBInstances"
        ],
        "evaluationContract": "Complete DB instance evidence is required.",
        "defaultSeverity": "HIGH",
        "severityRationale": "Public-access configuration can increase exposure relevance.",
        "remediationGuidance": "Disable public accessibility unless explicitly required and approved.",
        "verificationCondition": "A recheck observes PubliclyAccessible false.",
        "knownLimitations": [
            "Does not establish end-to-end Internet reachability."
        ],
        "version": "1.2.0"
    },
    "RDS-002": {
        "ruleId": "RDS-002",
        "title": "Storage encryption disabled",
        "service": "RDS",
        "applicableResourceType": "AWS::RDS::DBInstance",
        "category": "DATA_PROTECTION",
        "description": "Checks the StorageEncrypted configuration flag.",
        "requiredEvidence": [
            "DescribeDBInstances"
        ],
        "evaluationContract": "Complete DB instance evidence is required.",
        "defaultSeverity": "HIGH",
        "severityRationale": "Unencrypted storage can increase data-at-rest risk.",
        "remediationGuidance": "Enable storage encryption through an approved migration path.",
        "verificationCondition": "A recheck observes StorageEncrypted true.",
        "knownLimitations": [
            "Configuration only; no data classification is inferred."
        ],
        "version": "1.2.0"
    }
}

RULE_IDS: Final = tuple(sorted(RULES))

# Rule packs pin the controls an assessment evaluates (mirrors ``rulePacks``).
RULE_PACKS: Final[dict[str, tuple[str, ...]]] = {
    "aerqon-core-1.4": ("RDS-001", "RDS-002", "S3-001", "S3-002", "SG-001", "SG-002"),
    "aerqon-core-1.5": ("RDS-001", "RDS-002", "S3-001", "S3-002", "SG-001", "SG-002", "SG-003"),
}

