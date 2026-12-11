import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildProductDemo } from "../demo/product-demo";
import { AssuranceChain, chainStages } from "./assurance-chain";
import { formatLimitations } from "./primitives";

describe("assurance chain", () => {
  it("derives every stage count from the projection", () => {
    expect(chainStages(buildProductDemo()).map((stage) => [stage.key, stage.count])).toEqual([
      ["observe", 15], ["evaluate", 16], ["act", 6], ["recheck", 6], ["verify", 1],
    ]);
  });
  it("renders an ordered, labelled sequence in both languages", () => {
    const { rerender } = render(<AssuranceChain model={buildProductDemo()} language="en" />);
    const items = within(screen.getByRole("region", { name: "Assurance chain" })).getAllByRole("listitem");
    expect(items.map((item) => item.querySelector(".chain-name")?.textContent)).toEqual(["Observe", "Evaluate", "Act", "Recheck", "Verify"]);
    rerender(<AssuranceChain model={buildProductDemo()} language="ar" />);
    expect(screen.getByRole("region", { name: "سلسلة التحقق" })).toBeInTheDocument();
  });
});

describe("limitations text", () => {
  it("keeps sentences as prose and groups classification labels", () => {
    expect(formatLimitations(["Does not prove reachability.", "DEMO DATA", "SYNTHETIC ENVIRONMENT"]))
      .toBe("Does not prove reachability. DEMO DATA / SYNTHETIC ENVIRONMENT");
  });
});
