# Install verification matrix

This page records which install commands were actually executed, on which
host, and what was observed. It is deliberately narrower than the claims in
the README: a command is only marked **PASS** when it completed, `doctor`
reported the Node/build/REA checks as `OK`, and the installed server answered
an MCP `initialize` request with `REAforge 1.0.1`.

## Environment

| Item | Value |
| --- | --- |
| Date | 2026-12-16 |
| Host | Debian 13 (trixie), aarch64, proot/Termux userland |
| Node | 24.22.1 (some package-manager tests also use the host Node 26.13.1) |
| npm | 12.2.3 (default); 11.19.1 (bundled with Node 24.22.1) |
| Bun | 1.4.5 |
| pnpm | 10.34.10 |
| Homebrew | 7.0.21 (Linux ARM64) |
| PowerShell | 7.7.1 (Linux `pwsh`) |
| Java | OpenJDK 21.0.13.1 |
| Package | `reaforge@1.0.1` |
| Commit | `f87bf35` (post-install client menu) |

The host is ARM64 Linux inside proot, not a native Windows or macOS machine.
Those platform rows are marked accordingly.

## What “PASS” means

For every passing row the following was run against the installed files:

```bash
reaforge-connect doctor
```

and an MCP stdio handshake:

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"verify","version":"1"}}}
```

The expected response includes `"name":"REAforge","version":"1.0.1"` and
`reaforge` lists 17 tools.

## Matrix

| # | Method | Exact command shape | Result |
| --- | --- | --- | --- |
| 1 | POSIX one-line (remote) | `curl -fsSL .../scripts/install.sh \| bash -s -- --home DIR --bin-dir DIR` | PASS (menu registered Cursor; `EXIT:0`; 17 tools) |
| 2 | POSIX re-run / update | same command twice against the same directories | PASS (`Action Update`; menu; `EXIT:0`) |
| 3 | POSIX local script | `bash scripts/install.sh --home DIR --bin-dir DIR` with local archive | PASS (PTY; dragon TUI, `EXIT:0`, 17 tools) |
| 4 | PowerShell | `pwsh -File scripts/install.ps1 -InstallDir DIR -BinDir DIR -NoLink` with local ZIP URL | PASS (dragon TUI, `EXIT:0`, doctor OK, 17 tools; Linux `pwsh`) |
| 5 | PowerShell update + wrappers | re-run without `-NoLink` | PENDING (`.cmd` wrappers are Windows-only) |
| 6 | npm 12, GitHub spec | `npm install -g --allow-git=all --install-strategy=shallow --omit=optional github:...` | PASS (135 packages, doctor, 17 tools) |
| 7 | npm 11, GitHub spec | `npm install -g github:...` | FAIL (npm 11 symlink bug; documented) |
| 8 | npx, GitHub spec | `npx -y --allow-git=all --install-strategy=shallow -p github:... reaforge-connect doctor` | PASS (doctor, 17 tools) |
| 9 | Bun, GitHub spec | `bun add -g github:...` | PASS (132 packages, doctor, 17 tools, menu) |
| 10 | pnpm, GitHub spec | `pnpm add -g github:...` | PASS (`reaforge 1.0.1`, doctor, 17 tools, menu) |
| 11 | git clone | `git clone` + `npm ci` + `npm run build` | PASS (171 packages, `tsc` build, doctor, 17 tools) |
| 12 | release archive | download + SHA-256 + `npm ci --omit=dev --omit=optional` | PASS (SHA-256 OK, 96 packages, doctor, 17 tools) |
| 13 | npm 11 tarball | `npm install -g --prefix DIR --allow-scripts=file:... /path/reaforge-1.0.1.tgz` | PASS (menu, doctor, 17 tools) |
| 14 | npm 12 tarball | same with npm 12 and `--install-strategy=shallow` | PASS (135 packages, doctor, 17 tools, menu) |
| 15 | npm registry | `npm install -g --prefix DIR --install-strategy=shallow --allow-scripts=reaforge --omit=dev --omit=optional reaforge` | PASS (`1.0.1`, 135 packages, 4 min, menu wrote Cursor config, doctor, 17 tools) |
| 16 | npx registry | `npx -y -p reaforge reaforge-connect doctor`; `npx -y reaforge` | PASS (doctor OK, 17 tools; no menu on one-off; cache deleted) |
| 17 | Bun registry | `bun add -g reaforge`; `bunx reaforge`; `bunx --package reaforge reaforge-connect doctor` | PASS (`1.0.1`, 132 packages, 46 s; 2 postinstalls blocked; manual menu wrote Cursor config; 17 tools; removed) |
| 18 | pnpm registry | `pnpm add -g reaforge`; `reaforge-connect menu`; `pnpm dlx reaforge` | PASS (`1.0.1`, 132 packages, 68 s; builds blocked; menu wrote Cursor config; 17 tools; dlx 88 s; removed) |
| 19 | Homebrew | `brew install Mohammedsayeed-builder/reaforge/reaforge` | PASS via local tap (1.0.1, doctor, 17 tools, `brew test`); shorthand not published |

## Evidence notes

### 1–2. POSIX one-line installer

`install.sh` selected the prebuilt `dist`, installed 96 production packages
with `npm ci --omit=dev --omit=optional`, linked the three commands, and
reported:

```text
[REAforge] Using prebuilt dist from the archive
[REAforge] Installing runtime dependencies (production only, pinned lockfile)
[REAforge] Commands: .../reaforge, reaforge-combined, reaforge-connect
[REAforge] Installed REAforge 1.0.1 at ...
EXIT:0
```

The re-run replaced the marked install directory and produced the same
`doctor` and `initialize` results.

### 4–5. PowerShell

The script parsed and downloaded the codeload ZIP, selected the prebuilt
`dist`, installed 96 production packages, and passed `doctor`. The test used
Linux `pwsh`; the generated `.cmd` wrappers are Windows-only and were not
executed natively. The update/link run is recorded below.

### 7. npm 11 failure

npm 11 installed the git dependency as a symlink into the deleted npm cache
temp clone (`lib/node_modules/reaforge -> .../_cacache/tmp/git-clone...`).
`reaforge-connect` was then a broken symlink. This is an npm 11 behavior, not
a REAforge build failure. Use npm 12 with `--allow-git=all`, the registry
package, or the release archive.

### 6, 14. npm 12

npm 12.2.3 (the host Termux npm) completed a one-package control install in
9 seconds, but its default hoisted reification stalled for more than 30
minutes on REAforge's dependency tree. With
`--install-strategy=shallow` the same tarball installed 135 packages in
7 minutes, `doctor` reported Node/build/REA as `OK`, and the handshake
returned `REAforge 1.0.1` with 17 tools. `reaforge-connect menu` wrote the
Cursor config. The default-strategy stall is a proot/ARM64 host limitation;
the shallow strategy is recorded in [INSTALL.md](INSTALL.md) as the
troubleshooting workaround. The GitHub-spec install also completed with
`--allow-git=all --install-strategy=shallow`: 135 packages in 29 minutes,
`doctor` OK, and `REAforge 1.0.1` with 17 tools.

### 8. npx

`npx -y --package /path/reaforge-1.0.1.tgz ... reaforge-connect doctor`
installed into npm's `_npx` cache, reported Node/build/REA as `OK`, and the
cached server answered `REAforge 1.0.1` with 17 tools. `postinstall` detects
the one-off `_npx` runner and does not open the interactive menu during
`npx`/`npm exec`; use `reaforge-connect menu` afterwards.

The GitHub form
`npx -y --allow-git=all --install-strategy=shallow -p github:Mohammedsayeed-builder/REAforge reaforge-connect doctor`
also passed (`doctor` OK, `REAforge 1.0.1`, 17 tools). One attempt hung on a
stale `_npx` `concurrency.lock`; deleting `~/.npm/_npx` and retrying
completed. This is an npm cache-lock issue, not a package issue.

### 10. pnpm

`pnpm add -g github:Mohammedsayeed-builder/REAforge` (pnpm 10.34.10) installed
`reaforge 1.0.1` from codeload, `doctor` reported Node/build/REA as `OK`, the
stdio handshake returned `REAforge 1.0.1` with 17 tools, and
`reaforge-connect menu` wrote `~/.cursor/mcp.json`. pnpm prints
`Ignored build scripts: ... reaforge@...` because it blocks lifecycle scripts
by default; `pnpm approve-builds -g` opts in for future installs.

### 1–2, 13–14. Client menu and TTY handling

The remote `curl | bash` installer, the npm 11 tarball install and the npm 12
tarball install all reached the menu. The menu opened `/dev/tty` because npm
captures lifecycle stdout, and after the fix it closed its TTY streams without
`EBADF`. Selecting `3` registered Cursor and `n` ended the menu. The second
remote run reported `Action Update` and re-registered the client without
errors.

For npm 12 the install used `--install-strategy=shallow` (default reification
stalls on this host) and `--allow-scripts=file:/tmp/.../reaforge-1.0.1.tgz`.
The menu appeared during `postinstall`, wrote
`~/.cursor/mcp.json`, and npm reported `added 135 packages`. The explicit
`reaforge-connect menu` path was also tested.

### 9. Bun

`bun add -g github:Mohammedsayeed-builder/REAforge` (Bun 1.4.5) installed
`reaforge@github:…#f87bf35` and all three binaries in 79 seconds. Bun blocked
two postinstalls (REA's optional `frida` and REAforge's menu), so
`reaforge-connect menu` was run explicitly; it wrote `~/.cursor/mcp.json`.
`doctor` reported Node/build/REA as `OK` and the handshake returned
`REAforge 1.0.1` with 17 tools. `bun remove -g reaforge` removed the commands.

### 11. git clone

`git clone --depth 1` fetched `v1.0.1` at `f87bf35`. `npm ci` installed 171
packages (including dev dependencies) in 19 minutes and `npm run build`
(`tsc -p tsconfig.json`) exited 0. The built server passed `doctor` and
returned `REAforge 1.0.1` with 17 tools.

### 12. Release archive

`REAforge-v1.0.1.tar.gz` downloaded from the v1.0.1 GitHub release and
`sha256sum -c REAforge-v1.0.1.tar.gz.sha256` reported `OK`; the archive
contains `dist/server/reader-main.js`, `scripts/connect.mjs` and
`package.json`. Extracting it and running
`npm ci --omit=dev --omit=optional` installed 96 packages in 16 minutes; the
server passed `doctor` and returned `REAforge 1.0.1` with 17 tools.

### 19. Homebrew

Homebrew 7.0.21 (Linux ARM64) was installed on the verification host. The
formula points at the `v1.0.1` tag archive with its SHA-256, depends on
`node`, installs production dependencies from the committed lockfile, and
links `reaforge`, `reaforge-combined` and `reaforge-connect` into Homebrew's
`bin`. `brew install --build-from-source local/reaforge/reaforge` finished in
11 minutes with `reaforge 1.0.1`; `doctor` reported Node/build/REA as `OK`,
the stdio handshake returned `REAforge 1.0.1` with 17 tools, and
`brew test local/reaforge/reaforge` passed. `brew uninstall reaforge`
removed the formula. The published one-line shorthand
`brew install Mohammedsayeed-builder/reaforge/reaforge` was not executed
because the tap repository has not been published; only the local-tap formula
was verified.

### 15–18. npm registry, npx, Bun and pnpm

`reaforge@1.0.1` was published to `https://registry.npmjs.org` with npm
12.2.3; `https://registry.npmjs.org/reaforge/1.0.1` reports
`tarball: https://registry.npmjs.org/reaforge/-/reaforge-1.0.1.tgz` and
`shasum: ba991a3be3349c7ee77ec900ce65b2f880d63bf1`. npm 12's first publish is
processed asynchronously and briefly exposed the registry placeholder
`0.0.0-stage`; `latest` promoted to `1.0.1` about three minutes later.

**npm (row 15).** In a clean `HOME`,
`npm install -g --prefix DIR --install-strategy=shallow --allow-scripts=reaforge --omit=dev --omit=optional --no-audit --no-fund reaforge`
installed 135 packages in 4 minutes. The `postinstall` TUI opened, selecting
`3` wrote `~/.cursor/mcp.json` pointing at the installed server, and the run
ended with `EXIT:0`. `reaforge-connect doctor` reported Node/build/REA `OK`;
the stdio handshake returned `REAforge 1.0.1` and 17 reader tools.

**npx (row 16).** `npx -y -p reaforge reaforge-connect doctor` installed into
a clean `~/.npm/_npx` cache, reported `doctor` OK, and did not open the
postinstall menu (one-off guard). `npx -y reaforge` answered the stdio
handshake with `REAforge 1.0.1` and 17 tools. Cache and log were removed
afterward.

**Bun (row 17).** `bun add -g reaforge` (Bun 1.4.5) installed
`reaforge@1.0.1` and all three binaries in 46 seconds (132 packages),
blocking two postinstalls as expected. `reaforge-connect doctor` reported
Node/build/REA `OK`, the handshake returned `REAforge 1.0.1` with 17 tools,
and running `reaforge-connect menu` explicitly wrote `~/.cursor/mcp.json`.
After `bun remove -g reaforge` removed the global install, cached `bunx`
was exercised against the registry: `bunx reaforge` returned `REAforge
1.0.1` with 17 tools and `bunx --package reaforge reaforge-connect doctor`
reported Node/build/REA `OK`. The test prefix, cache and logs were deleted.

**pnpm (row 18).** `pnpm add -g reaforge` (pnpm 10.34.10) installed
`reaforge@1.0.1` in 68 seconds (132 packages) and printed
`Ignored build scripts: frida@17.23.2, reaforge@1.0.1`. `doctor` reported
Node/build/REA `OK`, the handshake returned `REAforge 1.0.1` with 17 tools,
and the explicit menu wrote `~/.cursor/mcp.json`. `pnpm dlx reaforge` in a
clean state returned `REAforge 1.0.1` with 17 tools in 88 seconds. The test
prefix/store/home and logs were deleted.

**Cleanup.** All registry test installs (`npm` prefix/home, `_npx` cache,
pnpm home/store/XDG dirs, Bun prefix/cache) were deleted after verification.
A final filesystem check found no `reaforge`, `reaforge-connect` or
`reaforge-combined` binaries outside the source checkout, and none of the
test directories remained.

Homebrew's Landlock sandbox cannot execute `/usr/bin/env` inside this proot
host, so the test set `HOMEBREW_NO_SANDBOX_LINUX=1`; that is a host workaround,
not a formula requirement. The tap repository
`Mohammedsayeed-builder/homebrew-reaforge` is not published, so the
`brew install Mohammedsayeed-builder/reaforge/reaforge` shorthand is not
live-tested; the same formula was installed through a local tap.

## Post-install client menu

`reaforge-connect menu` renders the dragon banner with the installed version and
`Created by Mohammed Sayeed`, lists detected clients, registers the selected
client, and offers to connect another. It was run in a real pseudo-terminal
against an isolated `HOME`:

```text
\||/  REAforge 1.0.1 client setup
      Created by Mohammed Sayeed
...
Select a client [1-8], j, or q: 3
[REAforge] Cursor/Grok Build: .../.cursor/mcp.json
Connect another client? [y/N] n
Done.
```

The resulting `~/.cursor/mcp.json` contained the `reaforge` stdio server entry.
The POSIX and PowerShell installers call this menu automatically after a
successful install. Both accept a skip flag (`--no-connect` / `-NoConnect`) and
`REAFORGE_NO_CONNECT=1` for unattended runs.

npm 11 invoked the package's `postinstall` automatically; the menu was visible
even though npm captures lifecycle stdout because the menu opens `/dev/tty`
itself. The installed server passed `doctor` and answered `REAforge 1.0.1` with
17 tools. npm 12 blocks install scripts by default; `--allow-scripts` makes the
menu run (see the npm rows below). pnpm and Bun block lifecycle scripts by
default, so their documented flow is install followed by
`reaforge-connect menu`.

## Installer TUI

The POSIX installer was run in a real pseudo-terminal (`script -qec ...`) against
a local source archive. It exited `0` and the captured terminal output includes:

- the dragon banner and `REAforge installer` intro;
- `Created by Mohammed Sayeed`;
- `REAforge 1.0.1` in the dragon banner and `Version 1.0.1` in the info block;
- `Action Install`, source, Node/npm versions, install and command paths;
- live dragon status updates from `0s` through `150s` while `npm ci` ran;
- `REAforge 1.0.1 installed` at the end.

The commands linked by that install were then checked:

```text
reaforge-connect doctor
OK    node >= 22: node v24.22.1 ...
OK    server build: .../dist/server/reader-main.js
OK    REA dependency: .../node_modules/rea-agents
initialize -> REAforge 1.0.1
```

`bash -n scripts/install.sh` and the PowerShell parser both pass. Running the
POSIX installer with `--no-tui` on redirected output produced zero escape
bytes. The PowerShell installer (`pwsh` 7.7.1 on Linux) was also run to
completion against a local ZIP served over localhost: it printed the dragon
banner, `Created by Mohammed Sayeed`, `Version 1.0.1`, `Action Install`, the
staged dragon status, and `REAforge 1.0.1 installed`, exiting `0`. Its
installed server returned `REAforge 1.0.1` and its doctor reported the Node,
build and REA dependency checks as `OK`. Native Windows `cmd.exe` execution of
the `.cmd` wrappers remains unverified.

## Client registration

With `HOME` and the working directory redirected to temporary folders,
`reaforge-connect install` wrote a `reaforge` entry for all nine supported
clients:

| Client | File written |
| --- | --- |
| OpenCode | `~/.config/opencode/opencode.json` (`mcp.servers`) |
| Claude Code | `~/.claude.json` via `claude mcp add --scope user` |
| Cursor | `~/.cursor/mcp.json` |
| Codex CLI | `~/.codex/config.toml` |
| Gemini CLI | `~/.gemini/settings.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Claude Desktop | `~/.config/Claude/claude_desktop_config.json` |
| VS Code / Copilot | `.mcp.json` |
| VS Code editor-managed | `.vscode/mcp.json` |

All files contained the Node path and the installed `reader-main.js` path.
No client UI was launched.

## Not verified

- Native Windows `cmd.exe` execution of the generated `.cmd` wrappers.
- Native macOS execution.
- The published tap shorthand `brew install Mohammedsayeed-builder/reaforge/reaforge`
  (the formula itself passed through a local tap).
- npm registry commands until the 2FA publish completes.
- A live MCP client session in a GUI; only stdio handshakes and config files.
