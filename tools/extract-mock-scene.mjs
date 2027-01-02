#!/usr/bin/env node
// tools/extract-mock-scene.mjs
//
// The level mock-up IS the design of record, and it is ONE HTML file with
// its own drawing code inside it. This tool lifts that code OUT of the
// mock-up and writes it into the game as a runtime module, VERBATIM — the
// same far / mid / live / front / prop / air functions, the same helpers,
// the same seeds, the same bake divisors, the same order.
//
// Nothing here re-implements the mock. It copies it. When the mock-up
// changes, re-run this tool and the game changes with it.
//
//   node tools/extract-mock-scene.mjs [--check]
//
// --check verifies the committed file matches the mock-up and exits
// non-zero when it does not (the gate's "the mock and the game agree"
// stage).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const MOCK = resolve(REPO, "docs/design/mockups/2027-01-01-level-mockups.html");
const OUT = resolve(REPO, "art/src/scenes/mock/runtime.js");

/** The mock-up's script block. */
function mockScript() {
  const html = readFileSync(MOCK, "utf8");
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("mock-up: no <script> block");
  return m[1];
}

/**
 * The slice of the mock-up's script that draws a LEVEL: the theme table,
 * the drawing helpers, the level table and every later revision of it.
 *
 * The mock-up's script is laid out in blocks:
 *
 *   1..67    the theme table (T)                       — kept
 *   68      `],S={...},W=1280,H=720,K=...,TAU=...;`    — the S blob is the
 *            mobiles' sprite sheet (the game draws its own rig) and the
 *            rest is the canvas binding                — W/H/K/TAU kept
 *   69..77  the drawing helpers                         — kept
 *   78..139 the level table (L)                         — kept
 *   141..277 the V2 / V3 / V4 revisions                 — kept
 *   278..   the sprites, the bake helper, the mock's own
 *            terrain, the mobiles, the interaction      — NOT kept: the
 *            game has its own terrain, its own rig and
 *            its own input
 */
function sliceScene(lines) {
  const themes = lines.slice(1, 68).join("\n") + "\n]";
  const helpersAndLevels = lines.slice(69, 278).join("\n");
  // The theme table's closing bracket and the canvas constants live on the
  // same line as the mobiles' sprite sheet; take the head and the tail.
  const boundLine = lines[68];
  const head = boundLine.slice(0, boundLine.indexOf(",S={"));
  const tail = boundLine.slice(boundLine.indexOf(",W=1280"));
  // The mock-up's terrain profile table (PROF) is the mock's own copy of
  // the maps; the game has the real ones (shared/terrain.js). Drop it.
  // ORDER and NAMES are lifted to the module's own scope so the game can
  // map a map index to a mock level without instantiating the runtime.
  const orderLine = lines[142];
  const orderMatch = orderLine.match(/ORDER=(\[[^\]]*\]),NAMES=(\[[^\]]*\])/);
  if (!orderMatch) throw new Error("mock-up: ORDER/NAMES not found");
  const orderConsts = `const ORDER=MOCK_ORDER,NAMES=MOCK_NAMES;`;
  const body = helpersAndLevels.replace(orderLine, orderConsts);
  const moduleConsts = `export const MOCK_ORDER = ${orderMatch[1]};\nexport const MOCK_NAMES = ${orderMatch[2]};\n`;
  return { themes, body, moduleConsts };
}

function build() {
  const js = mockScript();
  const lines = js.split("\n");
  const { themes, body, moduleConsts } = sliceScene(lines);
  const header = `// GENERATED FILE — DO NOT EDIT BY HAND.
//
// Source: docs/design/mockups/2027-01-01-level-mockups.html
// Regenerate: node tools/extract-mock-scene.mjs
//
// The mock-up's OWN level drawing code, copied verbatim: the theme table,
// the drawing helpers, the level table and every later revision of it
// (V2, V3, V4). The game's levels are rendered by THIS code, so the game
// is the mock-up rather than a re-implementation of it.

let g = null;

export function createMockRuntime({ createCanvas }) {
  const W = 1280;
  const H = 720;
  const K = "#140806";
  const TAU = Math.PI * 2;
`;
  const footer = `
  // The bake — the mock-up's own: draw small, scale up. The far layer at
  // a third, the middle at a half, the front at a third, each seeded so
  // the noise is the same every time.
  let B = {};
  let cur = 0;
  let l = L[0];
  const bake = (f, k, n) => {
    const s = createCanvas(Math.ceil(1760 / k), Math.ceil(H / k));
    const x = s.getContext("2d");
    x.scale(1 / k, 1 / k);
    x.translate(240, 0);
    seed(n);
    f(x);
    return s;
  };
  const load = (n) => {
    cur = n;
    l = L[n];
    B = {
      far: bake((x) => l.far(x), 3, 11 + n),
      mid: bake((x) => l.mid(x), 2, 23 + n),
      front: bake((x) => l.front(x), 3, 37 + n),
    };
  };
  // Switch the runtime to a level WITHOUT rebaking: the game keeps one
  // bake set per level and swaps it in, so the mock-up's own live layer
  // (which redraws the middle bake for Starfall) sees the right one.
  const useLevel = (n, bakes) => {
    cur = n;
    l = L[n];
    if (bakes) B = bakes;
  };

  return {
    setTarget(ctx) {
      g = ctx;
    },
    get target() {
      return g;
    },
    get level() {
      return l;
    },
    get bakes() {
      return B;
    },
    themes: T,
    levels: L,
    order: ORDER,
    names: NAMES,
    load,
    useLevel,
    bake,
    helpers: { poly, rect, dot, line, glow, ridge, leaf, motes, seed, grad, shape, arc, boat, bar, cloud, puff, fog, rays, birds, cumulus, MILLS },
  };
}

export default createMockRuntime;
`;
  const middle = `${themes}\n${body}`;
  return `${moduleConsts}${header}${middle}${footer}`;
}

const generated = build();
const args = process.argv.slice(2);
if (args.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(OUT, "utf8");
  } catch {
    current = "";
  }
  if (current !== generated) {
    console.error(
      "mock-scene: the committed runtime does NOT match the mock-up. Run: node tools/extract-mock-scene.mjs",
    );
    process.exit(1);
  }
  console.log("mock-scene: the runtime matches the mock-up");
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, generated);
  console.log(`mock-scene: wrote ${OUT} (${generated.length} bytes)`);
}
