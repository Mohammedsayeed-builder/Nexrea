#!/usr/bin/env node
/**
 * REAforge connector: register the installed MCP server with local AI clients.
 *
 * This script only writes client MCP configuration files (with backups) or
 * invokes a client's own `mcp add` command. It never starts an analysis and
 * never touches an APK.
 */
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER_KEY = "reaforge";
const DISPLAY = "REAforge";
const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const args = process.argv.slice(2);
const flags = new Set(args.filter((item) => item.startsWith("--")));
const positional = args.filter((item) => !item.startsWith("--"));
const command = positional[0] ?? "help";
const target = positional[1] ?? null;

const home = process.env.REAFORGE_HOME ?? PACKAGE_ROOT;
const combined =
  flags.has("--combined") ||
  process.env.REAFORGE_COMBINED === "1" ||
  process.env.REAFORGE_COMBINED === "true";
const project = flags.has("--project");
const serverFile = combined ? "combined-main.js" : "reader-main.js";
const serverPath = join(home, "dist", "server", serverFile);
const nodePath = process.execPath;

const ENV_KEYS = [
  "JAVA_HOME",
  "PATH",
  "REA_JADX_MCP_JAR",
  "REA_JADX_HEAP_MIB",
  "REA_JADX_ACTIVE_PROCESSOR_COUNT",
  "REA_JADX_OPERATION_TIMEOUT_MS",
  "REA_APKTOOL_COMMAND",
  "REA_ADB_COMMAND",
  "REA_FRIDA_COMMAND",
  "REA_JEB_MCP_URL",
  "REA_MCP_COMMAND",
  "REA_MCP_ARGS",
  "REA_MCP_CWD",
  "REA_MCP_ENV_JSON",
  "ANDROID_HOME",
  "ANDROID_SDK_ROOT",
];

const mcpEnv = () => {
  const env = {};
  for (const key of ENV_KEYS) {
    const value = process.env[key];
    if (value !== undefined && value !== "") env[key] = value;
  }
  return env;
};

const entry = () => ({
  command: nodePath,
  args: [serverPath],
  ...(Object.keys(mcpEnv()).length > 0 ? { env: mcpEnv() } : {}),
});

const json = (value) => JSON.stringify(value, null, 2);
const print = (value) => process.stdout.write(`${typeof value === "string" ? value : json(value)}\n`);

function fail(message) {
  process.stderr.write(`[${DISPLAY}] ${message}\n`);
  process.exit(1);
}

function quoteToml(value) {
  return `"${String(value).replace(/\\/gu, "\\\\").replace(/"/gu, '\\"')}"`;
}

function tomlBlock() {
  const env = mcpEnv();
  const lines = [
    `# >>> ${SERVER_KEY} (managed by reaforge-connect) >>>`,
    `[mcp_servers.${SERVER_KEY}]`,
    `command = ${quoteToml(nodePath)}`,
    `args = [${quoteToml(serverPath)}]`,
  ];
  if (Object.keys(env).length > 0) {
    lines.push("", `[mcp_servers.${SERVER_KEY}.env]`);
    for (const [key, value] of Object.entries(env)) {
      lines.push(`${quoteToml(key)} = ${quoteToml(value)}`);
    }
  }
  lines.push(`# <<< ${SERVER_KEY} <<<`);
  return `${lines.join("\n")}\n`;
}

async function readJsonConfig(file) {
  if (!existsSync(file)) return {};
  const text = await readFile(file, "utf8");
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text);
  } catch (error) {
    fail(
      `${file} is not plain JSON (${error.message}). Refusing to rewrite it. ` +
        `Merge this entry manually:\n${json({ mcpServers: { [SERVER_KEY]: entry() } })}`,
    );
  }
}

async function backup(file) {
  if (!existsSync(file)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/gu, "-");
  const path = `${file}.reaforge-${stamp}.bak`;
  await copyFile(file, path);
  return path;
}

async function writeAtomic(file, content) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(temporary, content, { mode: 0o600 });
  await rename(temporary, file);
}

async function writeJsonConfig(file, value, label) {
  const existing = await readJsonConfig(file);
  const backupPath = await backup(file);
  existing.mcpServers ??= {};
  existing.mcpServers[SERVER_KEY] = value;
  await writeAtomic(file, `${json(existing)}\n`);
  console.log(`[${DISPLAY}] ${label}: ${file}`);
  if (backupPath) console.log(`[${DISPLAY}] backup: ${backupPath}`);
}

async function writeTomlConfig(file, label) {
  let text = existsSync(file) ? await readFile(file, "utf8") : "";
  const block = tomlBlock();
  if (text.includes(`# >>> ${SERVER_KEY} (managed by reaforge-connect) >>>`)) {
    text = text.replace(
      new RegExp(`# >>> ${SERVER_KEY} \\(managed by reaforge-connect\\) >>>[\\s\\S]*?# <<< ${SERVER_KEY} <<<\\n?`, "u"),
      block,
    );
  } else if (new RegExp(`^\\[mcp_servers\\.${SERVER_KEY}\\]`, "mu").test(text)) {
    fail(
      `${file} already contains [mcp_servers.${SERVER_KEY}] without a managed marker. ` +
        `Remove it first or merge this block manually:\n${block}`,
    );
  } else {
    text = `${text.replace(/\s*$/u, "")}\n\n${block}`;
  }
  const backupPath = await backup(file);
  await writeAtomic(file, text);
  console.log(`[${DISPLAY}] ${label}: ${file}`);
  if (backupPath) console.log(`[${DISPLAY}] backup: ${backupPath}`);
}

function run(commandName, commandArgs) {
  const result = spawnSync(commandName, commandArgs, {
    stdio: "inherit",
    env: process.env,
    // Windows client launchers are usually .cmd shims; CreateProcess needs a shell.
    shell: platform() === "win32",
  });
  if (result.error) fail(`Could not run ${commandName}: ${result.error.message}`);
  if (result.status !== 0) fail(`${commandName} exited with status ${result.status}`);
}

function envArgs(style) {
  const result = [];
  for (const [key, value] of Object.entries(mcpEnv())) {
    if (style === "claude") result.push("-e", `${key}=${value}`);
    else result.push("--env", `${key}=${value}`);
  }
  return result;
}

function opencode() {
  if (!existsSync(serverPath)) fail(`Server not found at ${serverPath}. Run the REAforge installer first.`);
  run("opencode", [
    "mcp",
    "add",
    "--global",
    ...envArgs("opencode"),
    SERVER_KEY,
    "--",
    nodePath,
    serverPath,
  ]);
  console.log(`[${DISPLAY}] OpenCode: added global MCP server '${SERVER_KEY}'.`);
}

function claude() {
  if (!existsSync(serverPath)) fail(`Server not found at ${serverPath}. Run the REAforge installer first.`);
  run("claude", [
    "mcp",
    "add",
    "--scope",
    "user",
    SERVER_KEY,
    ...envArgs("claude"),
    "--",
    nodePath,
    serverPath,
  ]);
  console.log(`[${DISPLAY}] Claude Code: added user-scoped MCP server '${SERVER_KEY}'.`);
}

async function cursor() {
  const file = project
    ? join(process.cwd(), ".cursor", "mcp.json")
    : join(homedir(), ".cursor", "mcp.json");
  await writeJsonConfig(file, entry(), "Cursor/Grok Build");
}

async function windsurf() {
  await writeJsonConfig(
    join(homedir(), ".codeium", "windsurf", "mcp_config.json"),
    entry(),
    "Windsurf",
  );
}

async function gemini() {
  await writeJsonConfig(join(homedir(), ".gemini", "settings.json"), entry(), "Gemini CLI");
}

async function codex() {
  await writeTomlConfig(join(homedir(), ".codex", "config.toml"), "Codex CLI");
}

async function vscode() {
  // Native Copilot configuration: workspace-root .mcp.json, portable mcpServers.
  const file = join(process.cwd(), ".mcp.json");
  const existing = await readJsonConfig(file);
  const backupPath = await backup(file);
  existing.mcpServers ??= {};
  existing.mcpServers[SERVER_KEY] = {
    type: "stdio",
    ...entry(),
    tools: ["*"],
  };
  await writeAtomic(file, `${json(existing)}\n`);
  console.log(`[${DISPLAY}] VS Code/Copilot (portable): ${file}`);
  if (backupPath) console.log(`[${DISPLAY}] backup: ${backupPath}`);
}

async function vscodeEditor() {
  // Legacy editor-managed format read by the VS Code Local harness.
  const file = join(process.cwd(), ".vscode", "mcp.json");
  const existing = await readJsonConfig(file);
  const backupPath = await backup(file);
  existing.servers ??= {};
  existing.servers[SERVER_KEY] = {
    type: "stdio",
    ...entry(),
  };
  await writeAtomic(file, `${json(existing)}\n`);
  console.log(`[${DISPLAY}] VS Code editor-managed: ${file}`);
  console.log(`[${DISPLAY}] For the Copilot harness, use: reaforge-connect install vscode`);
  if (backupPath) console.log(`[${DISPLAY}] backup: ${backupPath}`);
}

async function claudeDesktop() {
  const file =
    platform() === "darwin"
      ? join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json")
      : platform() === "win32"
        ? join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Claude", "claude_desktop_config.json")
        : join(homedir(), ".config", "Claude", "claude_desktop_config.json");
  await writeJsonConfig(file, entry(), "Claude Desktop");
}

function printConfig(which) {
  const base = entry();
  if (which === "vscode" || which === "copilot") {
    print({ mcpServers: { [SERVER_KEY]: { type: "stdio", ...base, tools: ["*"] } } });
    return;
  }
  if (which === "vscode-editor") {
    print({ servers: { [SERVER_KEY]: { type: "stdio", ...base } } });
    return;
  }
  if (which === "opencode") {
    print({
      $schema: "https://opencode.ai/config.json",
      mcp: {
        servers: {
          [SERVER_KEY]: {
            type: "local",
            command: [nodePath, serverPath],
            enabled: true,
            ...(Object.keys(mcpEnv()).length > 0 ? { environment: mcpEnv() } : {}),
          },
        },
      },
    });
    return;
  }
  if (which === "codex" || which === "codex-toml") {
    print(tomlBlock());
    return;
  }
  print({ mcpServers: { [SERVER_KEY]: base } });
}

function doctor() {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  const major = Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);
  add("node >= 22", major >= 22, `node ${process.version} at ${nodePath}`);
  add("server build", existsSync(serverPath), serverPath);
  const realHome = existsSync(home) ? realpathSync(home) : home;
  const reaCandidates = [
    join(home, "node_modules", "rea-agents", "package.json"),
    join(home, "..", "rea-agents", "package.json"),
    join(realHome, "node_modules", "rea-agents", "package.json"),
    join(realHome, "..", "rea-agents", "package.json"),
  ];
  const reaPath = reaCandidates.find((candidate) => existsSync(candidate));
  add(
    "REA dependency",
    Boolean(reaPath),
    reaPath ? join(reaPath, "..") : join(home, "node_modules", "rea-agents"),
  );
  const jadx = process.env.REA_JADX_MCP_JAR;
  add("JADX jar (REA_JADX_MCP_JAR)", Boolean(jadx && existsSync(jadx)), jadx ?? "not set");
  const apktool = process.env.REA_APKTOOL_COMMAND;
  add("Apktool (REA_APKTOOL_COMMAND)", Boolean(apktool && existsSync(apktool)), apktool ?? "not set");
  const java = spawnSync("java", ["-version"], { encoding: "utf8" });
  add("Java", java.status === 0, java.stderr?.split("\n")[0] ?? "not found");
  for (const item of checks) {
    console.log(`${item.ok ? "OK  " : "WARN"}  ${item.name}: ${item.detail}`);
  }
  console.log(`\nMode: ${combined ? "combined (all upstream REA tools + reader)" : "reader-only"}`);
  console.log(`Server: ${serverPath}`);
  console.log(`State:  ${process.env.REAFORGE_STATE_DIR ?? join(homedir(), ".local", "state", "reaforge")}`);
  const core = checks.filter((item) =>
    ["node >= 22", "server build", "REA dependency"].includes(item.name),
  );
  if (!core.every((item) => item.ok)) process.exitCode = 1;
}

function onPath(binary) {
  const path = process.env.PATH ?? "";
  const extensions =
    platform() === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  return path
    .split(delimiter)
    .filter(Boolean)
    .some((directory) => extensions.some((extension) => existsSync(join(directory, `${binary}${extension}`))));
}

async function list() {
  const clients = [
    ["opencode", "OpenCode", "opencode"],
    ["claude", "Claude Code", "claude"],
    ["cursor", "Cursor/Grok Build", "cursor"],
    ["codex", "Codex CLI", "codex"],
    ["gemini", "Gemini CLI", "gemini"],
    ["vscode", "VS Code/Copilot", "code"],
    ["windsurf", "Windsurf", "windsurf"],
  ];
  for (const [id, label, binary] of clients) {
    const found = onPath(binary);
    console.log(`${found ? "found " : "  -   "} ${id.padEnd(10)} ${label}`);
  }
  console.log(`\nInstall one: reaforge-connect install <client>`);
  console.log(`Print JSON:  reaforge-connect print [opencode|vscode|codex]`);
}

function usage() {
  console.log(`REAforge connector

Usage:
  reaforge-connect list
  reaforge-connect install <client> [--project] [--combined]
  reaforge-connect print [opencode|vscode|vscode-editor|codex|json] [--combined]
  reaforge-connect doctor [--combined]

Clients:
  opencode        OpenCode global config (opencode mcp add --global)
  claude          Claude Code user scope (claude mcp add --scope user)
  cursor          ~/.cursor/mcp.json (or .cursor/mcp.json with --project)
  codex           ~/.codex/config.toml
  gemini          ~/.gemini/settings.json
  vscode          workspace .mcp.json (Copilot portable mcpServers)
  vscode-editor   workspace .vscode/mcp.json (editor-managed servers)
  windsurf        ~/.codeium/windsurf/mcp_config.json
  claude-desktop  Claude Desktop config
  json            Print a generic mcpServers JSON snippet

Environment:
  REAFORGE_HOME       Install directory (default ~/.local/share/reaforge)
  REAFORGE_COMBINED=1  Use the combined server (302 tools) instead of reader-only (17)
  REA_JADX_MCP_JAR, REA_APKTOOL_COMMAND, REA_JADX_OPERATION_TIMEOUT_MS
                      Forwarded into the client MCP configuration
`);
}

if (!existsSync(serverPath) && command !== "help" && command !== "print" && command !== "doctor") {
  fail(`Server not found at ${serverPath}. Run: curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh | bash`);
}

switch (command) {
  case "list":
    await list();
    break;
  case "install":
    if (target === null) fail("Missing client. Try: reaforge-connect install opencode");
    if (target === "opencode") opencode();
    else if (target === "claude") claude();
    else if (target === "cursor") await cursor();
    else if (target === "codex") await codex();
    else if (target === "gemini") await gemini();
    else if (target === "vscode" || target === "copilot") await vscode();
    else if (target === "vscode-editor") await vscodeEditor();
    else if (target === "windsurf") await windsurf();
    else if (target === "claude-desktop") await claudeDesktop();
    else if (target === "json") printConfig("json");
    else fail(`Unknown client '${target}'. Try: reaforge-connect list`);
    break;
  case "print":
    printConfig(target ?? "json");
    break;
  case "doctor":
    doctor();
    break;
  case "help":
  case "--help":
  case "-h":
    usage();
    break;
  default:
    usage();
    process.exitCode = 1;
}
