import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildProductDemo } from "../demo/product-demo";
import { ControlMatrix, funnelStages, KpiRow } from "./dashboard";
import { formatLimitations } from "./primitives";

describe("assessment dashboard", () => {
  it("derives the verification stages from the projection", () => {
    expect(funnelStages(buildProductDemo()).map((stage) => [stage.key, stage.value])).toEqual([
      ["observe", 15], ["evaluate", 16], ["act", 6], ["recheck", 6], ["verify", 1],
    ]);
  });
  it("shows computed KPIs and navigates from a tile", () => {
    const visits: string[] = [];
    render(<KpiRow model={buildProductDemo()} language="en" onNavigate={(view) => visits.push(view)} />);
    const row = screen.getByRole("region", { name: "Assurance metrics" });
    expect(within(row).getByLabelText("86.7%")).toBeInTheDocument();
    expect(within(row).getByLabelText("16.7%")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: /^Conclusive coverage/ }));
    expect(visits).toEqual(["coverage"]);
  });
  it("labels every matrix cell with its state and switches snapshots", () => {
    const model = buildProductDemo();
    const opened: string[] = [];
    render(<ControlMatrix model={model} language="en" onFinding={(detail) => opened.push(detail.finding.resourceId)} />);
    const matrix = screen.getByRole("table", { name: "Control matrix" });
    const resources = new Set(model.current.evaluations.flatMap((item) => item.resource ? [item.resource.resourceId] : [])).size;
    expect(within(matrix).getAllByRole("row")).toHaveLength(resources + 1);
    expect(matrix.querySelectorAll('[data-status="FAIL"]')).toHaveLength(model.current.coverage.counts.FAIL);
    fireEvent.click(within(matrix).getAllByRole("button", { name: "RDS-002: Fail" })[0]);
    expect(opened).toEqual(["northstar-demo-legacy-db"]);
    fireEvent.click(screen.getByRole("button", { name: "Baseline" }));
    expect(screen.getByRole("table", { name: "Control matrix" }).querySelectorAll('[data-status="FAIL"]')).toHaveLength(model.baseline.coverage.counts.FAIL);
  });
});

describe("limitations text", () => {
  it("keeps sentences as prose and groups classification labels", () => {
    expect(formatLimitations(["Does not prove reachability.", "DEMO DATA", "SYNTHETIC ENVIRONMENT"]))
      .toBe("Does not prove reachability. DEMO DATA / SYNTHETIC ENVIRONMENT");
  });
});
