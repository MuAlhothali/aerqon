import { describe, expect, it } from "vitest";
import { buildProductDemo } from "../demo/product-demo";
import { computeMetrics, ratio, workflowMetrics } from "./metrics";

describe("assurance metrics", () => {
  it("derives the Northstar figures from evaluations and the verified workflow", () => {
    const metrics = workflowMetrics(buildProductDemo());
    expect(metrics.findings).toBe(6);
    expect(metrics.verifiedResolution).toEqual({ numerator: 1, denominator: 6, percent: 16.7 });
    expect(metrics.openHighSeverity).toBe(5);
    expect(metrics.meanHoursToVerifiedResolution).toBe(24);
    expect(metrics.conclusiveCoverage).toEqual({ numerator: 13, denominator: 15, percent: 86.7 });
    expect(metrics.evidenceGaps).toBe(2);
  });
  it("rounds half up with integer arithmetic and keeps empty ratios null", () => {
    expect(ratio(1, 8).percent).toBe(12.5);
    expect(ratio(1, 3).percent).toBe(33.3);
    expect(ratio(2, 3).percent).toBe(66.7);
    expect(ratio(0, 0).percent).toBeNull();
    expect(() => ratio(2, 1)).toThrow();
  });
  it("refuses inconsistent workflow input", () => {
    const finding = { severity: "HIGH" as const, remediationState: "RESOLVED" as const, detectedAt: "2026-01-02T00:00:00.000Z",
      evidenceFreshness: "FRESH" as const, origin: "BASELINE" as const };
    expect(() => computeMetrics({ evaluations: [], findings: [finding] })).toThrow(/verification time/);
    expect(() => computeMetrics({ evaluations: [], findings: [{ ...finding, resolvedAt: "2026-01-01T00:00:00.000Z" }] })).toThrow(/precede/);
  });
  it("refuses unknown severities and impossible dates like the Python engine", () => {
    const finding = { severity: "HIGH" as const, remediationState: "RESOLVED" as const, detectedAt: "2026-01-01T00:00:00.000Z",
      evidenceFreshness: "FRESH" as const, origin: "BASELINE" as const };
    const unknown = { ...finding, remediationState: "OPEN" as const, severity: "BANANA" as unknown as "HIGH" };
    expect(() => computeMetrics({ evaluations: [], findings: [unknown] })).toThrow(/Unknown severity/);
    // Date.parse rolls 2026-02-30 over to March 2; it is not a valid timestamp.
    expect(() => computeMetrics({ evaluations: [], findings: [{ ...finding, resolvedAt: "2026-02-30T00:00:00.000Z" }] })).toThrow(/timestamp/);
  });
});
