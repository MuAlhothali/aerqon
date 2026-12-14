import type { SupportedRuleId } from "../domain/rules";
import type { EvaluationState, RuleEvaluation } from "../domain/types";

// Informative alignment between AERQON rules and published control catalogues.
// An alignment explains which external control a rule's evidence speaks to.
// It is NOT a compliance assessment, certification or attestation: AERQON rules
// are narrower than every mapped control, and NCA references are the author's
// interpretation, not an NCA-endorsed mapping.
export type FrameworkId = "AWS_FSBP" | "CIS_AWS_5" | "NIST_800_53" | "NCA_ECC";
export type AlignmentStrength = "EQUIVALENT" | "PARTIAL" | "RELATED";
export interface ControlReference { framework: FrameworkId; controlId: string; title: string; strength: AlignmentStrength; note?: string; }
export interface FrameworkDefinition { id: FrameworkId; name: string; publisher: string; version: string; url: string; }

export const frameworks: readonly FrameworkDefinition[] = Object.freeze([
  { id: "AWS_FSBP", name: "AWS Foundational Security Best Practices", publisher: "AWS Security Hub CSPM", version: "current", url: "https://docs.aws.amazon.com/securityhub/latest/userguide/fsbp-standard.html" },
  { id: "CIS_AWS_5", name: "CIS AWS Foundations Benchmark", publisher: "Center for Internet Security", version: "5.0.0", url: "https://docs.aws.amazon.com/securityhub/latest/userguide/cis-aws-foundations-benchmark.html" },
  { id: "NIST_800_53", name: "NIST SP 800-53", publisher: "NIST", version: "Rev. 5", url: "https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final" },
  { id: "NCA_ECC", name: "Essential Cybersecurity Controls", publisher: "National Cybersecurity Authority (KSA)", version: "ECC-2:2024", url: "https://nca.gov.sa/en/regulatory-documents/controls-list/ecc/" },
].map((item) => Object.freeze(item as FrameworkDefinition)));

const ref = (framework: FrameworkId, controlId: string, title: string, strength: AlignmentStrength, note?: string): ControlReference =>
  Object.freeze(note ? { framework, controlId, title, strength, note } : { framework, controlId, title, strength });
const networkPorts = ref("NCA_ECC", "2-5-3", "Network security management: restriction of network services, protocols and ports", "RELATED", "Interpretive alignment; not NCA-endorsed.");
const boundary = ref("NIST_800_53", "SC-7", "Boundary protection", "RELATED");
const flow = ref("NIST_800_53", "AC-4", "Information flow enforcement", "RELATED");
const leastFunctionality = ref("NIST_800_53", "CM-7", "Least functionality", "RELATED");
const atRest = ref("NIST_800_53", "SC-28", "Protection of information at rest", "RELATED");
const cryptography = ref("NCA_ECC", "2-8-3", "Cryptography: encryption of data at rest per classification", "RELATED", "Interpretive alignment; not NCA-endorsed.");
const dataProtection = ref("NCA_ECC", "2-7", "Data and information protection", "RELATED", "Interpretive alignment; not NCA-endorsed.");

export const controlAlignment: Readonly<Record<SupportedRuleId, readonly ControlReference[]>> = Object.freeze({
  "SG-001": Object.freeze([
    ref("AWS_FSBP", "EC2.13", "Security groups should not allow ingress from 0.0.0.0/0 or ::/0 to port 22", "EQUIVALENT", "AERQON additionally treats split ranges that cover the address space as unrestricted."),
    ref("CIS_AWS_5", "5.3 / 5.4", "No security groups allow ingress from 0.0.0.0/0 or ::/0 to remote server administration ports", "PARTIAL", "AERQON inspects port 22 only; RDP 3389 is not evaluated."),
    boundary, flow, leastFunctionality, networkPorts,
  ]),
  "SG-002": Object.freeze([
    ref("AWS_FSBP", "EC2.18", "Security groups should only allow unrestricted incoming traffic for authorized ports", "PARTIAL", "AERQON flags all-protocol ingress only; it has no authorized-port list."),
    ref("AWS_FSBP", "EC2.19", "Security groups should not allow unrestricted access to ports with high risk", "RELATED", "Unrestricted all-protocol ingress necessarily includes every high-risk port."),
    boundary, leastFunctionality, networkPorts,
  ]),
  "SG-003": Object.freeze([
    ref("AWS_FSBP", "EC2.19", "Security groups should not allow unrestricted access to ports with high risk", "PARTIAL", "AERQON inspects the database subset 1433, 1434, 3306 and 5432 of the EC2.19 list."),
    boundary, flow, leastFunctionality, networkPorts,
  ]),
  "S3-001": Object.freeze([
    ref("AWS_FSBP", "S3.8", "S3 general purpose buckets should block public access", "PARTIAL", "AERQON combines Block Public Access with the bucket policy status."),
    ref("AWS_FSBP", "S3.2", "S3 general purpose buckets should block public read access", "RELATED"),
    ref("CIS_AWS_5", "2.1.4", "S3 buckets are configured with Block Public Access", "PARTIAL"),
    ref("NIST_800_53", "AC-3", "Access enforcement", "RELATED"), boundary, dataProtection,
  ]),
  "S3-002": Object.freeze([
    ref("AWS_FSBP", "S3.17", "S3 general purpose buckets should be encrypted at rest with AWS KMS keys", "RELATED", "S3.17 is stricter (requires SSE-KMS). Since January 2023 S3 applies SSE-S3 to new objects by default, so this rule mainly surfaces missing or denied evidence."),
    atRest, cryptography,
  ]),
  "RDS-001": Object.freeze([
    ref("AWS_FSBP", "RDS.2", "RDS DB instances should prohibit public access, as determined by the PubliclyAccessible configuration", "EQUIVALENT"),
    ref("CIS_AWS_5", "2.2.3", "RDS instances are not publicly accessible", "EQUIVALENT"),
    flow, boundary, dataProtection,
  ]),
  "RDS-002": Object.freeze([
    ref("AWS_FSBP", "RDS.3", "RDS DB instances should have encryption at-rest enabled", "EQUIVALENT"),
    ref("CIS_AWS_5", "2.2.1", "Encryption-at-rest is enabled for RDS instances", "EQUIVALENT"),
    atRest, ref("NIST_800_53", "SC-13", "Cryptographic protection", "RELATED"), cryptography,
  ]),
});

export interface AlignmentRow {
  ruleId: SupportedRuleId; ruleVersion: string; references: readonly ControlReference[];
  counts: Readonly<Record<"PASS" | "FAIL" | "UNCERTAIN" | "OUT_OF_SCOPE", number>>;
}
export interface FrameworkSummary { framework: FrameworkDefinition; mappedControls: number; withFailingEvidence: number; withPassingEvidenceOnly: number; withoutConclusiveEvidence: number; }

const bucket = (state: EvaluationState): keyof AlignmentRow["counts"] | undefined =>
  state === "PASS" ? "PASS" : state === "FAIL" ? "FAIL" : state === "NOT_APPLICABLE" ? undefined : state === "NOT_EVALUATED" ? "OUT_OF_SCOPE" : "UNCERTAIN";

// Projects one snapshot's evaluations onto the alignment. Only evaluated rules
// appear; NOT_APPLICABLE pairs are excluded and never counted as passing.
export function projectAlignment(evaluations: readonly RuleEvaluation[], ruleIds: readonly string[]): { rows: AlignmentRow[]; summaries: FrameworkSummary[] } {
  const rows = (Object.keys(controlAlignment) as SupportedRuleId[]).filter((id) => ruleIds.includes(id)).sort().map((ruleId): AlignmentRow => {
    const counts = { PASS: 0, FAIL: 0, UNCERTAIN: 0, OUT_OF_SCOPE: 0 };
    let ruleVersion = "";
    for (const evaluation of evaluations) {
      if (evaluation.ruleId !== ruleId) continue;
      ruleVersion = evaluation.ruleVersion;
      const key = bucket(evaluation.evaluationState);
      if (key) counts[key]++;
    }
    return { ruleId, ruleVersion, references: controlAlignment[ruleId], counts: Object.freeze(counts) };
  });
  const summaries = frameworks.map((framework): FrameworkSummary => {
    const controls = new Map<string, AlignmentRow[]>();
    for (const row of rows) for (const reference of row.references) if (reference.framework === framework.id)
      controls.set(reference.controlId, [...(controls.get(reference.controlId) ?? []), row]);
    let failing = 0, passing = 0, inconclusive = 0;
    for (const related of controls.values()) {
      if (related.some((row) => row.counts.FAIL)) failing++;
      else if (related.some((row) => row.counts.PASS) && related.every((row) => !row.counts.UNCERTAIN)) passing++;
      else inconclusive++;
    }
    return { framework, mappedControls: controls.size, withFailingEvidence: failing, withPassingEvidenceOnly: passing, withoutConclusiveEvidence: inconclusive };
  });
  return { rows, summaries };
}
