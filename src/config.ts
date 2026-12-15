import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface ReaderConfig {
  readonly stateDir: string;
  readonly reportsDir: string;
  readonly reaCommand: string;
  readonly reaArgs: readonly string[];
  readonly reaCwd: string | null;
  readonly reaEnv: Readonly<Record<string, string>>;
  readonly reaTimeoutMs: number;
  readonly maxOutputChars: number;
  readonly maxStoredEvidence: number;
  readonly maxGraphNodes: number;
  readonly maxGraphEdges: number;
}

const REA_SCRIPT = fileURLToPath(
  new URL("../node_modules/rea-agents/scripts/rea.mjs", import.meta.url),
);

const positiveInt = (value: string | undefined, fallback: number): number => {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

function parseArgs(value: string | undefined): string[] | null {
  if (value === undefined || value.trim() === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("REA_MCP_ARGS must be a JSON array of strings");
  }
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
    throw new Error("REA_MCP_ARGS must be a JSON array of strings");
  }
  return parsed as string[];
}

function parseEnv(value: string | undefined): Record<string, string> {
  if (value === undefined || value.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("REA_MCP_ENV_JSON must be a JSON object of string values");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("REA_MCP_ENV_JSON must be a JSON object of string values");
  }
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof item !== "string") {
      throw new Error(`REA_MCP_ENV_JSON value for ${key} must be a string`);
    }
    result[key] = item;
  }
  return result;
}

const DEFAULT_ENV_KEYS = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TMPDIR",
  "TMP",
  "TEMP",
  "JAVA_HOME",
  "JDK_JAVA_OPTIONS",
  "_JAVA_OPTIONS",
  "JAVA_TOOL_OPTIONS",
  "REA_JADX_MCP_JAR",
  "REA_JADX_HEAP_MIB",
  "REA_JADX_ACTIVE_PROCESSOR_COUNT",
  "REA_JADX_OPERATION_TIMEOUT_MS",
  "REA_APKTOOL_COMMAND",
  "REA_ADB_COMMAND",
  "REA_FRIDA_COMMAND",
  "REA_JEB_MCP_URL",
  "REA_JEB_MCP_TOKEN",
  "ANDROID_HOME",
  "ANDROID_SDK_ROOT",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_STATE_HOME",
  "NO_COLOR",
];

export function loadConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ReaderConfig {
  const home = env.HOME ?? homedir();
  const stateDir = resolve(
    env.REAFORGE_STATE_DIR ?? join(home, ".local", "state", "reaforge"),
  );
  const reportsDir = resolve(env.REAFORGE_REPORTS_DIR ?? join(stateDir, "reports"));
  const command = env.REA_MCP_COMMAND?.trim();
  const args = parseArgs(env.REA_MCP_ARGS);
  const extraEnv = parseEnv(env.REA_MCP_ENV_JSON);

  const reaEnv: Record<string, string> = {};
  for (const key of DEFAULT_ENV_KEYS) {
    const value = env[key];
    if (value !== undefined) reaEnv[key] = value;
  }
  Object.assign(reaEnv, extraEnv);

  const reaCommand = command && command.length > 0 ? command : process.execPath;
  const reaArgs =
    args ??
    (command && command.length > 0
      ? ["mcp"]
      : [REA_SCRIPT, "mcp"]);

  const reaCwd = env.REA_MCP_CWD
    ? isAbsolute(env.REA_MCP_CWD)
      ? env.REA_MCP_CWD
      : resolve(env.REA_MCP_CWD)
    : null;

  return {
    stateDir,
    reportsDir,
    reaCommand,
    reaArgs,
    reaCwd,
    reaEnv,
    reaTimeoutMs: positiveInt(env.REAFORGE_REA_TIMEOUT_MS, 600_000),
    maxOutputChars: positiveInt(env.REAFORGE_MAX_OUTPUT_CHARS, 24_000),
    maxStoredEvidence: positiveInt(env.REAFORGE_MAX_STORED_EVIDENCE, 500),
    maxGraphNodes: positiveInt(env.REAFORGE_MAX_GRAPH_NODES, 2_000),
    maxGraphEdges: positiveInt(env.REAFORGE_MAX_GRAPH_EDGES, 4_000),
  };
}

export const config: ReaderConfig = loadConfig();
