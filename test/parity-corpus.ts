import { ruleEvidence } from "./evidence-fixtures";
import { buildProductDemo } from "../src/demo/product-demo";
import { buildMeridianDemo } from "../src/demo/meridian-demo";
import { evaluateRule } from "../src/domain/evaluate";
import { ruleDefinitions, type SupportedRuleId } from "../src/domain/rules";
import type { EvidenceObject } from "../src/domain/types";
import { computeMetrics, metricsInput, type MetricsInput } from "../src/application/metrics";

// The cross-language contract. Every case is built from TypeScript code and
// evaluated by the TypeScript domain; the Python engine must reproduce each
// expected result exactly, including evaluation IDs.
export interface EvaluationCase {
  name: string; ruleId: SupportedRuleId;
  context: { assessmentId: string; evaluatedAt: string; inScope?: boolean };
  evidence: unknown[]; expected: unknown;
}
export interface MetricsCase { name: string; input: MetricsInput; expected: unknown; }

const ruleIds = Object.keys(ruleDefinitions).sort() as SupportedRuleId[];
const context = { assessmentId: "assessment-northstar-baseline", evaluatedAt: "2026-09-09T01:00:00.000Z", inScope: true };
const json = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

function groupByResource(evidence: readonly EvidenceObject[]): EvidenceObject[][] {
  const groups = new Map<string, EvidenceObject[]>();
  for (const item of evidence) {
    const key = JSON.stringify([item.accountPlaceholder, item.region, item.service, item.resourceType, item.resourceId]);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, items]) => items);
}

function sg(id: string, fields: Record<string, unknown>, extra: Partial<EvidenceObject> = {}) {
  return ruleEvidence("SG-001", { evidenceId: id, observedFields: fields, ...extra });
}

// The upper IPv4 half split into 31 prefixes that leave out only 128.0.0.0.
function upperHalfMissingOneAddress(): string[] {
  const prefixes: string[] = [];
  for (let size = 0; size < 31; size++) {
    const start = 0x80000000 + 2 ** size;
    prefixes.push([start >>> 24, (start >>> 16) & 255, (start >>> 8) & 255, start & 255].join(".") + "/" + (32 - size));
  }
  return prefixes;
}
const ssh = (cidrs: string[]) => cidrs.map((cidr, index) => sg("r" + String(index).padStart(2, "0"), { protocol: "tcp", fromPort: 22, toPort: 22, cidr }));

// Edge cases for both security-group rules. Each list is one evidence set.
const securityGroupCases: [string, unknown[]][] = [
  ["world-ssh-ipv4", [sg("a", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "0.0.0.0/0" })]],
  ["world-ssh-ipv6", [sg("a", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "::/0" })]],
  ["restricted-ssh", [sg("a", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "10.0.0.0/8" })]],
  ["legacy-single-port", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" })]],
  ["port-range-includes-22", [sg("a", { protocol: "6", fromPort: 0, toPort: 1024, cidr: "0.0.0.0/0" })]],
  ["port-range-excludes-22", [sg("a", { protocol: "TCP", fromPort: 23, toPort: 1024, cidr: "0.0.0.0/0" })]],
  ["all-protocols-world", [sg("a", { protocol: "-1", cidr: "0.0.0.0/0" })]],
  ["all-protocols-numeric", [sg("a", { protocol: -1, cidr: "::/0" })]],
  ["all-protocols-restricted", [sg("a", { protocol: "-1", cidr: "192.168.0.0/16" })]],
  ["udp-world", [sg("a", { protocol: "udp", fromPort: 22, toPort: 22, cidr: "0.0.0.0/0" })]],
  ["split-ipv4-halves", [sg("a", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "0.0.0.0/1" }), sg("b", { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "128.0.0.0/1" })]],
  ["split-ipv4-with-gap", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/1" }), sg("b", { protocol: "tcp", fromPort: 22, cidr: "128.0.0.0/2" }), sg("c", { protocol: "tcp", fromPort: 22, cidr: "224.0.0.0/3" })]],
  ["split-ipv4-one-address-gap", ssh(["0.0.0.0/1", ...upperHalfMissingOneAddress()])],
  ["split-ipv4-exact-cover-many", ssh(["0.0.0.0/1", "128.0.0.0/32", ...upperHalfMissingOneAddress()])],
  ["split-ipv4-overlapping", ssh(["0.0.0.0/1", "64.0.0.0/2", "100.0.0.0/8", "128.0.0.0/1"])],
  ["split-ipv6-halves", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "::/1" }), sg("b", { protocol: "tcp", fromPort: 22, cidr: "8000::/1" })]],
  ["split-mixed-ssh-and-all", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/1" }), sg("b", { protocol: "-1", cidr: "128.0.0.0/1" })]],
  ["split-ssh-and-https", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/1" }), sg("b", { protocol: "tcp", fromPort: 443, cidr: "128.0.0.0/1" })]],
  ["host-bits-masked", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "255.255.255.255/0" })]],
  ["ipv6-compressed", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "2001:db8::1/64" })]],
  ["invalid-cidr", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0" })]],
  ["invalid-octet", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "256.0.0.0/8" })]],
  ["invalid-ipv6", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "1:2:3:4:5:6:7:8:9/64" })]],
  ["invalid-protocol", [sg("a", { protocol: "ssh", fromPort: 22, cidr: "0.0.0.0/0" })]],
  ["invalid-port-order", [sg("a", { protocol: "tcp", fromPort: 30, toPort: 20, cidr: "0.0.0.0/0" })]],
  ["missing-cidr", [sg("a", { protocol: "tcp", fromPort: 22 })]],
  ["missing-port", [sg("a", { protocol: "tcp", cidr: "0.0.0.0/0" })]],
  ["partial", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }, { completeness: "PARTIAL" })]],
  ["access-denied", [sg("a", {}, { retrievalState: "ACCESS_DENIED", completeness: "INSUFFICIENT" })]],
  ["unavailable", [sg("a", {}, { retrievalState: "UNAVAILABLE" })]],
  ["empty", []],
  ["irrelevant-api", [sg("a", {}, { sourceApi: "DescribeInstances" })]],
  ["duplicate-identical", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }), sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" })]],
  ["duplicate-conflicting", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }), sg("a", { protocol: "tcp", fromPort: 22, cidr: "10.0.0.0/8" })]],
  ["cross-assessment", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }, { assessmentId: "other" })]],
  ["mixed-resources", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }), sg("b", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }, { resourceId: "sg-other" })]],
  ["future-observation", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }, { observedAt: "2026-09-10T00:00:00.000Z" })]],
  ["malformed-extra-field", [{ ...sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }), unexpected: true }]],
  ["malformed-timestamp", [sg("a", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }, { observedAt: "2026-09-09" })]],
  ["malformed-boolean", [sg("a", { isPublic: "false" })]],
  ["db-postgres-world", [sg("a", { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "0.0.0.0/0" })]],
  ["db-mysql-ipv6-world", [sg("a", { protocol: "tcp", fromPort: 3306, toPort: 3306, cidr: "::/0" })]],
  ["db-mssql-range-world", [sg("a", { protocol: "6", fromPort: 1400, toPort: 1500, cidr: "0.0.0.0/0" })]],
  ["db-postgres-vpc-only", [sg("a", { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "10.20.0.0/16" })]],
  ["db-port-adjacent", [sg("a", { protocol: "tcp", fromPort: 5433, toPort: 5500, cidr: "0.0.0.0/0" })]],
  ["db-split-same-port", [sg("a", { protocol: "tcp", fromPort: 5432, cidr: "0.0.0.0/1" }), sg("b", { protocol: "tcp", fromPort: 5432, cidr: "128.0.0.0/1" })]],
  ["db-split-different-ports", [sg("a", { protocol: "tcp", fromPort: 5432, cidr: "0.0.0.0/1" }), sg("b", { protocol: "tcp", fromPort: 3306, cidr: "128.0.0.0/1" })]],
  ["db-split-range-and-all", [sg("a", { protocol: "tcp", fromPort: 3000, toPort: 6000, cidr: "0.0.0.0/1" }), sg("b", { protocol: "-1", cidr: "128.0.0.0/1" })]],
  ["db-udp-world", [sg("a", { protocol: "udp", fromPort: 5432, toPort: 5432, cidr: "0.0.0.0/0" })]],
  ["db-full-tcp-range", [sg("a", { protocol: "tcp", fromPort: 0, toPort: 65535, cidr: "::/0" })]],
  // Rule-set observations with no address-range sources (found on real AWS: default groups).
  ["no-address-ingress", [sg("a", { noAddressIngress: true })]],
  ["no-address-ingress-false", [sg("a", { noAddressIngress: false })]],
  ["no-address-ingress-with-cidr", [sg("a", { noAddressIngress: true, protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" })]],
  ["no-address-ingress-contradicted", [sg("a", { noAddressIngress: true }), sg("b", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" })]],
  ["no-address-ingress-wrong-type", [sg("a", { noAddressIngress: "true" })]],
  ["unicode-identifiers", [sg("مجموعة-١", { protocol: "tcp", fromPort: 22, cidr: "0.0.0.0/0" }, { resourceName: "مجموعة أمان   \"quoted\"" })]],
];

function s3(id: string, api: string, fields: Record<string, unknown>, extra: Partial<EvidenceObject> = {}) {
  return ruleEvidence("S3-001", { evidenceId: id, sourceApi: api, observedFields: fields, ...extra });
}
function rds(fields: Record<string, unknown>, extra: Partial<EvidenceObject> = {}) {
  return ruleEvidence("RDS-001", { evidenceId: "db", observedFields: fields, ...extra });
}
const dataCases: [string, unknown[]][] = [
  ["s3-public", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }), s3("pol", "GetBucketPolicyStatus", { isPublic: true })]],
  ["s3-private", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }), s3("pol", "GetBucketPolicyStatus", { isPublic: false })]],
  ["s3-inconsistent", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: true }), s3("pol", "GetBucketPolicyStatus", { isPublic: true })]],
  ["s3-missing-policy", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false })]],
  ["s3-acl-public-block-off", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }), s3("pol", "GetBucketPolicyStatus", { isPublic: false }), s3("acl", "GetBucketAcl", { aclPublic: true })]],
  ["s3-acl-public-block-on", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: true }), s3("pol", "GetBucketPolicyStatus", { isPublic: false }), s3("acl", "GetBucketAcl", { aclPublic: true })]],
  ["s3-acl-private-block-off", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }), s3("pol", "GetBucketPolicyStatus", { isPublic: false }), s3("acl", "GetBucketAcl", { aclPublic: false })]],
  ["s3-acl-wrong-type", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }), s3("pol", "GetBucketPolicyStatus", { isPublic: false }), s3("acl", "GetBucketAcl", { aclPublic: "yes" })]],
  ["s3-acl-conflicting", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }), s3("pol", "GetBucketPolicyStatus", { isPublic: false }), s3("acl1", "GetBucketAcl", { aclPublic: true }), s3("acl2", "GetBucketAcl", { aclPublic: false })]],
  ["s3-acl-denied-block-off", [s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false }), s3("pol", "GetBucketPolicyStatus", { isPublic: false }), s3("acl", "GetBucketAcl", {}, { retrievalState: "ACCESS_DENIED", completeness: "INSUFFICIENT" })]],
  ["s3-conflicting-scalars", [s3("pol1", "GetBucketPolicyStatus", { isPublic: true }), s3("pol2", "GetBucketPolicyStatus", { isPublic: false }), s3("pab", "GetPublicAccessBlock", { publicAccessBlockEnabled: false })]],
  ["s3-encryption-on", [s3("enc", "GetEncryptionConfiguration", { defaultEncryptionEnabled: true })]],
  ["s3-encryption-off", [s3("enc", "GetEncryptionConfiguration", { defaultEncryptionEnabled: false })]],
  ["s3-encryption-missing-field", [s3("enc", "GetEncryptionConfiguration", {})]],
  ["rds-public-encrypted", [rds({ publiclyAccessible: true, storageEncrypted: true })]],
  ["rds-private-unencrypted", [rds({ publiclyAccessible: false, storageEncrypted: false })]],
  ["rds-wrong-type", [rds({ publiclyAccessible: 1, storageEncrypted: "yes" })]],
  ["rds-denied", [rds({}, { retrievalState: "ACCESS_DENIED", completeness: "INSUFFICIENT" })]],
];

export function buildParityCases(): { rules: unknown; evaluations: EvaluationCase[]; metrics: MetricsCase[] } {
  const evaluations: EvaluationCase[] = [];
  const add = (name: string, ruleId: SupportedRuleId, evidence: unknown[], caseContext: EvaluationCase["context"] = context) =>
    evaluations.push({ name: name + " / " + ruleId, ruleId, context: caseContext, evidence: json(evidence), expected: json(evaluateRule(ruleId, evidence, caseContext)) });
  for (const [name, evidence] of [...securityGroupCases, ...dataCases]) for (const ruleId of ruleIds) add(name, ruleId, evidence);
  add("out-of-scope", "SG-001", securityGroupCases[0][1], { ...context, inScope: false });
  add("scope-omitted", "SG-001", securityGroupCases[0][1], { assessmentId: context.assessmentId, evaluatedAt: context.evaluatedAt });

  const model = buildProductDemo();
  for (const [label, projection] of [["northstar-baseline", model.baseline], ["northstar-recheck", model.current]] as const) {
    for (const group of groupByResource(projection.evidence)) for (const ruleId of ruleIds) {
      add(label + " " + group[0].resourceId, ruleId, group, { assessmentId: projection.assessment.assessmentId, evaluatedAt: projection.generatedAt, inScope: true });
    }
  }

  const meridianModel = buildMeridianDemo();
  for (const [label, projection] of [["meridian-baseline", meridianModel.baseline], ["meridian-recheck", meridianModel.current]] as const) {
    for (const group of groupByResource(projection.evidence)) for (const ruleId of ruleIds) {
      add(label + " " + group[0].resourceId, ruleId, group, { assessmentId: projection.assessment.assessmentId, evaluatedAt: projection.generatedAt, inScope: true });
    }
  }

  const northstar = json(metricsInput(model));
  const meridian = json(metricsInput(meridianModel));
  const metrics: MetricsCase[] = [
    { name: "northstar-workflow", input: northstar, expected: json(computeMetrics(northstar)) },
    { name: "meridian-workflow", input: meridian, expected: json(computeMetrics(meridian)) },
    { name: "empty", input: { evaluations: [], findings: [] }, expected: json(computeMetrics({ evaluations: [], findings: [] })) },
  ];
  const rounding: MetricsInput = { evaluations: [{ evaluationState: "PASS" }, { evaluationState: "FAIL" }, { evaluationState: "UNKNOWN" }],
    findings: [
      { severity: "HIGH", remediationState: "RESOLVED", detectedAt: "2026-01-01T00:00:00.000Z", resolvedAt: "2026-01-01T01:20:00.000Z", evidenceFreshness: "FRESH", origin: "BASELINE" },
      { severity: "CRITICAL", remediationState: "RESOLVED", detectedAt: "2026-01-01T00:00:00.000Z", resolvedAt: "2026-01-02T00:05:00.000Z", evidenceFreshness: "FRESH", origin: "BASELINE" },
      { severity: "LOW", remediationState: "OPEN", detectedAt: "2026-01-01T00:00:00.000Z", evidenceFreshness: "HISTORICAL", origin: "BASELINE" },
      { severity: "CRITICAL", remediationState: "REOPENED", detectedAt: "2026-01-01T00:00:00.000Z", evidenceFreshness: "MISSING", origin: "RECHECK" },
    ] };
  metrics.push({ name: "rounding-and-severity", input: rounding, expected: json(computeMetrics(rounding)) });
  return { rules: json(ruleDefinitions), evaluations, metrics };
}
