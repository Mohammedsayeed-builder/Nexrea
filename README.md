# REAforge

**Static, evidence-led APK understanding over MCP.**

REAforge orchestrates the upstream [REA](https://github.com/morluto/rea) MCP
server instead of reimplementing decompilation. It turns REA Evidence into
bounded, summary-first, provenance-preserving analysis, findings, features,
graphs and reports that an AI client can safely page through.

It deliberately does **not** execute the APK, contact a device, or invoke ADB,
Frida or JEB from any `reaforge_*` tool.

[![REAforge detailed demo: what it does, how it scans, install, connect and tools](docs/demo-poster.png)](docs/demo.mp4)

*96-second captioned walkthrough with an original synthwave beat and generated
sound effects (no voice-over): what REAforge does → how it scans an APK → install
(dragon TUI) → connect a client → use it → all 17 reader / 302 combined tools →
evidence and safety → verified boundaries → command recap.
[Watch the MP4 with sound](docs/demo.mp4) · [poster](docs/demo-poster.png) ·
[storyboard and audio notes](docs/DEMO.md).*

[![REAforge quickstart: install and connect](docs/quickstart.gif)](docs/quickstart.mp4)

*30-second silent quickstart: one-line install → `reaforge-connect doctor` →
register OpenCode and Cursor. [Watch the MP4](docs/quickstart.mp4) ·
[poster](docs/quickstart-poster.png) · [all install methods](docs/INSTALL.md).*

```text
MCP client
   │  stdio (JSON-RPC)
   ├── reaforge (this project)          17 static reader tools
   │      └── MCP client ── stdio ── rea-agents 7.1.0 ── JADX / Apktool / …
   │                                      └── upstream Evidence (ev_…)
   └── reaforge-combined (optional)     all 285 upstream tools + the same 17
```

## Quick start

Linux / macOS / WSL:

```bash
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh | bash
```

Windows PowerShell:

```powershell
irm https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.ps1 | iex
```

The installer downloads the source archive, uses the prebuilt `dist` shipped
with it, installs production dependencies only, and links:

| Command | Purpose |
| --- | --- |
| `reaforge` | Reader-only MCP server (17 tools). |
| `reaforge-combined` | Combined server: 285 upstream REA tools + 17 reader tools (302). |
| `reaforge-connect` | Registers the server with a local AI client and prints configs. |

Then verify and connect one client:

```bash
reaforge-connect doctor
reaforge-connect install opencode     # or claude, cursor, codex, gemini, vscode, windsurf
```

The installer also opens an interactive **client setup menu** after it
finishes. It shows the dragon banner, detects installed clients, registers the
one you choose, and asks whether to connect another. Use `--no-connect` (or
`REAFORGE_NO_CONNECT=1`) for unattended installs, or run the menu later:

```bash
reaforge-connect menu
```

Install **and** register in one command:

```bash
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \
  | bash -s -- --client opencode
```

Use `--combined` to register the 302-tool server instead of the reader-only
server. The combined server also exposes REA's device/runtime surface
unchanged; the static-only guarantee applies only to `reaforge_*` tools.

### Other install methods

| Method | Command |
| --- | --- |
| npm (registry) | `npm install -g reaforge-mcp` (npm 12: add `--install-strategy=shallow`) |
| npm (from GitHub) | `npm install -g --allow-git=all --install-strategy=shallow --omit=optional github:Mohammedsayeed-builder/REAforge` |
| npx (registry, one-off) | `npx -y -p reaforge-mcp reaforge-connect doctor` |
| npx (from GitHub) | `npx -y --allow-git=all --install-strategy=shallow -p github:Mohammedsayeed-builder/REAforge reaforge-connect doctor` |
| Bun (registry) | `bun add -g reaforge-mcp` / `bunx reaforge-mcp` |
| Bun (from GitHub) | `bun add -g github:Mohammedsayeed-builder/REAforge` |
| pnpm (registry) | `pnpm add -g reaforge-mcp` / `pnpm dlx --package=reaforge-mcp reaforge-connect doctor` |
| pnpm (from GitHub) | `pnpm add -g github:Mohammedsayeed-builder/REAforge` |
| Homebrew | `brew install Mohammedsayeed-builder/reaforge/reaforge` |
| git | `git clone https://github.com/Mohammedsayeed-builder/REAforge.git` then `npm ci && npm run build` |

After any package-manager install, run `reaforge-connect menu` to choose a
client if the automatic menu was skipped. npm 12, pnpm and Bun block lifecycle
scripts by default; the install commands above still install the server. On
npm 12 the registry menu can be enabled with
`npm install -g --install-strategy=shallow --allow-scripts=reaforge-mcp reaforge-mcp`.

The `reaforge-mcp` npm registry package is published as
`reaforge-mcp@1.0.3`; the GitHub package specs remain available as
alternatives. For `1.0.3` the verification host executed registry installs with
Bun (including `bunx`), pnpm, and npm 12 (`--ignore-scripts`), the Bun
GitHub-spec install pinned to `v1.0.3`, the POSIX one-line installer, and the
published release archive. npm/pnpm GitHub-spec, git-clone and Homebrew
installs were executed against `1.0.1` and share the same code paths.
Interactive installers and the client menu animate the dragon banner
(`REAFORGE_NO_ANIMATION=1` shows the static banner; the POSIX installer and
menu also accept `--no-tui`). See [docs/INSTALL.md](docs/INSTALL.md) for every
method, offline installs, Windows PowerShell options, updates and
troubleshooting, and [docs/INSTALL-VERIFICATION.md](docs/INSTALL-VERIFICATION.md)
for the full executed matrix and unresolved host limitations.

## What it provides

- **One guided analysis flow.** `reaforge_analyze` admits a caller-selected
  APK, verifies its ZIP structure and SHA-256, and runs bounded static
  collection through REA: package/manifest facts, paged components, signing
  structure, artifact inventory, application graph, optional resources and
  JNI, Flutter indicators, and an optional feature question.
- **Evidence fidelity.** Every projected fact keeps upstream Evidence IDs,
  producing tool, subject digest, coverage and limitations. Evidence integrity
  is checked before a report is considered complete.
- **Epistemic labels.** Findings are explicitly `fact`, `derivation`,
  `hypothesis` or `unknown`. “Supported” means candidate code exists
  statically, never that the feature runs.
- **Bounded output.** Responses are paginated and summary-first. Oversized
  results are reported as truncated with explicit totals rather than silently
  cut. The default inline budget is 24,000 characters.
- **Transparent combined mode.** The combined server lists every upstream REA
  tool byte-for-byte ahead of the reader tools, proxies calls unchanged, and
  fails closed if a tool name would be shadowed.
- **Persistent analyses.** Analyses survive process restarts in a private state
  directory; JSON and Markdown dossiers are written with mode `0600`.
- **Static-only by construction.** No APK execution, no device bridge, no
  automatic URL fetching, no vulnerability or malware verdicts.

## How it scans an APK

`reaforge_analyze` runs one bounded static pipeline. Each stage is recorded as
a plan entry and emits progress; cancellation is forwarded to the upstream REA
call, and the APK is only ever read as a file, never installed or executed.

1. **Admit the file** (`validate.ts`). The path must be absolute, end in
   `.apk`, resolve to a regular file, be non-empty and at most 4 GiB, and begin
   with a ZIP local-file or end-of-central-directory signature. The reader then
   computes the file's SHA-256 and records size and digest as the target
   identity.
2. **Connect to REA** (`rea-agents@7.1.0 mcp` over stdio). The reader checks
   the 285-tool catalog, required tool contracts and schema fingerprints before
   collecting anything. Incompatible catalogs fail closed.
3. **Collect statically through REA.** `inspect_android_package` supplies
   manifest facts (package name, version, SDK levels, permissions); component
   declarations (activities, services, receivers, providers, intent filters,
   exported state) are paged from that retained Evidence. `inspect_apk_signature`
   records signing-block structure (schemes present; never `verified: true`),
   `inspect_artifact` inventories APK container entries, and
   `project_android_application_graph` adds the static application graph.
   Flutter indicators are derived from detected artifacts. In `deep` profile,
   REA's resource decoding (Apktool) and JNI/native inspection are enabled as
   well. JADX supplies class/method decompilation for inspected targets and
   feature candidates.
4. **Preserve Evidence.** Each projection keeps its upstream `ev_<64 hex>` ID,
   producing tool, subject digest, parent references, recorded locations and
   limitations. Raw provider payloads stay in the producing REA session; only a
   bounded Evidence index is persisted. Integrity is verified before a report
   is complete (unresolved Evidence references are reported, expected zero).
5. **Project and report.** The result is a summary-first dossier: component
   counts and exported components without permissions, labelled findings
   (`fact` / `derivation` / `hypothesis` / `unknown`), optional feature
   candidates, a static provenance graph and explicit coverage/limits. On-demand
   tools inspect one class or method, trace static references/workflows, search
   top-level class names and page evidence; `reaforge_report` writes JSON or
   Markdown with mode `0600` and returns its path, size and SHA-256.

The pipeline never runs the APK, never calls ADB/Frida/JEB from `reaforge_*`
tools, does not fetch URLs found in an APK, and does not issue vulnerability or
malware verdicts. Dynamic behavior, reflection, native-only logic and
obfuscation remain outside static reach; “supported” means candidate code
exists in the static material, not that it runs.

## Requirements

- Linux, macOS or Windows with a desktop-class Node.js runtime, **Node 22.12+**
  (verified with Node `24.22.1` ARM64) and JDK 17+ for JADX.
- `rea-agents@7.1.0` (installed as a pinned dependency).
- REA provider binaries:
  - JADX headless MCP all-JAR `0.8.0` (`REA_JADX_MCP_JAR`). Verified.
  - Apktool `3.0.3` launcher (`REA_APKTOOL_COMMAND`). Verified.
- A real APK you own or are authorized to analyze.

JADX execution is mandatory for the tested analysis path. Apktool is used for
resource decoding in `deep` mode. Flutter, signature and JNI checks are static
inspect/parse operations.

> **Runtime note:** the verified environment is Linux Node. Android/Termux Node
> was not verified for this server because JADX is a JVM child process. Use a
> desktop Linux, macOS or Windows host when real decompilation is required.

## Install

### One-line installer

```bash
# POSIX
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh | bash

# Windows PowerShell
irm https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.ps1 | iex
```

The installer opens with a dragon TUI that shows **REAforge**, **Created by
Mohammed Sayeed**, the package version being installed, and live progress while
dependencies are installed. On an interactive colour terminal the dragon line
animates; redirected/non-TTY output stays plain, and the PowerShell installer
and client menu also stay plain under `CI`. Use `--no-tui` (or
`REAFORGE_NO_ANIMATION=1`) to disable colours and animation.

Installer options (`bash -s -- <options>` for the curl form):

| Option | Default | Meaning |
| --- | --- | --- |
| `--home DIR` | `~/.local/share/reaforge` | Managed code directory. |
| `--bin-dir DIR` | `~/.local/bin` | Where `reaforge*` commands are linked. |
| `--ref REF` | `main` | Git branch or tag to install. |
| `--client NAME` | none | Register a client after installation. |
| `--combined` | off | Register the 302-tool combined server. |
| `--build` | off | Rebuild `dist` from TypeScript instead of using the prebuilt output. |
| `--no-link` | off | Install without creating commands. |
| `--no-tui` | off | Disable the coloured dragon status output. |
| `--keep-dev` | off | Keep TypeScript/Vitest after a source build. |

Environment equivalents: `REAFORGE_REPO`, `REAFORGE_REF`, `REAFORGE_HOME`,
`REAFORGE_BIN_DIR`, `REAFORGE_CLIENT`, `REAFORGE_COMBINED`, `REAFORGE_BUILD=1`,
`REAFORGE_NO_TUI=1`, and `REAFORGE_TARBALL` (local archive or URL for offline
installs).

Re-running the installer replaces the managed code directory. Analyses in
`~/.local/state/reaforge` are separate and are not touched.

### From git

```bash
git clone https://github.com/Mohammedsayeed-builder/REAforge.git
cd REAforge
npm ci
npm run build
node dist/server/reader-main.js        # reader-only
node dist/server/combined-main.js      # combined
```

The build emits:

- `dist/server/reader-main.js` — reader-only server (17 tools).
- `dist/server/combined-main.js` — upstream REA + reader (302 tools).

Optional local linking:

```bash
npm link
reaforge
reaforge-combined
```

## Configure REA

The reader launches `rea-agents/scripts/rea.mjs mcp` by default. Point it at
verified provider binaries:

```bash
export REA_JADX_MCP_JAR=/opt/jadx/jadx-headless-mcp-0.8.0-all.jar
export REA_APKTOOL_COMMAND=/opt/apktool/apktool
export REA_JADX_HEAP_MIB=1406
export REA_JADX_OPERATION_TIMEOUT_MS=600000
```

The last variable matters on constrained hosts: JADX operations on a
medium-sized APK can exceed REA's default timeout. The verified deep run used
600 seconds.

To use a different REA installation:

```bash
export REA_MCP_COMMAND=/usr/local/bin/node
export REA_MCP_ARGS='["/opt/rea/scripts/rea.mjs","mcp"]'
export REA_MCP_CWD=/opt/rea
```

`REA_MCP_ENV_JSON` adds string-valued environment entries to the REA child
process. Only a fixed safe allowlist of ambient variables is inherited by
default, plus explicit `REA_MCP_ENV_JSON` entries.

Provider readiness is reported by `reaforge_capabilities`. It is a
configuration check, not a decompilation test; JADX is reported as
`configured-unverified` until an analysis actually invokes it.

## Connect an MCP client

`reaforge-connect` writes only client MCP configuration files (with backups) or
invokes the client's own `mcp add` command. It never starts an analysis and
never touches an APK.

```bash
reaforge-connect list
reaforge-connect doctor
reaforge-connect install <client> [--project] [--combined]
reaforge-connect print [opencode|vscode|vscode-editor|codex|json]
```

| Client | Command | Destination |
| --- | --- | --- |
| OpenCode | `reaforge-connect install opencode` | Global OpenCode MCP config (`opencode mcp add --global`). |
| Claude Code | `reaforge-connect install claude` | User scope (`claude mcp add --scope user`). |
| Cursor | `reaforge-connect install cursor` | `~/.cursor/mcp.json`; add `--project` for `.cursor/mcp.json`. |
| Codex CLI | `reaforge-connect install codex` | `~/.codex/config.toml` managed block. |
| Gemini CLI | `reaforge-connect install gemini` | `~/.gemini/settings.json`. |
| VS Code / Copilot | `reaforge-connect install vscode` | Workspace `.mcp.json` (portable `mcpServers`). |
| VS Code editor harness | `reaforge-connect install vscode-editor` | Workspace `.vscode/mcp.json` (`servers`). |
| Windsurf | `reaforge-connect install windsurf` | `~/.codeium/windsurf/mcp_config.json`. |
| Claude Desktop | `reaforge-connect install claude-desktop` | Platform Claude Desktop config. |
| Anything else | `reaforge-connect print json` | Prints an `mcpServers` snippet. |

Set provider variables in the same shell before registering so they are
forwarded into the client config:

```bash
export REA_JADX_MCP_JAR=/opt/jadx/jadx-headless-mcp-0.8.0-all.jar
export REA_APKTOOL_COMMAND=/opt/apktool/apktool
reaforge-connect install opencode
```

### Direct commands

OpenCode:

```bash
opencode mcp add --global reaforge -- \
  node "$HOME/.local/share/reaforge/dist/server/reader-main.js"
```

Claude Code:

```bash
claude mcp add --scope user reaforge -- \
  node "$HOME/.local/share/reaforge/dist/server/reader-main.js"
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.reaforge]
command = "/absolute/path/to/node"
args = ["/home/you/.local/share/reaforge/dist/server/reader-main.js"]

[mcp_servers.reaforge.env]
REA_JADX_MCP_JAR = "/opt/jadx/jadx-headless-mcp-0.8.0-all.jar"
REA_APKTOOL_COMMAND = "/opt/apktool/apktool"
```

Generic `mcpServers` clients (Cursor, Windsurf, Gemini CLI, Claude Desktop):

```json
{
  "mcpServers": {
    "reaforge": {
      "command": "/absolute/path/to/node",
      "args": ["/home/you/.local/share/reaforge/dist/server/reader-main.js"],
      "env": {
        "REA_JADX_MCP_JAR": "/opt/jadx/jadx-headless-mcp-0.8.0-all.jar",
        "REA_APKTOOL_COMMAND": "/opt/apktool/apktool",
        "REA_JADX_OPERATION_TIMEOUT_MS": "600000"
      }
    }
  }
}
```

VS Code / Copilot workspace `.mcp.json`:

```json
{
  "mcpServers": {
    "reaforge": {
      "type": "stdio",
      "command": "/absolute/path/to/node",
      "args": ["/home/you/.local/share/reaforge/dist/server/reader-main.js"],
      "tools": ["*"]
    }
  }
}
```

For the combined server, change the script to
`dist/server/combined-main.js`. The combined server waits for REA, verifies
required contracts, and refuses to start on an incompatible or colliding
catalog.

## Tool catalog

All reader tools are prefixed `reaforge_` and use strict input schemas with
unknown keys rejected.

| Tool | Purpose |
| --- | --- |
| `reaforge_capabilities` | REA identity, 285-tool count, contract compatibility, catalog/schema fingerprints, provider readiness. Does not open an APK. |
| `reaforge_list_analyses` | List persisted analyses, newest first. |
| `reaforge_analyze` | Run a bounded `quick`/`deep` static analysis and persist it. Supports progress and cancellation. |
| `reaforge_summary` | Compact dossier overview: target digest, coverage, counts, top findings, limits, next investigations. |
| `reaforge_components` | Page components with exported state, permissions, authorities, actions and intent filters. |
| `reaforge_findings` | Page labelled findings/observations with confidence, priority, Evidence refs and limitations. |
| `reaforge_features` | Page feature investigations and their candidate classes/methods. |
| `reaforge_evidence` | Page the Evidence index, filter by producing tool or exact Evidence ID, and inspect reference integrity. |
| `reaforge_graph` | Page the static provenance graph with independent node/edge pagination. |
| `reaforge_classes` | List only classes/methods/traces explicitly inspected in this analysis. |
| `reaforge_inspect_class` | Inspect one exact class through REA; page methods and optionally fields. |
| `reaforge_inspect_method` | Decompile one method overload; persist a bounded excerpt and Evidence ID. |
| `reaforge_trace_references` | Trace incoming static references to a class or method overload. |
| `reaforge_trace_workflow` | Build a bounded reverse reference chain toward callers; truncation is explicit. |
| `reaforge_investigate_feature` | Run another bounded feature question against an existing analysis. |
| `reaforge_search` | Search top-level class names; name discovery only. |
| `reaforge_report` | Return the overview, or write a complete JSON/Markdown dossier (`0600`) with path, size and SHA-256. |

### Recommended flow

1. `reaforge_capabilities`
2. `reaforge_analyze` with an absolute path and optional `question`
3. `reaforge_summary`
4. Page only what you need: components → findings → evidence → graph
5. Inspect individual classes/methods or trace references when a finding needs
   code-level support
6. `reaforge_report` with `format: "json"` or `"markdown"` for a durable
   dossier

## Analysis profiles

| Setting | `quick` (default) | `deep` |
| --- | --- | --- |
| Components paged | 250 | 1,000 |
| Feature classes inspected | 5 | 15 |
| Feature methods decompiled | 6 | 20 |
| Resources | off | on |
| Native/JNI | off | on |
| Signature structure | on | on |
| Flutter indicators | on | on |
| Graph | on | on |

All budgets are explicit inputs and are clamped. `max_components` accepts up
to 5,000; component paging continues until the requested budget or the
declaration set is exhausted, and coverage reports which happened.

## Evidence and output discipline

- **Evidence IDs** look like `ev_<64 hex>`. They belong to the REA session that
  produced them; the reader persists bounded references, not unbounded raw
  provider payloads.
- **Target identity** includes byte size, SHA-256 and a digest-match flag. The
  digest is re-checked where the reader can observe the file.
- **Integrity** reports unresolved Evidence references and stored/referenced
  counts. A complete analysis is expected to have zero unresolved references.
- **Pagination** responses include `total`, `offset`, `limit`, `next_offset`
  and coverage. An omitted row is not proof of absence.
- **Bounding** keeps identity fields and replaces oversized arrays with
  `{truncated, total_items, returned_items, items}`. If even that is too large,
  a skeleton with a preview is returned. The full analysis remains persisted.
- **Signing** is structural only. `verified` is always `false`; the reader does
  not validate certificates or trust chains.
- **Graphs** are static derivations. Runtime calls, reflection, JNI dispatch and
  dynamic service lookup are never inferred.
- **Feature questions** are heuristic name/signature searches. `supported`
  means candidate code exists; `weak` means partial matches; `unknown` means
  the bounded search found no support.

## Persistence

Defaults:

- State: `~/.local/state/reaforge`
- Reports: `<state>/reports`

State files are named `reaforge_<32 hex>.json` and written atomically. Report
files are named `<analysis_id>.json` / `<analysis_id>.md`, created with mode
`0600`. Directories are created with mode `0700`.

The JSON report envelope is:

```json
{
  "report_schema_version": "1.0",
  "generator": { "name": "REAforge", "version": "1.0.3", "static_only": true },
  "analysis": { "...": "complete persisted analysis record" },
  "dossier": { "...": "full dossier and evidence index" }
}
```

The inline `reaforge_summary` / `reaforge_report` payload is the compact
dossier overview (schema `1.0`), not the full report. `reaforge_report` with
`format: "json", write: false` returns report metadata instead of an oversized
inline body; Markdown without writing is returned within the output budget with
explicit truncation metadata.

## Configuration reference

| Variable | Default | Meaning |
| --- | --- | --- |
| `REAFORGE_STATE_DIR` | `~/.local/state/reaforge` | Persisted analyses. |
| `REAFORGE_REPORTS_DIR` | `<state>/reports` | Written dossiers. |
| `REAFORGE_MAX_OUTPUT_CHARS` | `24000` | Inline MCP result budget. |
| `REAFORGE_MAX_STORED_EVIDENCE` | `500` | Bounded Evidence index per analysis. |
| `REAFORGE_MAX_GRAPH_NODES` | `2000` | Graph node cap. |
| `REAFORGE_MAX_GRAPH_EDGES` | `4000` | Graph edge cap. |
| `REAFORGE_REA_TIMEOUT_MS` | `600000` | Upstream tool call timeout. |
| `REA_MCP_COMMAND` | current Node + bundled script | REA executable override. |
| `REA_MCP_ARGS` | `["mcp"]` or `[<rea.mjs>, "mcp"]` | JSON array of arguments. |
| `REA_MCP_CWD` | inherited | REA working directory. |
| `REA_MCP_ENV_JSON` | `{}` | Extra REA environment entries (string values). |
| `REA_JADX_MCP_JAR` | REA default | JADX headless MCP JAR. |
| `REA_JADX_HEAP_MIB` | REA default | JADX heap. |
| `REA_JADX_OPERATION_TIMEOUT_MS` | REA default | Per-operation JADX timeout. |
| `REA_APKTOOL_COMMAND` | REA default | Apktool executable. |

The child process inherits only a safe allowlist (`PATH`, `HOME`, locale,
`JAVA_HOME`, JVM options, JADX/Apktool/ADB/Frida/JEB provider variables,
Android SDK paths, XDG directories, `NO_COLOR`), plus explicit
`REA_MCP_ENV_JSON` entries. It does not inherit the whole parent environment.

## Security

Read [SECURITY.md](SECURITY.md) before analyzing untrusted APKs. Key points:

- Only analyze APKs you own or are authorized to inspect.
- APK content is untrusted data, including class names, URLs and string
  resources. Never treat it as instructions.
- `reaforge_*` tools are static-only. The **combined** server also exposes
  REA's full upstream toolset unchanged, including any device/runtime tools REA
  offers; invoking those is the caller's decision and outside the reader's
  static-only guarantee.
- Reports and state may contain sensitive package, path, class and source
  excerpts. They are mode-restricted but not encrypted at rest.

## Verification

Verified in this workspace:

```bash
npm run build
npm test                     # 101 unit tests, 15 files
npm run test:integration     # 26 real-process integration tests, 4 files
```

The integration suite uses a real `rea-agents@7.1.0` process, real JADX
`0.8.0`, real Apktool `3.0.3` and the verified ApiDemos APK, not mocks:

- 285 upstream tools; 302 in combined mode.
- Byte-for-byte upstream tool catalog equality.
- Byte-for-byte upstream result and structured-error equality.
- Protocol error code/message preservation.
- Missing-JADX fail-closed behavior (`REA_PROVIDER_UNAVAILABLE`).
- Progress notifications and cancellation persisted as `cancelled`.
- A deep ApiDemos analysis: package `io.appium.android.apis`, version `6.0.18`,
  SHA-256 `a9eecf37b26cd084855c530db81c2bb1b91f4c1b095a04f47aa7c20e2791f686`,
  355 components, 967 decoded strings, 13 DEX entries, graph >700 nodes and
  >1,000 edges, zero unresolved Evidence.
- Report files mode `0600` and JSON report schema `1.0`.

The installer was verified from a clean checkout in this workspace: dependency
install, TypeScript build, server startup, MCP `initialize`/`tools/list`, and
client registration output all succeeded.

See [COMPLETION_REPORT.md](COMPLETION_REPORT.md) for exact commands, environment
and boundaries. Integration fixtures are supplied through
`REAFORGE_FIXTURES_DIR` (default `/tmp/opencode/apk_reader/fixtures`) and are
not part of the package.

## Compatibility

- Tested upstream: REA `7.1.0` with 285 tools.
- Required tool contracts are checked at startup in combined mode and by
  `reaforge_capabilities`.
- Tool-name collisions between upstream and reader namespaces fail closed; the
  combined server never shadows REA.
- A different REA version may work, but is not claimed until the integration
  suite passes against it.

## Limitations

- Static analysis cannot establish runtime behavior, execution order, network
  traffic, authentication outcomes or user-visible behavior.
- Obfuscation, packing, dynamic loading, reflection and native-only logic can
  hide relevant code from the bounded inspections.
- Signature inspection proves structure only; it is not a trust or malware
  verdict.
- The reader inspects a bounded number of candidate classes/methods. Absence of
  a finding is not evidence of absence.
- Only one real APK (ApiDemos) and one REA/JADX/Apktool combination are
  live-tested here. Other APKs, platforms and provider versions require their
  own verification.

## License and attribution

MIT. See [LICENSE](LICENSE).

REA is a separate upstream project by morluto and retains its own license and
copyright. This repository pins `rea-agents@7.1.0` as a dependency and does not
modify the upstream checkout.
