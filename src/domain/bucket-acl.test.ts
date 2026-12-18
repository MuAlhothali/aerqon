import { describe, expect, it } from "vitest";
import { evaluateRule } from "./evaluate";
import { ruleDefinitions } from "./rules";
import { ruleEvidence } from "../../test/evidence-fixtures";

// S3-001 1.3.0: an ACL grant to everyone exposes a bucket that has no public
// policy, unless Public Access Block ignores public ACLs. Found by running the
// collector against a simulated account: 1.2.0 returned PASS for such a bucket.
const context = { assessmentId: "assessment-northstar-baseline", evaluatedAt: "2026-09-09T01:00:00.000Z" };
const pab = (enabled: boolean) => ruleEvidence("S3-001", { evidenceId: "pab", sourceApi: "GetPublicAccessBlock", observedFields: { publicAccessBlockEnabled: enabled } });
const policy = (isPublic: boolean) => ruleEvidence("S3-001", { evidenceId: "pol", sourceApi: "GetBucketPolicyStatus", observedFields: { isPublic } });
const acl = (aclPublic: unknown, id = "acl") => ruleEvidence("S3-001", { evidenceId: id, sourceApi: "GetBucketAcl", observedFields: { aclPublic } });
const state = (evidence: unknown[]) => evaluateRule("S3-001", evidence, context).evaluationState;

describe("S3-001 public ACL grants", () => {
  it("is version 1.3.0 and requires ACL evidence", () => {
    expect(ruleDefinitions["S3-001"].version).toBe("1.3.0");
    expect(ruleDefinitions["S3-001"].requiredEvidence).toContain("GetBucketAcl");
  });
  it("fails a bucket made public by its ACL when Public Access Block does not ignore it", () => {
    expect(state([pab(false), policy(false), acl(true)])).toBe("FAIL");
  });
  it("passes when Public Access Block ignores the public ACL", () => {
    expect(state([pab(true), policy(false), acl(true)])).toBe("PASS");
    expect(state([pab(true), policy(false)])).toBe("PASS");
  });
  it("passes only with a private ACL when Public Access Block is off", () => {
    expect(state([pab(false), policy(false), acl(false)])).toBe("PASS");
  });
  it("never passes without ACL evidence when Public Access Block is off", () => {
    expect(state([pab(false), policy(false)])).toBe("PARTIAL_EVIDENCE");
  });
  it("treats malformed or contradictory ACL evidence as unknown", () => {
    expect(state([pab(false), policy(false), acl("yes")])).toBe("UNKNOWN");
    expect(state([pab(false), policy(false), acl(true, "a1"), acl(false, "a2")])).toBe("UNKNOWN");
  });
  it("keeps a public policy a failure regardless of the ACL", () => {
    expect(state([pab(false), policy(true), acl(false)])).toBe("FAIL");
  });
});
