// art/src/scenes/warden.js — the Warden, the sky satellite (B124).
//
// Our name for the original's sky satellite is Warden (legal-stance.md §4;
// shared/weather.js carries { id: "warden", ourName: "Warden", protocolBit:
// 17 }). The shape is a winged hex core with a downward spike — no hammer,
// no lightning, no Norse motifs. One chassis, dressed per theme:
//   sunset-dock     sails and lamps (with hanging lamps)
//   moonlit-jungle  horns and vines (with hanging vines)
//   glacier         crystals
//   lava-cavern     furnace pods and chains (hanging chain dots)
//   toxic-swamp     dripping tanks (hanging drips)
//   neon-dusk       antennae and a spinning halo
// The beam colour per theme is generated theme data (`theme.wardenBeam`,
// from art/pack/roster-2026-12-29/level-themes.json via the B90 generator).
// The chassis is drawn at 1.25.
//
// Playback (criterion 5): the client draws the server's Warden event and
// computes nothing about the strike. The event carries the target, the hit
// point and the duration:
//   { type: "warden", target: {x, y}, hitPoint: {x, y}, duration }
// target is where the Warden turns; hitPoint is where the beam stops (the
// server's first ground hit); duration is the beam's seconds (the design's
// 0.45 s). The turning time is the design's 0.9 s named timing. Until B112
// lands the server side, the strike is driven by the test through this
// playback contract. The client never reads the terrain heightmap to find
// the hit point, never carves, and invents no damage.
//
// The Warden is drawn on the playfield (parallax 1, gameplay), after the
// terrain, so it never slides behind the terrain. All durations come from
// MOTION_TIMINGS (art/src/ui/motion.js). Reduce motion stops the idle drift,
// the scan, the sway, the halo spin and the drip; an event strike still
// plays.

import { resolve } from "../palette.js";
import { MOTION_TIMINGS } from "../ui/motion.js";

export const WARDEN_SCALE = 1.25;
export const WARDEN_IDLE_X = 640;
export const WARDEN_IDLE_Y = 135;
export const WARDEN_DRIFT_AMPLITUDE = 230; // 640 ± 230 = 410 .. 870
export const WARDEN_HOVER_AMPLITUDE = 5;
export const WARDEN_SCAN_AMPLITUDE = 0.18;
export const WARDEN_HANGING_DISTANCE = 70;
export const WARDEN_SHADOW_OFFSET = Object.freeze([2.5, -2.5]);
export const WARDEN_SPIKE_TIP = 42 * WARDEN_SCALE;

const TAU = Math.PI * 2;

function colorOf(token, theme) {
  if (token === "theme.shadow") return theme.shadow;
  if (token === "theme.sun") return theme.sun;
  if (token === "theme.wardenBeam") return theme.wardenBeam;
  return resolve(token);
}

function fmt(value) {
  return Number(value.toFixed(3));
}

function polyPath(points) {
  return `${points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${fmt(x)} ${fmt(y)}`).join(" ")} Z`;
}

function linePath(points) {
  return points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${fmt(x)} ${fmt(y)}`).join(" ");
}

function quadPath(p0, c, p1) {
  return `M${fmt(p0[0])} ${fmt(p0[1])} Q${fmt(c[0])} ${fmt(c[1])} ${fmt(p1[0])} ${fmt(p1[1])}`;
}

function dotPath(cx, cy, r) {
  const rr = fmt(r);
  const x0 = fmt(cx - r);
  const x1 = fmt(cx + r);
  return `M${x0} ${fmt(cy)} A${rr} ${rr} 0 1 0 ${x1} ${fmt(cy)} A${rr} ${rr} 0 1 0 ${x0} ${fmt(cy)} Z`;
}

/** Transform a local chassis point: world = centre + R(angle) * (local * scale). */
function place(lx, ly, pose, scale = 1, dx = 0, dy = 0) {
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  const x = lx * scale;
  const y = ly * scale;
  return [pose.x + dx + c * x - s * y, pose.y + dy + s * x + c * y];
}

function placePoints(points, pose, scale = 1, dx = 0, dy = 0) {
  return points.map(([lx, ly]) => place(lx, ly, pose, scale, dx, dy));
}

/** The event shape the playback contract accepts. */
function point(p) {
  return (
    p !== null &&
    typeof p === "object" &&
    !Array.isArray(p) &&
    typeof p.x === "number" &&
    Number.isFinite(p.x) &&
    typeof p.y === "number" &&
    Number.isFinite(p.y)
  );
}

/** Validate the server's Warden event; null when malformed. The client
 * draws exactly this — no ground probe, no damage, no invented field. */
export function normaliseWardenEvent(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (!point(value.target) || !point(value.hitPoint)) return null;
  if (!(typeof value.duration === "number" && Number.isFinite(value.duration) && value.duration > 0)) {
    return null;
  }
  return Object.freeze({
    target: Object.freeze({ x: value.target.x, y: value.target.y }),
    hitPoint: Object.freeze({ x: value.hitPoint.x, y: value.hitPoint.y }),
    duration: value.duration,
  });
}

/** Find the Warden event inside a battle:damage events array (B112 will
 * emit it): the first event with type "warden" that carries the contract. */
export function findWardenEvent(events) {
  if (!Array.isArray(events)) return null;
  for (const event of events) {
    if (event && typeof event === "object" && event.type === "warden") {
      const normalised = normaliseWardenEvent(event);
      if (normalised) return normalised;
    }
  }
  return null;
}

/** True while the strike (turn or beam) is playing for this event/elapsed. */
export function isWardenStrikeActive(event, elapsed = 0) {
  const ev = normaliseWardenEvent(event);
  if (!ev) return false;
  if (!Number.isFinite(elapsed) || elapsed < 0) return false;
  return elapsed < MOTION_TIMINGS.wardenTurn + ev.duration;
}

/** The strike's phase for an event/elapsed: no event -> idle; before the
 * turn ends -> turn; until the beam's duration ends -> beam. */
export function wardenStrikePhase(event, elapsed = 0) {
  const ev = normaliseWardenEvent(event);
  if (!ev || !Number.isFinite(elapsed) || elapsed < 0) return null;
  const turn = MOTION_TIMINGS.wardenTurn;
  const total = turn + ev.duration;
  if (elapsed >= total) return null;
  if (elapsed < turn) {
    return Object.freeze({
      phase: "turn",
      turnProgress: elapsed / turn,
      beamProgress: 0,
      duration: ev.duration,
    });
  }
  return Object.freeze({
    phase: "beam",
    turnProgress: 1,
    beamProgress: (elapsed - turn) / ev.duration,
    duration: ev.duration,
  });
}

/** The Warden's pure pose at a moment: idle drift/hover/scan, or the
 * strike's turn/beam. `time` is the ambient clock (frozen by Reduce
 * motion); `elapsed` is the server event's playback seconds (still plays
 * under Reduce motion). */
export function wardenPose({
  time = 0,
  reduceMotion = false,
  event = null,
  elapsed = 0,
} = {}) {
  const ambientTime = reduceMotion ? 0 : Math.max(0, Number(time) || 0);
  const omegaDrift = TAU / MOTION_TIMINGS.wardenIdleDrift;
  const omegaHover = TAU / MOTION_TIMINGS.wardenIdleHover;
  const omegaScan = TAU / MOTION_TIMINGS.wardenIdleScan;
  const ev = normaliseWardenEvent(event);
  const strike = ev ? wardenStrikePhase(ev, elapsed) : null;
  if (!strike) {
    const x = WARDEN_IDLE_X + Math.sin(omegaDrift * ambientTime) * WARDEN_DRIFT_AMPLITUDE;
    const y = WARDEN_IDLE_Y + Math.sin(omegaHover * ambientTime) * WARDEN_HOVER_AMPLITUDE;
    const angle = Math.sin(omegaScan * ambientTime) * WARDEN_SCAN_AMPLITUDE;
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    return Object.freeze({
      x,
      y,
      angle,
      phase: "idle",
      turnProgress: 0,
      beamProgress: 0,
      elapsed: 0,
      event: ev,
      tip: Object.freeze({ x: x + nx * WARDEN_SPIKE_TIP, y: y + ny * WARDEN_SPIKE_TIP }),
      ambientTime,
    });
  }
  const safeElapsed = Math.max(0, Number(elapsed) || 0);
  const startTime = Math.max(0, ambientTime - safeElapsed);
  const x = WARDEN_IDLE_X + Math.sin(omegaDrift * startTime) * WARDEN_DRIFT_AMPLITUDE;
  const y = WARDEN_IDLE_Y + Math.sin(omegaHover * ambientTime) * WARDEN_HOVER_AMPLITUDE;
  const targetAngle =
    Math.atan2(ev.target.y - y, ev.target.x - x) - Math.PI / 2;
  const hitAngle =
    Math.atan2(ev.hitPoint.y - y, ev.hitPoint.x - x) - Math.PI / 2;
  let angle;
  if (strike.phase === "turn") {
    const startAngle = Math.sin(omegaScan * startTime) * WARDEN_SCAN_AMPLITUDE;
    const p = strike.turnProgress;
    const eased = p * p * (3 - 2 * p);
    angle = startAngle + (targetAngle - startAngle) * eased;
  } else {
    angle = hitAngle;
  }
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  return Object.freeze({
    x,
    y,
    angle,
    phase: strike.phase,
    turnProgress: strike.turnProgress,
    beamProgress: strike.beamProgress,
    elapsed: safeElapsed,
    event: ev,
    targetAngle,
    hitAngle,
    tip: Object.freeze({ x: x + nx * WARDEN_SPIKE_TIP, y: y + ny * WARDEN_SPIKE_TIP }),
    ambientTime,
  });
}

/** The chassis polygons (local coords): the winged hex core, its downward
 * spike, the two wing bars and the theme's own dressings. */
function chassisPolygons(themeId) {
  const shapes = [
    {
      part: "hull",
      points: [
        [-22, -20],
        [22, -20],
        [50, -4],
        [50, 3],
        [18, 16],
        [-18, 16],
        [-50, 3],
        [-50, -4],
      ],
    },
    {
      part: "spike",
      points: [
        [-10, 14],
        [10, 14],
        [0, 42],
      ],
    },
  ];
  for (const d of [-1, 1]) {
    shapes.push({
      part: "wing",
      side: d,
      points: [
        [d * 46, -6],
        [d * 98, -6],
        [d * 98, 5],
        [d * 46, 5],
      ],
    });
    if (themeId === "sunset-dock") {
      shapes.push({
        part: "sail",
        side: d,
        points: [
          [d * 62, -8],
          [d * 92, -42],
          [d * 92, -8],
        ],
      });
      shapes.push({
        part: "lamp-post",
        side: d,
        points: [
          [d * 96, -18],
          [d * 102, -18],
          [d * 102, 14],
          [d * 96, 14],
        ],
      });
    } else if (themeId === "moonlit-jungle") {
      shapes.push({
        part: "horn",
        side: d,
        points: [
          [d * 55, -6],
          [d * 75, -28],
          [d * 98, -32],
          [d * 82, -6],
        ],
      });
      shapes.push({
        part: "horn",
        side: d,
        points: [
          [d * 20, -18],
          [d * 30, -40],
          [d * 8, -20],
        ],
      });
    } else if (themeId === "glacier") {
      shapes.push({
        part: "crystal",
        side: d,
        points: [
          [d * 60, -6],
          [d * 70, -34],
          [d * 78, -6],
        ],
      });
      shapes.push({
        part: "crystal",
        side: d,
        points: [
          [d * 86, -6],
          [d * 104, -24],
          [d * 98, 4],
        ],
      });
      shapes.push({
        part: "crystal",
        side: d,
        points: [
          [d * 64, 5],
          [d * 70, 28],
          [d * 76, 5],
        ],
      });
    } else if (themeId === "lava-cavern") {
      shapes.push({
        part: "furnace-pod",
        side: d,
        points: [
          [d * 84, -18],
          [d * 108, -14],
          [d * 108, 12],
          [d * 84, 16],
        ],
      });
      shapes.push({
        part: "furnace-pod",
        side: d,
        points: [
          [d * 24, -18],
          [d * 40, -38],
          [d * 40, -10],
        ],
      });
    } else if (themeId === "toxic-swamp") {
      shapes.push({
        part: "tank",
        side: d,
        points: [
          [d * 72, -20],
          [d * 90, -20],
          [d * 96, 18],
          [d * 66, 18],
        ],
      });
      shapes.push({
        part: "tank",
        side: d,
        points: [
          [d * 28, -14],
          [d * 34, -34],
          [d * 42, -34],
          [d * 40, -8],
        ],
      });
    } else if (themeId === "neon-dusk") {
      shapes.push({
        part: "antenna",
        side: d,
        points: [
          [d * 92, -40],
          [d * 96, -40],
          [d * 96, -6],
          [d * 92, -6],
        ],
      });
      shapes.push({
        part: "antenna",
        side: d,
        points: [
          [d * 60, 5],
          [d * 88, 5],
          [d * 80, 16],
          [d * 66, 16],
        ],
      });
    }
  }
  return shapes;
}

function paintedGlow(cx, cy, radius, fill, alpha, sceneRole, partBase, extra = {}) {
  const discs = [
    [radius, 0.35],
    [radius * (2 / 3), 0.55],
    [radius / 3, 0.75],
  ];
  return discs.map(([r, factor], i) => ({
    kind: "fill",
    sceneRole,
    part: `${partBase}-${i}`,
    path: dotPath(cx, cy, r),
    fill,
    alpha: alpha * factor,
    ...extra,
  }));
}

/** The Warden's commands for a frame. Every command carries the named
 * motion loop it belongs to; nothing here reads the terrain or invents a
 * strike value. */
export function buildWarden({
  theme,
  time = 0,
  reduceMotion = false,
  event = null,
  elapsed = 0,
  level = null,
} = {}) {
  const ev = normaliseWardenEvent(event);
  const pose = wardenPose({ time, reduceMotion, event: ev, elapsed });
  const ambientTime = pose.ambientTime;
  const themeId = theme && theme.id ? theme.id : "";
  const beam = colorOf("theme.wardenBeam", theme);
  const shadow = colorOf("theme.shadow", theme);
  const near = colorOf("fill.near", theme);
  const white = resolve("ui.whiteMark");
  const sunColor = colorOf("theme.sun", theme);
  const omegaSway = TAU / MOTION_TIMINGS.wardenSway;
  const omegaDrip = TAU / MOTION_TIMINGS.wardenDrip;
  const poseMotion =
    pose.phase === "turn"
      ? { loop: "wardenTurn", duration: MOTION_TIMINGS.wardenTurn }
      : pose.phase === "beam"
        ? { loop: "wardenBeam", duration: ev ? ev.duration : MOTION_TIMINGS.wardenBeam }
        : { loop: "wardenIdleDrift", duration: MOTION_TIMINGS.wardenIdleDrift };
  const poseBase = { live: true, motion: poseMotion, wardenPhase: pose.phase };
  const commands = [];

  // ── the strike (drawn before the body, as the mockup does) ────────────
  if (pose.phase === "turn" && ev) {
    const turnMotion = { loop: "wardenTurn", duration: MOTION_TIMINGS.wardenTurn };
    commands.push({
      kind: "stroke",
      sceneRole: "warden-sight-line",
      part: "sight",
      path: linePath([
        [pose.tip.x, pose.tip.y],
        [ev.target.x, ev.target.y],
      ]),
      stroke: beam,
      width: 1.5,
      dash: [4, 10],
      alpha: 0.7,
      live: true,
      motion: turnMotion,
      wardenPhase: "turn",
      target: ev.target,
    });
    for (let i = 0; i < 8; i += 1) {
      const a = i * 0.8 + pose.elapsed * 3;
      const r = 45 * (1 - ((pose.elapsed * 2 + i / 8) % 1));
      commands.push({
        kind: "fill",
        sceneRole: "warden-charge",
        part: `charge-${i}`,
        path: dotPath(pose.tip.x + Math.cos(a) * r, pose.tip.y + Math.sin(a) * r, 2.5),
        fill: beam,
        live: true,
        motion: turnMotion,
        wardenPhase: "turn",
      });
    }
    commands.push(
      ...paintedGlow(
        pose.tip.x,
        pose.tip.y,
        20 + pose.elapsed * 40,
        beam,
        1,
        "warden-charge-glow",
        "charge-glow",
        { live: true, motion: turnMotion, wardenPhase: "turn" },
      ),
    );
  } else if (pose.phase === "beam" && ev) {
    const beamMotion = { loop: "wardenBeam", duration: ev.duration };
    const f = 1 - pose.beamProgress;
    if (f > 0) {
      const hit = ev.hitPoint;
      const path = quadPath(
        [pose.tip.x, pose.tip.y],
        [(pose.tip.x + hit.x) / 2, (pose.tip.y + hit.y) / 2],
        [hit.x, hit.y],
      );
      commands.push({
        kind: "stroke",
        sceneRole: "warden-beam",
        part: "outer",
        path,
        stroke: beam,
        width: 26 * f + 4,
        alpha: f,
        live: true,
        motion: beamMotion,
        wardenPhase: "beam",
        hitPoint: ev.hitPoint,
      });
      commands.push({
        kind: "stroke",
        sceneRole: "warden-beam",
        part: "core",
        path,
        stroke: white,
        width: 9 * f,
        alpha: f,
        live: true,
        motion: beamMotion,
        wardenPhase: "beam",
        hitPoint: ev.hitPoint,
      });
      commands.push(
        ...paintedGlow(
          hit.x,
          hit.y,
          150,
          beam,
          f,
          "warden-impact-glow",
          "impact",
          { live: true, motion: beamMotion, wardenPhase: "beam" },
        ),
      );
    }
  }

  // ── the painted body glow behind everything ───────────────────────────
  commands.push(
    ...paintedGlow(pose.x, pose.y, 120, beam, 0.28, "warden-glow", "body", poseBase),
  );

  // ── hanging dressing: anchors ride the body, the dressing hangs with
  // gravity straight down (never rotates with the body) ──────────────────
  for (const d of [-1, 1]) {
    const hx = pose.x + d * WARDEN_HANGING_DISTANCE * Math.cos(pose.angle);
    const hy = pose.y + d * WARDEN_HANGING_DISTANCE * Math.sin(pose.angle);
    const sw = Math.sin(omegaSway * ambientTime + d) * 7;
    if (themeId === "sunset-dock") {
      commands.push({
        kind: "stroke",
        sceneRole: "warden-dressing",
        dressing: "sunset-dock",
        part: "lamp",
        side: d,
        path: quadPath([hx, hy], [hx + sw, hy + 14], [hx + sw, hy + 24]),
        stroke: near,
        width: 2,
        live: true,
        motion: { loop: "wardenSway", duration: MOTION_TIMINGS.wardenSway },
      });
      commands.push({
        kind: "fill",
        sceneRole: "warden-dressing",
        dressing: "sunset-dock",
        part: "lamp",
        side: d,
        path: dotPath(hx + sw, hy + 27, 5),
        fill: sunColor,
        live: true,
        motion: { loop: "wardenSway", duration: MOTION_TIMINGS.wardenSway },
      });
    } else if (themeId === "moonlit-jungle") {
      commands.push({
        kind: "stroke",
        sceneRole: "warden-dressing",
        dressing: "moonlit-jungle",
        part: "vine",
        side: d,
        path: quadPath([hx, hy], [hx + sw, hy + 28], [hx + sw * 2, hy + 55]),
        stroke: near,
        width: 3,
        live: true,
        motion: { loop: "wardenSway", duration: MOTION_TIMINGS.wardenSway },
      });
    } else if (themeId === "lava-cavern") {
      for (let i = 1; i < 6; i += 1) {
        commands.push({
          kind: "fill",
          sceneRole: "warden-dressing",
          dressing: "lava-cavern",
          part: "chain",
          side: d,
          link: i,
          path: dotPath(hx + (sw * i) / 5, hy + i * 9, 3.5),
          fill: near,
          live: true,
          motion: { loop: "wardenSway", duration: MOTION_TIMINGS.wardenSway },
        });
      }
    } else if (themeId === "toxic-swamp") {
      commands.push({
        kind: "stroke",
        sceneRole: "warden-dressing",
        dressing: "toxic-swamp",
        part: "drip",
        side: d,
        path: quadPath([hx, hy], [hx, hy + 18], [hx + sw, hy + 30]),
        stroke: near,
        width: 3,
        live: true,
        motion: { loop: "wardenSway", duration: MOTION_TIMINGS.wardenSway },
      });
      const v = ((ambientTime / MOTION_TIMINGS.wardenDrip + d * 0.3 + 1) % 1 + 1) % 1;
      commands.push({
        kind: "fill",
        sceneRole: "warden-dressing",
        dressing: "toxic-swamp",
        part: "drip",
        side: d,
        path: dotPath(hx + sw, hy + 30 + v * 50, 3 * (1 - v)),
        fill: beam,
        live: true,
        motion: { loop: "wardenDrip", duration: MOTION_TIMINGS.wardenDrip },
      });
    }
  }

  // ── the chassis: one shadow copy in the theme shadow, then the body in
  // the near-black, both at 1.25 ──────────────────────────────────────────
  const polygons = chassisPolygons(themeId);
  for (const shape of polygons) {
    const pts = placePoints(
      shape.points,
      pose,
      WARDEN_SCALE,
      WARDEN_SHADOW_OFFSET[0],
      WARDEN_SHADOW_OFFSET[1],
    );
    commands.push({
      kind: "fill",
      sceneRole: "warden-shadow",
      part: shape.part,
      side: shape.side ?? null,
      path: polyPath(pts),
      fill: shadow,
      wardenScale: WARDEN_SCALE,
      ...poseBase,
    });
  }
  for (const shape of polygons) {
    const pts = placePoints(shape.points, pose, WARDEN_SCALE);
    const isChassis = shape.part === "hull" || shape.part === "spike" || shape.part === "wing";
    commands.push({
      kind: "fill",
      sceneRole: isChassis ? "warden-chassis" : "warden-dressing",
      ...(isChassis ? {} : { dressing: themeId }),
      part: shape.part,
      side: shape.side ?? null,
      path: polyPath(pts),
      fill: near,
      wardenScale: WARDEN_SCALE,
      ...poseBase,
    });
  }

  // ── the core diamond, its glow, and the wing accent lines (unscaled,
  // rotated with the body, as the mockup draws them) ────────────────────
  const corePoints = placePoints(
    [
      [-14, -4],
      [0, -12],
      [14, -4],
      [0, 6],
    ],
    pose,
  );
  commands.push({
    kind: "fill",
    sceneRole: "warden-core",
    path: polyPath(corePoints),
    fill: beam,
    ...poseBase,
  });
  const coreCentre = place(0, -3, pose);
  const coreAlpha =
    0.5 +
    0.3 * Math.sin(ambientTime * 3) +
    (pose.phase === "turn" ? 0.2 : 0);
  commands.push(
    ...paintedGlow(
      coreCentre[0],
      coreCentre[1],
      24,
      beam,
      coreAlpha,
      "warden-core-glow",
      "core",
      poseBase,
    ),
  );
  for (const d of [-1, 1]) {
    const pts = placePoints(
      [
        [d * 94, 0],
        [d * 54, 0],
      ],
      pose,
    );
    commands.push({
      kind: "stroke",
      sceneRole: "warden-accent",
      side: d,
      path: linePath(pts),
      stroke: beam,
      width: 2,
      ...poseBase,
    });
  }

  // ── neon: the spinning halo (rotates with the body; its arc spins on
  // the named halo timing) ──────────────────────────────────────────────
  if (themeId === "neon-dusk") {
    const start = ambientTime * 2;
    const steps = 24;
    const swing = 4.6;
    const halo = [];
    for (let i = 0; i <= steps; i += 1) {
      const a = start + (swing * i) / steps;
      halo.push(place(66 * Math.cos(a), -2 + 30 * Math.sin(a), pose));
    }
    commands.push({
      kind: "stroke",
      sceneRole: "warden-dressing",
      dressing: "neon-dusk",
      part: "halo",
      path: linePath(halo),
      stroke: beam,
      width: 2.5,
      ...poseBase,
      live: true,
      motion: { loop: "wardenHalo", duration: MOTION_TIMINGS.wardenHalo },
    });
  }

  // ── B112: the level shown next to the satellite in the sky (the
  // original displayed it there). The client draws the server's level and
  // computes nothing about it. ────────────────────────────────────────────
  if (Number.isInteger(level) && level >= 1 && level <= 6) {
    commands.push({
      kind: "text",
      sceneRole: "warden-level",
      part: "level",
      text: String(level),
      x: fmt(pose.x + 130),
      y: fmt(pose.y - 30),
      fill: white,
      font: "bold 20px sans-serif",
      textAlign: "left",
      textBaseline: "middle",
      level,
      live: true,
      motion: poseMotion,
      wardenPhase: pose.phase,
    });
  }

  return commands;
}

export const scene = Object.freeze({
  id: "warden",
  name: "Warden",
  kind: "warden",
  solid: false,
  scale: WARDEN_SCALE,
  parallax: 1,
  buildWarden,
  props: Object.freeze([]),
});

export default scene;
