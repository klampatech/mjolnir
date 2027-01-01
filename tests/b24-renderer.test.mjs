// tests/b24-renderer.test.mjs
//
// B24 — the 2D renderer: terrain, parallax, lighting.
//
// Asserts the five parallax layers and their scroll factors, the fight
// happening on layer 3 (gameplay entities drawn only by the playfield
// pass), parallax as decoration (no shared/ game state, static geometry),
// the layer-4 fade-to-25 % rule and the never-hide-a-mobile rule, the key
// light with a weak fill, consistent shadows, the four haze bands, the
// sky's pure monotonic colour drift, the ?renderer=three indifference,
// determinism, and the no-write-back rule.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame, init, skyRampFor } from "../client/render/canvas2d.js";
import {
  buildLayerStack,
  nearLayerAlpha,
  HAZE_BANDS,
  SCROLL_FACTORS,
  LAYER_COUNT,
  PLAYFIELD_INDEX,
  NEAR_INDEX,
  NEAR_FADE_ALPHA,
} from "../client/render/parallax.js";
import {
  createLighting,
  shadowVectorFor,
  KEY_INTENSITY,
  FILL_INTENSITY,
} from "../client/render/lighting.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const RENDER_FILES = [
  "client/render/parallax.js",
  "client/render/lighting.js",
  "client/render/terrain.js",
  "client/render/canvas2d.js",
];
const src = (f) => readFileSync(join(ROOT, f), "utf8");

/** A plain-data render state: camera, heightmap, mobiles, projectiles. */
function fixtureState(overrides = {}) {
  const heights = new Array(128).fill(40);
  heights[60] = 44;
  heights[61] = 46;
  heights[62] = 44;
  return {
    camera: { x: 0, y: 0 },
    progress: 0.5,
    weather: 0,
    terrain: { heights },
    mobiles: [
      { id: "m0", typeId: 8, x: 100, y: 300, seatColor: "#FF3B5C" },
      { id: "m1", typeId: 2, x: 200, y: 320, seatColor: "#4C8DFF" },
    ],
    projectiles: [],
    ...overrides,
  };
}

// ------------------------------------------------------- 1. five layers
test("exactly five parallax layers, scroll factors 0.00/0.15/0.40/1.00/1.45, indices 0–4 back to front", () => {
  assert.equal(LAYER_COUNT, 5);
  assert.deepEqual([...SCROLL_FACTORS], [0.0, 0.15, 0.4, 1.0, 1.45]);
  const stack = buildLayerStack({ camera: { x: 0, y: 0 }, palette: {} });
  assert.equal(stack.layers.length, 5);
  assert.deepEqual(stack.layers.map((l) => l.index), [0, 1, 2, 3, 4]);
  stack.layers.forEach((layer, i) => {
    assert.equal(layer.scroll, SCROLL_FACTORS[i]);
  });
  // back-to-front: index order is draw order; the playfield is layer 3.
  assert.equal(stack.layers[PLAYFIELD_INDEX].role, "playfield");
  assert.equal(stack.layers[PLAYFIELD_INDEX].gameplay, true);
});

// ------------------------------------------- 2. the fight on layer 3
test("terrain, mobiles and projectiles are drawn only by the layer-3 pass", () => {
  const state = fixtureState({ projectiles: [{ id: "p0", x: 300, y: 200 }] });
  const frame = buildFrame(state);
  const passes = frame.passes;
  const play = passes[PLAYFIELD_INDEX];
  assert.equal(play.index, 3);
  const fills = play.commands.filter((c) => c.kind === "fill" && c.gameplay);
  // all three gameplay entity kinds render on the playfield pass…
  // B89: fill.near is the pack's #140806, and the splash carries the
  // CHARACTER's own signature colour (art carries the character; the
  // seat colour lives on the name plate and the team chip).
  assert.ok(fills.some((c) => c.fill === "#140806"), "terrain body (fill.near)");
  assert.ok(fills.some((c) => c.fill === "#ff7a1a"), "mobile splash (Lance's own signature colour)");
  assert.ok(fills.some((c) => c.fill === "#FFD166"), "projectile (its own light)");
  // …and nowhere else: layers 0/1/2/4 draw no gameplay entity.
  for (const i of [0, 1, 2, NEAR_INDEX]) {
    assert.ok(
      passes[i].commands.every((c) => !c.gameplay),
      `pass ${i} drew a gameplay entity`,
    );
  }
});

// ------------------------------- 3. parallax is decoration, never information
test("parallax geometry is static and imports no shared/ game state", () => {
  const psrc = src("client/render/parallax.js");
  assert.ok(
    !/from\s+["'][^"']*shared\//.test(psrc),
    "parallax.js must not import shared/ game state",
  );
  assert.match(psrc, /from\s+["']\.\.\/\.\.\/art\/src\/parallax\/index\.js["']/);
  // takes the camera offset and the palette, nothing else; geometry is
  // static across camera offsets (only the offset changes).
  const a = buildLayerStack({ camera: { x: 10, y: 5 }, palette: {} });
  const b = buildLayerStack({ camera: { x: 99, y: 88 }, palette: {} });
  assert.deepEqual(a.layers.map((l) => l.elements), b.layers.map((l) => l.elements));
  assert.notDeepEqual(a.layers.map((l) => l.offset), b.layers.map((l) => l.offset));
});

// --------------------------------------- 4. layer 4 fades to 25 % in flight
test("layer 4 fades to 25 % alpha while a projectile is airborne", () => {
  assert.equal(NEAR_FADE_ALPHA, 0.25);
  assert.equal(nearLayerAlpha({ projectileInFlight: true }), 0.25);
  assert.equal(nearLayerAlpha({ projectileInFlight: false }), 1.0);
  const withShot = buildFrame(fixtureState({ projectiles: [{ id: "p", x: 1, y: 1 }] }));
  assert.equal(withShot.passes[NEAR_INDEX].alpha, 0.25);
  const noShot = buildFrame(fixtureState({ projectiles: [] }));
  assert.equal(noShot.passes[NEAR_INDEX].alpha, 1.0);
});

// --------------------- 5. layer 4 never hides a mobile in flight
test("with a projectile in flight the near layer is faded — no opaque foreground over a mobile", () => {
  const state = fixtureState({ projectiles: [{ id: "p", x: 150, y: 300 }] });
  const frame = buildFrame(state);
  const near = frame.passes[NEAR_INDEX];
  // the fade is in force: every foreground command is at 25 % alpha, so
  // the renderer cannot draw an opaque foreground over a mobile.
  assert.equal(near.alpha, 0.25);
  assert.ok(near.commands.every((c) => c.alpha === 0.25));
  // and the mobiles are drawn underneath, on the playfield pass.
  assert.ok(frame.passes[PLAYFIELD_INDEX].commands.some((c) => c.gameplay));
});

// ------------------------- 6. key light with a weak fill
test("one dominant key light from the sun, one strictly weaker fill from the opposite side", () => {
  const light = createLighting({ sun: { x: 880, y: 500 } });
  assert.equal(light.key.intensity, KEY_INTENSITY);
  assert.ok(
    light.fill.intensity < light.key.intensity,
    "the fill must be strictly weaker than the key",
  );
  assert.equal(FILL_INTENSITY, 0.35);
  // the fill is the opposite side: its vector is the key's negation.
  assert.deepEqual(light.fill.vector, [-light.key.vector[0], -light.key.vector[1]]);
  // the key vector is unit-length, derived from the sun's position.
  const [kx, ky] = light.key.vector;
  assert.ok(Math.abs(Math.hypot(kx, ky) - 1) < 1e-9);
});

// ---------------------------- 7. shadows fall consistently
test("shadow direction is derived from the key vector alone; changing the sun moves every shadow together", () => {
  const s1 = { x: 880, y: 500 };
  const s2 = { x: 200, y: 100 };
  const s3 = { x: 640, y: 700 };
  const l1 = createLighting({ sun: s1 });
  const l2 = createLighting({ sun: s2 });
  const l3 = createLighting({ sun: s3 });
  // one source of truth: shadow = the key light's vector.
  assert.deepEqual(shadowVectorFor(l1.key), l1.key.vector);
  assert.deepEqual(shadowVectorFor(l2.key), l2.key.vector);
  assert.deepEqual(shadowVectorFor(l3.key), l3.key.vector);
  // three suns → three distinct shadow directions, moved together.
  const shadows = [
    shadowVectorFor(l1.key),
    shadowVectorFor(l2.key),
    shadowVectorFor(l3.key),
  ];
  assert.equal(new Set(shadows.map((s) => s.join(","))).size, 3);
  // terrain is irrelevant to shadow direction (no redraw needed).
  assert.deepEqual(
    shadowVectorFor(l1.key),
    shadowVectorFor(createLighting({ sun: s1 }).key),
  );
});

// ------------------------------ 8. haze between every pair of layers
test("four haze bands, stronger toward the back (non-increasing opacities)", () => {
  assert.equal(HAZE_BANDS.length, 4);
  assert.deepEqual(
    HAZE_BANDS.map((b) => [...b.between]),
    [[0, 1], [1, 2], [2, 3], [3, 4]],
  );
  const ops = HAZE_BANDS.map((b) => b.opacity);
  for (let i = 1; i < ops.length; i += 1) {
    assert.ok(ops[i] <= ops[i - 1], "haze opacity must be non-increasing back to front");
  }
});

// ------------------------- 9. the sky's colour drift over a match
test("the sky ramp is a pure, monotonic, deterministic function of match progress", () => {
  const samples = [0, 0.25, 0.5, 0.75, 1];
  // deterministic: the same progress always yields the same colour.
  assert.deepEqual(skyRampFor(0.5), skyRampFor(0.5));
  assert.deepEqual(skyRampFor(0.3), skyRampFor(0.3));
  // monotonic across the match: every colour's every channel (R, G, B)
  // moves one way (dawn → night) as progress advances.
  for (let ci = 0; ci < 6; ci += 1) {
    for (let start = 1; start <= 5; start += 2) {
      const seq = samples.map((p) => parseInt(skyRampFor(p)[ci].slice(start, start + 2), 16));
      for (let i = 1; i < seq.length; i += 1) {
        assert.ok(seq[i] < seq[i - 1], `colour ${ci} channel ${start} is not monotonic`);
      }
    }
  }
});

// ------------------ 10. ?renderer=three does not change the 2D path
test("the 2D renderer's output is identical with and without ?renderer=three", () => {
  const state = fixtureState({ projectiles: [{ id: "p", x: 1, y: 1 }] });
  const had = globalThis.location;
  try {
    globalThis.location = { search: "?renderer=three" };
    const withFlag = JSON.stringify(buildFrame(state));
    globalThis.location = { search: "" };
    const withoutFlag = JSON.stringify(buildFrame(state));
    assert.equal(withFlag, withoutFlag);
  } finally {
    globalThis.location = had;
  }
});

// ---------------------------- 11. the renderer is deterministic
test("rendering the same state twice is byte-identical; no clock/random in the render path", () => {
  const state = fixtureState({ projectiles: [{ id: "p", x: 5, y: 5 }] });
  const a = JSON.stringify(buildFrame(state));
  const b = JSON.stringify(buildFrame(state));
  assert.equal(a, b);
  for (const f of RENDER_FILES) {
    const s = src(f);
    assert.ok(!/Math\.random/.test(s), `${f} uses Math.random`);
    assert.ok(!/Date\.now/.test(s), `${f} uses Date.now`);
    assert.ok(!/performance\.now/.test(s), `${f} uses performance.now`);
  }
});

// ------------------ 12. the renderer never writes back into the sim
test("a render call leaves the state deep-equal; render modules import no shared/ mutator", () => {
  const state = fixtureState({ projectiles: [{ id: "p", x: 5, y: 5 }] });
  const before = JSON.stringify(state);
  buildFrame(state);
  assert.equal(JSON.stringify(state), before, "buildFrame mutated the state");
  for (const f of RENDER_FILES) {
    const s = src(f);
    // B101/B102: the renderer reads the pure shared aim mapping and ground
    // tilt (shared/aim.js, shared/tilt.js) so the drawn barrel/flash and the
    // server's launch cannot disagree; every other shared/ import stays
    // banned — a sim mutator could leak in.
    const sharedImports = [...s.matchAll(/from\s+["']([^"']*shared\/[^"']*)["']/g)].map(
      (m) => m[1],
    );
    for (const spec of sharedImports) {
      assert.match(
        spec,
        /shared\/(aim|tilt)\.js$/,
        `${f} imports ${spec} from shared/ — only the pure shared/aim.js and shared/tilt.js functions are allowed`,
      );
    }
  }
});

// ------------------ bonus: init() executes the stream without mutating
test("init() executes the command stream on a 2D context and never mutates state", () => {
  const calls = [];
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    clearRect() {},
    beginPath() {},
    rect() {},
    clip() {},
    set fillStyle(v) { calls.push(["fillStyle", v]); },
    set strokeStyle(v) { calls.push(["strokeStyle", v]); },
    set lineWidth(v) { calls.push(["lineWidth", v]); },
    set globalAlpha(v) { calls.push(["globalAlpha", v]); },
    fill() { calls.push(["fill"]); },
    stroke() { calls.push(["stroke"]); },
  };
  const state = fixtureState({ projectiles: [{ id: "p", x: 5, y: 5 }] });
  const before = JSON.stringify(state);
  const r = init(null, { context: ctx });
  r.render(state);
  assert.equal(JSON.stringify(state), before, "render mutated the state");
  assert.ok(calls.length > 0, "no draw commands were executed");
  // the near pass ran at the fade alpha while a projectile is in flight.
  assert.ok(calls.some((c) => c[0] === "globalAlpha" && c[1] === 0.25));
});