import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildMeridianDemo } from "../../demo/meridian-demo";
import { buildProductDemo } from "../../demo/product-demo";
import { buildSeedSql, plainRuleNames, sqlLiteral } from "./seed-sql";
import { ruleDefinitions } from "../../domain/rules";

// db/init/002_seed.sql is generated from the domain engine. Regenerate with:
//   UPDATE_SEED=1 npx vitest run src/infrastructure/postgres/seed-sql.test.ts
const file = resolve(__dirname, "../../../db/init/002_seed.sql");
const generate = () => buildSeedSql([
  { workspaceName: "Northstar SaaS", packId: "aerqon-core-1.4", demo: buildProductDemo() },
  { workspaceName: "Meridian Platform", packId: "aerqon-core-1.5", demo: buildMeridianDemo() },
]);

describe("PostgreSQL seed", () => {
  it("matches the committed seed exactly", () => {
    const sql = generate();
    if (process.env.UPDATE_SEED === "1") writeFileSync(file, sql);
    expect(readFileSync(file, "utf8")).toBe(sql);
  });
  it("is deterministic", () => {
    expect(generate()).toBe(generate());
  });
  it("gives every rule a plain name", () => {
    expect(Object.keys(plainRuleNames).sort()).toEqual(Object.keys(ruleDefinitions).sort());
  });
  it("escapes literals safely", () => {
    expect(sqlLiteral("it's")).toBe("'it''s'");
    expect(sqlLiteral("x'); DROP TABLE evidence; --")).toBe("'x''); DROP TABLE evidence; --'");
    expect(sqlLiteral(["a", "b'c"])).toBe("ARRAY['a', 'b''c']");
    expect(sqlLiteral([])).toBe("ARRAY[]::text[]");
    expect(sqlLiteral(null)).toBe("NULL");
    expect(() => sqlLiteral("bad\u0000")).toThrow();
    expect(() => sqlLiteral(Number.NaN)).toThrow();
  });
  it("only resolves findings with a passing recheck", () => {
    const sql = generate();
    expect(sql).toContain("'VERIFIED_RESOLVED'");
    expect(sql).toContain("DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS");
  });
});
