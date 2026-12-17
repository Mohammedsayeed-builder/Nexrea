# Install REAforge

REAforge is a Node.js MCP server. The source archive ships a prebuilt `dist/`,
so the installers download the archive, install **production dependencies
only**, and link three commands:

| Command | Purpose |
| --- | --- |
| `reaforge` | Reader-only MCP server, 17 static tools. |
| `reaforge-combined` | 285 upstream REA tools + 17 reader tools = 302. |
| `reaforge-connect` | Register a client, print configs, run diagnostics. |

Set `--build` (POSIX) or `-Build` (PowerShell), or `REAFORGE_BUILD=1`, to
compile TypeScript from source instead. The exact commands that have been
executed on this host are listed in
[INSTALL-VERIFICATION.md](INSTALL-VERIFICATION.md).

Both installers and the interactive client setup menu (`reaforge-connect menu`,
including the post-install menu for npm/pnpm/Bun) show a dragon banner with
**REAforge**, **Created by Mohammed Sayeed**, and the installed version. On an
interactive colour terminal the dragon blinks, breathes fire and flicks tail
sparks across 8 embedded ASCII frames; it prints the final static frame with
no cursor-control escape codes on non-TTY output, `TERM=dumb`,
`REAFORGE_NO_ANIMATION=1`, `--no-tui` (POSIX installer/menu), `NO_COLOR`
(POSIX installer/menu), and in the PowerShell installer or menu also under
`CI`. Install progress still uses the animated dragon status line on
interactive POSIX terminals.

After the install finishes, the installer opens an interactive **client setup
menu**. It shows the dragon banner again, detects installed clients, registers
the client you choose, and offers to connect another. Use `--no-connect`
(POSIX) or `-NoConnect` (PowerShell), or `REAFORGE_NO_CONNECT=1`, for
unattended installs. The menu can be opened later with
`reaforge-connect menu`.

## Platform support

| Platform | Installer | Status |
| --- | --- | --- |
| Linux x86_64 / arm64 | `scripts/install.sh` | Verified on Debian 13 arm64. |
| macOS Intel / Apple Silicon | `scripts/install.sh` or Homebrew | Provided; not live-verified here. |
| Windows 10/11 | `scripts/install.ps1` | Script parsed and installed on Linux `pwsh` 7.7.1; native `cmd.exe` wrappers not executed. |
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
--build          rebuild dist from TypeScript instead of using prebuilt dist
--no-link        install without creating commands
--no-tui         disable colours and animation (static dragon banner/status)
--no-connect     do not open the interactive client menu after install
--keep-dev       keep TypeScript/Vitest dependencies after a source build
```

Examples:

```bash
# Install a tagged release to a custom prefix
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \
  | bash -s -- --ref v1.0.3 --home "$HOME/tools/reaforge" --bin-dir "$HOME/.local/bin"

# Combined server, OpenCode
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \
  | bash -s -- --client opencode --combined

# Offline archive
REAFORGE_TARBALL=/media/usb/reaforge-src.tar.gz \
  bash scripts/install.sh --home /opt/reaforge

# Force a source build
curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \
  | bash -s -- --build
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

Options: `-InstallDir`, `-BinDir`, `-Client`, `-Combined`, `-Build`,
`-NoLink`, `-NoConnect`, `-KeepDev`, `-Branch`, `-Repo`, `-ZipUrl`. Set
`REAFORGE_NO_ANIMATION=1` to show the static dragon banner instead of animating.

`-InstallDir` defaults to `%LOCALAPPDATA%\REAforge`; commands go to
`%LOCALAPPDATA%\REAforge\bin` as `.cmd` wrappers. Add that directory to PATH
when prompted, then open a new terminal.

## Method 3 — git clone

```bash
git clone https://github.com/Mohammedsayeed-builder/REAforge.git
cd REAforge
npm ci --omit=dev --omit=optional
node scripts/connect.mjs doctor
```

`dist/` is committed, so a runtime checkout does not need TypeScript. For
development, install everything and rebuild:

```bash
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

The registry package is `reaforge-mcp`; see Method 5. GitHub-spec installs are
supported but depend on the npm version:

```bash
# npm 12: git dependencies and install scripts are blocked by default.
npm install -g --allow-git=all --install-strategy=shallow --omit=optional \
  github:Mohammedsayeed-builder/REAforge
reaforge-connect doctor
```

`--install-strategy=shallow` keeps npm 12's reifier predictable on ARM64 and
proot hosts; it is the form tested in
[INSTALL-VERIFICATION.md](INSTALL-VERIFICATION.md).

Pin a tag:

```bash
npm install -g --allow-git=all --install-strategy=shallow --omit=optional \
  github:Mohammedsayeed-builder/REAforge#v1.0.3
```

One-off without a global install:

```bash
npx -y --allow-git=all --install-strategy=shallow \
  -p github:Mohammedsayeed-builder/REAforge reaforge-connect doctor
```

**npm 11 caveat:** npm 11.19 on this host installed the git dependency as a
symlink into its deleted cache clone, leaving a broken `reaforge-connect`.
That is an npm 11 behavior; use npm 12, the release archive or the registry
package. See [INSTALL-VERIFICATION.md](INSTALL-VERIFICATION.md).

**Post-install menu:** npm 11 runs the package's `postinstall` and shows the
REAforge client menu. npm 12 blocks install scripts by default, so opt in when
you want the automatic menu. For a local tarball the policy key is the file
URL; for the registry package it is the package name:

```bash
# registry package
npm install -g --allow-scripts=reaforge-mcp reaforge-mcp
# npm 12 on ARM64/proot also needs:
npm install -g --install-strategy=shallow --allow-scripts=reaforge-mcp reaforge-mcp

# local tarball
npm install -g --allow-scripts=file:/path/to/reaforge-mcp-1.0.3.tgz \
  /path/to/reaforge-mcp-1.0.3.tgz
```

If scripts stay blocked, run `reaforge-connect menu` after the install. The
install itself does not depend on the menu.

## Method 5 — npm registry

```bash
npm install -g reaforge-mcp
reaforge-connect doctor

# npm 12: allow the post-install client menu
npm install -g --allow-scripts=reaforge-mcp reaforge-mcp
reaforge-connect menu

# one-off config/diagnostic command
npx -y -p reaforge-mcp reaforge-connect doctor
```

The `reaforge` binary is an MCP server, not a normal CLI: running it in a
terminal waits for JSON-RPC on stdin. Point a client at it, or use
`reaforge-connect`:

```bash
reaforge-connect install opencode
```

`reaforge-mcp@1.0.3` is live on the npm registry (`latest`). On this
ARM64/proot host npm 12's default reifier stalls, so the tested install added
`--install-strategy=shallow` (and `--ignore-scripts` in the headless harness,
followed by `reaforge-connect menu`); plain `npm install -g reaforge-mcp` is
the normal form. See [INSTALL-VERIFICATION.md](INSTALL-VERIFICATION.md) for
the executed registry commands, scripted-menu limitations and cleanup.

## Method 6 — Bun

```bash
bun add -g github:Mohammedsayeed-builder/REAforge
reaforge-connect doctor
```

Pin a tag:

```bash
bun add -g github:Mohammedsayeed-builder/REAforge#v1.0.3
```

Bun prints “Blocked 1 postinstall” for REA's optional `frida` dependency.
REAforge's static tools do not use Frida; the install and `doctor` still pass.
Bun also blocks REAforge's own `postinstall` by default, so open the client
menu explicitly:

```bash
reaforge-connect menu
```

Registry package (tested):

```bash
bun add -g reaforge-mcp
bunx reaforge-mcp
bunx --package reaforge-mcp reaforge-connect doctor
```

## Method 7 — pnpm

```bash
pnpm add -g github:Mohammedsayeed-builder/REAforge
reaforge-connect doctor
reaforge-connect menu
```

pnpm blocks build scripts by default; the install is still complete, but the
post-install menu is skipped. `pnpm approve-builds -g` can allow lifecycle
scripts for future installs. Pin a tag:

```bash
pnpm add -g github:Mohammedsayeed-builder/REAforge#v1.0.3
```

Registry package (tested):

```bash
pnpm add -g reaforge-mcp
pnpm dlx --package=reaforge-mcp reaforge-connect doctor
```

`reaforge-mcp` ships three binaries (`reaforge`, `reaforge-combined`,
`reaforge-connect`), so `pnpm dlx` needs `--package` plus the binary you want to
run. Use `pnpm dlx --package=reaforge-mcp reaforge` to start the reader server
on stdio.

## Method 8 — Homebrew (macOS, Linuxbrew)

```bash
brew tap Mohammedsayeed-builder/reaforge
brew install reaforge
```

Or in one command:

```bash
brew install Mohammedsayeed-builder/reaforge/reaforge
```

The formula installs Node as a dependency, uses the tagged source archive's
prebuilt `dist`, installs production dependencies, and links all three
commands into Homebrew's `bin`. Homebrew does not run interactive
post-install scripts, so connect a client explicitly:

```bash
reaforge-connect menu
```

The formula was built and installed with Homebrew 7.0.21 on Linux ARM64
through a local tap, then removed. The `Mohammedsayeed-builder/homebrew-reaforge`
tap is not published yet, so the shorthand `brew install
Mohammedsayeed-builder/reaforge/reaforge` is not live-tested.

## Method 9 — release archive

Download a release archive from
[Releases](https://github.com/Mohammedsayeed-builder/REAforge/releases), verify
its SHA-256, then:

```bash
tar -xzf REAforge-v1.0.3.tar.gz
cd REAforge-*
npm ci --omit=dev --omit=optional
node scripts/connect.mjs doctor
```

If you want to rebuild instead:

```bash
npm ci
npm run build
```

On Windows, use the ZIP produced by the release workflow or the PowerShell
installer.

## Verify the install

```bash
reaforge-connect list          # which client CLIs are on PATH
reaforge-connect doctor        # Node, build, REA dependency, JADX, Apktool, Java
reaforge-connect menu          # choose a client and connect it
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

# npm registry
npm install -g reaforge-mcp@latest

# GitHub spec (npm 12)
npm install -g --allow-git=all --install-strategy=shallow --omit=optional \
  github:Mohammedsayeed-builder/REAforge

# Bun / pnpm from git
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
npm uninstall -g reaforge-mcp
bun remove -g reaforge-mcp
pnpm remove -g reaforge-mcp
brew uninstall reaforge && brew untap Mohammedsayeed-builder/reaforge
```

Remove the corresponding MCP entry from each client if you no longer want it.
Analyses stay in `~/.local/state/reaforge` until you delete them.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Node.js 22+ is required` | Install Node 22.12+ and retry with the new `node` first on PATH. |
| `EALLOWGIT` from npm 12 | Add `--allow-git=all`; npm 12 blocks git dependencies by default. |
| npm 12 appears to hang while installing dependencies | On ARM64/proot hosts the default hoisted reifier can stall. Retry with `--install-strategy=shallow`; the tarball then installed and passed `doctor`. |
| npm 12 does not show the client menu | Install scripts are blocked by default. Add `--allow-scripts=reaforge-mcp` (registry) or `--allow-scripts=file:/path/to/reaforge-mcp-1.0.3.tgz` (tarball), or run `reaforge-connect menu`. In CI or unattended runs set `CI=1` or `REAFORGE_NO_CONNECT=1`; the post-install menu is interactive. |
| Dragon animation is not shown | It is automatic on interactive colour TTYs. Static fallback is expected for pipes/CI, `TERM=dumb`, `NO_COLOR`, `--no-tui`, or `REAFORGE_NO_ANIMATION=1`. |
| pnpm/Bun skips the client menu | They block lifecycle scripts by default. Run `reaforge-connect menu`; pnpm users can also run `pnpm approve-builds -g`. |
| Client menu says no interactive terminal | Run `reaforge-connect menu` directly in a terminal, or use `reaforge-connect install <client>`. |
| npm 11 leaves a broken `reaforge-connect` symlink | Use npm 12, the release archive or the registry package. |
| Bun says “Blocked 1 postinstall” | Expected for optional `frida`; static tools do not need it. |
| `npm ci` fails | Check network/proxy access; Node must include npm. |
| `reaforge-connect: command not found` | Add `~/.local/bin` (or your chosen `--bin-dir`) to PATH. |
| Client starts but tools are missing | Restart the client after registration; check its MCP logs. |
| `REA_PROVIDER_UNAVAILABLE` | Set `REA_JADX_MCP_JAR` in the client's MCP environment, not just your shell. |
| JADX timeout | Raise `REA_JADX_OPERATION_TIMEOUT_MS` (600000 verified). |
| `npm install` from git cannot find `tsc` | Use the prebuilt `dist`, or install dev dependencies with `npm ci` and `--build`. |
