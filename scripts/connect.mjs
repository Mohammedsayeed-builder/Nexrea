#!/usr/bin/env node
/**
 * Nexrea connector: register the installed MCP server with local AI clients.
 *
 * This script only writes client MCP configuration files (with backups) or
 * invokes a client's own `mcp add` command. It never starts an analysis and
 * never touches an APK.
 */
import { spawnSync } from "node:child_process";
import { closeSync, createReadStream, createWriteStream, existsSync, openSync, realpathSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { isatty } from "node:tty";
import { fileURLToPath } from "node:url";

const SERVER_KEY = "nexrea";
const DISPLAY = "Nexrea";
const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const args = process.argv.slice(2);
const flags = new Set(args.filter((item) => item.startsWith("--")));
const positional = args.filter((item) => !item.startsWith("--"));
const command = positional[0] ?? "menu";
const target = positional[1] ?? null;
const SELF = fileURLToPath(import.meta.url);
const noColor =
  flags.has("--no-tui") ||
  process.env.NEXREA_NO_TUI === "1" ||
  process.env.NO_COLOR !== undefined;

const home = process.env.NEXREA_HOME ?? PACKAGE_ROOT;
const combined =
  flags.has("--combined") ||
  process.env.NEXREA_COMBINED === "1" ||
  process.env.NEXREA_COMBINED === "true";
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
    `# >>> ${SERVER_KEY} (managed by nexrea-connect) >>>`,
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
  const path = `${file}.nexrea-${stamp}.bak`;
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
  if (text.includes(`# >>> ${SERVER_KEY} (managed by nexrea-connect) >>>`)) {
    text = text.replace(
      new RegExp(`# >>> ${SERVER_KEY} \\(managed by nexrea-connect\\) >>>[\\s\\S]*?# <<< ${SERVER_KEY} <<<\\n?`, "u"),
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
  if (!existsSync(serverPath)) fail(`Server not found at ${serverPath}. Run the Nexrea installer first.`);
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
  if (!existsSync(serverPath)) fail(`Server not found at ${serverPath}. Run the Nexrea installer first.`);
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
  console.log(`[${DISPLAY}] For the Copilot harness, use: nexrea-connect install vscode`);
  if (backupPath) console.log(`[${DISPLAY}] backup: ${backupPath}`);
}

function claudeDesktopPath() {
  return platform() === "darwin"
    ? join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json")
    : platform() === "win32"
      ? join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Claude", "claude_desktop_config.json")
      : join(homedir(), ".config", "Claude", "claude_desktop_config.json");
}

async function claudeDesktop() {
  await writeJsonConfig(claudeDesktopPath(), entry(), "Claude Desktop");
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
  console.log(`State:  ${process.env.NEXREA_STATE_DIR ?? join(homedir(), ".local", "state", "nexrea")}`);
  const core = checks.filter((item) =>
    ["node >= 22", "server build", "REA dependency"].includes(item.name),
  );
  const analysisReady = checks
    .filter((item) => ["JADX jar (REA_JADX_MCP_JAR)", "Java"].includes(item.name))
    .every((item) => item.ok);
  console.log(
    `\nAPK analysis readiness: ${analysisReady ? "ready" : "NOT READY (nexrea_analyze will fail with REA_PROVIDER_UNAVAILABLE until REA_JADX_MCP_JAR and Java are available)"}`,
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

const CLIENTS = [
  {
    id: "opencode",
    label: "OpenCode",
    binary: "opencode",
    detect: () => onPath("opencode"),
  },
  {
    id: "claude",
    label: "Claude Code",
    binary: "claude",
    detect: () => onPath("claude"),
  },
  {
    id: "cursor",
    label: "Cursor / Grok Build",
    detect: () =>
      existsSync(
        project
          ? join(process.cwd(), ".cursor", "mcp.json")
          : join(homedir(), ".cursor", "mcp.json"),
      ),
  },
  {
    id: "codex",
    label: "Codex CLI",
    detect: () => onPath("codex") || existsSync(join(homedir(), ".codex")),
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    detect: () => onPath("gemini") || existsSync(join(homedir(), ".gemini")),
  },
  {
    id: "vscode",
    label: "VS Code / Copilot",
    detect: () =>
      onPath("code") ||
      onPath("code-insiders") ||
      existsSync(join(process.cwd(), ".vscode")),
  },
  {
    id: "windsurf",
    label: "Windsurf",
    detect: () =>
      onPath("windsurf") || existsSync(join(homedir(), ".codeium", "windsurf")),
  },
  {
    id: "claude-desktop",
    label: "Claude Desktop",
    detect: () => existsSync(claudeDesktopPath()),
  },
];

async function list() {
  for (const client of CLIENTS) {
    const found = client.detect();
    console.log(`${found ? "found " : "  -   "} ${client.id.padEnd(14)} ${client.label}`);
  }
  console.log(`\nInstall one: nexrea-connect install <client>`);
  console.log(`Interactive: nexrea-connect menu`);
  console.log(`Print JSON:  nexrea-connect print [opencode|vscode|codex]`);
}

function tryOpenTty(path, flags) {
  try {
    return openSync(path, flags);
  } catch {
    return null;
  }
}

function openMenuIO() {
  if (process.stdin.isTTY && process.stdout.isTTY) {
    return {
      input: process.stdin,
      output: process.stdout,
      stdio: "inherit",
      close: () => {},
    };
  }
  const windows = platform() === "win32";
  const inputPath = windows ? "CONIN$" : "/dev/tty";
  const outputPath = windows ? "CONOUT$" : "/dev/tty";
  const inputFd = tryOpenTty(inputPath, "r");
  const outputFd = tryOpenTty(outputPath, "w");
  if (inputFd === null || outputFd === null) {
    if (inputFd !== null) closeSync(inputFd);
    if (outputFd !== null) closeSync(outputFd);
    return null;
  }
  const input = createReadStream(inputPath, { fd: inputFd });
  const output = createWriteStream(outputPath, { fd: outputFd });
  output.isTTY = isatty(outputFd);
  input.on("error", () => {});
  output.on("error", () => {});
  let closed = false;
  return {
    input,
    output,
    stdio: [inputFd, outputFd, outputFd],
    close() {
      if (closed) return;
      closed = true;
      input.destroy();
      output.destroy();
    },
  };
}

const DRAGON_FRAMES = [
`      \\||/       Nexrea __VERSION__
      |  @___oo  Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;`,
`      \\||/       Nexrea __VERSION__
      |  O___oo~ Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;~`,
`      \\||/       Nexrea __VERSION__
      |  O___oO~~ Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;~~`,
`      \\||/       Nexrea __VERSION__
      |  o___oo~* Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;~~`,
`      \\||/       Nexrea __VERSION__
      |  -___oo  Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;~`,
`      \\||/       Nexrea __VERSION__
      |  @___oo* Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;`,
`      \\||/       Nexrea __VERSION__
      |  O___oo~ Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;`,
`      \\||/       Nexrea __VERSION__
      |  @___oo  Static Android analysis for MCP
    /\\  /\\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\\) ^\\/ _)
   )   /^\\/   _)
   )   _ /  / _)
/\\  )/\\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \\)___)\\
 | \\____(      )___) )___
  \\______(_______;;; __;;;`,
];

const paint = (enabled, code, text) =>
  enabled ? `\x1b[${code}m${text}\x1b[0m` : text;

const MENU_ANIMATION_MS = 80;

function renderMenu(version, color, frame = DRAGON_FRAMES.length - 1) {
  const c = (code, text) => paint(color, code, text);
  const art = DRAGON_FRAMES[frame].replace("__VERSION__", version);
  const rows = CLIENTS.map((client, index) => {
    const status = client.detect() ? c("32", "found") : c("2", "not detected");
    return `   ${String(index + 1).padStart(2)}. ${client.label.padEnd(20)} ${status}`;
  });
  return [
    "",
    `  ${c("36", "\\||/")}  ${c("1", "Nexrea")} ${c("32", version)} ${c("2", "client setup")}`,
    `        ${c("35", "Created by Mohammed Sayeed")}`,
    "",
    c("36", art),
    "  Choose a client to register the installed MCP server:",
    "",
    ...rows,
    `    j. ${"Print the JSON configuration".padEnd(20)} ${c("2", "copy/paste")}`,
    `    q. ${"Skip for now".padEnd(20)}`,
    "",
  ].join("\n");
}

async function animateMenu(io, version, color) {
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let previous = renderMenu(version, color, 0);
  io.output.write("\x1b[?25l");
  try {
    io.output.write(previous);
    for (let frame = 1; frame < DRAGON_FRAMES.length; frame++) {
      await delay(MENU_ANIMATION_MS);
      const lines = previous.split("\n").length - 1;
      const next = renderMenu(version, color, frame);
      io.output.write(`\x1b[${lines}A\r\x1b[J${next}`);
      previous = next;
    }
  } finally {
    io.output.write("\x1b[?25h");
  }
}

async function ask(rl, prompt, timeoutMs = 0) {
  try {
    const options = timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : undefined;
    return await rl.question(prompt, options);
  } catch {
    return null;
  }
}

async function menu() {
  let version = "unknown";
  try {
    const pkg = JSON.parse(await readFile(join(PACKAGE_ROOT, "package.json"), "utf8"));
    if (typeof pkg.version === "string") version = pkg.version;
  } catch {
    // The server guard above already reports a missing install.
  }
  const io = openMenuIO();
  if (io === null) {
    process.stdout.write(renderMenu(version, false));
    process.stdout.write(
      "  No interactive terminal is available. Run `nexrea-connect menu` in a terminal to connect a client.\n",
    );
    return;
  }
  const color =
    Boolean(io.output.isTTY) &&
    !noColor &&
    process.env.NO_COLOR === undefined &&
    process.env.TERM !== "dumb";
  const reduction =
    process.env.NEXREA_NO_ANIMATION === "1" || Boolean(process.env.CI);
  let rl = null;
  let connectMore = true;
  let firstMenu = true;
  try {
    while (connectMore) {
      if (firstMenu && color && !reduction) {
        await animateMenu(io, version, color);
      } else {
        io.output.write(renderMenu(version, color));
      }
      firstMenu = false;
      if (rl === null) {
        rl = createInterface({ input: io.input, output: io.output, terminal: true });
      }
      const answer = await ask(rl, "  Select a client [1-8], j, or q: ", 300_000);
      if (answer === null) {
        io.output.write("\n  No selection received; leaving client setup.\n");
        break;
      }
      const choice = answer.trim().toLowerCase();
      if (choice === "" || choice === "q" || choice === "skip") {
        io.output.write("  Skipped. Run `nexrea-connect menu` any time.\n");
        break;
      }
      if (choice === "j") {
        spawnSync(process.execPath, [SELF, "print", "json"], {
          stdio: io.stdio,
          env: process.env,
        });
        continue;
      }
      const numeric = Number.parseInt(choice, 10);
      const client =
        CLIENTS.find(
          (item) => item.id === choice || item.label.toLowerCase() === choice,
        ) ?? (Number.isInteger(numeric) ? CLIENTS[numeric - 1] : undefined);
      if (client === undefined) {
        io.output.write(`  Unknown choice '${answer.trim()}'. Enter 1-8, j, or q.\n\n`);
        continue;
      }
      if (
        (client.id === "opencode" || client.id === "claude") &&
        !onPath(client.binary)
      ) {
        io.output.write(
          `  ${client.binary} is not on PATH. Install ${client.label} first, then rerun the menu.\n\n`,
        );
        continue;
      }
      const result = spawnSync(
        process.execPath,
        [
          SELF,
          "install",
          client.id,
          ...(combined ? ["--combined"] : []),
          ...(project ? ["--project"] : []),
        ],
        { stdio: io.stdio, env: process.env },
      );
      if (result.error) {
        io.output.write(`  Could not start the connector: ${result.error.message}\n\n`);
        continue;
      }
      if (result.status !== 0) {
        io.output.write(
          `  ${client.label} was not connected (exit ${result.status ?? "unknown"}).\n\n`,
        );
        continue;
      }
      const again = await ask(rl, "\n  Connect another client? [y/N] ", 300_000);
      connectMore = again !== null && /^y(es)?$/iu.test(again.trim());
      if (!connectMore) {
        io.output.write("  Done. `nexrea-connect list` shows configured clients.\n");
      }
    }
  } finally {
    rl?.close();
    io.close();
  }
}

function usage() {
  console.log(`Nexrea connector

Usage:
  nexrea-connect menu
  nexrea-connect list
  nexrea-connect install <client> [--project] [--combined]
  nexrea-connect print [opencode|vscode|vscode-editor|codex|json] [--combined]
  nexrea-connect doctor [--combined]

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
  NEXREA_HOME       Install directory (default ~/.local/share/nexrea)
  NEXREA_COMBINED=1  Use the combined server (302 tools) instead of reader-only (17)
  NEXREA_NO_CONNECT=1
                      Do not open the client menu automatically after install
  REA_JADX_MCP_JAR, REA_APKTOOL_COMMAND, REA_JADX_OPERATION_TIMEOUT_MS
                      Forwarded into the client MCP configuration
`);
}

if (flags.has("--help") || flags.has("-h") || command === "help" || command === "-h") {
  usage();
  process.exit(0);
}

if (!existsSync(serverPath) && command !== "print" && command !== "doctor") {
  fail(`Server not found at ${serverPath}. Run: curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/Nexrea/main/scripts/install.sh | bash`);
}

switch (command) {
  case "menu":
    await menu();
    break;
  case "list":
    await list();
    break;
  case "install":
    if (target === null) fail("Missing client. Try: nexrea-connect install opencode");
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
    else fail(`Unknown client '${target}'. Try: nexrea-connect list`);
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
