import { runEvidencePipeline } from "../application/evidence-pipeline";
import { projectWorkflow } from "../application/prototype-workflow";
import { rulePacks } from "../domain/rules";
import type { RemediationAction } from "../domain/types";
import { syntheticAdapters } from "./evidence-prototype";
import { meridianAssessment, meridianBaselineGeneratedAt, meridianRecheckGeneratedAt, meridianRecheckObservations, meridianRecheckTime, meridianSource } from "./fixtures/meridian";

// Second synthetic workspace: the Meridian graduation-project platform modelled
// as an AWS deployment and assessed under the seven-control pack.
export function buildMeridianDemo() {
  const ruleIds = rulePacks["aerqon-core-1.5"];
  const baseline = runEvidencePipeline(meridianAssessment, [meridianSource()], { generatedAt: meridianBaselineGeneratedAt, ruleIds }, syntheticAdapters);
  const current = runEvidencePipeline({ ...meridianAssessment, status: "RECHECK" }, [meridianSource(meridianRecheckObservations(), meridianRecheckTime)],
    { generatedAt: meridianRecheckGeneratedAt, ruleIds }, syntheticAdapters);
  if (!baseline.success || !current.success) throw new Error("Synthetic Meridian fixtures did not validate.");
  const actions: RemediationAction[] = baseline.projection.findings.map((finding) => ({
    actionId: finding.findingId + ":action", findingId: finding.findingId,
    owner: finding.service === "RDS" ? "Meridian Data Team" : finding.service === "S3" ? "Meridian Web Team" : "Meridian Platform Team",
    status: finding.ruleId === "S3-001" || finding.ruleId === "RDS-002" ? "IN_PROGRESS" : "OPEN", actionDescription: finding.recommendation,
    verificationCondition: finding.verificationSteps.join(" "), notes: "Synthetic workflow assignment for the Meridian pre-launch review.",
  }));
  return projectWorkflow(baseline.projection, current.projection, actions);
}
