# Install REAforge

REAforge is a Node.js MCP server. The installer downloads the source, installs
the pinned dependencies, builds the two servers, and links `reaforge`,
`reaforge-combined` and `reaforge-connect`.

## Platform support

| Platform | Installer | Status |
| --- | --- | --- |
| Linux x86_64 / arm64 | `scripts/install.sh` | Verified in this workspace (arm64). |
| macOS Intel / Apple Silicon | `scripts/install.sh` or Homebrew | Provided; not live-verified here. |
| Windows 10/11 | `scripts/install.ps1` | Provided; not live-verified here. |
| WSL | `scripts/install.sh` | Uses the Linux path. |
| Android / Termux | Not recommended | JADX is a JVM child process; use a desktop host. |

REAforge requires **Node.js 22.12+** and **JDK 17+**. JADX and Apktool are
separate provider binaries configured after installation.

## Method 1 — one-line installer (Linux, macOS, WSL)

```bash
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh | bash
```

Install and register a client in one command:

```bash
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \
  | bash -s -- --client opencode
```

Options:

```text
--home DIR       code directory (default ~/.local/share/reaforge)
--bin-dir DIR    command directory (default ~/.local/bin)
--ref REF        branch or tag (default main)
--client NAME    opencode, claude, cursor, codex, gemini, vscode,
                 vscode-editor, windsurf, claude-desktop
--combined       register the 302-tool server
--no-link        build without creating commands
--keep-dev       keep TypeScript/Vitest dependencies
```

Examples:

```bash
# Install a tagged release to a custom prefix
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \
  | bash -s -- --ref v1.0.0 --home "$HOME/tools/reaforge" --bin-dir "$HOME/.local/bin"

# Combined server, OpenCode
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \
  | bash -s -- --client opencode --combined

# Offline archive
REAFORGE_TARBALL=/media/usb/reaforge-src.tar.gz \
  bash scripts/install.sh --home /opt/reaforge
```

The installer replaces only directories it created (marked with
`.reaforge-install`). Analyses in `~/.local/state/reaforge` are never touched.

## Method 2 — PowerShell (Windows)

```powershell
irm https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.ps1 | iex
```

With options, download the script first:

```powershell
irm https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.ps1 -OutFile install.ps1
.\install.ps1 -Client opencode -Combined
```

`-InstallDir` defaults to `%LOCALAPPDATA%\REAforge`; commands go to
`%LOCALAPPDATA%\REAforge\bin`. Add that directory to PATH when prompted, then
open a new terminal.

## Method 3 — git clone

```bash
git clone https://github.com/Mohammedsayeed-builder/REAforge.git
cd REAforge
npm ci
npm run build
npm link        # optional: adds reaforge / reaforge-combined / reaforge-connect
```

Run directly without linking:

```bash
node dist/server/reader-main.js
node dist/server/combined-main.js
node scripts/connect.mjs doctor
```

## Method 4 — npm, directly from GitHub

The npm registry package is not published yet. This form works today because
npm builds the package from the repository (`prepare` runs `tsc`):

```bash
npm install -g github:Mohammedsayeed-builder/REAforge
reaforge-connect doctor
```

Pin a tag:

```bash
npm install -g github:Mohammedsayeed-builder/REAforge#v1.0.0
```

One-off without a global install:

```bash
npx -y -p github:Mohammedsayeed-builder/REAforge reaforge-connect doctor
npx -y -p github:Mohammedsayeed-builder/REAforge reaforge --help
```

After the npm release workflow publishes the package:

```bash
npm install -g reaforge
npx -y reaforge
```

## Method 5 — Bun

Bun installs the same package and runs the build from source:

```bash
bun add -g github:Mohammedsayeed-builder/REAforge
reaforge-connect doctor
```

Pin a tag:

```bash
bun add -g github:Mohammedsayeed-builder/REAforge#v1.0.0
```

After the npm release: `bun add -g reaforge` and `bunx reaforge`.

## Method 6 — pnpm

```bash
pnpm add -g github:Mohammedsayeed-builder/REAforge
reaforge-connect doctor
```

Pin a tag:

```bash
pnpm add -g github:Mohammedsayeed-builder/REAforge#v1.0.0
```

After the npm release: `pnpm add -g reaforge` and `pnpm dlx reaforge`.

## Method 7 — Homebrew (macOS, Linuxbrew)

```bash
brew tap Mohammedsayeed-builder/reaforge
brew install reaforge
```

Or in one command:

```bash
brew install Mohammedsayeed-builder/reaforge/reaforge
```

The formula installs Node as a dependency, builds from the tagged source
archive, and links all three commands into Homebrew's `bin`.

## Method 8 — release archive

Download a release archive from
[Releases](https://github.com/Mohammedsayeed-builder/REAforge/releases), verify
its SHA-256, then:

```bash
tar -xzf REAforge-v1.0.0.tar.gz
cd REAforge-*
npm ci
npm run build
node scripts/connect.mjs doctor
```

On Windows, use the ZIP produced by the release workflow or the PowerShell
installer.

## Verify the install

```bash
reaforge-connect list          # which client CLIs are on PATH
reaforge-connect doctor        # Node, build, REA dependency, JADX, Apktool, Java
reaforge-connect print opencode
reaforge-connect print json
```

`doctor` exits non-zero if Node, the build or the REA dependency is missing.
JADX, Apktool and Java are warnings until configured.

Then connect a client:

```bash
reaforge-connect install opencode
```

See the client table in [README.md](../README.md#connect-an-mcp-client) for
Cursor, Codex, Gemini CLI, VS Code/Copilot, Windsurf and Claude Desktop.

## Configure providers

```bash
export REA_JADX_MCP_JAR=/opt/jadx/jadx-headless-mcp-0.8.0-all.jar
export REA_APKTOOL_COMMAND=/opt/apktool/apktool
export REA_JADX_HEAP_MIB=1406
export REA_JADX_OPERATION_TIMEOUT_MS=600000
```

Set these before `reaforge-connect install ...` so they are written into the
client's MCP environment. If you configure them later, re-run the connect
command or edit the client config.

## Update

```bash
# Installer-managed
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh | bash

# npm / Bun / pnpm from git
npm install -g github:Mohammedsayeed-builder/REAforge
bun add -g github:Mohammedsayeed-builder/REAforge
pnpm add -g github:Mohammedsayeed-builder/REAforge

# Homebrew
brew update && brew upgrade reaforge
```

Re-run `reaforge-connect install <client>` after an update only if the server
path changes. The default install path is stable.

## Uninstall

```bash
# Installer-managed commands
rm -f ~/.local/bin/reaforge ~/.local/bin/reaforge-combined ~/.local/bin/reaforge-connect
rm -rf ~/.local/share/reaforge

# Package managers
npm uninstall -g reaforge
bun remove -g reaforge
pnpm remove -g reaforge
brew uninstall reaforge && brew untap Mohammedsayeed-builder/reaforge
```

Remove the corresponding MCP entry from each client if you no longer want it.
Analyses stay in `~/.local/state/reaforge` until you delete them.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Node.js 22+ is required` | Install Node 22.12+ and retry with the new `node` first on PATH. |
| `npm ci` fails | Check network/proxy access; Node must include npm. |
| `reaforge-connect: command not found` | Add `~/.local/bin` (or your chosen `--bin-dir`) to PATH. |
| Client starts but tools are missing | Restart the client after registration; check its MCP logs. |
| `REA_PROVIDER_UNAVAILABLE` | Set `REA_JADX_MCP_JAR` in the client's MCP environment, not just your shell. |
| JADX timeout | Raise `REA_JADX_OPERATION_TIMEOUT_MS` (600000 verified). |
| `npm install` from git cannot find `tsc` | Ensure dev dependencies are installed; the git form needs them to build. |
