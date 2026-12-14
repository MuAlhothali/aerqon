import { describe, expect, it } from "vitest";
import { buildMeridianDemo } from "./meridian-demo";
import { workflowMetrics } from "../application/metrics";

describe("Meridian synthetic workspace", () => {
  const model = buildMeridianDemo();
  const outcome = (ruleId: string, resourceId: string) => model.details.find((item) => item.finding.ruleId === ruleId && item.finding.resourceId === resourceId);

  it("is labelled synthetic and assessed under the seven-control pack", () => {
    expect(model.baseline.classification).toBe("DEMO DATA");
    expect(model.baseline.customerData).toBe(false);
    expect(model.baseline.ruleManifest.map((rule) => rule.ruleId)).toContain("SG-003");
    expect(model.baseline.ruleManifest).toHaveLength(7);
  });
  it("flags the PostgreSQL port published like docker-compose and verifies the fix only with fresh PASS evidence", () => {
    expect(outcome("SG-003", "sg-meridian-postgres")?.verification).toBe("VERIFIED_RESOLVED");
    expect(outcome("RDS-001", "meridian-postgres-prod")?.finding.remediationState).toBe("RESOLVED");
  });
  it("keeps split-range SSH open and partial S3 evidence unresolved", () => {
    expect(outcome("SG-001", "sg-meridian-bastion")?.verification).toBe("STILL_OPEN");
    expect(outcome("S3-001", "meridian-public-site")?.verification).toBe("UNABLE_TO_VERIFY");
    expect(outcome("S3-001", "meridian-public-site")?.finding.remediationState).toBe("IN_PROGRESS");
  });
  it("keeps denied evidence out of the findings", () => {
    expect(model.details.some((item) => item.finding.resourceId === "meridian-audit-archive")).toBe(false);
    expect(model.baseline.coverage.counts.ACCESS_DENIED).toBe(1);
  });
  it("computes its metrics from evaluations and the verified workflow", () => {
    const metrics = workflowMetrics(model);
    expect(metrics.findings).toBe(5);
    expect(metrics.verifiedResolution).toEqual({ numerator: 2, denominator: 5, percent: 40 });
    expect(metrics.openHighSeverity).toBe(3);
    expect(metrics.meanHoursToVerifiedResolution).toBe(48);
  });
});
