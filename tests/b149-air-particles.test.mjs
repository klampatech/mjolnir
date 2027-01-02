// tests/b149-air-particles.test.mjs — B149: the levels have their own particles.
//
// Criteria 1-7: the scene contract gains buildAir({theme, motionTime});
// the renderer draws air between the live layer and the front frame at the
// mock-up's parallax; the command vocabulary carries a particle (kind
// "particle": x, y, r, fill, alpha, path); Reduce motion stops every
// particle while shots still fly; the particles are seeded (same inputs ->
// identical output); each level's recipe matches the mock-up's motes()
// helper in count, size range, drift velocity and alpha; and the art never
// feeds back into the simulation and no particle is brighter than a shot.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame, init } from "../client/render/canvas2d.js";
import { THEMES, THEME_BY_ID } from "../art/src/themes/index.js";
import {
  AIR_RECIPES,
  buildAir,
  buildAirFor,
} from "../art/src/scenes/air.js";
import { LEVEL_SCENES } from "../art/src/scenes/index.js";
import sunsetDock from "../art/src/scenes/sunset-dock.js";
import moonlitJungle from "../art/src/scenes/moonlit-jungle.js";
import glacier from "../art/src/scenes/glacier.js";
import lavaCavern from "../art/src/scenes/lava-cavern.js";
import toxicSwamp from "../art/src/scenes/toxic-swamp.js";
import neonDusk from "../art/src/scenes/neon-dusk.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const MOCKUP = join(ROOT, "docs", "design", "mockups", "2027-01-01-level-mockups.html");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    theme: THEME_BY_ID["sunset-dock"],
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

function airIn(frame) {
  const out = [];
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (cmd.kind === "particle") out.push({ pass, cmd });
    }
  }
  return out;
}

function hexLum(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("B149.1 every level scene carries the buildAir({theme, motionTime}) hook and returns particles", () => {
  const scenes = {
    "sunset-dock": sunsetDock,
    "moonlit-jungle": moonlitJungle,
    glacier,
    "lava-cavern": lavaCavern,
    "toxic-swamp": toxicSwamp,
    "neon-dusk": neonDusk,
  };
  for (const [id, scene] of Object.entries(scenes)) {
    assert.equal(typeof scene.buildAir, "function", `${id}: scene contract has buildAir`);
    const commands = scene.buildAir({ theme: THEME_BY_ID[id], motionTime: 1.5 });
    assert.ok(commands.length > 0, `${id}: buildAir returns particles`);
    for (const cmd of commands) {
      assert.equal(cmd.kind, "particle");
      assert.equal(cmd.air, true);
      assert.equal(cmd.live, true);
    }
  }
  assert.equal(LEVEL_SCENES.length, 11, "eleven level scenes, one per theme (B148)");
  for (const scene of LEVEL_SCENES) {
    assert.equal(typeof scene.buildAir, "function", `${scene.id}: scene contract has buildAir`);
  }
  // Every one of the eleven themes has its own air recipe.
  for (const theme of THEMES) {
    const commands = buildAirFor(theme, 0.5);
    assert.ok(commands.length > 0, `${theme.id}: air particles`);
  }
});

test("B149.2 the renderer draws air between the live scene and the front frame at the mock-up's parallax", () => {
  for (const theme of THEMES) {
    const frame = buildFrame(fixture({ theme, time: 1, camera: { x: 40, y: 0 } }));
    const air = airIn(frame);
    assert.ok(air.length > 0, `${theme.id}: the frame carries air commands`);
    for (const { pass, cmd } of air) {
      assert.equal(pass.index, 2, `${theme.id}: air rides the middle/air pass`);
      assert.equal(cmd.layer, 2, `${theme.id}: air is layer 2 (never the fight's layer 3)`);
      assert.equal(cmd.gameplay, false, `${theme.id}: air is decoration`);
      assert.equal(cmd.solid, false, `${theme.id}: air is not solid`);
      // The mock-up's l.air(t) is screen-space pinned (parallax 0); the
      // renderer cancels the middle layer's camera offset at draw time so
      // the command content itself stays pan-independent (B139).
      if (cmd.parallax === 0) {
        assert.equal(cmd.at, undefined, `${theme.id}: air stays screen-pinned without pan-baked at`);
      }
    }
    const pass2 = frame.passes[2].commands;
    const lastLiveScene = pass2.reduce(
      (last, cmd, i) => (cmd.live && !cmd.air ? i : last),
      -1,
    );
    const firstAir = pass2.findIndex((cmd) => cmd.air);
    // The five new themes' scene slots (B148) carry no live scene art yet;
    // their air is still the last thing on the middle pass. Where a scene
    // has live commands, air comes after all of them.
    assert.ok(firstAir >= 0, `${theme.id}: air is drawn on the middle pass`);
    assert.ok(lastLiveScene < 0 || firstAir > lastLiveScene, `${theme.id}: air is drawn after the live scene commands`);
    assert.equal(frame.passes[4].index, 4, "the front frame is pass 4, after the air");
  }
  assert.equal(airIn(buildFrame(fixture({ theme: THEME_BY_ID.glacier }))).length, 115, "glacier snow: 90 fine + 25 fast");
});

test("B149.3 the command vocabulary carries a moving particle: kind particle with x, y, r, fill, alpha, path", () => {
  const theme = THEME_BY_ID["sunset-dock"];
  const a = buildFrame(fixture({ theme, time: 0 }));
  const b = buildFrame(fixture({ theme, time: 1.4 }));
  const airA = airIn(a).map(({ cmd }) => cmd);
  const airB = airIn(b).map(({ cmd }) => cmd);
  assert.equal(airA.length, 40);
  assert.equal(airB.length, 40);
  for (const cmd of airA) {
    assert.equal(cmd.kind, "particle");
    assert.equal(typeof cmd.x, "number");
    assert.equal(typeof cmd.y, "number");
    assert.equal(typeof cmd.r, "number");
    assert.equal(typeof cmd.fill, "string");
    assert.equal(typeof cmd.alpha, "number");
    assert.equal(typeof cmd.path, "string");
    assert.ok(cmd.r > 0);
  }
  assert.ok(
    airA.some((cmd, i) => cmd.path !== airB[i].path),
    "the particles move between moments",
  );
  // The renderer executes the particle command as a flat painted disc
  // (no radial gradient / glow), via the same fill path.
  const filled = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "fill") return (path) => filled.push(path);
        if (prop === "globalAlpha") return 1;
        if (prop === "imageSmoothingEnabled") return true;
        if (prop === "createLinearGradient") return () => ({ addColorStop() {} });
        if (prop === "createRadialGradient") return () => ({ addColorStop() {} });
        return () => {};
      },
      set() {
        return true;
      },
    },
  );
  const renderer = init(null, { context: ctx });
  renderer.render(fixture({ theme, time: 1.4 }));
  assert.ok(filled.length > 0, "the renderer fills commands");
  assert.ok(
    filled.includes(airB[0].path),
    "the renderer paints the particle path as a flat fill",
  );
});

test("B149.4 Reduce motion stops every particle, and shots still fly", () => {
  const theme = THEME_BY_ID.glacier;
  const still = buildFrame(fixture({ theme, time: 5, reduceMotion: true }));
  const rest = buildFrame(fixture({ theme, time: 0, reduceMotion: true }));
  const stillAir = airIn(still).map(({ cmd }) => cmd.path);
  const restAir = airIn(rest).map(({ cmd }) => cmd.path);
  assert.deepEqual(stillAir, restAir, "Reduce motion leaves every particle stationary");
  // A shot is still present and flying on the playfield under Reduce motion.
  const shotFrame = buildFrame(
    fixture({
      theme,
      time: 5,
      reduceMotion: true,
      projectiles: [{ id: "p", typeId: 0, x: 500, y: 300, seconds: 0.4 }],
    }),
  );
  const shot = shotFrame.passes[3].commands.find((c) => c.sceneRole === "projectile");
  assert.ok(shot, "shots still fly under Reduce motion");
  assert.equal(shotFrame.reduceMotion, true);
});

test("B149.5 the particles are seeded: the same inputs give byte-identical particles every run", () => {
  for (const theme of THEMES) {
    const a = buildAirFor(theme, 2.25);
    const b = buildAirFor(theme, 2.25);
    assert.deepEqual(a, b, `${theme.id}: deterministic at the same moment`);
    const c = buildAirFor(theme, 2.75);
    assert.notDeepEqual(a.map((x) => x.path), c.map((x) => x.path), `${theme.id}: time moves them`);
  }
  const src = read("art/src/scenes/air.js");
  assert.ok(!/Math\.random|Date\.now|performance\.now/.test(src), "the air module has no random source or clock");
  assert.ok(!/from\s+["'][^"']*shared\//.test(src), "the air module never imports shared/");
});

test("B149.6 each level's particles match the mock-up's motes() in count, size range, drift velocity and alpha", () => {
  const html = readFileSync(MOCKUP, "utf8");
  const motesCalls = [...html.matchAll(/motes\(t,\s*(\d+),\s*'(#[0-9a-f]{6})',\s*(-?\d+),\s*(-?\d+),\s*([\d.]+),\s*([\d.]+)\)/g)]
    .map((m) => ({ n: +m[1], vx: +m[3], vy: +m[4], radius: +m[5], alpha: +m[6] }));
  assert.ok(motesCalls.length >= 10, "the mock-up's motes() calls are readable");
  // The ten motes() recipes (Sunset dock, Glacier x2, Lava, Swamp, Neon,
  // and the five new levels) plus Moonlit jungle's custom 34 fireflies.
  const expected = {
    "sunset-dock": [{ n: 40, vx: 12, vy: -6, radius: 1.6, alpha: 0.6 }],
    glacier: [
      { n: 90, vx: 20, vy: 35, radius: 1.4, alpha: 0.8 },
      { n: 25, vx: 45, vy: 80, radius: 3.2, alpha: 0.7 },
    ],
    "lava-cavern": [{ n: 70, vx: 8, vy: -55, radius: 2, alpha: 0.9 }],
    "toxic-swamp": [{ n: 30, vx: 5, vy: -22, radius: 2.6, alpha: 0.45 }],
    "neon-dusk": [{ n: 28, vx: -18, vy: 9, radius: 1.5, alpha: 0.7 }],
    "rosewreck-shore": [{ n: 25, vx: 14, vy: -5, radius: 1.5, alpha: 0.6 }],
    "terracotta-noon": [{ n: 45, vx: 50, vy: 3, radius: 1.4, alpha: 0.6 }],
    "windmill-meadow": [{ n: 45, vx: 22, vy: -9, radius: 1.8, alpha: 0.85 }],
    "starfall-crater": [{ n: 30, vx: -10, vy: 14, radius: 1.3, alpha: 0.7 }],
    "iron-headframe": [{ n: 40, vx: 12, vy: 28, radius: 1.3, alpha: 0.5 }],
  };
  for (const [id, runs] of Object.entries(expected)) {
    assert.deepEqual(
      AIR_RECIPES[id].runs.map((r) => ({ n: r.n, vx: r.vx, vy: r.vy, radius: r.radius, alpha: r.alpha })),
      runs,
      `${id}: recipe matches the mock-up`,
    );
    for (const run of runs) {
      assert.ok(
        motesCalls.some((c) => c.n === run.n && c.vx === run.vx && c.vy === run.vy && c.radius === run.radius && c.alpha === run.alpha),
        `${id}: the mock-up HTML contains motes(${run.n}, ..., ${run.vx}, ${run.vy}, ${run.radius}, ${run.alpha})`,
      );
      const cmds = buildAirFor(THEME_BY_ID[id], 1).filter(
        (c) => c.sceneRole === (AIR_RECIPES[id].runs.find((r) => r.n === run.n).role ?? AIR_RECIPES[id].role),
      );
      const radii = cmds.map((c) => c.r);
      assert.ok(radii.length === run.n, `${id}: ${run.n} particles`);
      assert.ok(
        radii.every((r) => r >= run.radius * 0.4 - 1e-9 && r <= run.radius * 1.4 + 1e-9),
        `${id}: radii in the mock-up's 0.4..1.4 x ${run.radius} range`,
      );
      assert.ok(new Set(radii.map((r) => r.toFixed(3))).size > 1, `${id}: variable seeded sizes`);
    }
  }
  const flies = buildAirFor(THEME_BY_ID["moonlit-jungle"], 1);
  assert.equal(flies.filter((c) => c.sceneRole === "firefly" && c.part === "glow").length, 34);
  assert.equal(flies.filter((c) => c.sceneRole === "firefly" && c.part === "core").length, 34);
});

test("B149.7 the art never feeds back into the simulation and no particle is brighter than a shot", () => {
  // Pure inputs: two calls with the same explicit theme/time never mutate
  // the frozen theme or each other, and the output is independent of any
  // simulation state.
  for (const theme of THEMES) {
    const before = JSON.stringify(theme);
    const a = buildAir({ theme, motionTime: 3 });
    const b = buildAir({ theme, motionTime: 3 });
    assert.deepEqual(a, b);
    assert.equal(JSON.stringify(theme), before, `${theme.id}: theme untouched`);
    for (const cmd of a) {
      assert.equal(cmd.gameplay, undefined);
      const eff = hexLum(cmd.fill) * (cmd.alpha ?? 1);
      assert.ok(eff <= 1, `${theme.id}: particle effective luminance ${eff} <= a full-white shot`);
      assert.equal(cmd.kind, "particle", "painted as a flat disc, never a radial glow");
      assert.equal(cmd.stops, undefined);
      assert.equal(cmd.radial, undefined);
    }
  }
  // The air module resolves colours only through palette/theme sources.
  const src = read("art/src/scenes/air.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(src), false, "no hex literal in the air module");
  assert.match(src, /from "\.\.\/palette\.js"/);
});
