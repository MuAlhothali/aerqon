import { describe, expect, it } from "vitest";
import { frameworkCoverage, type CoverageEvaluation } from "./framework-coverage";
import { controlReferences, frameworkDefinitions, frameworkIds, mainControlOf, referencesForRule, ruleFrameworkMap } from "../domain/frameworks";
import { ruleDefinitions } from "../domain/rules";
import { buildProductDemo } from "../demo/product-demo";

const find = (coverage: ReturnType<typeof frameworkCoverage>, referenceId: string) =>
  coverage.flatMap((item) => item.references).find((item) => item.referenceId === referenceId)!;

describe("Saudi framework mapping", () => {
  it("maps every rule and only to known references", () => {
    expect(Object.keys(ruleFrameworkMap).sort()).toEqual(Object.keys(ruleDefinitions).sort());
    for (const ids of Object.values(ruleFrameworkMap)) for (const id of ids) expect(controlReferences[id]).toBeDefined();
  });
  it("uses every reference at least once", () => {
    const used = new Set(Object.values(ruleFrameworkMap).flat());
    expect([...used].sort()).toEqual(Object.keys(controlReferences).sort());
  });
  it("keeps reference ids consistent with framework and control ids", () => {
    for (const [id, reference] of Object.entries(controlReferences)) {
      expect(id).toBe(reference.frameworkId + " " + reference.controlId);
      expect(frameworkIds).toContain(reference.frameworkId);
      expect(reference.titleAr.trim()).not.toBe("");
    }
  });
  it("records the published control counts", () => {
    expect(frameworkDefinitions["NCNICC-1:2025"].publishedMainControls).toBe(65);
    expect(frameworkDefinitions["ECC-2:2024"].publishedMainControls).toBe(108);
  });
  it("derives main controls only from NCNICC subcontrols", () => {
    expect(mainControlOf(controlReferences["NCNICC-1:2025 2-5-1-5"])).toBe("2-5-1");
    expect(mainControlOf(controlReferences["ECC-2:2024 2-5"])).toBeNull();
    expect(mainControlOf(controlReferences["CCC-2:2024 2-7-T-1-1"])).toBeNull();
    expect(mainControlOf(controlReferences["PDPL Art. 19"])).toBeNull();
  });
  it("returns no references for an unknown rule", () => {
    expect(referencesForRule("XX-999")).toEqual([]);
    expect(referencesForRule("__proto__")).toEqual([]);
  });
  it("is frozen", () => {
    expect(Object.isFrozen(ruleFrameworkMap)).toBe(true);
    expect(Object.isFrozen(ruleFrameworkMap["SG-001"])).toBe(true);
    expect(Object.isFrozen(controlReferences["PDPL Art. 19"])).toBe(true);
  });
});

describe("framework coverage", () => {
  it("reports NOT_ASSESSED without evaluations", () => {
    for (const framework of frameworkCoverage([])) {
      expect(framework.statusCounts.NOT_ASSESSED).toBe(framework.referencesMapped);
    }
  });
  it("lets one FAIL outweigh any number of PASS results", () => {
    const evaluations: CoverageEvaluation[] = [{ ruleId: "SG-001", evaluationState: "PASS" }, { ruleId: "SG-002", evaluationState: "FAIL" }];
    expect(find(frameworkCoverage(evaluations), "NCNICC-1:2025 2-5-1-5")).toMatchObject({ pass: 1, fail: 1, status: "FAILURE_OBSERVED" });
  });
  it("never turns inconclusive evidence into a passing reference", () => {
    for (const state of ["UNKNOWN", "ACCESS_DENIED", "PARTIAL_EVIDENCE", "NOT_EVALUATED"] as const) {
      const coverage = frameworkCoverage([{ ruleId: "S3-002", evaluationState: "PASS" }, { ruleId: "RDS-002", evaluationState: state }]);
      expect(find(coverage, "NCNICC-1:2025 2-8-1-1")).toMatchObject({ inconclusive: 1, status: "EVIDENCE_GAP" });
    }
  });
  it("ignores NOT_APPLICABLE evaluations", () => {
    const coverage = frameworkCoverage([{ ruleId: "RDS-001", evaluationState: "NOT_APPLICABLE" }]);
    expect(find(coverage, "NCNICC-1:2025 2-5-1-2").status).toBe("NOT_ASSESSED");
  });
  it("labels all-PASS references as no failure observed, never as met", () => {
    const coverage = frameworkCoverage([{ ruleId: "S3-002", evaluationState: "PASS" }, { ruleId: "RDS-002", evaluationState: "PASS" }]);
    expect(find(coverage, "CCC-2:2024 2-7-T-1-1")).toMatchObject({ pass: 2, status: "NO_FAILURE_OBSERVED" });
  });
  it("ignores evaluations of unmapped rules", () => {
    const coverage = frameworkCoverage([{ ruleId: "XX-1", evaluationState: "FAIL" }]);
    expect(coverage.every((item) => item.statusCounts.FAILURE_OBSERVED === 0)).toBe(true);
  });
  it("summarises the Northstar baseline and recheck", () => {
    const model = buildProductDemo();
    const baseline = frameworkCoverage(model.baseline.evaluations);
    const current = frameworkCoverage(model.current.evaluations);
    const failures = (coverage: typeof baseline) => coverage.reduce((sum, item) => sum + item.statusCounts.FAILURE_OBSERVED, 0);
    expect(failures(baseline)).toBeGreaterThan(0);
    expect(failures(current)).toBeLessThanOrEqual(failures(baseline));
    for (const framework of current) {
      expect(Object.values(framework.statusCounts).reduce((a, b) => a + b, 0)).toBe(framework.referencesMapped);
    }
  });
});
