// tests/index.js — the entry point of `node --test tests/`.
//
// WHY THIS FILE EXISTS.
//
// Node 22.22 (the node on this box) no longer SEARCHES a directory given to
// `--test`: it resolves the path and runs it as a file, so
// `node --test tests/` died with "Cannot find module .../tests". Node 20
// still searches the directory. This entry point makes the ONE command work
// on both: node resolves `tests` to this file, and this file imports every
// test file it finds.
//
// The file list is DISCOVERED, not written down: a new
// tests/<name>.test.mjs is picked up on the next run, with no second place
// to forget. (A hard-coded list here would be a silent trap — a bead that
// adds a test file and forgets the list gets a green gate that runs
// nothing.)

import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Every *.test.mjs under `tests/`, recursively, sorted. */
function discover(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...discover(full));
    } else if (entry.endsWith(".test.mjs")) {
      out.push(full);
    }
  }
  return out.sort();
}

const files = discover(HERE);

if (files.length === 0) {
  throw new Error(
    `no *.test.mjs file under ${HERE} — the suite would pass vacuously. ` +
      `A green gate that runs nothing is not a gate.`,
  );
}

for (const file of files) {
  await import(pathToFileURL(file).href);
}

// Tell the runner how many files it is running, so an empty discovery is
// visible in the output rather than silently green.
console.log(`# mjolnir test discovery: ${files.length} file(s)`);
for (const f of files) {
  console.log(`#   ${relative(HERE, f)}`);
}
