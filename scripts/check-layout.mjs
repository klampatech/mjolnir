#!/usr/bin/env node
// scripts/check-layout.mjs
//
// The repository layout is specified in docs/PLAN.md §2, as a tree. This
// script reads that tree OUT OF THE PLAN and checks the filesystem against
// it — so the layout is machine-checked against the plan, not against a
// copy of the plan that can drift.
//
// A layout check that hard-codes its own list proves nothing: the list and
// the plan would disagree silently the day someone edited one of them.
//
// Directories are required. Files are required only when the plan names a
// concrete file for them (a node with a name and an extension). A
// directory's CONTENTS are not checked — that is the lanes' business.
//
// A path that belongs to a bead that has not landed yet is reported as
// PENDING, not as a failure. The layout is a contract; a file owned by
// B02 is not missing, it is B02's job.

import { existsSync, statSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const PLAN = join(REPO, "docs", "PLAN.md");

// Paths the plan names, but whose contents belong to a bead that has not
// landed. Reported as pending; never a failure.
const DEFERRED = {
  "art/palette.json": "B02",
  "shared/wind.js": "B16",
  "shared/turn.js": "B20",
  "server/meta.js": "B22",
  "client/boot.js": "B23",
  // B104 lays the scene system's home; the six scene modules (B105-B110)
  // and the Warden (B111) land in it.
  "art/src/scenes": "B104",
};

const plan = readFileSync(PLAN, "utf8");

// The tree is the first fenced block after the "## 2. Architecture" heading.
const section = plan.split(/^## 2\. Architecture/m)[1] || "";
const fence = section.match(/```\n([\s\S]*?)```/);
if (!fence) {
  console.error("FAIL: PLAN.md §2 has no layout tree — the plan's shape changed.");
  process.exit(1);
}

// Parse the tree. The indentation comes from the PREFIX WIDTH, not from
// stripping the box characters: each level of the tree adds four characters
// of prefix ("├── " or "│   "), so depth = (prefixWidth - 1) / 4.
const stack = [];
const required = [];

for (const raw of fence[1].split("\n")) {
  const at = raw.indexOf("──");
  if (at < 0) continue;

  const prefix = raw.slice(0, at);
  const rest = raw.slice(at + 2);

  // The name ends at the first run of two or more spaces (the comment
  // column), or at the end of the line.
  const name = rest.trim().split(/[ ]{2,}/)[0].trim();
  if (!name || name === "mjolnir" || name === "mjolnir/") continue;

  const depth = Math.max(0, Math.round((prefix.length - 1) / 4));

  while (stack.length > depth) stack.pop();
  const path = [...stack.map((s) => s.name), name.replace(/\/$/, "")].join("/");
  stack.push({ name: name.replace(/\/$/, "") });

  const isFile = !name.endsWith("/") && /\.[A-Za-z0-9]+$/.test(name);
  required.push({ path, isFile });
}

const missing = [];
const pending = [];
const ok = [];

for (const { path, isFile } of required) {
  const full = join(REPO, path);
  const owner = DEFERRED[path];
  if (owner) {
    pending.push(`${path} — owned by ${owner}, not landed yet`);
    continue;
  }
  if (!existsSync(full)) {
    missing.push(`${path} — ${isFile ? "file" : "directory"} does not exist`);
    continue;
  }
  const st = statSync(full);
  if (isFile && !st.isFile()) {
    missing.push(`${path} — expected a file, found a directory`);
  } else if (!isFile && !st.isDirectory()) {
    missing.push(`${path} — expected a directory, found a file`);
  } else {
    ok.push(path);
  }
}

if (required.length === 0) {
  console.error("FAIL: the layout tree in PLAN.md §2 parsed to zero nodes.");
  process.exit(1);
}

if (missing.length) {
  console.error(`FAIL: ${missing.length} path(s) from PLAN.md §2 are missing:\n`);
  for (const m of missing) console.error("  " + m);
  process.exit(1);
}

const note = pending.length ? ` (${pending.length} pending: ${pending.map((p) => p.split(" — ")[0]).join(", ")})` : "";
console.log(`ok: ${ok.length} path(s) in the PLAN.md §2 layout exist${note}`);
