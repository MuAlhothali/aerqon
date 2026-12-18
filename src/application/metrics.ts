import type { EvaluationState, RemediationState, Severity } from "../domain/types";
import { severityLevels } from "../domain/types";
import { isTimestamp } from "../schemas/evidence-schema";
import type { PrototypeProjection } from "./prototype-workflow";

// Assurance metrics are computed from evaluations and the verified workflow,
// never typed in by hand. They describe this assessment's evidence only: they
// are not a posture score, a benchmark, or a claim about any real customer.
//
// The Python engine (engine/src/aerqon_engine/metrics.py) implements the same
// contract. Both are pinned to contracts/parity/cases.json, so the two
// implementations cannot drift apart silently. Rounding uses integer
// arithmetic only, so both languages produce identical decimals.

export interface Ratio { readonly numerator: number; readonly denominator: number; readonly percent: number | null; }
export interface MetricsFinding {
  readonly severity: Severity;
  readonly remediationState: RemediationState;
  readonly detectedAt: string;
  readonly resolvedAt?: string;
  readonly evidenceFreshness: "FRESH" | "HISTORICAL" | "MISSING";
  readonly origin: "BASELINE" | "RECHECK";
}
export interface MetricsInput {
  readonly evaluations: readonly { readonly evaluationState: EvaluationState }[];
  readonly findings: readonly MetricsFinding[];
}
export interface AssuranceMetrics {
  /** Resource/control evaluations whose rule applied (NOT_APPLICABLE excluded). */
  readonly applicableEvaluations: number;
  /** PASS or FAIL among in-scope applicable evaluations. */
  readonly conclusiveCoverage: Ratio;
  /** UNKNOWN, PARTIAL_EVIDENCE or ACCESS_DENIED evaluations. */
  readonly evidenceGaps: number;
  readonly findings: number;
  readonly findingsBySeverity: Readonly<Record<Severity, number>>;
  /** Findings whose resolution was verified by fresh PASS evidence. */
  readonly verifiedResolution: Ratio;
  /** Unresolved findings with HIGH or CRITICAL severity. */
  readonly openHighSeverity: number;
  /** Mean hours from detection to verified resolution, one decimal; null if none. */
  readonly meanHoursToVerifiedResolution: number | null;
  /** Baseline findings whose recheck evidence was fresh. */
  readonly freshRecheckEvidence: Ratio;
}

const HOUR = 3_600_000;

export function ratio(numerator: number, denominator: number): Ratio {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || numerator < 0 || denominator < 0 || numerator > denominator) {
    throw new Error("Ratio requires 0 <= numerator <= denominator.");
  }
  // Round half up to one decimal: floor((n * 2000 + d) / (2 * d)) / 10.
  return Object.freeze({ numerator, denominator, percent: denominator === 0 ? null : Math.floor((numerator * 2000 + denominator) / (2 * denominator)) / 10 });
}

function milliseconds(timestamp: string): number {
  // isTimestamp also rejects dates Date.parse silently rolls over (2026-02-30),
  // matching the Python engine's validation.
  if (!isTimestamp(timestamp)) throw new Error("Invalid metrics timestamp.");
  return Date.parse(timestamp);
}

export function computeMetrics(input: MetricsInput): AssuranceMetrics {
  const states = input.evaluations.map((item) => item.evaluationState);
  const applicable = states.filter((state) => state !== "NOT_APPLICABLE");
  const inScope = applicable.filter((state) => state !== "NOT_EVALUATED");
  const conclusive = inScope.filter((state) => state === "PASS" || state === "FAIL").length;
  const gaps = states.filter((state) => state === "UNKNOWN" || state === "PARTIAL_EVIDENCE" || state === "ACCESS_DENIED").length;
  const bySeverity = Object.fromEntries(severityLevels.map((level) => [level, 0])) as Record<Severity, number>;
  for (const finding of input.findings) {
    if (!Object.hasOwn(bySeverity, finding.severity)) throw new Error("Unknown severity.");
    bySeverity[finding.severity]++;
  }
  const resolved = input.findings.filter((finding) => finding.remediationState === "RESOLVED");
  const durations = resolved.map((finding) => {
    if (!finding.resolvedAt) throw new Error("A resolved finding requires its verification time.");
    const span = milliseconds(finding.resolvedAt) - milliseconds(finding.detectedAt);
    if (span < 0) throw new Error("Resolution cannot precede detection.");
    return span;
  });
  const total = durations.reduce((sum, value) => sum + value, 0);
  const baseline = input.findings.filter((finding) => finding.origin === "BASELINE");
  return Object.freeze({
    applicableEvaluations: applicable.length,
    conclusiveCoverage: ratio(conclusive, inScope.length),
    evidenceGaps: gaps,
    findings: input.findings.length,
    findingsBySeverity: Object.freeze(bySeverity),
    verifiedResolution: ratio(resolved.length, input.findings.length),
    openHighSeverity: input.findings.filter((finding) => finding.remediationState !== "RESOLVED"
      && (finding.severity === "HIGH" || finding.severity === "CRITICAL")).length,
    // Round half up to one decimal: floor((sum * 20 + count * HOUR) / (count * 2 * HOUR)) / 10.
    meanHoursToVerifiedResolution: durations.length
      ? Math.floor((total * 20 + durations.length * HOUR) / (durations.length * 2 * HOUR)) / 10 : null,
    freshRecheckEvidence: ratio(baseline.filter((finding) => finding.evidenceFreshness === "FRESH").length, baseline.length),
  });
}

export function metricsInput(model: PrototypeProjection): MetricsInput {
  return {
    evaluations: model.current.evaluations.map(({ evaluationState }) => ({ evaluationState })),
    findings: model.details.map((detail) => ({
      severity: detail.finding.severity,
      remediationState: detail.finding.remediationState,
      detectedAt: detail.timeline[0].eventAt,
      ...(detail.finding.resolvedAt ? { resolvedAt: detail.finding.resolvedAt } : {}),
      evidenceFreshness: detail.evidenceFreshness,
      origin: detail.origin,
    })),
  };
}

export function workflowMetrics(model: PrototypeProjection): AssuranceMetrics {
  return computeMetrics(metricsInput(model));
}
