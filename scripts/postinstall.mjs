#!/usr/bin/env node
/**
 * Best-effort post-install client chooser.
 *
 * npm, pnpm and Bun only run this when their script policy allows lifecycle
 * scripts. REAforge must never fail an install because the chooser is
 * unavailable, so every path below exits 0.
 *
 * When the package manager pipes stdout, connect.mjs opens /dev/tty (or the
 * Windows console) itself so the dragon banner and menu are still visible.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;

function truthy(value) {
  return value !== undefined && value !== "" && value !== "0" && value !== "false";
}

function under(root, parent) {
  const normalized = parent.endsWith(sep) ? parent : `${parent}${sep}`;
  return root === parent || root.startsWith(normalized);
}

function isGlobalInstall() {
  if (env.REAFORGE_FORCE_MENU === "1") return true;
  if (env.npm_config_global === "true" || env.npm_config_location === "global") return true;
  if (env.PNPM_HOME && under(PACKAGE_ROOT, env.PNPM_HOME)) return true;
  if (env.BUN_INSTALL && under(PACKAGE_ROOT, env.BUN_INSTALL)) return true;
  return false;
}

function isOneOffRunner() {
  if (env.npm_command === "exec" || env.npm_config_command === "exec") return true;
  return /(^|[\\/])_npx([\\/]|$)/u.test(PACKAGE_ROOT);
}

function main() {
  if (env.REAFORGE_NO_CONNECT === "1") return;
  if (truthy(env.CI) && env.REAFORGE_FORCE_MENU !== "1") return;
  if (isOneOffRunner() && env.REAFORGE_FORCE_MENU !== "1") return;
  if (!isGlobalInstall()) return;

  const connect = resolve(PACKAGE_ROOT, "scripts", "connect.mjs");
  const server = resolve(PACKAGE_ROOT, "dist", "server", "reader-main.js");
  if (!existsSync(connect) || !existsSync(server)) return;

  const result = spawnSync(process.execPath, [connect, "menu"], {
    stdio: "inherit",
    env: { ...env, REAFORGE_POSTINSTALL: "1" },
    timeout: 120_000,
    killSignal: "SIGTERM",
  });
  if (result.error && result.error.code !== "ETIMEDOUT") {
    process.stdout.write(
      `[REAforge] Client menu unavailable (${result.error.message}). Run: reaforge-connect menu\n`,
    );
  }
}

try {
  main();
} catch {
  // A post-install convenience must never turn a successful install into a failure.
}
process.exit(0);
