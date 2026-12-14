import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { WorkspaceConsole } from "./workspace-console";
import { jusoorProfile, northstarProfile } from "./workspace-profile";
import { buildProductDemo } from "../demo/product-demo";
import { buildJusoorDemo } from "../demo/jusoor-demo";

const workspaces = [
  { profile: northstarProfile, model: buildProductDemo() },
  { profile: jusoorProfile, model: buildJusoorDemo() },
];
beforeEach(() => { vi.spyOn(window, "scrollTo").mockImplementation(() => {}); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe("workspace switcher", () => {
  it("starts on Northstar and switches to the JUSOOR projection", () => {
    render(<WorkspaceConsole workspaces={workspaces} />);
    expect(screen.getByText("AERQON / Northstar SaaS")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Switch workspace" }), { target: { value: "jusoor" } });
    expect(screen.getByText("AERQON / JUSOOR Platform")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pre-launch platform security review" })).toBeInTheDocument();
  });
  it("shows the informative framework alignment for the selected workspace", () => {
    render(<WorkspaceConsole workspaces={workspaces} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Switch workspace" }), { target: { value: "jusoor" } });
    fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name: "Frameworks" }));
    const table = screen.getByRole("table", { name: "Rule-to-control alignment" });
    expect(within(table).getByRole("row", { name: /SG-003/ })).toHaveTextContent("EC2.19");
    expect(screen.getByText(/not endorsed by NIST or the National Cybersecurity Authority/)).toBeInTheDocument();
  });
  it("keeps Northstar on the six-rule pack", () => {
    render(<WorkspaceConsole workspaces={workspaces} />);
    fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name: "Settings" }));
    expect(screen.getByText("aerqon-core-1.4")).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "SG-003" })).not.toBeInTheDocument();
  });
});
