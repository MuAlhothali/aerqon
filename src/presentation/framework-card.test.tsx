import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildProductDemo } from "../demo/product-demo";
import { evaluationsCsv } from "../application/export";
import { frameworkCoverage } from "../application/framework-coverage";
import { FindingFrameworkReferences, FrameworkCoverageCard, coverageNote, referenceDetail } from "./framework-card";

const card = () => screen.getByRole("region", { name: "Saudi regulations" });

describe("Saudi regulations card", () => {
  it("names each framework in plain words and keeps the official code quiet", () => {
    render(<FrameworkCoverageCard model={buildProductDemo()} language="en" />);
    for (const name of ["Private sector controls", "Essential controls", "Cloud controls", "Personal data protection"]) expect(within(card()).getByText(name)).toBeInTheDocument();
    expect(within(card()).getByText("NCNICC-1:2025")).toBeInTheDocument();
    expect(within(card()).getByText("Automated checks cover part of 3 of its 65 controls")).toBeInTheDocument();
    expect(within(card()).getByText(/not a compliance certificate/)).toBeInTheDocument();
  });
  it("switches between the first check and the check after fixes", () => {
    render(<FrameworkCoverageCard model={buildProductDemo()} language="en" />);
    const after = within(card()).getAllByText("Missing evidence").length;
    fireEvent.click(within(card()).getByRole("button", { name: "First check" }));
    expect(within(card()).queryAllByText("Missing evidence").length).toBeLessThan(after);
  });
  it("shows no symbol strings or compliance wording", () => {
    render(<FrameworkCoverageCard model={buildProductDemo()} language="en" />);
    const text = (card().querySelector(".framework-grid") as HTMLElement).textContent ?? "";
    expect(text).not.toMatch(/[✓✕!·]|\bcompliant\b|\bmet\b|\bgap\b|\bPASS\b|\bFAIL\b/);
  });
  it("renders in Arabic", () => {
    render(<FrameworkCoverageCard model={buildProductDemo()} language="ar" />);
    const ar = screen.getByRole("region", { name: "الأنظمة السعودية" });
    expect(within(ar).getByText("ضوابط القطاع الخاص")).toBeInTheDocument();
    expect(within(ar).getByText("الفحص الآلي يغطي جزءًا من 3 ضوابط من أصل 65")).toBeInTheDocument();
  });
  it("explains each requirement in a sentence", () => {
    const refs = frameworkCoverage([{ ruleId: "SG-001", evaluationState: "FAIL" }, { ruleId: "SG-002", evaluationState: "PASS" }])[0].references;
    const ports = refs.find((item) => item.controlId === "2-5-1-5")!;
    expect(referenceDetail(ports, "en")).toBe("Issue found in 1 of 2 checks");
    expect(referenceDetail(ports, "ar")).toBe("مشكلة في 1 من فحصين");
    const untouched = refs.find((item) => item.controlId === "2-2-1-3")!;
    expect(referenceDetail(untouched, "en")).toBe("No automated check yet");
    const clean = frameworkCoverage([{ ruleId: "S3-002", evaluationState: "PASS" }])[0].references.find((item) => item.controlId === "2-8-1-1")!;
    expect(referenceDetail(clean, "en")).toBe("The one check passed");
    expect(coverageNote(frameworkCoverage([])[3], "en")).toBe("Automated checks cover part of one article");
  });
  it("shows related requirements on a finding", () => {
    render(<FindingFrameworkReferences ruleId="RDS-002" language="en" />);
    expect(screen.getByText("Encryption of data at rest and in transit")).toBeInTheDocument();
    expect(screen.getByText("Art. 19")).toBeInTheDocument();
  });
  it("adds framework references to the CSV export", () => {
    const [header, ...rows] = evaluationsCsv(buildProductDemo().current).trimEnd().split("\r\n");
    expect(header).toContain("\"frameworkReferences\"");
    expect(rows.find((row) => row.includes("\"SG-001\""))).toContain("NCNICC-1:2025 2-5-1-5; ECC-2:2024 2-5; CCC-2:2024 2-4");
  });
});
