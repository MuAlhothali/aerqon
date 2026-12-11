import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildProductDemo } from "../demo/product-demo";
import { evaluationsCsv } from "../application/export";
import { FindingFrameworkReferences, FrameworkCoverageCard } from "./framework-card";

describe("Saudi framework references", () => {
  it("lists each framework with labelled statuses and switches snapshots", () => {
    render(<FrameworkCoverageCard model={buildProductDemo()} language="en" />);
    const card = screen.getByRole("region", { name: "Saudi framework references" });
    for (const id of ["NCNICC-1:2025", "ECC-2:2024", "CCC-2:2024", "PDPL"]) expect(within(card).getAllByText(id).length).toBeGreaterThan(0);
    expect(within(card).getByText("3 of 65 main controls touched (4 subcontrols)")).toBeInTheDocument();
    expect(within(card).getByText(/does not certify compliance/)).toBeInTheDocument();
    const recheck = within(card).getAllByText("Evidence gap").length;
    fireEvent.click(within(card).getByRole("button", { name: "Baseline" }));
    expect(within(card).queryAllByText("Evidence gap").length).toBeLessThan(recheck);
  });
  it("never uses compliance wording for passing references", () => {
    render(<FrameworkCoverageCard model={buildProductDemo()} language="en" />);
    const card = screen.getByRole("region", { name: "Saudi framework references" });
    const rows = card.querySelector(".framework-rows") as HTMLElement;
    expect(rows.textContent).not.toMatch(/\bcompliant\b|\bmet\b|\bpassed\b/i);
  });
  it("renders in Arabic", () => {
    render(<FrameworkCoverageCard model={buildProductDemo()} language="ar" />);
    expect(screen.getByRole("region", { name: "المرجعيات التنظيمية السعودية" })).toBeInTheDocument();
    expect(screen.getByText("3 من 65 ضابطًا أساسيًا (4 ضوابط فرعية)")).toBeInTheDocument();
  });
  it("shows the references of one rule on a finding", () => {
    render(<FindingFrameworkReferences ruleId="RDS-002" language="en" />);
    expect(screen.getByText("NCNICC-1:2025 2-8-1-1")).toBeInTheDocument();
    expect(screen.getByText("PDPL Art. 19")).toBeInTheDocument();
  });
  it("adds framework references to the CSV export", () => {
    const [header, ...rows] = evaluationsCsv(buildProductDemo().current).trimEnd().split("\r\n");
    expect(header).toContain("\"frameworkReferences\"");
    expect(rows.find((row) => row.includes("\"SG-001\""))).toContain("NCNICC-1:2025 2-5-1-5; ECC-2:2024 2-5; CCC-2:2024 2-4");
  });
});
