#!/usr/bin/env node
// tools/art-contact-sheet.mjs — review the art as a picture.
//
//   node tools/art-contact-sheet.mjs [--out <dir>]
//
// Starts the repo's own static server (scripts/serve.mjs) on an ephemeral
// port and drives the house's Python Playwright (tools/art-contact-sheet.py)
// against it. The page imports the repo's own modules — the mobile vector
// data, the item icons, the palette and the real 2D renderer — and writes:
//
//   mobiles.png — the sixteen mobiles on a muted backdrop, large and 40 px
//   icons.png   — the twelve item icons, large and 24 px
//   frame.png   — one frame from client/render/canvas2d.js
//
// No dependencies: node builtins + the host's Python Playwright. The
// default output directory is under the OS temp dir so generated rasters
// never land in the repository (art/ is text-only vector data).

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const SERVE = join(REPO, "scripts", "serve.mjs");
const PROBE = join(HERE, "art-contact-sheet.py");

function option(argv, name, fallback) {
  const eq = `${name}=`;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === name) {
      if (i + 1 >= argv.length) throw new Error(`${name} needs a value`);
      return argv[i + 1];
    }
    if (arg.startsWith(eq)) return arg.slice(eq.length);
  }
  return fallback;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function startServe() {
  return new Promise((resolveStart, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGTERM");
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolveStart({ child, base: `http://127.0.0.1:${m[1]}` });
      }
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`serve.mjs exited (${code ?? signal}) before its URL\n${err}`));
    });
  });
}

async function stopServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolveExit) => child.once("exit", resolveExit));
  child.kill("SIGTERM");
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

function runProbe(url, outDir) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(process.env.PYTHON || "python3", [PROBE, url, outDir], {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`contact-sheet render timed out\n${stdout}\n${stderr}`));
    }, 45000);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(
          new Error(
            `contact-sheet render failed (${code}):\n${stdout}\n${stderr}`,
          ),
        );
        return;
      }
      const line = stdout.trim().split("\n").pop();
      try {
        resolveRun(JSON.parse(line));
      } catch {
        reject(new Error(`contact-sheet render did not print JSON:\n${stdout}\n${stderr}`));
      }
    });
  });
}

async function main() {
  const outDir = resolve(
    option(process.argv.slice(2), "--out", join(tmpdir(), "mjolnir-art-contact-sheet")),
  );
  mkdirSync(outDir, { recursive: true });
  const server = await startServe();
  try {
    const report = await runProbe(`${server.base}/`, outDir);
    const files = report.files || {};
    for (const name of ["mobiles.png", "icons.png", "frame.png"]) {
      const file = files[name];
      if (!file || !file.bytes || file.inkPixels <= 0) {
        throw new Error(`contact sheet did not produce ${name}`);
      }
    }
    if (files["frame.png"].width !== 1280 || files["frame.png"].height !== 720) {
      throw new Error("frame.png is not 1280x720");
    }
    console.log(JSON.stringify(report));
    console.log(`ok: wrote ${outDir}/{mobiles,icons,frame}.png`);
  } finally {
    await stopServer(server);
  }
}

main().catch((err) => {
  console.error(`FAIL: ${err.message}`);
  process.exit(1);
});
