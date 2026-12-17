import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { READER_NAME, READER_VERSION } from "../../src/version.js";

describe("package version", () => {
  it("keeps the MCP server identity in sync with package.json", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { name: string; version: string };
    expect(READER_NAME).toBe("REAforge");
    expect(pkg.name).toBe("reaforge-mcp");
    expect(READER_VERSION).toBe(pkg.version);
  });
});
