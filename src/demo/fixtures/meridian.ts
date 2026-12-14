import type { DirectObservation } from "../../infrastructure/synthetic/direct-aws-adapter";
import type { SourceEnvelope } from "../../application/source-contract";
import type { Assessment } from "../../domain/types";

// Meridian is a SYNTHETIC three-tier web platform (Next.js web, NestJS API,
// PostgreSQL 16, file storage) modelled as an AWS deployment. No AWS account
// exists, no data is real, and every observation below is a hand-written fixture.
export const meridianBaselineTime = "2026-12-01T00:00:00.000Z";
export const meridianBaselineGeneratedAt = "2026-12-01T01:00:00.000Z";
export const meridianRecheckTime = "2026-12-03T00:00:00.000Z";
export const meridianRecheckGeneratedAt = "2026-12-03T01:00:00.000Z";

export const meridianAssessment: Assessment = {
  assessmentId: "assessment-meridian-launch-review", classification: "SYNTHETIC", environmentName: "SYNTHETIC ENVIRONMENT",
  trigger: "Pre-launch platform security review", accountPlaceholder: "111111111111", regions: ["me-central-1"],
  scope: "Synthetic AWS deployment of the Meridian platform: EC2 security groups, S3 buckets and RDS PostgreSQL; seven configuration controls.",
  assessmentDate: meridianBaselineTime, reviewer: "AERQON demo", status: "COMPLETE", evidenceSourceIds: ["meridian-direct"],
};

const limitations = ["DEMO DATA", "SYNTHETIC ENVIRONMENT", "NOT CUSTOMER DATA"] as const;
function observation(service: string, type: string, id: string, api: string, fields: DirectObservation["fields"], key = "",
  extra: Partial<DirectObservation> = {}): DirectObservation {
  return { observationId: JSON.stringify([id, api, key]), resource: { service, type, id, name: id, accountPlaceholder: "111111111111", region: "me-central-1" },
    api, observedAt: meridianBaselineTime, fields, expectedFields: Object.keys(fields), completeness: "COMPLETE", retrievalState: "RETRIEVED",
    limitations, ...extra };
}
const sg = (id: string, fields: DirectObservation["fields"], key = "") => observation("EC2", "AWS::EC2::SecurityGroup", id, "DescribeSecurityGroups", fields, key);
const s3 = (id: string, api: string, fields: DirectObservation["fields"], extra: Partial<DirectObservation> = {}) => observation("S3", "AWS::S3::Bucket", id, api, fields, "", extra);
const rds = (id: string, fields: DirectObservation["fields"]) => observation("RDS", "AWS::RDS::DBInstance", id, "DescribeDBInstances", fields);

export const meridianBaselineObservations: readonly DirectObservation[] = [
  // Public HTTPS for the Next.js interface is expected and passes every network rule.
  sg("sg-meridian-web-alb", { protocol: "tcp", fromPort: 443, toPort: 443, cidr: "0.0.0.0/0" }),
  // The NestJS API (PORT 4000) only accepts traffic from inside the VPC.
  sg("sg-meridian-api", { protocol: "tcp", fromPort: 4000, toPort: 4000, cidr: "10.20.0.0/16" }),
  // PostgreSQL published to every address, as a Compose `ports: "5432:5432"` line would do.
  sg("sg-meridian-postgres", { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "0.0.0.0/0" }),
  // An operator bastion opened with two /1 halves: still the entire IPv4 space.
  sg("sg-meridian-bastion", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "0.0.0.0/1" }, "lower-half"),
  sg("sg-meridian-bastion", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "128.0.0.0/1" }, "upper-half"),
  // Uploaded documents and revision files: private and encrypted.
  s3("meridian-document-store", "GetPublicAccessBlock", { publicAccessBlockEnabled: true }),
  s3("meridian-document-store", "GetBucketPolicyStatus", { isPublic: false }),
  s3("meridian-document-store", "GetEncryptionConfiguration", { defaultEncryptionEnabled: true }),
  // Static brand assets bucket left public by a quick-start policy.
  s3("meridian-public-site", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }),
  s3("meridian-public-site", "GetBucketPolicyStatus", { isPublic: true }),
  // The audit-log archive is owned by another team; the reviewer role was denied.
  s3("meridian-audit-archive", "GetEncryptionConfiguration", {}, { retrievalState: "ACCESS_DENIED", completeness: "INSUFFICIENT",
    expectedFields: ["defaultEncryptionEnabled"], limitations: ["Encryption API explicitly denied to the review role; encryption configuration is unverified."] }),
  rds("meridian-postgres-prod", { publiclyAccessible: true, storageEncrypted: true }),
  rds("meridian-postgres-staging", { publiclyAccessible: false, storageEncrypted: false }),
];

// Fresh observations two days later, after the platform team's changes.
export function meridianRecheckObservations(): DirectObservation[] {
  return meridianBaselineObservations.map((item): DirectObservation => {
    const base = { ...item, observedAt: meridianRecheckTime };
    if (item.resource.id === "sg-meridian-postgres") return { ...base, fields: { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "10.20.0.0/16" } };
    if (item.resource.id === "meridian-postgres-prod") return { ...base, fields: { publiclyAccessible: false, storageEncrypted: true } };
    if (item.resource.id === "meridian-public-site" && item.api === "GetBucketPolicyStatus") return { ...base, fields: {}, completeness: "PARTIAL", retrievalState: "UNAVAILABLE" };
    return base;
  });
}

export function meridianSource(observations: readonly DirectObservation[] = meridianBaselineObservations, collectedAt = meridianBaselineTime): SourceEnvelope {
  return { sourceId: "meridian-direct", sourceType: "SYNTHETIC_AWS_OBSERVATION", sourceName: "Meridian synthetic AWS observations",
    sourceVersion: "1.0.0", importerVersion: "1.0.0", assessmentId: meridianAssessment.assessmentId, collectedAt,
    classification: "DEMO DATA", environment: "SYNTHETIC ENVIRONMENT", customerData: false, observations };
}
