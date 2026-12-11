import { compareText } from "../domain/evaluate";
import { controlReferences, frameworkDefinitions, frameworkIds, ruleFrameworkMap, type FrameworkId } from "../domain/frameworks";
import type { EvaluationState } from "../domain/types";

// Per-reference view of what the automated checks observed. The statuses are
// deliberately not "compliant" / "non-compliant":
// - FAILURE_OBSERVED: at least one mapped evaluation is FAIL.
// - EVIDENCE_GAP: no FAIL, but at least one mapped evaluation is inconclusive
//   (UNKNOWN, ACCESS_DENIED, PARTIAL_EVIDENCE or NOT_EVALUATED).
// - NO_FAILURE_OBSERVED: every mapped, applicable evaluation is PASS. This is
//   partial technical evidence only; it does not mean the control is met.
// - NOT_ASSESSED: no applicable evaluation maps to the reference.
// NOT_APPLICABLE evaluations are excluded, as everywhere else in AERQON.

export const referenceStatuses = ["FAILURE_OBSERVED", "EVIDENCE_GAP", "NO_FAILURE_OBSERVED", "NOT_ASSESSED"] as const;
export type ReferenceStatus = (typeof referenceStatuses)[number];

export interface CoverageEvaluation { readonly ruleId: string; readonly evaluationState: EvaluationState; }

export interface ReferenceCoverage {
  readonly referenceId: string;
  readonly frameworkId: FrameworkId;
  readonly controlId: string;
  readonly ruleIds: readonly string[];
  readonly pass: number;
  readonly fail: number;
  readonly inconclusive: number;
  readonly status: ReferenceStatus;
}

export interface FrameworkCoverage {
  readonly frameworkId: FrameworkId;
  readonly publishedMainControls: number | null;
  readonly referencesMapped: number;
  readonly statusCounts: Readonly<Record<ReferenceStatus, number>>;
  readonly references: readonly ReferenceCoverage[];
}

export function frameworkCoverage(evaluations: readonly CoverageEvaluation[]): readonly FrameworkCoverage[] {
  const rulesByReference = new Map<string, string[]>();
  for (const [ruleId, referenceIds] of Object.entries(ruleFrameworkMap)) {
    for (const referenceId of referenceIds) rulesByReference.set(referenceId, [...(rulesByReference.get(referenceId) ?? []), ruleId]);
  }
  const applicable = evaluations.filter((item) => item.evaluationState !== "NOT_APPLICABLE");
  const references = Object.values(controlReferences).map((reference): ReferenceCoverage => {
    const ruleIds = [...(rulesByReference.get(reference.referenceId) ?? [])].sort(compareText);
    const mapped = applicable.filter((item) => ruleIds.includes(item.ruleId));
    const pass = mapped.filter((item) => item.evaluationState === "PASS").length;
    const fail = mapped.filter((item) => item.evaluationState === "FAIL").length;
    const inconclusive = mapped.length - pass - fail;
    const status: ReferenceStatus = !mapped.length ? "NOT_ASSESSED" : fail ? "FAILURE_OBSERVED" : inconclusive ? "EVIDENCE_GAP" : "NO_FAILURE_OBSERVED";
    return Object.freeze({ referenceId: reference.referenceId, frameworkId: reference.frameworkId, controlId: reference.controlId,
      ruleIds: Object.freeze(ruleIds), pass, fail, inconclusive, status });
  });
  return Object.freeze(frameworkIds.map((frameworkId) => {
    const items = references.filter((item) => item.frameworkId === frameworkId).sort((a, b) => compareText(a.controlId, b.controlId));
    const statusCounts = Object.fromEntries(referenceStatuses.map((status) => [status, items.filter((item) => item.status === status).length])) as Record<ReferenceStatus, number>;
    return Object.freeze({ frameworkId, publishedMainControls: frameworkDefinitions[frameworkId].publishedMainControls,
      referencesMapped: items.length, statusCounts: Object.freeze(statusCounts), references: Object.freeze(items) });
  }));
}
