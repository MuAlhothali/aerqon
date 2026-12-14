import type { DirectObservation } from "../../infrastructure/synthetic/direct-aws-adapter";
import type { SourceEnvelope } from "../../application/source-contract";
import type { Assessment } from "../../domain/types";

// JUSOOR is a real graduation-project platform (Taif University). This file is a
// SYNTHETIC model of how its Docker Compose stack (Next.js web, NestJS API,
// PostgreSQL 16, file storage) could be deployed on AWS. No AWS account exists,
// no data is real, and every observation below is a hand-written fixture.
export const jusoorBaselineTime = "2026-12-01T00:00:00.000Z";
export const jusoorBaselineGeneratedAt = "2026-12-01T01:00:00.000Z";
export const jusoorRecheckTime = "2026-12-03T00:00:00.000Z";
export const jusoorRecheckGeneratedAt = "2026-12-03T01:00:00.000Z";

export const jusoorAssessment: Assessment = {
  assessmentId: "assessment-jusoor-launch-review", classification: "SYNTHETIC", environmentName: "SYNTHETIC ENVIRONMENT",
  trigger: "Pre-launch platform security review", accountPlaceholder: "111111111111", regions: ["me-central-1"],
  scope: "Synthetic AWS deployment of the JUSOOR platform: EC2 security groups, S3 buckets and RDS PostgreSQL; seven configuration controls.",
  assessmentDate: jusoorBaselineTime, reviewer: "AERQON demo", status: "COMPLETE", evidenceSourceIds: ["jusoor-direct"],
};

const limitations = ["DEMO DATA", "SYNTHETIC ENVIRONMENT", "NOT CUSTOMER DATA"] as const;
function observation(service: string, type: string, id: string, api: string, fields: DirectObservation["fields"], key = "",
  extra: Partial<DirectObservation> = {}): DirectObservation {
  return { observationId: JSON.stringify([id, api, key]), resource: { service, type, id, name: id, accountPlaceholder: "111111111111", region: "me-central-1" },
    api, observedAt: jusoorBaselineTime, fields, expectedFields: Object.keys(fields), completeness: "COMPLETE", retrievalState: "RETRIEVED",
    limitations, ...extra };
}
const sg = (id: string, fields: DirectObservation["fields"], key = "") => observation("EC2", "AWS::EC2::SecurityGroup", id, "DescribeSecurityGroups", fields, key);
const s3 = (id: string, api: string, fields: DirectObservation["fields"], extra: Partial<DirectObservation> = {}) => observation("S3", "AWS::S3::Bucket", id, api, fields, "", extra);
const rds = (id: string, fields: DirectObservation["fields"]) => observation("RDS", "AWS::RDS::DBInstance", id, "DescribeDBInstances", fields);

export const jusoorBaselineObservations: readonly DirectObservation[] = [
  // Public HTTPS for the Next.js interface is expected and passes every network rule.
  sg("sg-jusoor-web-alb", { protocol: "tcp", fromPort: 443, toPort: 443, cidr: "0.0.0.0/0" }),
  // The NestJS API (PORT 4000) only accepts traffic from inside the VPC.
  sg("sg-jusoor-api", { protocol: "tcp", fromPort: 4000, toPort: 4000, cidr: "10.20.0.0/16" }),
  // Mirrors docker-compose `ports: "5432:5432"`: PostgreSQL published to every address.
  sg("sg-jusoor-postgres", { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "0.0.0.0/0" }),
  // An operator bastion opened with two /1 halves: still the entire IPv4 space.
  sg("sg-jusoor-bastion", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "0.0.0.0/1" }, "lower-half"),
  sg("sg-jusoor-bastion", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "128.0.0.0/1" }, "upper-half"),
  // Frozen proposal revisions and review files: private and encrypted.
  s3("jusoor-proposal-revisions", "GetPublicAccessBlock", { publicAccessBlockEnabled: true }),
  s3("jusoor-proposal-revisions", "GetBucketPolicyStatus", { isPublic: false }),
  s3("jusoor-proposal-revisions", "GetEncryptionConfiguration", { defaultEncryptionEnabled: true }),
  // Static brand assets bucket left public by a quick-start policy.
  s3("jusoor-public-site", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }),
  s3("jusoor-public-site", "GetBucketPolicyStatus", { isPublic: true }),
  // The audit-log archive is owned by another team; the reviewer role was denied.
  s3("jusoor-audit-archive", "GetEncryptionConfiguration", {}, { retrievalState: "ACCESS_DENIED", completeness: "INSUFFICIENT",
    expectedFields: ["defaultEncryptionEnabled"], limitations: ["Encryption API explicitly denied to the review role; encryption configuration is unverified."] }),
  rds("jusoor-postgres-prod", { publiclyAccessible: true, storageEncrypted: true }),
  rds("jusoor-postgres-staging", { publiclyAccessible: false, storageEncrypted: false }),
];

// Fresh observations two days later, after the platform team's changes.
export function jusoorRecheckObservations(): DirectObservation[] {
  return jusoorBaselineObservations.map((item): DirectObservation => {
    const base = { ...item, observedAt: jusoorRecheckTime };
    if (item.resource.id === "sg-jusoor-postgres") return { ...base, fields: { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "10.20.0.0/16" } };
    if (item.resource.id === "jusoor-postgres-prod") return { ...base, fields: { publiclyAccessible: false, storageEncrypted: true } };
    if (item.resource.id === "jusoor-public-site" && item.api === "GetBucketPolicyStatus") return { ...base, fields: {}, completeness: "PARTIAL", retrievalState: "UNAVAILABLE" };
    return base;
  });
}

export function jusoorSource(observations: readonly DirectObservation[] = jusoorBaselineObservations, collectedAt = jusoorBaselineTime): SourceEnvelope {
  return { sourceId: "jusoor-direct", sourceType: "SYNTHETIC_AWS_OBSERVATION", sourceName: "JUSOOR synthetic AWS observations",
    sourceVersion: "1.0.0", importerVersion: "1.0.0", assessmentId: jusoorAssessment.assessmentId, collectedAt,
    classification: "DEMO DATA", environment: "SYNTHETIC ENVIRONMENT", customerData: false, observations };
}
