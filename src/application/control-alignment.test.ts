import { describe, expect, it } from "vitest";
import { buildProductDemo } from "../demo/product-demo";
import { buildMeridianDemo } from "../demo/meridian-demo";
import { ruleDefinitions, type SupportedRuleId } from "../domain/rules";
import { controlAlignment, frameworks, projectAlignment } from "./control-alignment";

describe("control alignment", () => {
  it("maps every catalog rule to at least one AWS control and one NCA ECC reference", () => {
    for (const id of Object.keys(ruleDefinitions) as SupportedRuleId[]) {
      const references = controlAlignment[id];
      expect(references.some((item) => item.framework === "AWS_FSBP")).toBe(true);
      expect(references.some((item) => item.framework === "NCA_ECC")).toBe(true);
      for (const item of references) expect(frameworks.some((framework) => framework.id === item.framework)).toBe(true);
    }
  });
  it("never presents NCA references as equivalent or endorsed", () => {
    for (const references of Object.values(controlAlignment)) for (const item of references.filter((reference) => reference.framework === "NCA_ECC")) {
      expect(item.strength).toBe("RELATED");
      expect(item.note).toContain("not NCA-endorsed");
    }
  });
  it("keeps the published AWS control identifiers", () => {
    const aws = (id: SupportedRuleId) => controlAlignment[id].filter((item) => item.framework === "AWS_FSBP").map((item) => item.controlId);
    expect(aws("SG-001")).toEqual(["EC2.13"]);
    expect(aws("SG-003")).toEqual(["EC2.19"]);
    expect(aws("RDS-001")).toEqual(["RDS.2"]);
    expect(aws("RDS-002")).toEqual(["RDS.3"]);
  });
  it("projects only pinned rules and never counts NOT_APPLICABLE as passing", () => {
    const northstar = buildProductDemo();
    const { rows } = projectAlignment(northstar.current.evaluations, northstar.current.ruleManifest.map((rule) => rule.ruleId));
    expect(rows.map((row) => row.ruleId)).not.toContain("SG-003");
    const sg1 = rows.find((row) => row.ruleId === "SG-001")!;
    expect(sg1.counts).toEqual({ PASS: 2, FAIL: 1, UNCERTAIN: 0, OUT_OF_SCOPE: 0 });
  });
  it("summarises Meridian failing and passing controls from evaluations only", () => {
    const meridian = buildMeridianDemo();
    const ids = meridian.baseline.ruleManifest.map((rule) => rule.ruleId);
    const before = projectAlignment(meridian.baseline.evaluations, ids).summaries.find((item) => item.framework.id === "AWS_FSBP")!;
    const after = projectAlignment(meridian.current.evaluations, ids).summaries.find((item) => item.framework.id === "AWS_FSBP")!;
    expect(before.mappedControls).toBe(after.mappedControls);
    expect(after.withFailingEvidence).toBeLessThan(before.withFailingEvidence);
  });
});
