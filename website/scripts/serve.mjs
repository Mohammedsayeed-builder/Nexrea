#!/usr/bin/env node
/**
 * Zero-dependency static preview server for website/dist.
 * Usage: npm run preview [-- --port 4173 --host 127.0.0.1]
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const port = Number(process.env.PORT || getArg("--port", "4173"));
const host = process.env.HOST || getArg("--host", "127.0.0.1");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    const filePath = resolve(join(root, safePath));
    if (filePath !== root && !filePath.startsWith(root + sep)) {
      response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      response.end("Forbidden");
      return;
    }

    let info;
    try {
      info = await stat(filePath);
    } catch {
      info = null;
    }
    if (!info || !info.isFile()) {
      const notFound = await stat(join(root, "404.html")).catch(() => null);
      if (notFound) {
        response.writeHead(404, { "content-type": "text/html; charset=utf-8" });
        createReadStream(join(root, "404.html")).pipe(response);
      } else {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("Not found");
      }
      return;
    }

    const type = MIME[extname(filePath).toLowerCase()] || "application/octet-stream";
    const baseHeaders = {
      "content-type": type,
      "cache-control": "no-store",
      "accept-ranges": "bytes",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    };

    if (request.method === "HEAD") {
      response.writeHead(200, { ...baseHeaders, "content-length": info.size });
      response.end();
      return;
    }

    const range = request.headers.range;
    if (range && type.startsWith("video/")) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        let start = match[1] ? Number(match[1]) : 0;
        let end = match[2] ? Number(match[2]) : info.size - 1;
        if (!match[1] && match[2]) {
          start = Math.max(0, info.size - Number(match[2]));
          end = info.size - 1;
        }
        start = Math.max(0, Math.min(start, info.size - 1));
        end = Math.max(start, Math.min(end, info.size - 1));
        response.writeHead(206, {
          ...baseHeaders,
          "content-range": `bytes ${start}-${end}/${info.size}`,
          "content-length": end - start + 1,
        });
        createReadStream(filePath, { start, end }).pipe(response);
        return;
      }
    }

    response.writeHead(200, { ...baseHeaders, "content-length": info.size });
    if (request.method === "GET") createReadStream(filePath).pipe(response);
    else response.end();
  } catch (error) {
    response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    response.end("Internal server error");
  }
});

server.listen(port, host, () => {
  console.log(`Nexrea site preview: http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${port}/`);
});
