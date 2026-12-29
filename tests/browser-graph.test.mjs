// tests/browser-graph.test.mjs
//
// The client's module graph must load in a browser.
//
// B33 claimed this with a test that walked client/*.js and checked that
// every specifier was relative. That was not enough: the walk never
// entered shared/, and shared/protocol.js imports shared/data.js, which
// read the tables with node:fs. The browser refused the whole page with
// "Access to script at 'node:fs' ... blocked by CORS policy", and the
// scorecard still said PASS.
//
// So this walk is TRANSITIVE: it follows every import into shared/ and
// keeps going, and it asserts that no specifier anywhere in the graph is
// a node built-in or a bare package specifier.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const CLIENT_DIR = join(REPO, "client");
const SHARED_DIR = join(REPO, "shared");
const ART_DIR = join(REPO, "art");
const MOUNTS = [CLIENT_DIR, SHARED_DIR, ART_DIR];

const STATIC_IMPORT = /(?:^|\n)\s*import\s+(?:[^'"]*?\sfrom\s+)?["']([^"']+)["']/g;
const DYNAMIC_IMPORT = /import\s*\(\s*["']([^"']+)["']\s*\)/g;

function staticSpecifiers(source) {
  const out = [];
  STATIC_IMPORT.lastIndex = 0;
  let m;
  while ((m = STATIC_IMPORT.exec(source)) !== null) out.push(m[1]);
  return out;
}

function dynamicSpecifiers(source) {
  const out = [];
  DYNAMIC_IMPORT.lastIndex = 0;
  let m;
  while ((m = DYNAMIC_IMPORT.exec(source)) !== null) out.push(m[1]);
  return out;
}

/** The module scripts an HTML entry point loads. */
function htmlModuleScripts(source) {
  const out = [];
  const re = /<script[^>]*type=["']module["'][^>]*src=["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(source)) !== null) out.push(m[1]);
  return out;
}

/** Resolve a specifier from a file's directory, the way a browser does. */
function resolveSpecifier(spec, fromFile) {
  const fromDir = dirname(fromFile);
  if (spec.startsWith("/")) return join(REPO, spec.replace(/^\/+/, ""));
  if (spec.startsWith("./") || spec.startsWith("../")) {
    return resolve(fromDir, spec);
  }
  return null; // a bare specifier — a package or a built-in
}

test("the client's module graph carries no node built-in and no bare specifier", () => {
  const entry = join(CLIENT_DIR, "index.html");
  assert.ok(existsSync(entry), "client/index.html exists");

  const seen = new Map(); // absolute file -> the specifier that reached it
  const queue = [{ file: entry, via: "client/index.html" }];
  const offenders = [];

  while (queue.length) {
    const { file, via } = queue.shift();
    if (!existsSync(file)) {
      offenders.push(`${via}: resolves to ${relative(REPO, file)}, which does not exist`);
      continue;
    }
    if (seen.has(file)) continue;
    seen.set(file, via);

    const source = readFileSync(file, "utf8");
    // The entry point is HTML: its module scripts are <script
    // type="module" src="...">, which no import regex would ever see.
    const specs = file.endsWith(".html")
      ? [...staticSpecifiers(source), ...htmlModuleScripts(source)]
      : staticSpecifiers(source);
    for (const spec of specs) {
      if (spec.startsWith("node:")) {
        offenders.push(`${relative(REPO, file)}: imports "${spec}" — a node built-in`);
        continue;
      }
      if (!spec.startsWith("./") && !spec.startsWith("../") && !spec.startsWith("/")) {
        offenders.push(
          `${relative(REPO, file)}: imports "${spec}" — a bare package specifier`,
        );
        continue;
      }
      const target = resolveSpecifier(spec, file);
      const inServed = MOUNTS.some((root) => target.startsWith(root + sep));
      if (!inServed) {
        offenders.push(
          `${relative(REPO, file)}: imports "${spec}" — resolves to ${relative(REPO, target)}, outside the served mounts`,
        );
        continue;
      }
      queue.push({ file: target, via: `${relative(REPO, file)} → ${spec}` });
    }

    // Dynamic imports are guarded by design — the WebGL renderer may
    // legitimately be absent — but a built-in in one is still fatal.
    for (const spec of dynamicSpecifiers(source)) {
      if (spec.startsWith("node:")) {
        offenders.push(
          `${relative(REPO, file)}: dynamically imports "${spec}" — a node built-in`,
        );
      } else if (!spec.startsWith("./") && !spec.startsWith("../") && !spec.startsWith("/")) {
        offenders.push(
          `${relative(REPO, file)}: dynamically imports "${spec}" — a bare package specifier`,
        );
      }
    }
  }

  assert.deepEqual(offenders, [], "the client's graph must be browser-loadable");

  // The walk must actually have reached the shared modules, or it proves
  // nothing: the bug it catches lives in shared/.
  assert.ok(
    [...seen.keys()].some((f) => f.startsWith(SHARED_DIR + sep)),
    "the walk must enter shared/ — the node built-in lived there",
  );
  assert.ok(
    [...seen.keys()].some((f) => f.endsWith(join("shared", "data.js"))),
    "the walk must reach shared/data.js — it is in the client's graph",
  );
});

test("the generated tables module is in sync with the JSON tables", async () => {
  // The generated module is what the browser imports; the JSON is the
  // source of truth. If they drift, the browser and the server disagree.
  const gen = join(SHARED_DIR, "generated", "tables.js");
  assert.ok(existsSync(gen), "shared/generated/tables.js exists");

  const generated = await import(gen);
  const pairs = [
    ["mobiles.json", generated.mobilesDoc],
    ["items.json", generated.itemsDoc],
    ["weather.json", generated.weatherDoc],
  ];
  for (const [name, fromModule] of pairs) {
    const json = readFileSync(
      join(REPO, "docs", "thors-hammer-1to1", "tables", name),
      "utf8",
    );
    assert.deepEqual(
      fromModule,
      JSON.parse(json),
      `${name}: the generated module is not the JSON table — run node tools/emit-client-tables.mjs`,
    );
  }
});
