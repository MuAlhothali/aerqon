import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { AERQON_VERSION } from "./version";

const root = resolve(__dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("release version", () => {
  it("is identical across the console, the lockfile, the Python engine and the changelog", () => {
    expect(JSON.parse(read("package.json")).version).toBe(AERQON_VERSION);
    expect(JSON.parse(read("package-lock.json")).version).toBe(AERQON_VERSION);
    expect(read("engine/pyproject.toml")).toContain(`version = "${AERQON_VERSION}"`);
    expect(read("engine/src/aerqon_engine/__init__.py")).toContain(`__version__ = "${AERQON_VERSION}"`);
    expect(read("CHANGELOG.md")).toContain(`## [${AERQON_VERSION}]`);
  });
});
