import { northstarAssessment } from "../northstar";
import { rulePacks } from "../../domain/rules";
import { directAwsSource, baselineGeneratedAt } from "./direct-aws";
import { securityHubSource } from "./security-hub";
import { prowlerSource } from "./prowler";

export function northstarBaseline() {
  const sources = [directAwsSource(), securityHubSource(), prowlerSource()];
  return { assessment: { ...northstarAssessment, evidenceSourceIds: sources.map((source) => source.sourceId) },
    sources, options: { generatedAt: baselineGeneratedAt, ruleIds: rulePacks["aerqon-core-1.4"] } };
}
