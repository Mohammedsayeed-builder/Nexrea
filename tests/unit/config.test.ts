import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";
import { resolve } from "node:path";

describe("loadConfig", () => {
  it("uses stable defaults and the Linux Node launcher", () => {
    const config = loadConfig({ HOME: "/home/tester" });
    expect(config.stateDir).toBe("/home/tester/.local/state/reaforge");
    expect(config.reportsDir).toBe("/home/tester/.local/state/reaforge/reports");
    expect(config.reaCommand).toBe(process.execPath);
    expect(config.reaArgs).toEqual([expect.stringMatching(/rea-agents\/scripts\/rea\.mjs$/u), "mcp"]);
    expect(config.reaEnv).toEqual({ HOME: "/home/tester" });
    expect(config.reaTimeoutMs).toBe(600_000);
    expect(config.maxOutputChars).toBe(24_000);
    expect(config.maxStoredEvidence).toBe(500);
    expect(config.maxGraphNodes).toBe(2_000);
    expect(config.maxGraphEdges).toBe(4_000);
  });

  it("merges selected host environment and explicit REA env overrides", () => {
    const config = loadConfig({
      HOME: "/home/tester",
      PATH: "/usr/bin",
      REA_JADX_MCP_JAR: "/jars/jadx.jar",
      REA_MCP_ENV_JSON: JSON.stringify({
        REA_APKTOOL_COMMAND: "/usr/local/bin/apktool",
        REA_JADX_MCP_JAR: "/override/jadx.jar",
      }),
    });
    expect(config.reaEnv.PATH).toBe("/usr/bin");
    expect(config.reaEnv.REA_JADX_MCP_JAR).toBe("/override/jadx.jar");
    expect(config.reaEnv.REA_APKTOOL_COMMAND).toBe("/usr/local/bin/apktool");
  });

  it("honours explicit command, args, cwd, directories and limits", () => {
    const config = loadConfig({
      HOME: "/home/tester",
      REAFORGE_STATE_DIR: "/var/lib/reaforge",
      REAFORGE_REPORTS_DIR: "/var/lib/reaforge/reports",
      REAFORGE_REA_TIMEOUT_MS: "120000",
      REAFORGE_MAX_OUTPUT_CHARS: "10000",
      REAFORGE_MAX_STORED_EVIDENCE: "50",
      REAFORGE_MAX_GRAPH_NODES: "500",
      REAFORGE_MAX_GRAPH_EDGES: "600",
      REA_MCP_COMMAND: "/usr/bin/rea",
      REA_MCP_ARGS: '["serve", "--stdio"]',
      REA_MCP_CWD: "relative-cwd",
    });
    expect(config.stateDir).toBe("/var/lib/reaforge");
    expect(config.reportsDir).toBe("/var/lib/reaforge/reports");
    expect(config.reaCommand).toBe("/usr/bin/rea");
    expect(config.reaArgs).toEqual(["serve", "--stdio"]);
    expect(config.reaCwd).toBe(resolve("relative-cwd"));
    expect(config.reaTimeoutMs).toBe(120_000);
    expect(config.maxOutputChars).toBe(10_000);
    expect(config.maxStoredEvidence).toBe(50);
    expect(config.maxGraphNodes).toBe(500);
    expect(config.maxGraphEdges).toBe(600);
  });

  it("rejects malformed arg/env JSON instead of silently ignoring it", () => {
    expect(() => loadConfig({ REA_MCP_ARGS: "not-json" })).toThrowError(/REA_MCP_ARGS/u);
    expect(() => loadConfig({ REA_MCP_ARGS: '["ok", 1]' })).toThrowError(/REA_MCP_ARGS/u);
    expect(() => loadConfig({ REA_MCP_ENV_JSON: "[]" })).toThrowError(/REA_MCP_ENV_JSON/u);
    expect(() =>
      loadConfig({ REA_MCP_ENV_JSON: '{"REA_JADX_MCP_JAR": 1}' }),
    ).toThrowError(/REA_MCP_ENV_JSON/u);
  });

  it("falls back for non-positive numeric limits", () => {
    const config = loadConfig({
      REAFORGE_MAX_OUTPUT_CHARS: "0",
      REAFORGE_REA_TIMEOUT_MS: "-5",
    });
    expect(config.maxOutputChars).toBe(24_000);
    expect(config.reaTimeoutMs).toBe(600_000);
  });
});
