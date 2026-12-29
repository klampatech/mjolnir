// client/render/canvas2d.js
//
// Owned by B24 — THE default renderer (Canvas 2D), and the fallback
// (PLAN.md §2, style-bible §8). B45 recomposed the battle frame from the
// title screen's one art direction; B46 made it alive (motion is a PURE
// function of an explicit `time` input, zero at time 0); B58 reskins the
// scene to the 2026-12-29 design (art/src/stage-art.js): a sunset over
// water, a sun disc on the horizon, a palm at the left, a ship at the
// right, fireflies, and a satellite hovering overhead. The old five flat
// sky bands are gone; the rim on the mobiles is the design's inverted
// drop shadow (a gold copy behind the black shape, offset 3 % toward the
// light, hard edge, no blur, mirrored with facing). Light is painted, not
// glowed: no radial gradients, no shadow blur, no breathing glow.
//
// The simulation is untouched (style-bible §8): the motion is decoration
// and never feeds back into the rules. init() re-renders the last state
// with an advancing `time` when the platform provides a frame clock (a
// real browser, ?anim=1); node tests get no frame clock and render the
// still frame. Reduce motion (B54's data-reduce-motion attribute or the
// prefers-reduced-motion media query) stops every loop: the frame is the
// time-0 still frame however the clock advances.
//
// Pure draw-command model: buildFrame(state) turns plain data (camera,
// entities, palette, time, stage, trajectory) into a deterministic
// command stream; init(canvas) executes it on a 2D context (injectable for
// tests). No DOM type is an input, so a `?renderer=three` path cannot
// change the 2D output (B24 criterion 10). The renderer never writes back
// into the simulation (style-bible §8).
//
// Draw order (style-bible §4): sky (0.00×) → haze 0–1 → far (0.15×:
// water, glints, far ridge, cliff, satellite) → haze 1–2 → mid (0.40×:
// palm, fireflies) → haze 2–3 → PLAYFIELD (1.00×: terrain, mobiles,
// projectiles, trajectory — the only layer with crisp edges) → haze 3–4 →
// near foreground (1.60×: ship, shore; faded to 25 % while a projectile
// is in flight, so layer 4 can never hide a mobile in flight).
//
// The fight happens on layer 3: terrain, mobiles and projectiles are
// drawn ONLY by the playfield pass; layers 0/1/2/4 draw no gameplay
// entity (B24 criterion 2). Parallax is decoration, never information —
// no parallax geometry is derived from the simulation (B24 criterion 3).

import { resolve, TOKENS } from "../../art/src/palette.js";
import { BY_TYPE_ID } from "../../art/src/mobiles/index.js";
import {
  SCENE_LOOPS,
  SKY_STOP_OFFSETS,
  SUN_RADIUS,
  WATER_FILL,
  GLINTS,
  PALM,
  SHIP,
  FAR_CLIFF,
  FAR_RIDGE,
  SHORE,
  SATELLITE,
  SATELLITE_BEAM,
  FIREFLIES,
  stageFor,
} from "../../art/src/stage-art.js";
import {
  buildLayerStack,
  nearLayerAlpha,
  HAZE_BANDS,
  PLAYFIELD_INDEX,
  NEAR_INDEX,
} from "./parallax.js";
import { createLighting, isWeatherActive } from "./lighting.js";
import { terrainRender } from "./terrain.js";
import { invertedShadowOffset } from "../../art/src/ui/invertedShadow.js";
import { SHADOW_OFFSET_FRACTION } from "../../art/src/ui/design.js";
import {
  prefersReducedMotion,
  REDUCED_MOTION_ATTRIBUTE,
} from "../../art/src/ui/motion.js";

/** The 1–2 px near-black keyline around every splash (style-bible §3). */
const KEYLINE = resolve("scene.keyline");
const FULL_FRAME = "M0 0 H1280 V720 H0 Z";
/** Haze washes breathe ±6 % opacity (the atmosphere drifts). */
const HAZE_DRIFT = 0.06;
/** Radians per second for the haze oscillation (a ~6-12 s breath). */
const HAZE_RATE = 0.5;
/** The parallax crawls: px/s added to each decorative layer's x offset —
 * sky still, far slow, mid faster, playfield still (the fight never
 * drifts), near fastest. Different rates = the layers crawl apart. */
const CRAWL = Object.freeze([0, 0.5, 1.0, 0, 2.0]);
/** The mobile idle bob's amplitude (px), on the design's 2.8 s loop. */
const MOBILE_BOB = 2;
/** The ship bob / satellite hover / palm sway amplitudes. */
const SHIP_BOB = 2.5;
const SATELLITE_HOVER = 2.5;
const PALM_SWAY_DEG = 1.1;
const GLINT_DRIFT = 14;
const FIREFLY_DRIFT_X = 9;
const FIREFLY_DRIFT_Y = 17;
const TRAJECTORY_DASH = Object.freeze([4, 14]);
const TRAJECTORY_DASH_SPAN = 18;
/** B69: the mobiles are drawn large enough to read as silhouettes — 2.5×
 * the 64×48 source viewBox (their silhouette bodies are 30–43 source units
 * tall, so every mobile's drawn body is ≥ 75 px; the floor is 64 px). The
 * bottom of the viewBox sits on the terrain surface line, using the same
 * 12 px standing offset as shared/terrain.js (mirrored here so the renderer
 * imports no game state). */
export const MOBILE_RENDER_SCALE = 2.5;
export const MIN_MOBILE_HEIGHT_PX = 64;
const MOBILE_GROUND_OFFSET = 12;
const MOBILE_VIEWBOX_HEIGHT = 48;
const MOBILE_ANCHOR_Y =
  MOBILE_VIEWBOX_HEIGHT - (MOBILE_GROUND_OFFSET + 8) / MOBILE_RENDER_SCALE;

function lerpHex(a, b, t) {
  const ai = parseInt(a.slice(1), 16);
  const bi = parseInt(b.slice(1), 16);
  const ch = (shift) => {
    const av = (ai >> shift) & 0xff;
    const bv = (bi >> shift) & 0xff;
    return Math.round(av + (bv - av) * t);
  };
  const r = ch(16);
  const g = ch(8);
  const bl = ch(0);
  return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, "0")}`;
}

/** Darken a solved colour by `amount` (0..1) — the match-progress drift. */
function darkenHex(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const t = Math.max(0, Math.min(1, amount));
  const scale = 1 - t;
  const ch = (shift) => Math.round(((n >> shift) & 0xff) * scale);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

/** The dawn ramp's six tokens (the original scene's sky progression). */
const DAWN_TOKENS = Object.freeze([
  "sky.zenith",
  "sky.upper",
  "sky.mid",
  "sky.lower",
  "sky.horizon",
  "sky.sunCore",
]);
const DAWN = Object.freeze(DAWN_TOKENS.map((token) => resolve(token)));
/** The night end of the match-progress ramp: a computed dark version of
 * each dawn stop (every channel strictly lower), so the ramp is monotonic
 * with no colour literal in this module. */
const NIGHT = Object.freeze(
  DAWN.map((hex) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = (shift) => {
      const v = (n >> shift) & 0xff;
      return Math.max(0, Math.min(v - 1, Math.floor(v * 0.2)));
    };
    return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
  }),
);

/**
 * The sky ramp colour: a PURE function of the match-progress value
 * (style-bible §4: "Layers 0–2 drift in colour over a match (dawn →
 * dusk → night)"). Deterministic — the same progress always yields the
 * same colour, so the drift is reproducible and cannot leak into the sim
 * (B24 criterion 9). Every channel moves monotonically dawn → night.
 */
export function skyRampFor(progress) {
  const t = Math.max(0, Math.min(1, progress));
  return DAWN.map((dawn, i) => lerpHex(dawn, NIGHT[i], t));
}

/** A projectile's own light: a small bright dot (style-bible §5 — every
 * projectile carries its own light, so a shot is the brightest thing on
 * screen). */
function dotPath(x, y, r) {
  return `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
}

function rectPath(y0, y1) {
  return `M0 ${y0} H1280 V${y1} H0 Z`;
}

function twoPi(time, seconds) {
  return (time / seconds) * Math.PI * 2;
}

/** A deterministic trajectory curve from the SERVER's shot payload: the
 * launch and landing points are the server's, the launch angle is the
 * server's, and no local aim or client simulation contributes. */
function trajectoryPath(trajectory) {
  const { launch, landing } = trajectory;
  const theta = ((Number(trajectory.angle) || 0) * Math.PI) / 180;
  const dirX = Math.cos(theta);
  const dirY = -Math.sin(theta);
  const dx = landing.x - launch.x;
  const dy = landing.y - launch.y;
  const distance = Math.hypot(dx, dy);
  const reach = distance * 0.55;
  const cx = launch.x + dirX * reach;
  const cy = launch.y + dirY * reach;
  return `M${launch.x} ${launch.y} Q${cx} ${cy} ${landing.x} ${landing.y}`;
}

/**
 * Build the deterministic draw-command stream for `state` (plain data:
 * camera, terrain heightmap, mobiles, projectiles, trajectory, match
 * progress, weather, stage, time, reduceMotion). Gameplay entities
 * (terrain, mobiles, projectiles, trajectory) are tagged `gameplay: true`
 * and drawn ONLY on the playfield pass (layer 3).
 */
export function buildFrame(state) {
  const {
    camera,
    progress = 0,
    weather = 0,
    time = 0,
    reduceMotion = false,
    terrain,
    mobiles = [],
    projectiles = [],
    trajectory = null,
  } = state;
  const motionActive = !reduceMotion;
  const motionTime = motionActive ? time : 0;
  const stage = stageFor(state.stage ?? state.mapId);
  const lighting = createLighting({ sun: state.sun, weather });
  const stack = buildLayerStack({ camera, palette: TOKENS });
  const inFlight = projectiles.length > 0;
  const nearAlpha = nearLayerAlpha({ projectileInFlight: inFlight });
  const t = terrainRender(terrain.heights, lighting);
  const keyColor = lighting.key.color;
  const horizonY = stage.horizonY;

  // The design's sunset sky: one vertical gradient, the design's three
  // tokens at the design's three offsets (no flat bands). Match progress
  // drifts the three stops toward night without changing the stage's
  // identity at progress 0.
  const skyStops = stage.sky.map((token, index) => ({
    offset: SKY_STOP_OFFSETS[index],
    token,
    color: darkenHex(resolve(token), progress * 0.45),
  }));

  const sunPath = dotPath(stage.sunX, horizonY, SUN_RADIUS);
  const waterPath = `M0 ${horizonY} H1280 V720 H0 Z`;

  // Motion values (all zero at time 0 / reduce motion).
  const palmAngle = ((PALM_SWAY_DEG * Math.PI) / 180) * Math.sin(twoPi(motionTime, SCENE_LOOPS.palmSway));
  const shipDy = SHIP_BOB * Math.sin(twoPi(motionTime, SCENE_LOOPS.shipBob));
  const glintDx = GLINT_DRIFT * Math.sin(twoPi(motionTime, SCENE_LOOPS.waterGlint));
  const satelliteDy = SATELLITE_HOVER * Math.sin(twoPi(motionTime, SCENE_LOOPS.satelliteHover));
  const beamAlpha =
    0.6 + 0.3 * (0.5 - 0.5 * Math.cos(twoPi(motionTime, SCENE_LOOPS.satelliteBeam)));
  const mobileBob = MOBILE_BOB * Math.sin(twoPi(motionTime, SCENE_LOOPS.mobileIdleBob));
  const trajectoryDashOffset =
    (-TRAJECTORY_DASH_SPAN * ((motionTime % SCENE_LOOPS.trajectoryFlow) / SCENE_LOOPS.trajectoryFlow)) || 0;
  const mobileRimColor = isWeatherActive(weather)
    ? keyColor
    : resolve("design.rim");

  const passes = stack.layers.map((layer) => {
    const commands = [];
    const alpha = layer.index === NEAR_INDEX ? nearAlpha : 1;
    if (layer.index === 0) {
      commands.push({
        kind: "gradient",
        gameplay: false,
        layer: 0,
        sceneRole: "sky-gradient",
        path: FULL_FRAME,
        from: skyStops[0].color,
        to: skyStops[skyStops.length - 1].color,
        stops: skyStops,
        y0: 0,
        y1: 720,
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 0,
        sceneRole: "sun",
        path: sunPath,
        fill: resolve("design.sun"),
        cx: stage.sunX,
        cy: horizonY,
        r: SUN_RADIUS,
      });
    } else if (layer.index === PLAYFIELD_INDEX) {
      // The playfield: terrain, mobiles, projectiles, trajectory — the
      // only layer that draws gameplay entities (the fight is layer 3).
      // B69: the ground is a landscape — two distant ridges behind the
      // playfield body (far then mid), the near-black body following the
      // exact heightmap, and two strata bands inside it. Every layer is
      // derived from the same heights, so a carved crater shows in all of
      // them.
      commands.push({
        kind: "fill",
        gameplay: true,
        layer: 3,
        sceneRole: t.depth.far.role,
        depthLayer: "far",
        path: t.depth.far.path,
        fill: resolve(t.depth.far.token),
      });
      commands.push({
        kind: "fill",
        gameplay: true,
        layer: 3,
        sceneRole: t.depth.mid.role,
        depthLayer: "mid",
        path: t.depth.mid.path,
        fill: resolve(t.depth.mid.token),
      });
      commands.push({
        kind: "fill",
        gameplay: true,
        layer: 3,
        sceneRole: "terrain",
        path: t.body,
        fill: resolve("fill.near"),
      });
      for (const band of t.strata) {
        commands.push({
          kind: "fill",
          gameplay: true,
          layer: 3,
          sceneRole: "terrain-strata",
          strata: band.name,
          path: band.path,
          fill: resolve(band.token),
          alpha: band.alpha,
        });
      }
      commands.push({
        kind: "stroke",
        gameplay: true,
        layer: 3,
        sceneRole: "terrain-rim",
        path: t.rim.path,
        stroke: t.rim.color,
        width: t.rim.width,
        side: t.rim.side,
      });
      commands.push({
        kind: "stroke",
        gameplay: true,
        layer: 3,
        sceneRole: "terrain-bounce",
        path: t.bounce.path,
        stroke: resolve("fill.haze"),
        width: t.bounce.width,
        alpha: t.bounce.alpha,
      });
      for (const m of mobiles) {
        const art = BY_TYPE_ID[m.typeId];
        const [vx, vy, vw, vh] = art.viewBox;
        const facing = m.facing ?? "right";
        const { offset, mirrored } = invertedShadowOffset({
          width: vw,
          height: vh,
          facing,
          fraction: SHADOW_OFFSET_FRACTION,
        });
        const my = (m.y ?? 0) + mobileBob;
        const at = [m.x, my];
        const shadowAt = [
          m.x + offset[0] * MOBILE_RENDER_SCALE,
          my + offset[1] * MOBILE_RENDER_SCALE,
        ];
        const motion = {
          loop: "mobileIdleBob",
          duration: SCENE_LOOPS.mobileIdleBob,
          offsetY: mobileBob,
        };
        const mobileTransform = {
          scale: MOBILE_RENDER_SCALE,
          anchorY: MOBILE_ANCHOR_Y,
        };
        // The inverted drop shadow: a gold copy of the silhouette sits
        // BEHIND the black shape, offset 3 % toward the light, hard edge,
        // no blur, mirrored when the character faces the other way.
        for (const shape of art.shapes) {
          if (shape.role !== "silhouette") continue;
          commands.push({
            kind: "fill",
            gameplay: true,
            layer: 3,
            sceneRole: "mobile-rim-shadow",
            mobileId: m.id,
            path: shape.path,
            fill: mobileRimColor,
            at: shadowAt,
            mirror: mirrored,
            mirrorWidth: vw,
            viewBox: [vx, vy, vw, vh],
            offset,
            offsetFraction: SHADOW_OFFSET_FRACTION,
            hardEdge: true,
            blur: 0,
            facing,
            motion,
            ...mobileTransform,
          });
        }
        // The black silhouette.
        for (const shape of art.shapes) {
          if (shape.role !== "silhouette") continue;
          commands.push({
            kind: "fill",
            gameplay: true,
            layer: 3,
            sceneRole: "mobile-body",
            mobileId: m.id,
            path: shape.path,
            fill: resolve(shape.fill),
            at,
            mirror: mirrored,
            mirrorWidth: vw,
            motion,
            ...mobileTransform,
          });
        }
        // The seat-colour signature splash with its near-black keyline.
        for (const shape of art.shapes) {
          if (shape.role === "accent") {
            commands.push({
              kind: "fill",
              gameplay: true,
              layer: 3,
              sceneRole: "mobile-accent",
              mobileId: m.id,
              path: shape.path,
              fill: m.seatColor,
              at,
              mirror: mirrored,
              mirrorWidth: vw,
              motion,
              ...mobileTransform,
            });
            commands.push({
              kind: "stroke",
              gameplay: true,
              layer: 3,
              sceneRole: "mobile-accent-keyline",
              mobileId: m.id,
              path: shape.path,
              stroke: KEYLINE,
              width: 1,
              at,
              mirror: mirrored,
              mirrorWidth: vw,
              motion,
              ...mobileTransform,
            });
          }
        }
      }
      for (const p of projectiles) {
        // Every projectile carries its own light — the brightest thing.
        commands.push({
          kind: "fill",
          gameplay: true,
          layer: 3,
          sceneRole: "projectile",
          path: dotPath(p.x, p.y, 6),
          fill: resolve("accent.neutral"),
        });
      }
      if (trajectory && trajectory.launch && trajectory.landing) {
        // The shot's arc, drawn from the server's payload with dashes
        // flowing along it on the design's 1.6 s loop.
        commands.push({
          kind: "stroke",
          gameplay: true,
          layer: 3,
          sceneRole: "trajectory",
          path: trajectoryPath(trajectory),
          stroke: resolve("ui.whiteMark"),
          width: 4,
          dash: TRAJECTORY_DASH,
          dashOffset: trajectoryDashOffset,
          motion: { loop: "trajectoryFlow", duration: SCENE_LOOPS.trajectoryFlow },
          launch: trajectory.launch,
          landing: trajectory.landing,
          angle: trajectory.angle,
        });
      }
    } else if (layer.index === 1) {
      // Far layer: the sea, its glints, the far ridge and cliff, and the
      // hovering satellite with its signal beam.
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 1,
        sceneRole: "water",
        path: waterPath,
        fill: resolve(WATER_FILL),
      });
      GLINTS.forEach((glint, index) => {
        commands.push({
          kind: "stroke",
          gameplay: false,
          layer: 1,
          sceneRole: "water-glint",
          glint: glint.name,
          path: glint.path,
          stroke: resolve("design.ember"),
          width: 8,
          alpha: 0.75 + 0.25 * Math.sin(twoPi(motionTime, SCENE_LOOPS.waterGlint) + index * 0.5),
          translate: [glintDx, 0],
          motion: { loop: "waterGlint", duration: SCENE_LOOPS.waterGlint },
        });
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 1,
        sceneRole: "far-ridge",
        path: FAR_RIDGE.path,
        fill: resolve(FAR_RIDGE.fill),
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 1,
        sceneRole: "far-cliff",
        path: FAR_CLIFF.path,
        fill: resolve(FAR_CLIFF.fill),
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 1,
        sceneRole: "satellite-beam",
        path: SATELLITE_BEAM.path,
        fill: resolve(SATELLITE_BEAM.fill),
        alpha: beamAlpha,
        translate: [0, satelliteDy],
        motion: { loop: "satelliteBeam", duration: SCENE_LOOPS.satelliteBeam },
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 1,
        sceneRole: "satellite",
        path: SATELLITE.path,
        fill: resolve(SATELLITE.fill),
        translate: [SATELLITE.offset[0], SATELLITE.offset[1] + satelliteDy],
        motion: { loop: "satelliteHover", duration: SCENE_LOOPS.satelliteHover },
      });
    } else if (layer.index === 2) {
      // Mid layer: the palm (sway) and the fireflies (drift).
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 2,
        sceneRole: "palm",
        path: PALM.path,
        fill: resolve(PALM.fill),
        translate: [stage.palmShiftX, 0],
        rotate: { angle: palmAngle, origin: PALM.pivot },
        motion: { loop: "palmSway", duration: SCENE_LOOPS.palmSway },
      });
      const count = Math.min(stage.fireflies, FIREFLIES.length);
      for (let i = 0; i < count; i += 1) {
        const [fx, fy] = FIREFLIES[i];
        const phase = (motionTime / SCENE_LOOPS.fireflies + i * 0.17) % 1;
        const lift = Math.max(0, Math.sin(phase * Math.PI));
        const dx = FIREFLY_DRIFT_X * Math.sin(phase * Math.PI * 2);
        const dy = -FIREFLY_DRIFT_Y * lift;
        const flyAlpha = 0.35 + 0.35 * lift;
        commands.push({
          kind: "fill",
          gameplay: false,
          layer: 2,
          sceneRole: "firefly",
          flyIndex: i,
          path: dotPath(fx, fy, 2),
          fill: resolve("design.rim"),
          alpha: flyAlpha,
          translate: [dx, dy],
          motion: { loop: "fireflies", duration: SCENE_LOOPS.fireflies },
        });
      }
    } else {
      // Near foreground (layer 4): the ship (bobs) and the shore ridge.
      // Every command carries the near fade alpha so layer 4 can never
      // hide a mobile in flight.
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: layer.index,
        sceneRole: "ship",
        path: SHIP.path,
        fill: resolve(SHIP.fill),
        translate: [stage.shipShiftX, -100 + shipDy],
        alpha,
        motion: { loop: "shipBob", duration: SCENE_LOOPS.shipBob },
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: layer.index,
        sceneRole: "shore",
        path: SHORE.path,
        fill: resolve(SHORE.fill),
        alpha,
      });
    }
    return Object.freeze({
      index: layer.index,
      scroll: layer.scroll,
      role: layer.role,
      offset: [layer.offset[0] + CRAWL[layer.index] * motionTime, layer.offset[1]],
      alpha,
      commands: Object.freeze(commands),
    });
  });

  return Object.freeze({
    passes: Object.freeze(passes),
    haze: HAZE_BANDS.map((band) =>
      Object.freeze({
        ...band,
        opacity: band.opacity * (1 + HAZE_DRIFT * Math.sin(motionTime * HAZE_RATE)),
      }),
    ),
    stage: stage.id,
    stageIndex: stage.mapIndex,
    sky: Object.freeze({ stops: Object.freeze(skyStops) }),
    sceneLoops: SCENE_LOOPS,
    time: motionTime,
    reduceMotion: Boolean(reduceMotion),
  });
}

/** The world is 1280×720 (FULL_FRAME); the terrain rim's `side` names the
 * lit half. */
const HALF_W = 640;
const WORLD_H = 720;

function drawCommand(ctx, cmd) {
  const path = typeof Path2D === "function" ? new Path2D(cmd.path) : cmd.path;
  // Every command runs in its own saved context so a one-off alpha, a
  // translation, a mirror or a clip can never leak into the next command.
  ctx.save();
  if (cmd.alpha !== undefined) ctx.globalAlpha = cmd.alpha;
  if (Array.isArray(cmd.at) && cmd.at.length === 2) {
    ctx.translate(cmd.at[0], cmd.at[1]);
  }
  // B69: the mobile transform scales the 64×48 source viewBox and anchors
  // its bottom on the terrain surface. Apply it BEFORE the mirror so the
  // mirror stays in source-viewBox units and the scaled box is [0, 128].
  if (
    typeof cmd.scale === "number" &&
    cmd.scale !== 1 &&
    typeof ctx.scale === "function"
  ) {
    ctx.scale(cmd.scale, cmd.scale);
    if (typeof cmd.anchorY === "number" && typeof ctx.translate === "function") {
      ctx.translate(0, -cmd.anchorY);
    }
  }
  if (cmd.mirror && typeof cmd.mirrorWidth === "number" && typeof ctx.scale === "function") {
    ctx.translate(cmd.mirrorWidth, 0);
    ctx.scale(-1, 1);
  }
  if (Array.isArray(cmd.translate) && cmd.translate.length === 2) {
    ctx.translate(cmd.translate[0], cmd.translate[1]);
  }
  if (
    cmd.rotate &&
    typeof cmd.rotate.angle === "number" &&
    Array.isArray(cmd.rotate.origin) &&
    typeof ctx.rotate === "function"
  ) {
    const [ox, oy] = cmd.rotate.origin;
    ctx.translate(ox, oy);
    ctx.rotate(cmd.rotate.angle);
    ctx.translate(-ox, -oy);
  }
  // The terrain rim is stroked on the lit side only (style-bible §5):
  // clip the stroke to the half the key light names in `side`.
  if (cmd.kind === "stroke" && (cmd.side === "left" || cmd.side === "right")) {
    ctx.beginPath();
    if (cmd.side === "left") ctx.rect(0, 0, HALF_W, WORLD_H);
    else ctx.rect(HALF_W, 0, HALF_W, WORLD_H);
    ctx.clip();
  }
  if (cmd.kind === "gradient") {
    // The design's sunset gradient (three stops): contexts without
    // createLinearGradient (the plain command-stream test double) fall
    // back to the first stop.
    if (
      typeof ctx.createLinearGradient === "function" &&
      typeof cmd.y0 === "number" &&
      typeof cmd.y1 === "number"
    ) {
      const grad = ctx.createLinearGradient(0, cmd.y0, 0, cmd.y1);
      if (Array.isArray(cmd.stops)) {
        for (const stop of cmd.stops) grad.addColorStop(stop.offset, stop.color);
      } else {
        grad.addColorStop(0, cmd.from);
        grad.addColorStop(1, cmd.to);
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = Array.isArray(cmd.stops) ? cmd.stops[0].color : cmd.from;
    }
    ctx.fill(path);
  } else if (cmd.kind === "fill") {
    ctx.fillStyle = cmd.fill;
    ctx.fill(path);
  } else {
    ctx.strokeStyle = cmd.stroke;
    ctx.lineWidth = cmd.width;
    if (Array.isArray(cmd.dash)) {
      if (typeof ctx.setLineDash === "function") ctx.setLineDash(cmd.dash);
      ctx.lineDashOffset = cmd.dashOffset ?? 0;
    }
    ctx.stroke(path);
  }
  ctx.restore();
}

function drawHaze(ctx, band) {
  ctx.save();
  ctx.globalAlpha = band.opacity;
  ctx.fillStyle = resolve("fill.haze");
  ctx.fill(typeof Path2D === "function" ? new Path2D(FULL_FRAME) : FULL_FRAME);
  ctx.restore();
}

/** B54's Reduce motion mechanism: the document attribute or the browser
 * preference. */
function readReduceMotion() {
  try {
    if (typeof document !== "undefined" && document?.documentElement) {
      const el = document.documentElement;
      if (
        typeof el.getAttribute === "function" &&
        el.getAttribute(REDUCED_MOTION_ATTRIBUTE) === "true"
      ) {
        return true;
      }
    }
  } catch {
    // A document without attributes has no Reduce motion setting.
  }
  return prefersReducedMotion();
}

/**
 * The Canvas 2D renderer instance. `init(canvas)` (or an injected
 * `context`) returns `{ render(state) }`, which executes buildFrame's
 * command stream: each parallax pass translates by its camera offset,
 * layer 4 runs at the fade alpha, and the four haze bands wash between
 * the layer pairs. Render never mutates `state` (B24 criterion 12).
 */
export function init(canvas, { context, animate } = {}) {
  const ctx =
    context ??
    (canvas && typeof canvas.getContext === "function"
      ? canvas.getContext("2d")
      : null);
  if (!ctx) throw new Error("canvas2d: no 2D context available");
  // B46 — the scene comes alive: the frame-loop is OPT-IN — the platform
  // provides a frame clock only when the page asks for motion (?anim=1).
  // The default page renders the still frame (time 0), so the deterministic
  // scenario runs (B33.6) stay byte-identical; B46/B58's probes load
  // ?anim=1. The loop's clock is the requestAnimationFrame timestamp — the
  // render path itself consults no clock or random source (B24), and the
  // simulation never sees the clock (style-bible §8). Reduce motion stops
  // every loop: the frame is the time-0 still frame.
  const search = typeof location !== "undefined" && location ? location.search : "";
  const canAnimate = animate ?? /(?:^|[?&])anim=1(?:&|$)/.test(search);
  let lastState = null;
  let t0 = 0;
  function render(state) {
    lastState = state;
    const reduceMotion =
      state.reduceMotion !== undefined ? Boolean(state.reduceMotion) : readReduceMotion();
    const frame = buildFrame({ ...state, reduceMotion });
    ctx.save();
    ctx.clearRect(0, 0, 1280, 720);
    const layers = frame.passes;
    for (let i = 0; i < layers.length; i += 1) {
      const pass = layers[i];
      ctx.save();
      ctx.translate(pass.offset[0], pass.offset[1]);
      ctx.globalAlpha = pass.alpha;
      for (const cmd of pass.commands) drawCommand(ctx, cmd);
      ctx.restore();
      // Haze sits between every pair of layers (stronger toward the
      // back); the last layer has no outgoing band.
      if (i < frame.haze.length) drawHaze(ctx, frame.haze[i]);
    }
    ctx.restore();
    return frame;
  }
  function tick(ts) {
    if (lastState) render({ ...lastState, time: (ts - t0) / 1000 });
    requestAnimationFrame(tick);
  }
  if (canAnimate) {
    requestAnimationFrame(function first(ts) {
      t0 = ts;
      tick(ts);
    });
  }
  return Object.freeze({ render });
}

export default init;
