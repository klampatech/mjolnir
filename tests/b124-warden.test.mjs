// tests/b124-warden.test.mjs — B124: the Warden.
//
// 1 one chassis (winged hex core + downward spike) at 1.25, dressed for all
//   six themes: dock sails/lamps, jungle horns/vines, glacier crystals, lava
//   furnace pods/chains, swamp dripping tanks, neon antennae/spinning halo;
// 2 the beam colour per theme is THEME DATA — level-themes.json gains
//   wardenBeam, build.mjs emits it, the renderer carries no hex literal;
// 3 the idle: y ≈ 135, drifts x 410 → 870, small scanning tilt, on named
//   motion timings;
// 4 the strike: 0.9 s turning + dotted sight line + charge, then a 0.45 s
//   beam; the body rotates so the spike follows the beam; hanging dressing
//   stays gravity-down; the beam stops at the event's hit point;
// 5 the client plays the server's Warden event back and computes nothing
//   about the strike (target, hitPoint, duration; no terrain read);
// 6 the Warden is drawn at parallax 1 on the playfield, after the terrain;
// 7 the old decorative satellite and its beam are GONE from stage-art and
//   from the far layer;
// 8 the front frame fades to 25 % while the Warden is firing;
// 9 Reduce motion stops the idle drift and ambient loops; the strike still
//   plays;
// 10 a committed strike capture + six-dressing contact sheet in a real
//   headless-Chromium probe, with the verdict in screenshot-verdicts.md.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame } from "../client/render/canvas2d.js";
import { buildRenderState } from "../client/app.js";
import { THEMES, THEME_BY_ID, themeFor } from "../art/src/themes/index.js";
import { resolve } from "../art/src/palette.js";
import { MOTION_TIMINGS } from "../art/src/ui/motion.js";
import { createHostServer } from "../server/server.js";
import * as stageArt from "../art/src/stage-art.js";
import warden, {
  buildWarden,
  wardenPose,
  wardenStrikePhase,
  normaliseWardenEvent,
  findWardenEvent,
  isWardenStrikeActive,
  WARDEN_SCALE,
  WARDEN_IDLE_X,
  WARDEN_IDLE_Y,
  WARDEN_DRIFT_AMPLITUDE,
  WARDEN_HOVER_AMPLITUDE,
  WARDEN_SCAN_AMPLITUDE,
  WARDEN_SPIKE_TIP,
  WARDEN_SHADOW_OFFSET,
} from "../art/src/scenes/warden.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SERVE = join(ROOT, "scripts", "serve.mjs");
const PROBE = join(ROOT, "tests", "browser", "b124_probe.py");
const STRIKE_SHOT = join(ROOT, "docs", "playtest", "b124-warden-strike.png");
const DRESSINGS_SHEET = join(ROOT, "docs", "playtest", "b124-warden-dressings.png");
const VERDICTS = join(ROOT, "docs", "playtest", "screenshot-verdicts.md");

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

const BEAMS = {
  "sunset-dock": "#ffd978",
  "moonlit-jungle": "#6ff0e0",
  "glacier": "#2f7fe0",
  "lava-cavern": "#ff7a18",
  "toxic-swamp": "#d4ff3d",
  "neon-dusk": "#ff4fd8",
  // B147: the five new palettes' beams — the mockup's BEAM array wins
  // over its wardenBeam: shadow push.
  "rosewreck-shore": "#ff7f9a",
  "terracotta-noon": "#ffb45a",
  "windmill-meadow": "#fff27a",
  "starfall-crater": "#a9b8ff",
  "iron-headframe": "#ff4a3d",
};

const DRESSING_PARTS = {
  "sunset-dock": ["sail", "lamp-post", "lamp"],
  "moonlit-jungle": ["horn", "vine"],
  glacier: ["crystal"],
  "lava-cavern": ["furnace-pod", "chain"],
  "toxic-swamp": ["tank", "drip"],
  "neon-dusk": ["antenna", "halo"],
};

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

function wardenCommands(frame) {
  const out = [];
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      if (String(cmd.sceneRole).startsWith("warden")) out.push({ pass, cmd });
    }
  }
  return out;
}

function findWarden(frame, role, part = null) {
  for (const pass of frame.passes) {
    const cmd = pass.commands.find(
      (c) =>
        c.sceneRole === role && (part === null || c.part === part),
    );
    if (cmd) return { pass, cmd };
  }
  return null;
}

function findCmd(frame, role, part = null) {
  for (const pass of frame.passes) {
    const cmd = pass.commands.find(
      (c) => c.sceneRole === role && (part === null || c.part === part),
    );
    if (cmd) return { pass, cmd };
  }
  return null;
}

function pointsOf(path) {
  const toks = path.match(/[A-Za-z]|-?\d+(?:\.\d+)?/g) || [];
  const pts = [];
  let i = 0;
  while (i < toks.length) {
    if (toks[i] === "M" || toks[i] === "L") {
      pts.push([parseFloat(toks[i + 1]), parseFloat(toks[i + 2])]);
      i += 3;
    } else if (toks[i] === "Q") {
      pts.push([parseFloat(toks[i + 1]), parseFloat(toks[i + 2])]);
      pts.push([parseFloat(toks[i + 3]), parseFloat(toks[i + 4])]);
      i += 5;
    } else {
      i += 1;
    }
  }
  return pts;
}

function beamEvent(overrides = {}) {
  const target = overrides.target ?? { x: 900, y: 520 };
  const event = {
    type: "warden",
    target,
    hitPoint: overrides.hitPoint ?? { x: 848, y: 443 },
    duration: overrides.duration ?? MOTION_TIMINGS.wardenBeam,
  };
  return event;
}

/** A pose at idle t=0: centre (640,135), spike tip (640, 135 + 42*1.25). */
const IDLE = Object.freeze({ x: WARDEN_IDLE_X, y: WARDEN_IDLE_Y, angle: 0 });

function targetAngleFor(event, pose = IDLE) {
  return Math.atan2(event.hitPoint.y - pose.y, event.hitPoint.x - pose.x) - Math.PI / 2;
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, `${path}: non-empty PNG`);
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function startStaticServer() {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [SERVE, "--port", "0"], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGTERM");
      } catch {
        /* gone */
      }
      reject(new Error(`timed out starting serve.mjs\n${out}\n${err}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolvePromise({ child, base: `http://127.0.0.1:${m[1]}` });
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
      reject(new Error(`serve.mjs exited (${code ?? signal})\n${err}`));
    });
  });
}

async function stopStaticServer(server) {
  const { child } = server;
  if (child.exitCode !== null) return;
  const exited = new Promise((resolveExit) => child.once("exit", resolveExit));
  try {
    child.kill("SIGTERM");
  } catch {
    /* gone */
  }
  await Promise.race([exited, sleep(2000)]);
  if (child.exitCode === null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* gone */
    }
  }
}

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolveStart, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveStart);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolveStop) => {
    server.closeAllConnections?.();
    server.close(() => resolveStop());
  });
}

function runProbe(args, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
      reject(new Error(`b124 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ status, stdout, stderr });
    });
  });
}

const shared = { promise: null, resources: null };

function runSharedProbe() {
  if (!shared.promise) {
    shared.promise = (async () => {
      const staticServer = await startStaticServer();
      const gameServer = await startGameServer();
      const tmp = mkdtempSync(join(tmpdir(), "b124-"));
      shared.resources = { staticServer, gameServer, tmp };
      const port = gameServer.address().port;
      const ws = encodeURIComponent(`ws://127.0.0.1:${port}/ws`);
      const url = `${staticServer.base}/?ws=${ws}&anim=1`;
      const shotPath = join(tmp, "strike.png");
      const sheetPath = join(tmp, "dressings.png");
      const probe = await runProbe([PROBE, url, shotPath, sheetPath], 120000);
      assert.equal(
        probe.status,
        0,
        `b124 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
      );
      const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());
      return { report, shotPath, sheetPath };
    })();
  }
  return shared.promise;
}

after(async () => {
  if (!shared.resources) return;
  const { staticServer, gameServer, tmp } = shared.resources;
  rmSync(tmp, { recursive: true, force: true });
  await stopGameServer(gameServer);
  await stopStaticServer(staticServer);
});

test("B124.1 one chassis — winged hex core + downward spike at 1.25 — dressed for the six existing level themes, with distinct dressings", () => {
  assert.equal(warden.id, "warden");
  assert.equal(warden.name, "Warden");
  assert.equal(warden.kind, "warden");
  assert.equal(warden.solid, false);
  assert.equal(WARDEN_SCALE, 1.25);
  assert.equal(warden.scale, 1.25);

  const dressingSets = new Set();
  for (const theme of THEMES) {
    const cmds = buildWarden({ theme, time: 0 });
    const chassis = cmds.filter((c) => c.sceneRole === "warden-chassis");
    assert.equal(chassis.filter((c) => c.part === "hull").length, 1, `${theme.id}: hull`);
    assert.equal(chassis.filter((c) => c.part === "spike").length, 1, `${theme.id}: spike`);
    assert.equal(chassis.filter((c) => c.part === "wing").length, 2, `${theme.id}: two wings`);
    for (const c of chassis) {
      assert.equal(c.wardenScale, 1.25, `${theme.id}: chassis drawn at 1.25`);
      assert.equal(c.fill, resolve("fill.near"), `${theme.id}: near-black body`);
    }
    const shadow = cmds.filter((c) => c.sceneRole === "warden-shadow");
    assert.ok(shadow.length >= 4, `${theme.id}: the shadow copy of the chassis`);
    for (const c of shadow) {
      assert.equal(c.fill, theme.shadow, `${theme.id}: shadow copy in the theme's shadow`);
      assert.equal(c.wardenScale, 1.25);
    }
    // The hull's 1.25 geometry about the idle centre (640, 135).
    const hull = pointsOf(chassis.find((c) => c.part === "hull").path);
    const xs = hull.map((p) => p[0]);
    const ys = hull.map((p) => p[1]);
    assert.ok(Math.abs(Math.min(...xs) - (640 - 50 * 1.25)) < 0.1, `${theme.id}: hull left at 1.25`);
    assert.ok(Math.abs(Math.max(...xs) - (640 + 50 * 1.25)) < 0.1, `${theme.id}: hull right at 1.25`);
    const spike = pointsOf(chassis.find((c) => c.part === "spike").path);
    const spiky = Math.max(...spike.map((p) => p[1]));
    assert.ok(
      Math.abs(spiky - (135 + 42 * 1.25)) < 0.1,
      `${theme.id}: the downward spike reaches 42*1.25 below the centre`,
    );
    const wing = chassis.filter((c) => c.part === "wing").map((c) => pointsOf(c.path));
    const wingXs = wing.flat().map((p) => p[0]);
    assert.ok(Math.max(...wingXs) - Math.min(...wingXs) > 200, `${theme.id}: the wings span the chassis`);
    // The shadow copy is the same geometry offset by (2.5, -2.5).
    const shadowHull = pointsOf(shadow.find((c) => c.part === "hull").path);
    const dx = shadowHull[0][0] - hull[0][0];
    const dy = shadowHull[0][1] - hull[0][1];
    assert.ok(Math.abs(dx - WARDEN_SHADOW_OFFSET[0]) < 0.01, `${theme.id}: shadow x offset +2.5`);
    assert.ok(Math.abs(dy - WARDEN_SHADOW_OFFSET[1]) < 0.01, `${theme.id}: shadow y offset -2.5`);

    if (DRESSING_PARTS[theme.id]) {
      const parts = new Set(
        cmds
          .filter((c) => c.sceneRole === "warden-dressing" && c.dressing === theme.id)
          .map((c) => c.part),
      );
      const expected = new Set(DRESSING_PARTS[theme.id]);
      assert.deepEqual(
        [...parts].sort(),
        [...expected].sort(),
        `${theme.id}: its own dressing parts`,
      );
      dressingSets.add([...parts].sort().join(","));
    }

    // The core and beam are the theme's generated wardenBeam colour.
    const core = cmds.find((c) => c.sceneRole === "warden-core");
    assert.equal(core.fill, theme.wardenBeam, `${theme.id}: core in the theme beam colour`);
    for (const c of cmds.filter((x) => x.sceneRole === "warden-glow" || x.sceneRole === "warden-core-glow")) {
      assert.equal(c.fill, theme.wardenBeam, `${theme.id}: painted glow in the beam colour`);
    }
    for (const c of cmds.filter((x) => x.sceneRole === "warden-accent")) {
      assert.equal(c.stroke, theme.wardenBeam, `${theme.id}: wing accent lines in the beam colour`);
    }
    if (theme.id === "sunset-dock") {
      const lamp = cmds.find((c) => c.part === "lamp" && c.kind === "fill");
      assert.equal(lamp.fill, theme.sun, "the dock lamp is the dock sun colour");
    }
  }
  assert.equal(dressingSets.size, 6, "all six existing dressings are distinct");
  // The neon halo spins on the named timing; the others have no halo.
  const neonCmds = buildWarden({ theme: THEME_BY_ID["neon-dusk"], time: 0 });
  const halo = neonCmds.find((c) => c.part === "halo");
  assert.ok(halo, "the neon spinning halo exists");
  assert.equal(halo.motion.loop, "wardenHalo");
  assert.equal(halo.motion.duration, MOTION_TIMINGS.wardenHalo);
  assert.equal(
    buildWarden({ theme: THEME_BY_ID["glacier"], time: 0 }).some((c) => c.part === "halo"),
    false,
    "no other theme carries the halo",
  );
  const wardenSrc = read("art/src/scenes/warden.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(wardenSrc), false, "the Warden module carries no hex literal");
  assert.match(wardenSrc, /from "\.\.\/palette\.js"/);
  assert.match(wardenSrc, /MOTION_TIMINGS/);
});

test("B124.2 the beam colour per theme is THEME DATA — level-themes.json wardenBeam, emitted by build.mjs, no renderer literal", () => {
  const pack = JSON.parse(read("art/pack/roster-2026-12-29/level-themes.json"));
  assert.equal(pack.length, 11);
  const byName = Object.fromEntries(pack.map((entry) => [entry.level, entry]));
  const nameById = {
    "sunset-dock": "Sunset dock",
    "moonlit-jungle": "Moonlit jungle",
    glacier: "Glacier",
    "lava-cavern": "Lava cavern",
    "toxic-swamp": "Toxic swamp",
    "neon-dusk": "Neon dusk",
    "rosewreck-shore": "Rosewreck shore",
    "terracotta-noon": "Terracotta noon",
    "windmill-meadow": "Windmill meadow",
    "starfall-crater": "Starfall crater",
    "iron-headframe": "Iron headframe",
  };
  for (const [id, beam] of Object.entries(BEAMS)) {
    assert.equal(byName[nameById[id]].wardenBeam, beam, `${id}: pack wardenBeam`);
    assert.equal(THEME_BY_ID[id].wardenBeam, beam, `${id}: generated theme wardenBeam`);
    assert.equal(themeFor(id).wardenBeam, beam);
  }
  // The pack's other fields are untouched beside the new field.
  for (const entry of pack) {
    assert.deepEqual(
      Object.keys(entry).sort(),
      ["hills", "level", "shadow", "shadowOffset", "sky", "sun", "wardenBeam"],
      `${entry.level}: pack fields`,
    );
  }
  const buildSrc = read("art/src/themes/build.mjs");
  assert.match(buildSrc, /wardenBeam/, "the generator emits wardenBeam");
  assert.match(buildSrc, /\["sun", "hills", "shadow", "wardenBeam"\]/, "the generator validates wardenBeam");
  const rendererSrc = read("client/render/canvas2d.js");
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(rendererSrc), false, "the renderer carries no hex literal");
  for (const beam of Object.values(BEAMS)) {
    assert.equal(
      rendererSrc.toLowerCase().includes(beam.toLowerCase()),
      false,
      `the renderer does not hard-code the Warden beam ${beam}`,
    );
  }
});

test("B124.3 the idle: hovers y ≈ 135, drifts x 410 → 870, small scanning tilt on the named timings", () => {
  assert.equal(MOTION_TIMINGS.wardenIdleDrift, 28.56);
  assert.equal(MOTION_TIMINGS.wardenIdleHover, 4.49);
  assert.equal(MOTION_TIMINGS.wardenIdleScan, 12.57);
  const t0 = wardenPose({ time: 0 });
  assert.equal(t0.phase, "idle");
  assert.ok(Math.abs(t0.x - 640) < 1e-9, "starts at x=640");
  assert.ok(Math.abs(t0.y - 135) < 1e-9, "hovers at y≈135");
  assert.ok(Math.abs(t0.angle) < 1e-9, "starts level");
  const driftQuarter = wardenPose({ time: MOTION_TIMINGS.wardenIdleDrift / 4 });
  assert.ok(Math.abs(driftQuarter.x - 870) < 1e-6, `drift reaches 870 (${driftQuarter.x})`);
  const driftThreeQuarter = wardenPose({ time: (MOTION_TIMINGS.wardenIdleDrift * 3) / 4 });
  assert.ok(Math.abs(driftThreeQuarter.x - 410) < 1e-6, `drift reaches 410 (${driftThreeQuarter.x})`);
  const hoverQuarter = wardenPose({ time: MOTION_TIMINGS.wardenIdleHover / 4 });
  assert.ok(
    Math.abs(hoverQuarter.y - (135 + WARDEN_HOVER_AMPLITUDE)) < 1e-6,
    "hover bobs up 5 px",
  );
  const scanQuarter = wardenPose({ time: MOTION_TIMINGS.wardenIdleScan / 4 });
  assert.ok(
    Math.abs(scanQuarter.angle - WARDEN_SCAN_AMPLITUDE) < 1e-6,
    "the scan tilt reaches its small ±0.18 rad",
  );
  const scanThreeQuarter = wardenPose({ time: (MOTION_TIMINGS.wardenIdleScan * 3) / 4 });
  assert.ok(Math.abs(scanThreeQuarter.angle + WARDEN_SCAN_AMPLITUDE) < 1e-6);
  assert.ok(WARDEN_DRIFT_AMPLITUDE === 230);

  const cmds = buildWarden({ theme: THEME_BY_ID["sunset-dock"], time: 1.2 });
  const chassis = cmds.filter((c) => c.sceneRole === "warden-chassis");
  for (const c of chassis) {
    assert.equal(c.live, true, "idle chassis is live");
    assert.equal(c.motion.loop, "wardenIdleDrift");
    assert.equal(c.motion.duration, MOTION_TIMINGS.wardenIdleDrift);
  }
  const wardenSrc = read("art/src/scenes/warden.js");
  assert.doesNotMatch(wardenSrc, /duration:\s*\d/, "the Warden invents no duration literal");
});

test("B124.4 the strike: 0.9 s turn with dotted sight line + charge, then a 0.45 s beam; spike follows beam; hanging dressing gravity-down", () => {
  assert.equal(MOTION_TIMINGS.wardenTurn, 0.9);
  assert.equal(MOTION_TIMINGS.wardenBeam, 0.45);
  const event = beamEvent();
  const theme = THEME_BY_ID["sunset-dock"];
  const turnAt0 = buildWarden({ theme, time: 0, event, elapsed: 0 });
  assert.ok(turnAt0.some((c) => c.sceneRole === "warden-sight-line"), "the dotted sight line at the turn's start");
  assert.ok(turnAt0.some((c) => c.sceneRole === "warden-charge"), "the charge dots");
  assert.ok(turnAt0.some((c) => c.sceneRole === "warden-charge-glow"), "the charge glow");
  assert.equal(turnAt0.some((c) => c.sceneRole === "warden-beam"), false, "no beam during the turn");
  const sight = turnAt0.find((c) => c.sceneRole === "warden-sight-line");
  assert.deepEqual(sight.dash, [4, 10], "the sight line is dotted");
  const sightPts = pointsOf(sight.path);
  const sightEnd = sightPts[sightPts.length - 1];
  assert.ok(Math.abs(sightEnd[0] - event.target.x) < 0.01 && Math.abs(sightEnd[1] - event.target.y) < 0.01, "the sight line ends at the event's target");
  assert.equal(sight.stroke, theme.wardenBeam);
  const chargeDots = turnAt0.filter((c) => c.sceneRole === "warden-charge");
  assert.equal(chargeDots.length, 8, "eight charge dots");

  const phaseMid = wardenStrikePhase(event, 0.45);
  assert.equal(phaseMid.phase, "turn");
  assert.ok(Math.abs(phaseMid.turnProgress - 0.5) < 1e-9);
  const phaseBeam = wardenStrikePhase(event, 0.9);
  assert.equal(phaseBeam.phase, "beam");
  assert.equal(phaseBeam.beamProgress, 0);
  assert.equal(wardenStrikePhase(event, 1.35), null, "the strike is done at 0.9 + 0.45 s");
  assert.equal(isWardenStrikeActive(event, 1.34), true);
  assert.equal(isWardenStrikeActive(event, 1.35), false);

  const beamStart = buildWarden({ theme, time: 0, event, elapsed: 0.9 });
  const outer = beamStart.find((c) => c.sceneRole === "warden-beam" && c.part === "outer");
  const core = beamStart.find((c) => c.sceneRole === "warden-beam" && c.part === "core");
  assert.ok(outer && core, "the beam (outer + core) at 0.9 s");
  assert.equal(outer.stroke, theme.wardenBeam);
  assert.equal(core.stroke, resolve("ui.whiteMark"));
  assert.equal(outer.width, 30, "beam outer width 26*f + 4 at f=1");
  assert.equal(outer.alpha, 1);
  assert.equal(core.width, 9, "beam core width 9*f at f=1");
  assert.equal(beamStart.some((c) => c.sceneRole === "warden-sight-line"), false, "no sight line during the beam");
  assert.ok(beamStart.some((c) => c.sceneRole === "warden-impact-glow"), "the impact glow at the hit point");

  // The beam stops at the event's hitPoint — not the farther target.
  const beamPts = pointsOf(outer.path);
  const beamEnd = beamPts[beamPts.length - 1];
  assert.ok(
    Math.abs(beamEnd[0] - event.hitPoint.x) < 0.01 &&
      Math.abs(beamEnd[1] - event.hitPoint.y) < 0.01,
    "the beam ends exactly at the event's hitPoint",
  );
  assert.notDeepEqual(beamEnd, [event.target.x, event.target.y], "the hitPoint is not the target");
  assert.ok(outer.hitPoint.x === event.hitPoint.x && outer.hitPoint.y === event.hitPoint.y);

  // The beam fades across its duration and is gone at the end.
  const beamMid = buildWarden({ theme, time: 0, event, elapsed: 1.125 });
  const outerMid = beamMid.find((c) => c.sceneRole === "warden-beam" && c.part === "outer");
  assert.ok(Math.abs(outerMid.alpha - 0.5) < 1e-9, "the beam fades linearly over 0.45 s");
  assert.ok(Math.abs(outerMid.width - (26 * 0.5 + 4)) < 1e-9);
  const done = buildWarden({ theme, time: 0, event, elapsed: 1.35 });
  assert.equal(done.some((c) => c.sceneRole === "warden-beam"), false, "no beam after the event ends");
  // The event's duration is the server's: a 0.3 s beam lasts 0.3 s.
  const shorter = beamEvent({ duration: 0.3 });
  assert.ok(buildWarden({ theme, time: 0, event: shorter, elapsed: 1.15 }).some((c) => c.sceneRole === "warden-beam"), "still beaming at 1.15 s of a 0.3 s beam");
  assert.equal(buildWarden({ theme, time: 0, event: shorter, elapsed: 1.2 }).some((c) => c.sceneRole === "warden-beam"), false, "gone at 0.9 + 0.3 s");

  // The body rotates so the spike follows the beam.
  const wantAngle = targetAngleFor(event);
  const poseStart = wardenPose({ time: 0, event, elapsed: 0 });
  const poseMid = wardenPose({ time: 0, event, elapsed: 0.45 });
  const poseBeam = wardenPose({ time: 0, event, elapsed: 0.9 });
  assert.ok(Math.abs(poseStart.angle) < 1e-9, "the turn starts from the idle scan angle");
  assert.ok(poseMid.angle < poseStart.angle && poseMid.angle > wantAngle, "the turn moves toward the target");
  assert.ok(Math.abs(poseBeam.angle - wantAngle) < 1e-9, "by 0.9 s the body faces the target");
  assert.equal(poseBeam.phase, "beam");
  const nx = -Math.sin(poseBeam.angle);
  const ny = Math.cos(poseBeam.angle);
  assert.ok(Math.abs(poseBeam.tip.x - (poseBeam.x + nx * WARDEN_SPIKE_TIP)) < 1e-9);
  assert.ok(Math.abs(poseBeam.tip.y - (poseBeam.y + ny * WARDEN_SPIKE_TIP)) < 1e-9);
  // The beam starts at the spike tip and heads along the spike direction.
  const beamStartPt = beamPts[0];
  assert.ok(Math.abs(beamStartPt[0] - poseBeam.tip.x) < 0.01 && Math.abs(beamStartPt[1] - poseBeam.tip.y) < 0.01, "the beam leaves the spike tip");
  const dirX = event.hitPoint.x - poseBeam.x;
  const dirY = event.hitPoint.y - poseBeam.y;
  const len = Math.hypot(dirX, dirY);
  assert.ok((dirX / len) * nx + (dirY / len) * ny > 0.9999, "the spike points down the beam");
  // The chassis spike's tip in the drawn geometry is that same tip.
  const spikeCmd = beamStart.find((c) => c.sceneRole === "warden-chassis" && c.part === "spike");
  const spikePts = pointsOf(spikeCmd.path);
  const tip = spikePts.reduce((best, p) => {
    const d = Math.hypot(p[0] - poseBeam.x, p[1] - poseBeam.y);
    return d > best.d ? { p, d } : best;
  }, { p: null, d: -1 });
  assert.ok(
    Math.hypot(tip.p[0] - poseBeam.tip.x, tip.p[1] - poseBeam.tip.y) < 0.05,
    "the drawn spike tip is the beam's origin",
  );

  // Hanging dressing stays gravity-down while the body turns.
  const beamPose = wardenPose({ time: 0, event, elapsed: 0.9 });
  const anchorYFor = (side) =>
    beamPose.y + side * 70 * Math.sin(beamPose.angle);
  for (const themeId of ["sunset-dock", "moonlit-jungle", "lava-cavern", "toxic-swamp"]) {
    const t = THEME_BY_ID[themeId];
    const cmds = buildWarden({ theme: t, time: 0, event, elapsed: 0.9 });
    const hanging = cmds.filter(
      (c) => c.sceneRole === "warden-dressing" && ["lamp", "vine", "chain", "drip"].includes(c.part),
    );
    assert.ok(hanging.length > 0, `${themeId}: has hanging dressing`);
    for (const c of hanging) {
      const pts = pointsOf(c.path);
      const anchorY = anchorYFor(c.side);
      if (c.kind === "stroke") {
        assert.ok(pts[pts.length - 1][1] > pts[0][1] + 10, `${themeId} ${c.part}: hangs downward`);
        assert.ok(pts[1][1] >= pts[0][1], `${themeId} ${c.part}: control stays below the anchor`);
        assert.ok(Math.abs(pts[0][1] - anchorY) < 0.05, `${themeId} ${c.part}: anchored on the rotating wing`);
      } else {
        assert.ok(pts[0][1] > anchorY, `${themeId} ${c.part}: hangs below its rotating anchor`);
      }
    }
  }
});

test("B124.5 the client plays the server's Warden event back — target, hitPoint, duration — and computes nothing from the terrain", () => {
  const event = beamEvent();
  const normalised = normaliseWardenEvent(event);
  assert.deepEqual(
    { ...normalised, target: { ...normalised.target }, hitPoint: { ...normalised.hitPoint } },
    { target: event.target, hitPoint: event.hitPoint, duration: event.duration },
  );
  assert.equal(normaliseWardenEvent(null), null);
  assert.equal(normaliseWardenEvent({ target: event.target, hitPoint: event.hitPoint }), null, "no duration -> invalid");
  assert.equal(normaliseWardenEvent({ ...event, duration: 0 }), null, "zero duration -> invalid");
  assert.equal(normaliseWardenEvent({ ...event, target: { x: "a", y: 2 } }), null, "bad target -> invalid");
  const found = findWardenEvent([
    { type: "crater", x: 1, y: 2 },
    event,
    { type: "warden", target: { x: 1, y: 1 }, hitPoint: { x: 1, y: 2 } },
  ]);
  assert.ok(found, "the Warden event is found inside the open events array");
  assert.equal(found.hitPoint.x, event.hitPoint.x);

  // The client draws exactly the event: sight line to target, beam to
  // hitPoint, duration from the event. No terrain read: two different
  // heightmaps give identical Warden commands.
  const frameA = buildFrame(
    fixture({
      theme: THEME_BY_ID["sunset-dock"],
      terrain: { heights: new Array(128).fill(40) },
      warden: { event, elapsed: 1.0 },
    }),
  );
  const frameB = buildFrame(
    fixture({
      theme: THEME_BY_ID["sunset-dock"],
      terrain: { heights: new Array(128).fill(90) },
      warden: { event, elapsed: 1.0 },
    }),
  );
  const a = wardenCommands(frameA).map(({ cmd }) => cmd);
  const b = wardenCommands(frameB).map(({ cmd }) => cmd);
  assert.deepEqual(a, b, "the Warden's playback does not depend on the terrain");
  const outer = findWarden(frameA, "warden-beam", "outer");
  assert.ok(outer, "the beam is rendered on the frame");
  const pts = pointsOf(outer.cmd.path);
  const end = pts[pts.length - 1];
  assert.ok(Math.abs(end[0] - event.hitPoint.x) < 0.01 && Math.abs(end[1] - event.hitPoint.y) < 0.01, "beam ends at the server's hit point");
  const src = read("art/src/scenes/warden.js");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /\bterrain\b|\bheights\b|\bcarve\b/, "the Warden module never touches the terrain");
  // A malformed event never invents a strike: idle only.
  const malformed = buildFrame(fixture({ warden: { event: { target: event.target }, elapsed: 1.0 } }));
  assert.equal(wardenCommands(malformed).some(({ cmd }) => cmd.sceneRole === "warden-beam"), false);
  assert.equal(malformed.frontFrame.wardenFiring, false);
});

test("B124.6 the Warden is drawn at parallax 1 on the playfield, after the terrain", () => {
  const frame = buildFrame(fixture({ camera: { x: 30, y: -10 } }));
  const cmds = wardenCommands(frame);
  assert.ok(cmds.length > 0);
  for (const { pass, cmd } of cmds) {
    assert.equal(pass.index, 3, "the Warden is on the playfield pass");
    assert.equal(pass.scroll, 1, "parallax 1 — not the mockup's 0.8");
    assert.equal(cmd.gameplay, true, "the Warden is gameplay");
    assert.equal(cmd.solid, false, "the Warden is never solid");
    assert.equal(cmd.layer, 3);
  }
  assert.deepEqual(frame.passes[3].offset, [30, -10], "the playfield layer shifts by camera*1");
  assert.equal(frame.passes[4].scroll, 1.45);
  // The command content does not derive from the camera: camera 0 vs 30
  // give identical Warden paths (the pass offset moves the layer).
  const still = buildFrame(fixture({ camera: { x: 0, y: 0 } }));
  assert.deepEqual(
    wardenCommands(still).map(({ cmd }) => cmd.path),
    cmds.map(({ cmd }) => cmd.path),
    "the Warden's geometry is fixed; the parallax offset moves it",
  );
  // Drawn after the terrain inside the playfield pass, so it never slides
  // behind the terrain.
  const playfield = frame.passes[3].commands;
  const terrainIndex = playfield.findIndex((c) => c.sceneRole === "terrain");
  const wardenIndex = playfield.findIndex((c) => String(c.sceneRole).startsWith("warden"));
  assert.ok(terrainIndex >= 0 && wardenIndex > terrainIndex, "the Warden draws after the terrain");
  assert.equal(wardenCommands(frame).some(({ pass }) => pass.index === 1 || pass.index === 2), false);
});

test("B124.7 the old decorative satellite and its beam are GONE from stage-art and the far layer", () => {
  assert.equal("SATELLITE" in stageArt, false, "SATELLITE export removed");
  assert.equal("SATELLITE_BEAM" in stageArt, false, "SATELLITE_BEAM export removed");
  const stageSrc = read("art/src/stage-art.js");
  assert.doesNotMatch(stageSrc, /export\s+const\s+SATELLITE\b/, "no SATELLITE declaration");
  assert.doesNotMatch(stageSrc, /export\s+const\s+SATELLITE_BEAM\b/, "no SATELLITE_BEAM declaration");
  assert.equal(
    Object.values(stageArt.default).some((v) => v && (v.name === "satellite" || v.name === "satellite-beam")),
    false,
  );
  const rendererSrc = read("client/render/canvas2d.js");
  assert.doesNotMatch(rendererSrc, /sceneRole:\s*"satellite"/, "no satellite command in the renderer");
  assert.doesNotMatch(rendererSrc, /SATELLITE/, "the renderer does not reference the old satellite");
  // No map's frame carries a satellite command on any layer; the Warden
  // is the only sky object of its kind (its roles on the playfield only).
  for (const theme of THEMES) {
    const frame = buildFrame(fixture({ theme, time: 0.8 }));
    for (const pass of frame.passes) {
      for (const cmd of pass.commands) {
        assert.equal(
          cmd.sceneRole === "satellite" || cmd.sceneRole === "satellite-beam",
          false,
          `${theme.id}: no old satellite command`,
        );
        if (String(cmd.sceneRole).startsWith("warden")) {
          assert.equal(pass.index, 3, `${theme.id}: the Warden is on the playfield only`);
        }
      }
    }
    const far = frame.passes[1].commands;
    assert.equal(
      far.some((c) => /satellite/.test(String(c.sceneRole))),
      false,
      `${theme.id}: the far layer carries no satellite`,
    );
  }
  // The shared stage-art fallback (a custom theme) also has no satellite.
  // B144: the theme carries its own sun disc, so the fixture carries one
  // too (the claim here is the absent satellite, not the sun).
  const custom = { id: "custom-x", name: "Custom", sky: THEMES[0].sky, sun: "#ffffff", sunDisc: { x: 640, y: 340, r: 120 }, hills: "#000000", shadow: "#ffffff" };
  const fallback = buildFrame(fixture({ theme: custom }));
  for (const pass of fallback.passes) {
    for (const cmd of pass.commands) {
      assert.equal(/satellite/.test(String(cmd.sceneRole)), false, "the shared far layer carries no satellite");
    }
  }
});

test("B124.8 the front frame fades to 25 % while the Warden is firing", () => {
  const event = beamEvent();
  assert.equal(buildFrame(fixture()).passes[4].alpha, 1.0, "opaque at idle");
  assert.equal(buildFrame(fixture()).frontFrame.wardenFiring, false);
  const turn = buildFrame(fixture({ warden: { event, elapsed: 0.45 } }));
  assert.equal(turn.passes[4].alpha, 0.25, "fades through the turn (the Warden is firing)");
  assert.equal(turn.frontFrame.wardenFiring, true);
  const beam = buildFrame(fixture({ warden: { event, elapsed: 1.0 } }));
  assert.equal(beam.passes[4].alpha, 0.25, "fades through the beam");
  assert.equal(beam.frontFrame.wardenFiring, true);
  const done = buildFrame(fixture({ warden: { event, elapsed: 1.35 } }));
  assert.equal(done.passes[4].alpha, 1.0, "opaque again after the strike ends");
  assert.equal(done.frontFrame.wardenFiring, false);
  // The existing flag paths still work.
  assert.equal(buildFrame({ ...fixture(), wardenFiring: true }).passes[4].alpha, 0.25);
  assert.equal(buildFrame({ ...fixture(), warden: { firing: true } }).passes[4].alpha, 0.25);
  assert.equal(buildRenderState({}, { wardenFiring: true }).wardenFiring, true);
});

test("B124.9 Reduce motion stops the idle drift and ambient loops; the strike still plays", () => {
  const reducedAt5 = buildFrame(fixture({ time: 5, reduceMotion: true }));
  const reducedAt0 = buildFrame(fixture({ time: 0, reduceMotion: true }));
  assert.deepEqual(reducedAt5, reducedAt0, "Reduce motion freezes the Warden's idle drift and ambient loops");
  const pose5 = wardenPose({ time: 5, reduceMotion: true });
  assert.equal(pose5.x, 640);
  assert.equal(pose5.y, 135);
  assert.equal(pose5.angle, 0);
  const moving = buildFrame(fixture({ time: 5 }));
  assert.notDeepEqual(
    wardenCommands(moving).map(({ cmd }) => cmd.path),
    wardenCommands(reducedAt5).map(({ cmd }) => cmd.path),
    "without Reduce motion the Warden drifts and sways",
  );
  // The strike is an event: it still plays its 0.9 s turn and beam under
  // Reduce motion.
  const event = beamEvent();
  const reducedTurn0 = buildFrame(fixture({ time: 5, reduceMotion: true, warden: { event, elapsed: 0 } }));
  const reducedTurnMid = buildFrame(fixture({ time: 5, reduceMotion: true, warden: { event, elapsed: 0.45 } }));
  assert.notDeepEqual(
    wardenCommands(reducedTurn0).map(({ cmd }) => cmd.path),
    wardenCommands(reducedTurnMid).map(({ cmd }) => cmd.path),
    "the turn still plays under Reduce motion",
  );
  assert.ok(findWarden(reducedTurnMid, "warden-sight-line"), "the sight line still plays");
  const reducedBeam = buildFrame(fixture({ time: 5, reduceMotion: true, warden: { event, elapsed: 1.0 } }));
  const beam = findWarden(reducedBeam, "warden-beam", "outer");
  assert.ok(beam, "the beam still plays under Reduce motion");
  assert.equal(reducedBeam.passes[4].alpha, 0.25, "the front frame still fades for the strike under Reduce motion");
  // A shot still flies under Reduce motion.
  const shotFrame = buildFrame({
    ...fixture({ time: 5, reduceMotion: true }),
    projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0.4 }],
  });
  assert.ok(findCmd(shotFrame, "projectile"), "the shot still flies under Reduce motion");
});

test("B124.10 real browser: the Warden strike capture and the six-dressing contact sheet are committed with the verdict", async () => {
  const { report, shotPath, sheetPath } = await runSharedProbe();
  assert.deepEqual(report.errors.console_errors, [], "zero console errors");
  assert.deepEqual(report.errors.page_errors, [], "zero page errors");
  assert.equal(report.strike.wardenCommands > 0, true, "the strike rendered Warden commands");
  assert.ok(report.strike.beamPixels > 0, `the beam rendered visible pixels (${report.strike.beamPixels})`);
  assert.equal(report.strike.frontFrameAlpha, 0.25, "the front frame is faded while the Warden fires");
  assert.equal(report.strike.wardenFiring, true);
  assert.equal(report.turn.sightLine, true, "the turn's dotted sight line is in the turn frame");
  assert.equal(report.turn.chargeDots, 8, "the eight charge dots are in the turn frame");
  assert.equal(report.turn.frontFrameAlpha, 0.25);
  assert.equal(report.dressings.length, 6, "six dressing variants rendered");
  assert.equal(new Set(report.dressings.map((d) => d.themeId)).size, 6);
  for (const id of Object.keys(DRESSING_PARTS)) {
    const row = report.dressings.find((d) => d.themeId === id);
    assert.ok(row, `${id}: contact-sheet panel`);
    assert.deepEqual([...row.parts].sort(), [...DRESSING_PARTS[id]].sort(), `${id}: dressing parts`);
  }

  const shot = pngSize(shotPath);
  assert.equal(shot.width, 1280);
  assert.equal(shot.height, 720);
  assert.ok(shot.bytes > 10000);
  const sheet = pngSize(sheetPath);
  assert.equal(sheet.width, 1920);
  assert.equal(sheet.height, 720);
  assert.ok(sheet.bytes > 20000);

  assert.ok(existsSync(STRIKE_SHOT), "docs/playtest/b124-warden-strike.png is committed");
  const committed = pngSize(STRIKE_SHOT);
  assert.equal(committed.width, 1280);
  assert.equal(committed.height, 720);
  assert.ok(committed.bytes > 10000);
  assert.ok(existsSync(DRESSINGS_SHEET), "docs/playtest/b124-warden-dressings.png is committed");
  const committedSheet = pngSize(DRESSINGS_SHEET);
  assert.equal(committedSheet.width, 1920);
  assert.equal(committedSheet.height, 720);
  assert.ok(committedSheet.bytes > 20000);
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /B124/);
  assert.match(verdicts, /Warden/);
});
