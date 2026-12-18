import { describe, expect, it } from "vitest";
import { buildProductDemo } from "../demo/product-demo";
import { csvCell, evaluationsCsv, toCsv } from "./export";

describe("CSV export", () => {
  it("neutralises spreadsheet formulas and escapes quotes", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    for (const prefix of ["+", "-", "@", "\t", "\r"]) expect(csvCell(prefix + "1").startsWith("\"'")).toBe(true);
    expect(csvCell("sg-demo-admin")).toBe("\"sg-demo-admin\"");
    expect(csvCell(null)).toBe("\"\"");
  });
  it("neutralises formulas hidden behind whitespace, line feeds and full-width signs", () => {
    // Source-shaped values (resource IDs) are untrusted and reach the export verbatim.
    for (const value of [" =1+1", "\u00a0=1", "\n=1", "\uFF1D1+1", "\uFF0B1", "\uFF0D1", "\uFF20SUM(A1)", " \t@x"]) {
      expect(csvCell(value).startsWith("\"'")).toBe(true);
    }
    expect(csvCell("a=1")).toBe("\"a=1\"");
    expect(csvCell("-")).toBe("\"'-\"");
    expect(toCsv([["a", 1], ["b", true]])).toBe("\"a\",\"1\"\r\n\"b\",\"true\"\r\n");
  });
  it("exports one labelled row per resource evaluation", () => {
    const model = buildProductDemo();
    const lines = evaluationsCsv(model.current).trimEnd().split("\r\n");
    expect(lines).toHaveLength(model.current.evaluations.filter((item) => item.resource).length + 1);
    expect(lines[0]).toContain("\"evaluationState\"");
    expect(lines.slice(1).every((line) => line.endsWith("\"DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA\""))).toBe(true);
    expect(lines.some((line) => line.includes("\"sg-demo-admin\"") && line.includes("\"SG-001\"") && line.includes("\"PASS\""))).toBe(true);
  });
});
