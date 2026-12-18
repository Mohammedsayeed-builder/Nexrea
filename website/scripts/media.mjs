#!/usr/bin/env node
/**
 * Regenerates the static marketing media in public/media/:
 *   - hero-fallback.png (1280x900) — real WebGL still of the Three.js scene
 *   - og-cover.png      (1200x630) — Open Graph / Twitter cover, composed from the hero still
 *
 * Requirements:
 *   - Chromium/Chrome on PATH or CHROME_BIN
 *   - Linux headless: Xvfb + xwd + ffmpeg + Mesa software GL (`xvfb`, `x11-apps`,
 *     `ffmpeg`, `libegl1`, `libegl-mesa0`, `libgl1-mesa-dri`, `libgles2`).
 *     Chromium runs headed inside a private Xvfb display with llvmpipe WebGL;
 *     the frame is captured with xwd and cropped with ffmpeg. This avoids both
 *     SwiftShader crashes and CDP screenshot hangs seen in restricted containers.
 *
 * Usage: npm run media
 */
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { build } from "esbuild";
import { access, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const execFileAsync = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const mediaDir = join(root, "scripts", "media");
const tmp = join(root, ".media-tmp");
const outDir = join(root, "public", "media");
const chrome = process.env.CHROME_BIN || process.env.CHROMIUM_BIN || "chromium";

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function pngSize(buffer) {
  if (buffer.length < 24 || buffer.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function waitForJson(port, timeoutMs = 40000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json`);
      if (response.ok) return await response.json();
    } catch {
      /* keep polling */
    }
    await sleep(250);
  }
  throw new Error(`Chromium DevTools endpoint on port ${port} did not respond`);
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolvePromise, reject, timer } = this.pending.get(message.id);
        clearTimeout(timer);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolvePromise(message.result);
      }
    });
  }
  async open() {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise((resolvePromise, reject) => {
      this.ws.addEventListener("open", resolvePromise);
      this.ws.addEventListener("error", reject);
    });
  }
  send(method, params = {}, timeoutMs = 15000) {
    this.id += 1;
    const id = this.id;
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolvePromise, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function captureWithWebgl({ url, output, width, height, settleMs }) {
  const display = 120 + Math.floor(Math.random() * 70);
  const port = 9400 + Math.floor(Math.random() * 300);
  const profile = join(tmp, `chrome-profile-${port}`);
  const xwdFile = join(tmp, `capture-${port}.xwd`);

  const xvfb = spawn("Xvfb", [`:${display}`, "-screen", "0", `${width}x${height}x24`, "-ac", "-nolisten", "tcp"], {
    detached: true,
    stdio: "ignore",
  });

  const startedX = Date.now();
  while (!(await exists(`/tmp/.X11-unix/X${display}`))) {
    if (Date.now() - startedX > 8000) throw new Error(`Xvfb :${display} did not start`);
    await sleep(150);
  }

  const env = { ...process.env, DISPLAY: `:${display}`, LIBGL_ALWAYS_SOFTWARE: "1" };
  const child = spawn(
    chrome,
    [
      "--no-sandbox",
      "--test-type",
      "--disable-dev-shm-usage",
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      "--use-angle=gl",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--allow-file-access-from-files",
      "--no-first-run",
      "--no-default-browser-check",
      `--app=${url}`,
      `--window-size=${width},${height}`,
      "--window-position=0,0",
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${port}`,
    ],
    { env, detached: true, stdio: ["ignore", "ignore", "pipe"] },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
    if (stderr.length > 20000) stderr = stderr.slice(-20000);
  });

  let cdp = null;
  try {
    let targets;
    try {
      targets = await waitForJson(port);
    } catch (error) {
      throw new Error(`${error.message}\n${stderr.slice(-1500)}`);
    }
    const page = targets.find((target) => target.type === "page");
    if (!page) throw new Error("No page target found in Chromium");
    cdp = new Cdp(page.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send("Runtime.enable");

    const started = Date.now();
    let state = null;
    while (Date.now() - started < 30000) {
      try {
        const result = await cdp.send("Runtime.evaluate", {
          expression:
            '({ ready: document.documentElement.dataset.ready || "", error: document.documentElement.dataset.error || "", href: location.href })',
          returnByValue: true,
        });
        state = result.result?.value;
        if (state && state.error) throw new Error(`Scene render error: ${state.error}`);
        if (state && state.ready === "true") break;
      } catch (error) {
        if (String(error.message).startsWith("Scene render error")) throw error;
      }
      await sleep(300);
    }
    if (!state || state.ready !== "true") {
      throw new Error(
        `Scene did not become ready in time (state=${JSON.stringify(state)})\n${stderr.slice(-1200)}`,
      );
    }
    await sleep(settleMs);

    await execFileAsync("xwd", ["-root", "-silent", "-out", xwdFile], { env, timeout: 20000 });
    await execFileAsync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        xwdFile,
        "-vf",
        `crop=${width}:${height}:0:0`,
        "-frames:v",
        "1",
        output,
      ],
      { timeout: 30000 },
    );
    const png = await readFile(output);
    return pngSize(png);
  } finally {
    try {
      if (cdp) cdp.close();
    } catch {
      /* ignore */
    }
    for (const proc of [child, xvfb]) {
      try {
        process.kill(-proc.pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
    await sleep(300);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
    await rm(xwdFile, { force: true }).catch(() => {});
  }
}

async function captureHeadless({ url, output, width, height, budget }) {
  const args = [
    "--headless",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--allow-file-access-from-files",
    `--window-size=${width},${height}`,
    `--virtual-time-budget=${budget}`,
    `--screenshot=${output}`,
    url,
  ];
  const { stderr } = await execFileAsync(chrome, args, { maxBuffer: 8 * 1024 * 1024 });
  const png = await readFile(output);
  const size = pngSize(png);
  if (!size) throw new Error(`Screenshot did not produce a PNG: ${output}\n${stderr.slice(-800)}`);
  return size;
}

async function main() {
  await mkdir(outDir, { recursive: true });
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });

  console.log("Bundling offline scene renderer…");
  await build({
    absWorkingDir: root,
    entryPoints: [join(mediaDir, "hero-entry.js")],
    outfile: join(tmp, "hero.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    legalComments: "none",
    logLevel: "warning",
  });
  let heroHtml = await readFile(join(mediaDir, "hero.html"), "utf8");
  heroHtml = heroHtml.replaceAll("../../public/", "../public/");
  await writeFile(join(tmp, "hero.html"), heroHtml, "utf8");

  const fallbackPath = join(outDir, "hero-fallback.png");
  console.log("Rendering 3D hero still (1280x900) under Xvfb + Mesa llvmpipe…");
  const heroSize = await captureWithWebgl({
    url: pathToFileURL(join(tmp, "hero.html")).href,
    output: fallbackPath,
    width: 1280,
    height: 900,
    settleMs: 3200,
  });
  console.log(
    `  hero-fallback.png: ${heroSize?.width}x${heroSize?.height}, ${((await stat(fallbackPath)).size / 1024).toFixed(0)} KiB`,
  );

  const ogPath = join(outDir, "og-cover.png");
  console.log("Composing Open Graph cover (1200x630)…");
  const ogSize = await captureHeadless({
    url: pathToFileURL(join(mediaDir, "og.html")).href,
    output: ogPath,
    width: 1200,
    height: 630,
    budget: 2500,
  });
  console.log(`  og-cover.png:      ${ogSize.width}x${ogSize.height}, ${((await stat(ogPath)).size / 1024).toFixed(0)} KiB`);

  if (!heroSize || heroSize.width !== 1280 || heroSize.height !== 900) {
    throw new Error(`hero-fallback.png has unexpected size ${heroSize?.width}x${heroSize?.height}`);
  }
  if (ogSize.width !== 1200 || ogSize.height !== 630) {
    throw new Error(`og-cover.png has unexpected size ${ogSize.width}x${ogSize.height}`);
  }

  await rm(tmp, { recursive: true, force: true });
  console.log("Media written to public/media/.");
}

main().catch(async (error) => {
  console.error(error.message || error);
  process.exit(1);
});
