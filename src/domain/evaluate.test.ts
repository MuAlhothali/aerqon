import { ruleEvidence } from "../../test/evidence-fixtures";
import { describe, expect, it } from "vitest";
import { syntheticEvidence } from "../demo/northstar";
import { evaluateRule } from "./evaluate";
import { validateEvidenceObject } from "../schemas/evidence-schema";

const context = { assessmentId: "assessment-northstar-baseline", evaluatedAt: "2026-09-09T01:00:00.000Z", inScope: true };
const run = (ruleId: Parameters<typeof evaluateRule>[0], overrides = {}) => evaluateRule(ruleId, [ruleEvidence(ruleId, overrides)], context);

describe("deterministic rule evaluation", () => {
  it("evaluates SG-001 FAIL and PASS without inferring reachability", () => {
    expect(run("SG-001").evaluationState).toBe("FAIL");
    expect(run("SG-001", { observedFields: { protocol: "tcp", fromPort: 22, cidr: "10.0.0.0/8" } }).evaluationState).toBe("PASS");
  });
  it("treats split CIDRs that together cover an address family as unrestricted", () => {
    const rules = (ruleId: "SG-001" | "SG-002", protocol: string, cidrs: string[]) => evaluateRule(ruleId, cidrs.map((cidr, index) =>
      ruleEvidence(ruleId, { evidenceId: "split-" + index, observedFields: { protocol, fromPort: 22, toPort: 22, cidr } })), context).evaluationState;
    expect(rules("SG-001", "tcp", ["0.0.0.0/1", "128.0.0.0/1"])).toBe("FAIL");
    expect(rules("SG-001", "tcp", ["128.0.0.0/2", "0.0.0.0/1", "192.0.0.0/2"])).toBe("FAIL");
    expect(rules("SG-001", "tcp", ["::/1", "8000::/1"])).toBe("FAIL");
    expect(rules("SG-002", "-1", ["0.0.0.0/1", "128.0.0.0/1"])).toBe("FAIL");
    // A gap of a single address keeps the source restricted.
    expect(rules("SG-001", "tcp", ["0.0.0.0/1", "128.0.0.0/2", "192.0.0.0/3", "224.0.0.0/4"])).toBe("PASS");
    expect(rules("SG-001", "tcp", ["0.0.0.0/1", "::/1"])).toBe("PASS");
    // Host bits are masked to the network, never widened.
    expect(rules("SG-001", "tcp", ["10.1.2.3/8"])).toBe("PASS");
    expect(rules("SG-001", "tcp", ["255.255.255.255/0"])).toBe("FAIL");
  });
  it("only counts ranges that actually expose TCP/22 toward coverage", () => {
    const ssh = ruleEvidence("SG-001", { evidenceId: "ssh", observedFields: { protocol: "tcp", fromPort: 22, toPort: 22, cidr: "0.0.0.0/1" } });
    const https = ruleEvidence("SG-001", { evidenceId: "https", observedFields: { protocol: "tcp", fromPort: 443, toPort: 443, cidr: "128.0.0.0/1" } });
    const all = ruleEvidence("SG-001", { evidenceId: "all", observedFields: { protocol: "-1", cidr: "128.0.0.0/1" } });
    expect(evaluateRule("SG-001", [ssh, https], context).evaluationState).toBe("PASS");
    expect(evaluateRule("SG-001", [ssh, all], context).evaluationState).toBe("FAIL");
  });
  it("evaluates SG-002 unrestricted all protocols as FAIL", () => {
    expect(run("SG-002", { observedFields: { protocol: "-1", cidr: "0.0.0.0/0" } }).evaluationState).toBe("FAIL");
  });
  it("keeps S3 incomplete and denied evidence distinct from FAIL", () => {
    expect(run("S3-001", { sourceApi: "GetPublicAccessBlock", completeness: "PARTIAL", observedFields: { publicAccessBlockEnabled: false } }).evaluationState).toBe("PARTIAL_EVIDENCE");
    expect(run("S3-001", { sourceApi: "GetBucketPolicyStatus", retrievalState: "ACCESS_DENIED" }).evaluationState).toBe("ACCESS_DENIED");
  });
  it("evaluates S3 policy status, and ACL grants when Public Access Block is off", () => {
    const pab = ruleEvidence("S3-001", { evidenceId: "pab", sourceApi: "GetPublicAccessBlock", observedFields: { publicAccessBlockEnabled: false } });
    const policy = (isPublic: boolean) => ruleEvidence("S3-001", { evidenceId: "policy", sourceApi: "GetBucketPolicyStatus", observedFields: { isPublic } });
    const acl = ruleEvidence("S3-001", { evidenceId: "acl", sourceApi: "GetBucketAcl", observedFields: { aclPublic: false } });
    expect(evaluateRule("S3-001", [pab, policy(true)], context).evaluationState).toBe("FAIL");
    expect(evaluateRule("S3-001", [pab, policy(false)], context).evaluationState).toBe("PARTIAL_EVIDENCE");
    expect(evaluateRule("S3-001", [pab, policy(false), acl], context).evaluationState).toBe("PASS");
  });
  it("evaluates RDS configuration without claiming reachability", () => {
    const result = run("RDS-001", { service: "RDS", sourceApi: "DescribeDBInstances", observedFields: { publiclyAccessible: true } });
    expect(result.evaluationState).toBe("FAIL");
    expect(result.rationale).toBe("Configured as publicly accessible; end-to-end network reachability was not established.");
    expect(run("RDS-002", { service: "RDS", sourceApi: "DescribeDBInstances", observedFields: { storageEncrypted: false } }).evaluationState).toBe("FAIL");
  });
  it("implements every uncertainty and applicability state deterministically", () => {
    expect(evaluateRule("SG-001", [], context).evaluationState).toBe("UNKNOWN");
    expect(evaluateRule("SG-001", [syntheticEvidence({ assessmentId: "other" })], context).evaluationState).toBe("UNKNOWN");
    expect(evaluateRule("SG-001", [syntheticEvidence({ validationState: "INVALID" })], context).evaluationState).toBe("UNKNOWN");
    expect(evaluateRule("SG-001", [syntheticEvidence({ sourceApi: "GetObject" })], context).evaluationState).toBe("NOT_APPLICABLE");
    expect(evaluateRule("SG-001", [syntheticEvidence()], { ...context, inScope: false }).evaluationState).toBe("NOT_EVALUATED");
  });
});

describe("evidence validation", () => {
  it("accepts bounded hostile strings as data and rejects unsafe prototype-like keys", () => {
    expect(validateEvidenceObject(syntheticEvidence({ resourceName: "<script>alert('x')</script>\n\"quoted\"" })).success).toBe(true);
    const unsafe = syntheticEvidence({ observedFields: JSON.parse('{"__proto__":{"polluted":true}}') });
    expect(validateEvidenceObject(unsafe).success).toBe(false);
  });
  it("rejects malformed evidence", () => {
    expect(validateEvidenceObject({}).success).toBe(false);
    expect(validateEvidenceObject(syntheticEvidence({ resourceId: "x".repeat(10_001) })).success).toBe(false);
  });
});
