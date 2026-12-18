import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildParityCases } from "../../test/parity-corpus";

// contracts/parity/cases.json pins the behaviour shared by the TypeScript
// domain and the Python engine. Regenerate it with:
//   UPDATE_PARITY=1 npx vitest run src/application/parity-contract.test.ts
// then run the Python tests to confirm the engine still agrees.
const file = resolve(__dirname, "../../contracts/parity/cases.json");

describe("cross-language parity contract", () => {
  it("matches the committed contract exactly", () => {
    const generated = JSON.stringify(buildParityCases(), null, 2) + "\n";
    if (process.env.UPDATE_PARITY === "1") writeFileSync(file, generated);
    // A Windows checkout may hold CRLF line endings; the contract is the content.
    expect(readFileSync(file, "utf8").replace(/\r\n/g, "\n")).toBe(generated);
  });
  it("covers every evaluation state", () => {
    const states = new Set(buildParityCases().evaluations.map((item) => (item.expected as { evaluationState: string }).evaluationState));
    expect([...states].sort()).toEqual(["ACCESS_DENIED", "FAIL", "NOT_APPLICABLE", "NOT_EVALUATED", "PARTIAL_EVIDENCE", "PASS", "UNKNOWN"]);
  });
});
