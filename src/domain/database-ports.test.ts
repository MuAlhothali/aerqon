import { describe, expect, it } from "vitest";
import { ruleEvidence } from "../../test/evidence-fixtures";
import { databasePorts, evaluateRule, verifyEvaluation } from "./evaluate";
import { generateFinding } from "./findings";
import { verifyResolution } from "./remediation";
import { ruleDefinitions, rulePacks } from "./rules";

const time = "2026-09-09T01:00:00.000Z";
const context = { assessmentId: "assessment-northstar-baseline", evaluatedAt: time };
const sg = (id: string, fields: Record<string, unknown>) => ruleEvidence("SG-003", { evidenceId: id, observedFields: fields });
const state = (evidence: unknown[]) => evaluateRule("SG-003", evidence, context).evaluationState;

describe("SG-003 unrestricted database-port ingress", () => {
  it("inspects exactly the database subset of the EC2.19 high-risk ports", () => {
    expect([...databasePorts]).toEqual([1433, 1434, 3306, 5432]);
    expect(ruleDefinitions["SG-003"].version).toBe("1.0.0");
    expect(ruleDefinitions["SG-003"].knownLimitations.join(" ")).toContain("EC2.19");
  });
  it.each(databasePorts.map((port) => [port]))("fails when TCP/%s is open to the whole IPv4 or IPv6 space", (port) => {
    expect(state([sg("a", { protocol: "tcp", fromPort: port, toPort: port, cidr: "0.0.0.0/0" })])).toBe("FAIL");
    expect(state([sg("a", { protocol: "tcp", fromPort: port, toPort: port, cidr: "::/0" })])).toBe("FAIL");
  });
  it("passes when database ports are limited to an application subnet", () => {
    expect(state([sg("a", { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "10.20.0.0/16" })])).toBe("PASS");
  });
  it("ignores neighbouring ports, UDP and HTTPS", () => {
    expect(state([sg("a", { protocol: "tcp", fromPort: 5433, toPort: 5500, cidr: "0.0.0.0/0" })])).toBe("PASS");
    expect(state([sg("a", { protocol: "udp", fromPort: 5432, toPort: 5432, cidr: "0.0.0.0/0" })])).toBe("PASS");
    expect(state([sg("a", { protocol: "tcp", fromPort: 443, toPort: 443, cidr: "0.0.0.0/0" })])).toBe("PASS");
  });
  it("treats all-protocol and full port ranges as database exposure", () => {
    expect(state([sg("a", { protocol: "-1", cidr: "0.0.0.0/0" })])).toBe("FAIL");
    expect(state([sg("a", { protocol: "tcp", fromPort: 0, toPort: 65535, cidr: "::/0" })])).toBe("FAIL");
  });
  it("combines split ranges per port but never across different ports", () => {
    expect(state([sg("a", { protocol: "tcp", fromPort: 5432, cidr: "0.0.0.0/1" }), sg("b", { protocol: "tcp", fromPort: 5432, cidr: "128.0.0.0/1" })])).toBe("FAIL");
    expect(state([sg("a", { protocol: "tcp", fromPort: 5432, cidr: "0.0.0.0/1" }), sg("b", { protocol: "tcp", fromPort: 3306, cidr: "128.0.0.0/1" })])).toBe("PASS");
    expect(state([sg("a", { protocol: "tcp", fromPort: 3000, toPort: 6000, cidr: "0.0.0.0/1" }), sg("b", { protocol: "-1", cidr: "128.0.0.0/1" })])).toBe("FAIL");
  });
  it("keeps uncertainty states distinct from FAIL", () => {
    expect(state([sg("a", { protocol: "tcp", cidr: "0.0.0.0/0" })])).toBe("PARTIAL_EVIDENCE");
    expect(state([sg("a", { protocol: "tcp", fromPort: 5432, cidr: "0.0.0.0" })])).toBe("UNKNOWN");
    expect(evaluateRule("SG-003", [ruleEvidence("SG-003", { observedFields: {}, retrievalState: "ACCESS_DENIED", completeness: "INSUFFICIENT" })], context).evaluationState).toBe("ACCESS_DENIED");
  });
  it("leaves SG-001 and SG-002 semantics unchanged for database-only exposure", () => {
    const evidence = [sg("a", { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "0.0.0.0/0" })];
    expect(evaluateRule("SG-001", evidence, context).evaluationState).toBe("PASS");
    expect(evaluateRule("SG-002", evidence, context).evaluationState).toBe("PASS");
  });
  it("produces a replayable finding that only fresh PASS evidence resolves", () => {
    const open = [sg("a", { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "0.0.0.0/0" })];
    const evaluation = evaluateRule("SG-003", open, context);
    expect(verifyEvaluation(evaluation, open)).toBe(true);
    const generated = generateFinding(evaluation, open, time);
    expect(generated.kind).toBe("ACTIVE_FINDING");
    if (generated.kind !== "ACTIVE_FINDING") return;
    const later = "2026-09-10T01:00:00.000Z";
    const fixed = [ruleEvidence("SG-003", { evidenceId: "b", observedAt: "2026-09-10T00:00:00.000Z", observedFields: { protocol: "tcp", fromPort: 5432, toPort: 5432, cidr: "10.20.0.0/16" } })];
    const recheck = evaluateRule("SG-003", fixed, { ...context, evaluatedAt: later });
    expect(verifyResolution(generated.finding, { evaluation: recheck, evidence: fixed }, later).remediationState).toBe("RESOLVED");
    expect(verifyResolution(generated.finding, { evaluation: { ...recheck, evaluationState: "PASS" }, evidence: open }, later).remediationState).toBe("OPEN");
  });
  it("pins earlier assessments to the six-control pack", () => {
    expect(rulePacks["aerqon-core-1.4"]).not.toContain("SG-003");
    expect([...rulePacks["aerqon-core-1.5"]].sort()).toEqual(Object.keys(ruleDefinitions).sort());
  });
});
