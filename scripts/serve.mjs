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
//
// B32 — the browser build loads. The client lives at the URL root (/boot.js,
// /ui/room.js, /render/canvas2d.js) and its modules resolve `../shared/...`
// and `../../art/src/...` against that root, so a browser requests
// /shared/protocol.js and /art/src/mobiles/index.js. Those are served as
// EXPLICIT NAMED MOUNTS, each with the same resolved-path containment check
// as client/ — never by widening the root to the repository (which would
// put GOAL.md, queue/ and tests/ on the public internet).
//
// shared/data.js reads the tables through node:fs at import time. In a
// browser there is no node:fs, so the served HTML carries an import map
// pointing node:fs/node:path/node:url at small browser shims; the fs shim
// reads the canonical table files from the explicit /__tables/ mount (the
// same files, still validated and renamed by the real shared/data.js).

import { createServer } from "node:http";
import { createReadStream, readFileSync, statSync } from "node:fs";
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

// Named mounts. Each prefix maps to its own directory; a request matched to
// a mount is then held inside that directory by resolveInside(), exactly as
// the client root is.
const MOUNTS = [
  { prefix: "/shared/", root: resolve(REPO, "shared") },
  { prefix: "/art/", root: resolve(REPO, "art") },
  { prefix: "/__tables/", root: resolve(REPO, "docs", "thors-hammer-1to1", "tables") },
];

// Browser shims for the node builtins shared/data.js imports. They are
// served inline so the repo still has zero dependencies and no build step.
const NODE_SHIMS = {
  "/__node/fs.js": `// browser shim for node:fs — reads the served tables synchronously
export function readFileSync(path, encoding = "utf8") {
  const name = String(path).split("/").pop();
  if (!/^[A-Za-z0-9._-]+\\.json$/.test(name)) {
    throw new Error("ENOENT: no such file " + path);
  }
  const xhr = new XMLHttpRequest();
  xhr.open("GET", "/__tables/" + name, false);
  xhr.send();
  if (xhr.status !== 200) throw new Error("ENOENT: no such file " + path);
  return xhr.responseText;
}
`,
  "/__node/path.js": `// browser shim for node:path — the two helpers shared/data.js calls
export function dirname(p) {
  const s = String(p);
  const i = s.lastIndexOf("/");
  return i <= 0 ? "/" : s.slice(0, i);
}
export function join(...parts) {
  let out = "";
  for (const part of parts) {
    if (part === undefined || part === null || part === "") continue;
    out = out ? out + "/" + String(part) : String(part);
  }
  return out.replace(/\\/+/g, "/");
}
`,
  "/__node/url.js": `// browser shim for node:url — import.meta.url is already an http(s) URL
export function fileURLToPath(url) {
  return typeof url === "string" ? url : String(url);
}
`,
};

const IMPORT_MAP = `<script type="importmap">${JSON.stringify({
  imports: {
    "node:fs": "/__node/fs.js",
    "node:path": "/__node/path.js",
    "node:url": "/__node/url.js",
  },
})}</script>`;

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

/** Resolve a URL path to a file inside ROOT (or a mount), or null if it escapes. */
function resolveInside(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  let root = ROOT;
  let path = decoded;
  for (const mount of MOUNTS) {
    if (decoded.startsWith(mount.prefix)) {
      root = mount.root;
      // Keep the leading slash on the remainder so path.join resolves it
      // relative to the mount root; containment is checked below.
      path = decoded.slice(mount.prefix.length - 1);
      break;
    }
  }
  // Normalise, then join. A path that escapes via ".." fails the prefix
  // check below — without any filesystem access.
  const full = resolve(join(root, path));
  if (full !== root && !full.startsWith(root + sep)) return null;
  return full;
}

const server = createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "content-type": "text/plain" });
    return res.end("method not allowed\n");
  }

  const rawPath = (req.url || "/").split("?")[0];
  if (Object.hasOwn(NODE_SHIMS, rawPath)) {
    const body = NODE_SHIMS[rawPath];
    res.writeHead(200, {
      "content-type": "text/javascript; charset=utf-8",
      "content-length": Buffer.byteLength(body),
      "cache-control": "no-cache",
    });
    return res.end(req.method === "HEAD" ? undefined : body);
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

  const type = TYPES[extname(target)] || "application/octet-stream";

  if (type.startsWith("text/html")) {
    // The import map must precede the module script so the browser resolves
    // shared/data.js's node:* imports before it fetches them.
    const html = readFileSync(target, "utf8").replace(
      /<head>/i,
      (head) => `${head}\n  ${IMPORT_MAP}`,
    );
    res.writeHead(200, {
      "content-type": type,
      "content-length": Buffer.byteLength(html),
      "cache-control": "no-cache",
    });
    return res.end(req.method === "HEAD" ? undefined : html);
  }

  res.writeHead(200, {
    "content-type": type,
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
