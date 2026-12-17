#!/usr/bin/env bash
#
# REAforge installer — downloads the repository source, builds it, and links
# the MCP servers plus the client-connector into a local bin directory.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh | bash
#   curl -fsSL .../install.sh | bash -s -- --client opencode
#
# Re-running the installer replaces the managed install directory. Analyses
# live in ~/.local/state/reaforge and are never touched.
set -euo pipefail

REPO="${REAFORGE_REPO:-Mohammedsayeed-builder/REAforge}"
REF="${REAFORGE_REF:-main}"
INSTALL_DIR="${REAFORGE_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/reaforge}"
BIN_DIR="${REAFORGE_BIN_DIR:-$HOME/.local/bin}"
CLIENT="${REAFORGE_CLIENT:-}"
COMBINED="${REAFORGE_COMBINED:-0}"
BUILD="${REAFORGE_BUILD:-0}"
KEEP_DEV=0
LINK=1
NO_TUI="${REAFORGE_NO_TUI:-0}"
NO_CONNECT="${REAFORGE_NO_CONNECT:-0}"
MARKER=".reaforge-install"

say() { printf '[REAforge] %s\n' "$*"; }
fail() { printf '[REAforge] error: %s\n' "$*" >&2; exit 1; }
note() { printf '  %s•%s %s\n' "$C_DIM" "$C_RESET" "$*"; }

DRAGON_LINES=11
DRAGON_FRAMES=(
'      \||/       REAforge __VERSION__
      |  @___oo  Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;'
'      \||/       REAforge __VERSION__
      |  O___oo~ Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~'
'      \||/       REAforge __VERSION__
      |  O___oO~~ Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~~'
'      \||/       REAforge __VERSION__
      |  o___oo~* Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~~'
'      \||/       REAforge __VERSION__
      |  -___oo  Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;~'
'      \||/       REAforge __VERSION__
      |  @___oo* Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;'
'      \||/       REAforge __VERSION__
      |  O___oo~ Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;'
'      \||/       REAforge __VERSION__
      |  @___oo  Static Android analysis for MCP
    /\  /\   / (__,,,,|   Created by Mohammed Sayeed
   ) /^\) ^\/ _)
   )   /^\/   _)
   )   _ /  / _)
/\  )/\/ ||  | )_)
<  >      |(,,) )__)
 ||      /    \)___)\
 | \____(      )___) )___
  \______(_______;;; __;;;'
)

tui_intro() {
  printf '\n  %s\\||/%s  %sREAforge%s %sinstaller%s\n' \
    "$C_CYAN" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET"
  printf '        %sCreated by Mohammed Sayeed%s\n' "$C_MAGENTA" "$C_RESET"
  printf '  %s@%s  %s%s%s\n\n' "$C_GREEN" "$C_RESET" "$C_DIM" "$REPO@$REF" "$C_RESET"
}

draw_dragon_frame() {
  local frame="$1" line
  frame="${frame//__VERSION__/$PKG_VERSION}"
  while IFS= read -r line; do
    printf '\r\033[2K%s%s%s\n' "$C_CYAN" "$line" "$C_RESET"
  done <<< "$frame"
}

tui_banner() {
  local i last art
  last=$(( ${#DRAGON_FRAMES[@]} - 1 ))
  if [ "$ANIMATE" -eq 1 ] && [ "${REAFORGE_NO_ANIMATION:-0}" != "1" ]; then
    for ((i = 0; i <= last; i++)); do
      draw_dragon_frame "${DRAGON_FRAMES[$i]}"
      if [ "$i" -lt "$last" ]; then
        printf '\033[%dA' "$DRAGON_LINES"
        sleep 0.08
      fi
    done
  else
    art="${DRAGON_FRAMES[$last]//__VERSION__/$PKG_VERSION}"
    printf '%s%s%s\n' "$C_CYAN" "$art" "$C_RESET"
  fi
  printf '\n'
  printf '  %sVersion%s    %s%s%s\n' "$C_DIM" "$C_RESET" "$C_GREEN" "$PKG_VERSION" "$C_RESET"
  printf '  %sAction%s     %s\n' "$C_DIM" "$C_RESET" "${TUI_ACTION:-Install}"
  printf '  %sSource%s     %s@%s\n' "$C_DIM" "$C_RESET" "$REPO" "$REF"
  printf '  %sNode%s       %s · npm %s\n' "$C_DIM" "$C_RESET" "$NODE_VERSION" "$NPM_VERSION"
  printf '  %sInstall%s    %s\n' "$C_DIM" "$C_RESET" "$INSTALL_DIR"
  if [ "$LINK" -eq 1 ]; then
    printf '  %sCommands%s   %s\n' "$C_DIM" "$C_RESET" "$BIN_DIR"
  fi
  printf '\n'
}

run_step() {
  local label="$1"
  shift
  local log="$TMP_DIR/step.log"
  local step_pid rc=0 elapsed=0 frame=0 spin='|/-\\'
  if [ "$ANIMATE" -eq 1 ]; then
    printf '  %s\\||/%s  %s%s%s  %s' "$C_CYAN" "$C_RESET" "$C_DIM" "$label" "$C_RESET" "$C_MAGENTA"
    ( "$@" ) >"$log" 2>&1 &
    step_pid=$!
    trap 'kill "$step_pid" 2>/dev/null || true; exit 130' INT TERM
    SECONDS=0
    while kill -0 "$step_pid" 2>/dev/null; do
      frame=$(( (frame + 1) % 4 ))
      printf '\r\033[K  %s\\||/%s  %s%s%s  %s%s%s  %s%ss%s' \
        "$C_CYAN" "$C_RESET" "$C_DIM" "$label" "$C_RESET" \
        "$C_MAGENTA" "${spin:$frame:1}" "$C_RESET" \
        "$C_DIM" "$SECONDS" "$C_RESET"
      sleep 0.15
    done
    wait "$step_pid" || rc=$?
    trap - INT TERM
    printf '\r\033[K'
    if [ "$rc" -eq 0 ]; then
      printf '  %s\\||/%s  %s✓%s %s\n' "$C_CYAN" "$C_RESET" "$C_GREEN" "$C_RESET" "$label"
    else
      printf '  %s\\||/%s  %s✗%s %s\n' "$C_CYAN" "$C_RESET" "$C_RED" "$C_RESET" "$label" >&2
      tail -n 40 "$log" >&2 || true
    fi
  else
    printf '  %s\\||/%s  %s ...\n' "$C_CYAN" "$C_RESET" "$label"
    "$@" || rc=$?
  fi
  return "$rc"
}

usage() {
  cat <<'EOF'
REAforge installer

Options:
  --home DIR        Install directory (default: $XDG_DATA_HOME/reaforge or ~/.local/share/reaforge)
  --bin-dir DIR     Command directory (default: ~/.local/bin)
  --ref REF         Git branch or tag to install (default: main)
  --client NAME     Register a client after install: opencode, claude, cursor,
                    codex, gemini, vscode, vscode-editor, windsurf, claude-desktop
  --combined        Register the combined 302-tool server instead of reader-only
  --build           Rebuild dist from TypeScript instead of using the prebuilt dist
  --no-link         Install but do not create commands
  --no-tui          Disable colours and the animated dragon status line
  --no-connect      Do not open the interactive client menu after install
  --keep-dev        Keep TypeScript/Vitest dev dependencies after a source build
  -h, --help        Show this help

Environment:
  REAFORGE_REPO     GitHub owner/repo override
  REAFORGE_REF      Branch or tag (same as --ref)
  REAFORGE_HOME     Install directory
  REAFORGE_BIN_DIR  Command directory
  REAFORGE_CLIENT   Client to register (same as --client)
  REAFORGE_COMBINED=1
  REAFORGE_BUILD=1  Same as --build
  REAFORGE_NO_TUI=1 Same as --no-tui
  REAFORGE_NO_ANIMATION=1
                    Show the static dragon banner instead of animating it
  REAFORGE_NO_CONNECT=1
                    Same as --no-connect
  REAFORGE_TARBALL  Local tarball or URL instead of GitHub
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --home) [ -n "${2:-}" ] || fail "--home needs a directory"; INSTALL_DIR="$2"; shift 2 ;;
    --bin-dir) [ -n "${2:-}" ] || fail "--bin-dir needs a directory"; BIN_DIR="$2"; shift 2 ;;
    --ref) [ -n "${2:-}" ] || fail "--ref needs a branch or tag"; REF="$2"; shift 2 ;;
    --client) [ -n "${2:-}" ] || fail "--client needs a name"; CLIENT="$2"; shift 2 ;;
    --combined) COMBINED=1; shift ;;
    --build) BUILD=1; shift ;;
    --no-link) LINK=0; shift ;;
    --no-tui) NO_TUI=1; shift ;;
    --no-connect) NO_CONNECT=1; shift ;;
    --keep-dev) KEEP_DEV=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) fail "unknown option: $1 (try --help)" ;;
  esac
done

case "$INSTALL_DIR" in
  ""|"/"|"$HOME") fail "refusing unsafe install directory: '$INSTALL_DIR'" ;;
esac
case "$BIN_DIR" in
  ""|"/") fail "refusing unsafe bin directory: '$BIN_DIR'" ;;
esac

if [ -t 1 ] && [ "$NO_TUI" != "1" ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-dumb}" != "dumb" ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_CYAN=$'\033[36m'
  C_GREEN=$'\033[32m'
  C_MAGENTA=$'\033[35m'
  C_RED=$'\033[31m'
  ANIMATE=1
else
  C_RESET=''
  C_BOLD=''
  C_DIM=''
  C_CYAN=''
  C_GREEN=''
  C_MAGENTA=''
  C_RED=''
  ANIMATE=0
fi

command -v node >/dev/null 2>&1 || fail "Node.js 22+ is required. Install it from https://nodejs.org or your package manager."
NODE_BIN="$(command -v node)"
NODE_VERSION="$("$NODE_BIN" -p 'process.versions.node')"
NODE_MAJOR="${NODE_VERSION%%.*}"
[ "$NODE_MAJOR" -ge 22 ] || fail "Node.js 22+ is required; found $NODE_VERSION at $NODE_BIN."

NPM_BIN="$(command -v npm 2>/dev/null || true)"
if [ -z "$NPM_BIN" ]; then
  NPM_BIN="$(dirname "$NODE_BIN")/npm"
  [ -x "$NPM_BIN" ] || fail "npm was not found next to $NODE_BIN. Install Node.js with npm."
fi
NPM_VERSION="$("$NPM_BIN" --version 2>/dev/null || printf 'unknown')"

download() {
  url="$1"
  out="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 --retry-delay 2 "$url" -o "$out"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$out" "$url"
  else
    fail "curl or wget is required to download REAforge."
  fi
}

fetch_archive() {
  if [ -n "${REAFORGE_TARBALL:-}" ]; then
    if [ -f "$REAFORGE_TARBALL" ]; then
      cp "$REAFORGE_TARBALL" "$ARCHIVE"
    else
      download "$REAFORGE_TARBALL" "$ARCHIVE"
    fi
  else
    download "https://codeload.github.com/$REPO/tar.gz/$REF" "$ARCHIVE"
  fi
}

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/reaforge-install.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT
ARCHIVE="$TMP_DIR/source.tar.gz"
STAGE="$TMP_DIR/source"
mkdir -p "$STAGE"

tui_intro
run_step "Downloading REAforge source" fetch_archive

tar -xzf "$ARCHIVE" -C "$STAGE" --strip-components=1
[ -f "$STAGE/package.json" ] || fail "the downloaded archive does not look like REAforge (package.json missing)."
[ -f "$STAGE/package-lock.json" ] || fail "package-lock.json is missing from the archive; refusing an unpinned install."
grep -Eq '"name": "(reaforge|reaforge-mcp)"' "$STAGE/package.json" || fail "the archive is not the REAforge package."

PKG_VERSION="$(sed -n 's/^[[:space:]]*"version": "\([^"]*\)".*/\1/p' "$STAGE/package.json" | head -n 1)"
[ -n "$PKG_VERSION" ] || fail "could not read the REAforge version from package.json."

TUI_ACTION="Install"
if [ -f "$INSTALL_DIR/$MARKER" ]; then
  TUI_ACTION="Update"
fi
tui_banner

if [ -e "$INSTALL_DIR" ] && [ ! -f "$INSTALL_DIR/$MARKER" ]; then
  if [ -n "$(find "$INSTALL_DIR" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null)" ]; then
    fail "$INSTALL_DIR already exists and was not created by this installer. Choose another directory with --home."
  fi
fi

mkdir -p "$INSTALL_DIR"
if [ -f "$INSTALL_DIR/$MARKER" ]; then
  find "$INSTALL_DIR" -mindepth 1 -maxdepth 1 ! -name "$MARKER" -exec rm -rf {} +
fi
cp -R "$STAGE/." "$INSTALL_DIR/"
printf 'REAforge managed install. Re-run scripts/install.sh to replace it.\n' > "$INSTALL_DIR/$MARKER"

HAVE_DIST=0
if [ "$BUILD" -eq 0 ] && [ -f "$INSTALL_DIR/dist/server/reader-main.js" ] && [ -f "$INSTALL_DIR/dist/server/combined-main.js" ]; then
  HAVE_DIST=1
fi

npm_ci_runtime() { ( cd "$INSTALL_DIR" && "$NPM_BIN" ci --omit=dev --omit=optional --no-audit --no-fund ); }
npm_ci_all() { ( cd "$INSTALL_DIR" && "$NPM_BIN" ci --no-audit --no-fund ); }
npm_build() { ( cd "$INSTALL_DIR" && "$NPM_BIN" run build ); }
npm_prune() { ( cd "$INSTALL_DIR" && "$NPM_BIN" prune --omit=dev --no-audit --no-fund >/dev/null ); }

if [ "$HAVE_DIST" -eq 1 ]; then
  note "Using prebuilt dist from the archive"
  run_step "Installing runtime dependencies (production only)" npm_ci_runtime
else
  run_step "Installing dependencies (pinned lockfile)" npm_ci_all

  run_step "Building TypeScript" npm_build
  [ -f "$INSTALL_DIR/dist/server/reader-main.js" ] || fail "build did not emit dist/server/reader-main.js."
  [ -f "$INSTALL_DIR/dist/server/combined-main.js" ] || fail "build did not emit dist/server/combined-main.js."

  if [ "$KEEP_DEV" -eq 0 ]; then
    run_step "Removing build-only dependencies" npm_prune
  fi
fi

chmod +x "$INSTALL_DIR/dist/server/reader-main.js" "$INSTALL_DIR/dist/server/combined-main.js" "$INSTALL_DIR/scripts/connect.mjs"

sh_quote() {
  printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

write_wrapper() {
  name="$1"
  target="$2"
  wrapper="$BIN_DIR/$name"
  {
    printf '#!/usr/bin/env bash\n'
    printf 'exec %s %s "$@"\n' "$(sh_quote "$NODE_BIN")" "$(sh_quote "$target")"
  } > "$wrapper"
  chmod +x "$wrapper"
}

if [ "$LINK" -eq 1 ]; then
  mkdir -p "$BIN_DIR"
  write_wrapper "reaforge" "$INSTALL_DIR/dist/server/reader-main.js"
  write_wrapper "reaforge-combined" "$INSTALL_DIR/dist/server/combined-main.js"
  write_wrapper "reaforge-connect" "$INSTALL_DIR/scripts/connect.mjs"
  note "Commands: $BIN_DIR/reaforge, reaforge-combined, reaforge-connect"
  case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *) note "Add $BIN_DIR to PATH: export PATH=\"$BIN_DIR:\$PATH\"" ;;
  esac
fi

printf '\n  %s\\||/%s  %sREAforge %s%s installed%s\n' \
  "$C_CYAN" "$C_RESET" "$C_BOLD" "$C_GREEN" "$PKG_VERSION" "$C_RESET"
printf '        %sCreated by Mohammed Sayeed%s\n' "$C_MAGENTA" "$C_RESET"
printf '  %sLocation%s  %s\n\n' "$C_DIM" "$C_RESET" "$INSTALL_DIR"
if [ -n "$CLIENT" ]; then
  CONNECT="$BIN_DIR/reaforge-connect"
  [ -x "$CONNECT" ] || fail "cannot register $CLIENT because --no-link was used."
  set -- install "$CLIENT"
  [ "$COMBINED" = "1" ] && set -- "$@" --combined
  if [ "$COMBINED" = "1" ]; then
    REAFORGE_COMBINED=1 "$CONNECT" "$@"
  else
    "$CONNECT" "$@"
  fi
else
  mode="reader-only (17 tools)"
  [ "$COMBINED" = "1" ] && mode="combined (302 tools)"
  note "Mode for registration: $mode"
  if [ "$LINK" -eq 1 ] && [ "$NO_CONNECT" != "1" ] && [ -z "${CI:-}" ]; then
    CONNECT="$BIN_DIR/reaforge-connect"
    if [ -x "$CONNECT" ]; then
      note "Starting the client setup menu"
      menu_args=(menu)
      [ "$COMBINED" = "1" ] && menu_args+=(--combined)
      if [ "$COMBINED" = "1" ]; then
        REAFORGE_COMBINED=1 "$CONNECT" "${menu_args[@]}" || true
      else
        "$CONNECT" "${menu_args[@]}" || true
      fi
    fi
  fi
  note "Next: reaforge-connect doctor"
  note "      reaforge-connect menu             # choose a client and connect it"
  note "      reaforge-connect install opencode # or claude, cursor, codex, gemini, vscode, windsurf"
fi
