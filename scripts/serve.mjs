#!/usr/bin/env node
// scripts/serve.mjs — the dev static file server.
//
// DEV ONLY. The public host and its reverse proxy are bead B28.
//
// "Open a URL and play" means the game starts with no install and no build
// step. This serves client/ over plain node:http, with no dependencies.
//
//   node scripts/serve.mjs                 # port 8080
//   node scripts/serve.mjs --port 0        # ephemeral port (prints it)
//   node scripts/serve.mjs --root client   # serve something else
//
// The path handling is the part that matters: a request for a path outside
// the served root must return 404 WITHOUT touching the filesystem. A static
// server that reads outside its root is a file disclosure, so the check
// happens on the RESOLVED path, after normalisation, and the containment is
// asserted rather than assumed.

import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve, sep, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const PORT = Number(argOf("--port", "8080"));
const ROOT = resolve(REPO, argOf("--root", "client"));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

/** Resolve a URL path to a file inside ROOT, or null if it escapes. */
function resolveInside(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  // Normalise, then join. A path that escapes via ".." fails the prefix
  // check below.
  const full = resolve(join(ROOT, decoded));
  if (full !== ROOT && !full.startsWith(ROOT + sep)) return null;
  return full;
}

const server = createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "content-type": "text/plain" });
    return res.end("method not allowed\n");
  }

  let target = resolveInside(req.url || "/");
  if (!target) {
    res.writeHead(404, { "content-type": "text/plain" });
    return res.end("not found\n");
  }

  let info;
  try {
    info = statSync(target);
    if (info.isDirectory()) {
      target = join(target, "index.html");
      info = statSync(target);
    }
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    return res.end("not found\n");
  }

  res.writeHead(200, {
    "content-type": TYPES[extname(target)] || "application/octet-stream",
    "content-length": info.size,
    "cache-control": "no-cache",
  });
  if (req.method === "HEAD") return res.end();
  createReadStream(target).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  const addr = server.address();
  console.log(`mjolnir dev server: http://127.0.0.1:${addr.port}/  (root ${ROOT})`);
});

// Keep the process honest about its own root, so a misconfiguration is
// visible in the log rather than inferred later.
process.on("uncaughtException", (e) => {
  console.error("dev server:", e.message);
  process.exit(1);
});
