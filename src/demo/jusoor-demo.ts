import { runEvidencePipeline } from "../application/evidence-pipeline";
import { projectWorkflow } from "../application/prototype-workflow";
import { rulePacks } from "../domain/rules";
import type { RemediationAction } from "../domain/types";
import { syntheticAdapters } from "./evidence-prototype";
import { jusoorAssessment, jusoorBaselineGeneratedAt, jusoorRecheckGeneratedAt, jusoorRecheckObservations, jusoorRecheckTime, jusoorSource } from "./fixtures/jusoor";

// Second synthetic workspace: the JUSOOR graduation-project platform modelled
// as an AWS deployment and assessed under the seven-control pack.
export function buildJusoorDemo() {
  const ruleIds = rulePacks["aerqon-core-1.5"];
  const baseline = runEvidencePipeline(jusoorAssessment, [jusoorSource()], { generatedAt: jusoorBaselineGeneratedAt, ruleIds }, syntheticAdapters);
  const current = runEvidencePipeline({ ...jusoorAssessment, status: "RECHECK" }, [jusoorSource(jusoorRecheckObservations(), jusoorRecheckTime)],
    { generatedAt: jusoorRecheckGeneratedAt, ruleIds }, syntheticAdapters);
  if (!baseline.success || !current.success) throw new Error("Synthetic JUSOOR fixtures did not validate.");
  const actions: RemediationAction[] = baseline.projection.findings.map((finding) => ({
    actionId: finding.findingId + ":action", findingId: finding.findingId,
    owner: finding.service === "RDS" ? "JUSOOR Data Team" : finding.service === "S3" ? "JUSOOR Web Team" : "JUSOOR Platform Team",
    status: finding.ruleId === "S3-001" || finding.ruleId === "RDS-002" ? "IN_PROGRESS" : "OPEN", actionDescription: finding.recommendation,
    verificationCondition: finding.verificationSteps.join(" "), notes: "Synthetic workflow assignment for the JUSOOR pre-launch review.",
  }));
  return projectWorkflow(baseline.projection, current.projection, actions);
}
