import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";

export const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const FIXTURES_DIR =
  process.env.REAFORGE_FIXTURES_DIR ?? join(tmpdir(), "opencode", "apk_reader", "fixtures");
export const API_DEMOS_APK = join(FIXTURES_DIR, "ApiDemos-debug.apk");
export const API_DEMOS_SHA256 =
  "a9eecf37b26cd084855c530db81c2bb1b91f4c1b095a04f47aa7c20e2791f686";
export const JADX_JAR = join(FIXTURES_DIR, "jadx-headless-mcp-0.8.0-all.jar");
export const APKTOOL_COMMAND = join(FIXTURES_DIR, "apktool");

export function assertFixturesPresent(): void {
  const missing = [API_DEMOS_APK, JADX_JAR, APKTOOL_COMMAND].filter(
    (path) => !existsSync(path),
  );
  if (missing.length > 0) {
    throw new Error(
      `Real integration fixtures are missing: ${missing.join(", ")}. Set REAFORGE_FIXTURES_DIR to a directory containing the verified ApiDemos APK, the JADX 0.8.0 all-JAR and the Apktool launcher.`,
    );
  }
}

export async function temporaryDirectory(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), `${prefix}-`));
}

export function serverEnv(options: {
  stateDir: string;
  reportsDir: string;
  overrides?: Record<string, string>;
}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  Object.assign(env, {
    HOME: process.env.HOME ?? "/root",
    REA_JADX_MCP_JAR: JADX_JAR,
    REA_APKTOOL_COMMAND: APKTOOL_COMMAND,
    REA_JADX_HEAP_MIB: process.env.REA_JADX_HEAP_MIB ?? "1406",
    REA_JADX_OPERATION_TIMEOUT_MS:
      process.env.REA_JADX_OPERATION_TIMEOUT_MS ?? "600000",
    REAFORGE_STATE_DIR: options.stateDir,
    REAFORGE_REPORTS_DIR: options.reportsDir,
    ...options.overrides,
  });
  return env;
}

export async function connectStdio(options: {
  command: string;
  args: readonly string[];
  env: Record<string, string>;
  name: string;
}): Promise<Client> {
  const transport = new StdioClientTransport({
    command: options.command,
    args: [...options.args],
    env: options.env,
    stderr: process.env.REAFORGE_TEST_STDERR === "1" ? "inherit" : "ignore",
  });
  const client = new Client({ name: options.name, version: "1.0.0" });
  await client.connect(transport, { timeout: 120_000 });
  return client;
}

export async function connectReader(
  command: string,
  env: Record<string, string>,
): Promise<Client> {
  return connectStdio({
    command,
    args: [join(PROJECT_ROOT, "dist/server/reader-main.js")],
    env,
    name: "reaforge-integration",
  });
}

export async function connectCombined(
  command: string,
  env: Record<string, string>,
): Promise<Client> {
  return connectStdio({
    command,
    args: [join(PROJECT_ROOT, "dist/server/combined-main.js")],
    env,
    name: "reaforge-combined-integration",
  });
}

export async function connectRea(command: string, env: Record<string, string>): Promise<Client> {
  return connectStdio({
    command,
    args: [join(PROJECT_ROOT, "node_modules/rea-agents/scripts/rea.mjs"), "mcp"],
    env,
    name: "rea-direct-integration",
  });
}

export async function listAllTools(client: Client): Promise<Tool[]> {
  const tools: Tool[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    pages += 1;
    if (pages > 50) throw new Error("tools/list pagination exceeded 50 pages");
    const page = await client.listTools(cursor === undefined ? {} : { cursor }, {
      timeout: 120_000,
    });
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return tools;
}

export function errorCode(result: CallToolResult): string | null {
  const structured = result.structuredContent;
  if (structured !== null && typeof structured === "object" && !Array.isArray(structured)) {
    const error = (structured as Record<string, unknown>).error;
    if (error !== null && typeof error === "object" && !Array.isArray(error)) {
      const code = (error as Record<string, unknown>).code;
      if (typeof code === "string") return code;
    }
  }
  for (const item of result.content) {
    if (item.type !== "text") continue;
    try {
      const parsed = JSON.parse(item.text) as unknown;
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        const error = (parsed as Record<string, unknown>).error;
        if (error !== null && typeof error === "object" && !Array.isArray(error)) {
          const code = (error as Record<string, unknown>).code;
          if (typeof code === "string") return code;
        }
      }
    } catch {
      // Non-JSON text is not an error envelope.
    }
  }
  return null;
}

export const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
