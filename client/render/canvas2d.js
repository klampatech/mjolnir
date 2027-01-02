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
// water, glints, far ridge, cliff) → haze 1–2 → mid (0.40×:
// palm, fireflies) → haze 2–3 → PLAYFIELD (1.00×: terrain, mobiles,
// projectiles, trajectory, the Warden — the only layer with crisp edges)
// → haze 3–4 → near foreground (1.60×: ship, shore; faded to 25 % while a
// projectile is in flight, so layer 4 can never hide a mobile in flight).
// B144: the sun disc is the theme's own (`theme.sunDisc` — position and
// radius read from the mockup), painted on the sky layer with no glow.
//
// The fight happens on layer 3: terrain, mobiles and projectiles are
// drawn ONLY by the playfield pass; layers 0/1/2/4 draw no gameplay
// entity (B24 criterion 2). Parallax is decoration, never information —
// no parallax geometry is derived from the simulation (B24 criterion 3).

import { resolve, TOKENS } from "../../art/src/palette.js";
import { BY_TYPE_ID } from "../../art/src/mobiles/index.js";
import {
  SCENE_LOOPS,
  WATER_FILL,
  GLINTS,
  PALM,
  SHIP,
  FAR_CLIFF,
  HILLS,
  SHORE,
  FIREFLIES,
  stageFor,
} from "../../art/src/stage-art.js";
import {
  buildWarden,
  isWardenStrikeActive,
  normaliseWardenEvent,
} from "../../art/src/scenes/warden.js";
import {
  buildLayerStack,
  nearLayerAlpha,
  backlightHazeFor,
  GROUND_RIM,
  HAZE_BANDS,
  PLAYFIELD_INDEX,
  NEAR_INDEX,
  pointerAimFor,
  cameraTargetAim,
  stepCamera,
  cameraOffsetForCam,
} from "./parallax.js";
import {
  LAYER_WIDTH,
  LAYER_HEIGHT,
  LAYER_LEFT_OFFSET,
  getBakedLayer,
} from "./bake.js";
import { surfacePropCommands } from "./props.js";
import {
  createMockSceneRenderer,
  mockLevelIndexFor,
} from "./mock-scene.js";
import { sceneFor } from "../../art/src/scenes/index.js";
import { buildAirFor } from "../../art/src/scenes/air.js";
import { createLighting } from "./lighting.js";
import { terrainRender } from "./terrain.js";
import { groundTiltRadians, tiltedLaunch } from "../../shared/tilt.js";
import {
  RIG,
  bobUnits,
  thighAngle,
  shinAngle,
  rotorAngle,
  treadOffset,
  recoilUnits,
  kickUnits,
  kickDeg,
  flashState,
  aimToSvg,
  muzzlePoint,
} from "../../art/src/mobiles/rig.js";
import { DEFAULT_THEME, themeFor } from "../../art/src/themes/index.js";
import {
  prefersReducedMotion,
  REDUCED_MOTION_ATTRIBUTE,
} from "../../art/src/ui/motion.js";

const FULL_FRAME = "M0 0 H1280 V720 H0 Z";
/** Haze washes breathe ±6 % opacity (the atmosphere drifts). */
const HAZE_DRIFT = 0.06;
/** Radians per second for the haze oscillation (a ~6-12 s breath). */
const HAZE_RATE = 0.5;
/** The parallax crawls: px/s added to each decorative layer's x offset —
 * sky still, far slow, mid faster, playfield still (the fight never
 * drifts), near fastest. Different rates = the layers crawl apart. */
const CRAWL = Object.freeze([0, 0.5, 1.0, 0, 2.0]);
/** The ship bob / palm sway amplitudes. */
const SHIP_BOB = 2.5;
const PALM_SWAY_DEG = 1.1;
const GLINT_DRIFT = 14;
const FIREFLY_DRIFT_X = 9;
const FIREFLY_DRIFT_Y = 17;
const TRAJECTORY_DASH = Object.freeze([4, 14]);
const TRAJECTORY_DASH_SPAN = 18;
/** B89: the pack is drawn at its own scale — 1 pack unit = 1 px on the
 * 1280×720 frame — and its ground anchor (105, 128) sits on the terrain,
 * so every mobile stands on its feet (the tallest hull tops out at 120 px,
 * the floor is 44 px). */
export const MOBILE_RENDER_SCALE = 1;
export const MIN_MOBILE_HEIGHT_PX = 44;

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

/** B91: the shot's arc is the SERVER's flight path — the polyline through
 * every position the server stepped the projectile through, launch first,
 * landing last. No control point is invented, so the drawn arc matches the
 * server's path endpoints and curvature exactly. Returns null when the
 * payload carries no valid path. */
export function trajectoryPath(trajectory) {
  const path = trajectory && trajectory.path;
  if (
    !Array.isArray(path) ||
    path.length < 2 ||
    !path.every(
      (point) =>
        point &&
        typeof point === "object" &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y),
    )
  ) {
    return null;
  }
  return path
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`)
    .join(" ");
}

/** B90: resolve the level theme for this frame — the full generated theme
 * carried by the state, or one resolved by id/name, else the pack's first
 * theme (Sunset dock). The scene's sky, sun, hills and mobile drop shadow
 * all come from this one theme. */
function resolveTheme(state) {
  const requested = state.theme;
  if (requested && typeof requested === "object" && Array.isArray(requested.sky)) {
    return requested;
  }
  return themeFor(requested) ?? DEFAULT_THEME;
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
    camera = { x: 0, y: 0 },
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
  const theme = resolveTheme(state);
  // B104: the renderer resolves the level scene by its id (the theme id is
  // the scene id; a scene selector may be passed explicitly).
  const scene = sceneFor(state.sceneId ?? theme.id) ?? sceneFor(theme.id);
  // B118: a scene that carries the level's own builders draws its data; the
  // other scenes still use the shared stage-art until their beads land.
  const sceneWithArt = scene && typeof scene.buildFar === "function" ? scene : null;
  const lighting = createLighting({ sun: state.sun, weather });
  const stack = buildLayerStack({ camera, palette: TOKENS, theme });
  // B104: the front frame fades to 25 % while a shot is high or near the
  // sides, or the Warden is firing; otherwise it is fully opaque. B124: a
  // Warden strike event is firing from the turn's start through the beam's
  // end (the front-frame fade takes the Warden state as an input).
  const wardenInput =
    state.warden && typeof state.warden === "object" ? state.warden : null;
  const wardenEvent = normaliseWardenEvent(
    wardenInput && wardenInput.event ? wardenInput.event : state.wardenEvent ?? null,
  );
  const wardenElapsed = Number.isFinite(wardenInput?.elapsed)
    ? wardenInput.elapsed
    : Number.isFinite(state.wardenElapsed)
      ? state.wardenElapsed
      : 0;
  // B112: the Warden is the `warden` weather effect, present while active;
  // an explicit active flag of false hides the satellite (the shell's
  // server state sets it; art fixtures without server state keep the
  // satellite as B124 drew it).
  const wardenHidden = state.wardenActive === false && !wardenEvent;
  const wardenStriking =
    !wardenHidden && isWardenStrikeActive(wardenEvent, wardenElapsed);
  const wardenFiring = Boolean(
    state.wardenFiring === true ||
      (wardenInput && wardenInput.firing === true) ||
      wardenStriking,
  );
  const nearAlpha = nearLayerAlpha({ projectiles, wardenFiring });
  const backlightHaze = backlightHazeFor(theme);
  const t = terrainRender(terrain.heights, lighting);
  const horizonY = stage.horizonY;
  const heights = terrain.heights;

  // B90: the level's sky is one vertical gradient built by parsing/reading
  // the theme's five { offset, color } stops from the pack (never a
  // hard-coded palette sky). Match progress drifts the stops toward night
  // without changing the level's identity at progress 0.
  const skyStops = theme.sky.map((stop) => ({
    offset: stop.offset,
    color: darkenHex(stop.color, progress * 0.45),
  }));

  // B144: each theme has its own sun — position and radius from the mockup.
  const sunDisc = theme.sunDisc;
  const sunPath = dotPath(sunDisc.x, sunDisc.y, sunDisc.r);
  const waterPath = `M0 ${horizonY} H1280 V720 H0 Z`;

  // Motion values (all zero at time 0 / reduce motion).
  const palmAngle = ((PALM_SWAY_DEG * Math.PI) / 180) * Math.sin(twoPi(motionTime, SCENE_LOOPS.palmSway));
  const shipDy = SHIP_BOB * Math.sin(twoPi(motionTime, SCENE_LOOPS.shipBob));
  const glintDx = GLINT_DRIFT * Math.sin(twoPi(motionTime, SCENE_LOOPS.waterGlint));
  const trajectoryDashOffset =
    (-TRAJECTORY_DASH_SPAN * ((motionTime % SCENE_LOOPS.trajectoryFlow) / SCENE_LOOPS.trajectoryFlow)) || 0;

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
        fill: theme.sun,
        cx: sunDisc.x,
        cy: sunDisc.y,
        r: sunDisc.r,
      });
    } else if (layer.index === PLAYFIELD_INDEX) {
      // The playfield: terrain, mobiles, projectiles, trajectory — the
      // only layer that draws gameplay entities (the fight is layer 3).
      // B161: the ground is the level's own — its middle layer (layer 2)
      // carries the landscape shapes and colours, and the playfield draws
      // the mock-up's flat near-black body following the exact heightmap
      // plus the theme-shadow ground rim. No global-token mauve depth
      // ridges or strata sit underneath.
      commands.push({
        kind: "fill",
        gameplay: true,
        layer: 3,
        sceneRole: "terrain",
        path: t.body,
        fill: resolve("fill.near"),
      });
      // B104: the ground's rim line — the theme's shadow colour, 2 px,
      // alpha 0.4, along the whole heightmap surface (so it follows a
      // crater). Drawn under the key-light rim so the lit side still
      // carries the light, and the unlit side carries the shadow line.
      commands.push({
        kind: "stroke",
        gameplay: true,
        layer: 3,
        sceneRole: GROUND_RIM.sceneRole,
        path: t.groundRim.path,
        stroke: theme.shadow,
        width: GROUND_RIM.width,
        alpha: GROUND_RIM.alpha,
      });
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
      // B104: surface props anchored to a terrain column; a prop whose
      // column's height changed is gone. Decoration, never solid.
      for (const propCmd of surfacePropCommands(state.surfaceProps ?? [], heights)) {
        commands.push(propCmd);
      }
      // B89: the pack's rig. Every mobile draws its generated part
      // hierarchy — mobility (static shapes, thighs, shins, rotors,
      // tread dash), barrel (aimed at the player's real aim), body
      // (hull), accents (the character's own signature colour under a
      // halo-under-stroke contour seam clipped to the hull). The drop
      // shadow is a hard-edged copy of the legs, wheels, barrel and hull
      // in the LEVEL's shadow colour at +2.5/−2.5 — never the accents,
      // never the flash — and the offset stays up-and-right when the
      // mobile is mirrored. Legs, wheels and treads move only while the
      // mobile moves; the recoil, the kick and the flash fire once per
      // shot (a pure function of seconds-since-shot), reduced motion or
      // not.
      const themeShadow = theme.shadow;
      for (const m of mobiles) {
        const art = BY_TYPE_ID[m.typeId];
        const facing = m.facing ?? "right";
        const mirrored = facing === "left";
        const mirrorWidth = art.viewBox[2];
        // The ground anchor (105, 128) sits on the terrain at the pack's
        // scale: 1 pack unit = 1 px. B87.3/B99: shared/terrain.js's
        // MOBILE_GROUND_OFFSET is gone — a placement's y IS the surface row
        // (the top of the column's first solid cell, `heights[col]*CELL_SIZE`)
        // — and the pack's ground line is the bottom of the treads, so
        // `base = placement − groundAnchor` lands the treads ON the surface
        // with no standing offset.
        const base = [m.x - art.groundAnchor[0], m.y - art.groundAnchor[1]];
        const shadowAt = [base[0] + RIG.shadowOffset[0], base[1] + RIG.shadowOffset[1]];
        // B103: the ground tilt, from the SAME shared function and the SAME
        // heightmap the server launches with (B102). The whole rig rotates
        // about the pack's ground anchor by this one number.
        const tiltRad = groundTiltRadians(heights, m.x);
        const worldTilt = Object.freeze({
          angle: tiltRad,
          origin: Object.freeze([art.groundAnchor[0], art.groundAnchor[1]]),
        });
        const moving = m.moving === true && motionActive;
        // B132: the walk/tread/wheel phase advances with the distance the
        // mobile has travelled (not the wall clock); the previous
        // time-based cycle remains the fallback for fixtures without a
        // walkDistance. Reduce motion (motionActive false) freezes it.
        const walkDistance = Number.isFinite(m.walkDistance) ? Math.abs(m.walkDistance) : null;
        const walkTime = moving
          ? walkDistance !== null
            ? (walkDistance / RIG.walkStride) * RIG.walkCycle
            : motionTime
          : 0;
        const bob = motionActive ? bobUnits(motionTime) : 0;
        const fx = state.shotFx && state.shotFx.typeId === m.typeId ? state.shotFx : null;
        const since = fx ? fx.since : null;
        const kickDx = kickUnits(since, art.rearFacing);
        const kickTilt = kickDeg(since, art.rearFacing);
        const recoil = recoilUnits(since);
        const aimAngle =
          state.aim && state.aim.typeId === m.typeId ? state.aim.angle : null;
        const barrelAngle =
          aimAngle !== null ? aimToSvg(aimAngle) : art.barrel.restAngle;
        const flash = flashState(since);
        // The upper chain: the bob, the kick slide and the kick tilt —
        // the accents and the barrel ride with the body; the mobility
        // layer stays planted.
        const upper = [
          { t: [0, -bob] },
          { t: [kickDx, 0] },
          { r: [kickTilt, RIG.kickOrigin] },
        ];
        const emit = (shape, chain, role, shadow) => {
          if (shape.fill !== "none") {
            commands.push({
              kind: "fill",
              gameplay: true,
              layer: 3,
              sceneRole: shadow ? "mobile-shadow" : role,
              mobileId: m.id,
              path: shape.d,
              fill: shadow ? themeShadow : resolve(shape.fill),
              fillRule: shape.fillRule,
              at: shadow ? shadowAt : base,
              worldTilt,
              chain,
              mirror: mirrored,
              mirrorWidth,
              alpha: shadow ? 1 : undefined,
            });
          }
          if (shape.stroke) {
            commands.push({
              kind: "stroke",
              gameplay: true,
              layer: 3,
              sceneRole: shadow ? "mobile-shadow" : role,
              mobileId: m.id,
              path: shape.d,
              stroke: shadow ? themeShadow : resolve(shape.stroke),
              width: shape.strokeWidth,
              dash: shape.dash,
              dashOffset: shadow ? 0 : moving && shape.dash ? treadOffset(walkTime) : 0,
              at: shadow ? shadowAt : base,
              worldTilt,
              chain,
              mirror: mirrored,
              mirrorWidth,
              alpha: shadow ? 1 : shape.strokeOpacity,
            });
          }
        };
        // The drop shadow: a hard-edged monochrome copy of the legs,
        // wheels, treads, barrel and hull — not the accents, not the
        // flash — in the level's shadow colour, offset up-and-right in
        // screen space (the offset never mirrors with the character).
        const walkMobility = (nodes, chain, shadow) => {
          for (const node of nodes) {
            if (!node.part) {
              emit(node, chain, "mobile-part", shadow);
              continue;
            }
            const num = Number(node.part.slice(-1));
            if (node.part.startsWith("rotor")) {
              const spin = moving ? rotorAngle(walkTime) : 0;
              const partChain = [...chain, { t: node.pivot }, { r: [spin, null] }];
              for (const child of node.nodes) emit(child, partChain, "mobile-part", shadow);
              continue;
            }
            // The leg: thigh-N swings at the hip on the 1.2 s cycle; its
            // nested shin-N bends at the knee on the same phase.
            const leg = num % 2;
            const swing = moving ? thighAngle(walkTime, leg) : 0;
            const hipChain = [...chain, { t: node.pivot }, { r: [swing, null] }];
            for (const child of node.nodes) {
              if (child.part && child.part.startsWith("shin")) {
                const bend = moving ? shinAngle(walkTime, leg, art.id) : 0;
                walkMobility([child], [...hipChain, { t: child.pivot }, { r: [bend, null] }], shadow);
              } else {
                emit(child, hipChain, "mobile-part", shadow);
              }
            }
          }
        };
        const barrelChain = [
          ...upper,
          { t: art.barrel.pivot },
          { r: [barrelAngle, null] },
          { t: [-recoil, 0] },
        ];
        //
        // The pack's rule (art/pack/roster-2026-12-29/DESIGN-NOTES.md):
        // "draw the legs, wheels, barrel and hull (not accents or muzzle
        // flash) in the level's shadow color at +2.5, -2.5, THEN DRAW THE
        // MOBILE ON TOP." The shadow is a COPY of the whole silhouette — it
        // follows the character's overall shape, and it never REPLACES a
        // part of the character.
        //
        // B98: the shadow copy is the mobility + the barrel + the hull, all
        // monochrome in the level's shadow colour.
        walkMobility(art.mobility, [], true);
        for (const shape of art.barrel.shapes) emit(shape, barrelChain, "mobile-barrel", true);
        for (const shape of art.body.shapes) emit(shape, upper, "mobile-body", true);
        // THE CHARACTER, on top, in its own colours: the mobility in the
        // pack's own fills and strokes (the near-black treads, the
        // signature-coloured rotor dashes), the barrel in its own colours
        // (near-black, with the slim colour band at the muzzle), and the
        // hull in the near-black. B98: before this, the mobility and the
        // barrel were drawn ONLY as the shadow, so the characters arrived
        // with no legs, no wheels, no treads and no gun - just the shadow
        // standing in for them.
        walkMobility(art.mobility, [], false);
        for (const shape of art.barrel.shapes) emit(shape, barrelChain, "mobile-barrel", false);
        if (flash) {
          // The muzzle flash: fades over 0.45 s while travelling 34
          // units along the barrel — the shot's own light, played once
          // per shot, reduced motion or not. It is anchored at the muzzle
          // point with the same bob/kick/tilt the barrel rides (the kick
          // slide and tilt are mirrored with the character), and travels
          // along the barrel's world direction.
          // B91: the muzzle point comes from the SAME computation the server
          // launches the shot from (art/src/mobiles/rig.js muzzlePoint): the
          // art data's pivot + muzzleDistance along the aimed barrel,
          // mirrored and tilted. The flash plays there.
          // B102: the client computes the ground tilt from the SAME heightmap
          // and mobile anchor the server samples, and uses the shared tilted
          // launch: the muzzle offset rotates by the tilt and the flash
          // travels along the tilted world angle. On flat ground the tilt is
          // 0 and this is exactly B91/B101.
          const uprightMuzzle = muzzlePoint(art, {
            x: m.x,
            y: m.y,
            facing,
            angle: aimAngle,
          });
          const launch =
            aimAngle === null
              ? null
              : tiltedLaunch({
                  anchor: { x: m.x, y: m.y },
                  muzzle: uprightMuzzle,
                  aim: aimAngle,
                  facingRight: facing === "right",
                  tiltRad,
                });
          const muzzle = launch ? launch.launch : uprightMuzzle;
          const sgn = mirrored ? -1 : 1;
          const kickOriginWorld = [
            base[0] + (mirrored ? mirrorWidth - RIG.kickOrigin[0] : RIG.kickOrigin[0]),
            base[1] + RIG.kickOrigin[1],
          ];
          const shakeX = muzzle.x + sgn * kickDx;
          const shakeY = muzzle.y - bob;
          const tilt = ((mirrored ? -kickTilt : kickTilt) * Math.PI) / 180;
          const ox = shakeX - kickOriginWorld[0];
          const oy = shakeY - kickOriginWorld[1];
          const anchoredX = kickOriginWorld[0] + ox * Math.cos(tilt) - oy * Math.sin(tilt);
          const anchoredY = kickOriginWorld[1] + ox * Math.sin(tilt) + oy * Math.cos(tilt);
          const brad = (barrelAngle * Math.PI) / 180;
          // B101/B102: the flash travels along the SAME world direction the
          // server launches the shot with — the shared aim-to-world mapping
          // with the ground tilt, not a second local-frame guess. At rest
          // (no aim yet) it follows the drawn barrel.
          const worldRad =
            launch === null ? null : (launch.worldTheta * Math.PI) / 180;
          const dirX = worldRad === null ? Math.cos(brad) * sgn : Math.cos(worldRad);
          const dirY = worldRad === null ? Math.sin(brad) : -Math.sin(worldRad);
          const flashX = anchoredX + dirX * flash.travel;
          const flashY = anchoredY + dirY * flash.travel;
          commands.push({
            kind: "fill",
            gameplay: true,
            layer: 3,
            sceneRole: "mobile-flash",
            mobileId: m.id,
            path: dotPath(flashX, flashY, art.barrel.width * 0.8),
            fill: resolve(art.accentToken),
            muzzle: { x: muzzle.x, y: muzzle.y },
            worldAngle: launch === null ? null : launch.worldTheta,
            tiltRad,
            flashCenter: { x: flashX, y: flashY },
            alpha: flash.alpha,
          });
          commands.push({
            kind: "fill",
            gameplay: true,
            layer: 3,
            sceneRole: "mobile-flash-core",
            mobileId: m.id,
            path: dotPath(flashX, flashY, art.barrel.width * 0.35),
            fill: resolve("ui.whiteMark"),
            muzzle: { x: muzzle.x, y: muzzle.y },
            worldAngle: launch === null ? null : launch.worldTheta,
            tiltRad,
            flashCenter: { x: flashX, y: flashY },
            alpha: flash.alpha,
          });
        }
        for (const shape of art.body.shapes) emit(shape, upper, "mobile-body", false);
        // The contour seam: the signature-colour halo (13 units) under
        // the near-black stroke (9.5 units), clipped to the hull — then
        // the accents in the character's own colour.
        const hullPath = art.body.shapes[0]?.d;
        if (hullPath) {
          commands.push({
            kind: "stroke",
            gameplay: true,
            layer: 3,
            sceneRole: "mobile-seam-halo",
            mobileId: m.id,
            path: hullPath,
            stroke: resolve(art.accentToken),
            width: RIG.seamHalo,
            at: base,
            worldTilt,
            chain: [...upper, { clip: hullPath }],
            mirror: mirrored,
            mirrorWidth,
          });
          commands.push({
            kind: "stroke",
            gameplay: true,
            layer: 3,
            sceneRole: "mobile-seam",
            mobileId: m.id,
            path: hullPath,
            stroke: resolve("fill.near"),
            width: RIG.seamStroke,
            at: base,
            worldTilt,
            chain: [...upper, { clip: hullPath }],
            mirror: mirrored,
            mirrorWidth,
          });
        }
        for (const shape of art.accents.shapes) {
          if (shape.stroke) {
            commands.push({
              kind: "stroke",
              gameplay: true,
              layer: 3,
              sceneRole: "mobile-accent-halo",
              mobileId: m.id,
              path: shape.d,
              stroke: resolve(shape.stroke),
              width: shape.strokeWidth,
              at: base,
              worldTilt,
              chain: upper,
              mirror: mirrored,
              mirrorWidth,
              alpha: shape.strokeOpacity,
            });
          }
          commands.push({
            kind: "fill",
            gameplay: true,
            layer: 3,
            sceneRole: "mobile-accent",
            mobileId: m.id,
            path: shape.d,
            fill: resolve(shape.fill),
            fillRule: shape.fillRule,
            at: base,
            worldTilt,
            chain: upper,
            mirror: mirrored,
            mirrorWidth,
          });
        }
      }
      for (const p of projectiles) {
        // B92: every mobile fires its OWN shell — its own shape, its own
        // colour (the character's signature accent token), its own size
        // and its own motion, animated as a PURE function of the flight's
        // elapsed seconds (the playback clock, never the sim). The shell
        // carries its own light (style-bible §5): a halo in its own
        // colour behind the body — the brightest thing in the frame while
        // it is in the air, and the near layer fades to 25 % under it.
        // It leaves where the muzzle flash is (the server's launch point)
        // and stops when it lands or leaves the map: the playback ends and
        // the shell is gone with it.
        const art =
          p.typeId !== null && p.typeId !== undefined
            ? BY_TYPE_ID[p.typeId]
            : null;
        const shell = art && art.shell ? art.shell : null;
        if (!shell) {
          // A projectile with no shell design (a fixture) keeps the
          // neutral light dot.
          commands.push({
            kind: "fill",
            gameplay: true,
            layer: 3,
            sceneRole: "projectile",
            path: dotPath(p.x, p.y, 6),
            fill: resolve("accent.neutral"),
          });
          continue;
        }
        const seconds = Number.isFinite(p.seconds) ? p.seconds : 0;
        const m = shell.motion;
        const deg = m.rate * 360 * seconds;
        const pulse =
          m.kind === "pulse" || m.kind === "tumble"
            ? 1 + m.amp * Math.sin(Math.PI * 2 * m.rate * seconds)
            : 1;
        const chain = [];
        if (m.kind === "spin" || m.kind === "tumble" || m.kind === "trail") {
          chain.push({ r: [deg, null] });
        }
        if (pulse !== 1) chain.push({ s: [pulse, pulse] });
        // Its own light: the halo, in the shell's own colour.
        commands.push({
          kind: "fill",
          gameplay: true,
          layer: 3,
          sceneRole: "projectile-glow",
          path: dotPath(p.x, p.y, shell.size * 2.2),
          fill: resolve(shell.shape.fill),
          alpha: 0.32,
        });
        // The trail: the recent flight points behind the shell, in its
        // own colour — a tail that rides the server's path.
        if (m.kind === "trail" && Array.isArray(p.trail) && p.trail.length > 1) {
          commands.push({
            kind: "stroke",
            gameplay: true,
            layer: 3,
            sceneRole: "projectile-trail",
            path: p.trail
              .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x} ${pt.y}`)
              .join(" "),
            stroke: resolve(shell.shape.fill),
            width: Math.max(2, shell.size * 0.7),
            alpha: 0.5,
          });
        }
        // The shell body: its own shape, its own colour, its own motion.
        commands.push({
          kind: "fill",
          gameplay: true,
          layer: 3,
          sceneRole: "projectile",
          path: shell.shape.d,
          fill: resolve(shell.shape.fill),
          fillRule: shell.shape.fillRule,
          at: [p.x, p.y],
          ...(chain.length ? { chain } : {}),
        });
      }
      const arcPath = trajectory ? trajectoryPath(trajectory) : null;
      if (arcPath) {
        // The shot's arc, drawn from the server's flight path with dashes
        // flowing along it on the design's 1.6 s loop.
        commands.push({
          kind: "stroke",
          gameplay: true,
          layer: 3,
          sceneRole: "trajectory",
          path: arcPath,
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
      // B124: the Warden — gameplay on the playfield (parallax 1), drawn
      // after the terrain so it never slides behind it. The client plays
      // the server's event back and invents nothing about the strike.
      if (!wardenHidden) {
        for (const cmd of buildWarden({
          theme,
          time: motionTime,
          reduceMotion: Boolean(reduceMotion),
          event: wardenEvent,
          elapsed: wardenElapsed,
          level: Number.isInteger(state.wardenLevel) ? state.wardenLevel : null,
        })) {
          commands.push(
            Object.freeze({ ...cmd, gameplay: true, layer: 3, solid: false }),
          );
        }
      }
    } else if (layer.index === 1 && sceneWithArt) {
      // B118: the scene's own far layer — static, baked at 1/3 by B104.
      for (const cmd of sceneWithArt.buildFar({ theme })) {
        commands.push(
          Object.freeze({ ...cmd, gameplay: false, layer: 1, solid: false }),
        );
      }
    } else if (layer.index === 1) {
      // Far layer: the sea, its glints, the far ridge and cliff. The old
      // decorative satellite is gone (B124) — the Warden is gameplay on
      // the playfield.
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
          live: true,
          motion: { loop: "waterGlint", duration: SCENE_LOOPS.waterGlint },
        });
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 1,
        sceneRole: "hills",
        path: HILLS.path,
        fill: theme.hills,
      });
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 1,
        sceneRole: "far-cliff",
        path: FAR_CLIFF.path,
        fill: resolve(FAR_CLIFF.fill),
      });
    } else if (layer.index === 2 && sceneWithArt) {
      // B118: the scene's own middle layer — the static part is baked at
      // 1/2 by B104 and the live part runs after it at the named timings.
      for (const cmd of sceneWithArt.buildMidStatic({ theme })) {
        commands.push(
          Object.freeze({ ...cmd, gameplay: false, layer: 2, solid: false }),
        );
      }
      for (const cmd of sceneWithArt.buildLive({
        motionTime,
        theme,
        sun: { x: sunDisc.x, y: sunDisc.y },
      })) {
        commands.push(
          Object.freeze({ ...cmd, gameplay: false, layer: 2, solid: false }),
        );
      }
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
        live: true,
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
          live: true,
          motion: { loop: "fireflies", duration: SCENE_LOOPS.fireflies },
        });
      }
    } else if (sceneWithArt) {
      // B118: the scene's own front frame — static (baked at 1/3) plus the
      // live lanterns; every command carries the near fade alpha.
      for (const cmd of sceneWithArt.buildFrontStatic({ theme })) {
        commands.push(
          Object.freeze({
            ...cmd,
            gameplay: false,
            layer: layer.index,
            solid: false,
            // B151: keep a command's own painted-light alpha at rest;
            // the layer's near-fade alpha still rides on pass.alpha.
            alpha: alpha === 1 && cmd.alpha !== undefined ? cmd.alpha : alpha,
          }),
        );
      }
      for (const cmd of sceneWithArt.buildFrontLive({ motionTime, theme })) {
        commands.push(
          Object.freeze({
            ...cmd,
            gameplay: false,
            layer: layer.index,
            solid: false,
            alpha: alpha === 1 && cmd.alpha !== undefined ? cmd.alpha : alpha,
          }),
        );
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
        live: true,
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
    // B149: the level's air particles — after the live scene commands and
    // before the front frame. The mock-up's l.air(t) is drawn in screen
    // space (no camera offset): recipes with parallax 0 cancel the middle
    // layer's offset via `at`, while a recipe may declare parallax 0.4 to
    // drift with the middle layer.
    if (layer.index === 2) {
      for (const cmd of buildAirFor(theme, motionTime)) {
        commands.push(
          Object.freeze({
            ...cmd,
            gameplay: false,
            layer: layer.index,
            solid: false,
          }),
        );
      }
    }
    const bake = layer.bake
      ? Object.freeze({ ...layer.bake, themeId: theme.id })
      : null;
    return Object.freeze({
      index: layer.index,
      scroll: layer.scroll,
      role: layer.role,
      geometry: layer.geometry,
      bake,
      solid: false,
      offset: [layer.offset[0] + CRAWL[layer.index] * motionTime, layer.offset[1]],
      alpha,
      commands: Object.freeze(commands),
    });
  });

  // The mock-up's own level for this map — the game draws the level with
  // the mock-up's OWN code when there is one (client/render/mock-scene.js).
  const mockLevelIndex = mockLevelIndexFor(stage.mapIndex);

  return Object.freeze({
    passes: Object.freeze(passes),
    mockLevelIndex,
    haze: HAZE_BANDS.map((band) =>
      Object.freeze({
        ...band,
        opacity: band.opacity * (1 + HAZE_DRIFT * Math.sin(motionTime * HAZE_RATE)),
      }),
    ),
    backlightHaze,
    frontFrame: Object.freeze({ alpha: nearAlpha, wardenFiring }),
    scene: scene ? scene.id : theme.id,
    sceneName: scene ? scene.name : theme.name,
    solid: false,
    stage: stage.id,
    stageIndex: stage.mapIndex,
    theme: theme.id,
    themeName: theme.name,
    sky: Object.freeze({ theme: theme.id, stops: Object.freeze(skyStops) }),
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
  // B112: a text command (the Warden's level next to the satellite) — the
  // context draws the string; command-stream fixtures without fillText
  // simply record nothing on a canvas.
  if (cmd.kind === "text") {
    ctx.save();
    if (cmd.alpha !== undefined) ctx.globalAlpha = cmd.alpha;
    if (typeof ctx.fillText === "function") {
      ctx.fillStyle = cmd.fill;
      if (typeof cmd.font === "string") ctx.font = cmd.font;
      if (typeof cmd.textAlign === "string") ctx.textAlign = cmd.textAlign;
      if (typeof cmd.textBaseline === "string") ctx.textBaseline = cmd.textBaseline;
      ctx.fillText(String(cmd.text), cmd.x, cmd.y);
    }
    ctx.restore();
    return;
  }
  const path = typeof Path2D === "function" ? new Path2D(cmd.path) : cmd.path;
  // Every command runs in its own saved context so a one-off alpha, a
  // translation, a mirror or a clip can never leak into the next command.
  ctx.save();
  if (cmd.alpha !== undefined) ctx.globalAlpha = cmd.alpha;
  if (Array.isArray(cmd.at) && cmd.at.length === 2) {
    ctx.translate(cmd.at[0], cmd.at[1]);
  }
  // B103: the mobile's ground tilt rotates the whole rig in SCREEN space
  // about the pack's ground anchor, outside the facing mirror (the anchor
  // is on the mirror's invariant x = viewBox width / 2, so the tilt is
  // never negated by facing). The drop shadow's `at` already carries the
  // screen-space offset, so its offset stays up-and-right.
  if (cmd.worldTilt && typeof cmd.worldTilt.angle === "number" && typeof ctx.rotate === "function") {
    const origin = Array.isArray(cmd.worldTilt.origin) ? cmd.worldTilt.origin : [0, 0];
    ctx.translate(origin[0], origin[1]);
    ctx.rotate(cmd.worldTilt.angle);
    ctx.translate(-origin[0], -origin[1]);
  }
  if (cmd.mirror && typeof cmd.mirrorWidth === "number" && typeof ctx.scale === "function") {
    ctx.translate(cmd.mirrorWidth, 0);
    ctx.scale(-1, 1);
  }
  // B89: the rig chain — ordered transform ops (part pivots, swings,
  // spins, the aim rotation, the recoil slide, the bob and kick, the
  // hull clip) applied in order after the facing mirror, so part-local
  // coordinates ride the hierarchy and the mirror flips them with it.
  if (Array.isArray(cmd.chain)) {
    for (const op of cmd.chain) {
      if (Array.isArray(op.t) && typeof ctx.translate === "function") {
        ctx.translate(op.t[0], op.t[1]);
      } else if (Array.isArray(op.r) && typeof ctx.rotate === "function") {
        const [deg, origin] = op.r;
        if (Array.isArray(origin)) {
          ctx.translate(origin[0], origin[1]);
          ctx.rotate((deg * Math.PI) / 180);
          ctx.translate(-origin[0], -origin[1]);
        } else {
          ctx.rotate((deg * Math.PI) / 180);
        }
      } else if (Array.isArray(op.s) && typeof ctx.scale === "function") {
        // B92: the shell's pulse/tumble wobble — a scale about the local
        // origin (the shell's own centre).
        ctx.scale(op.s[0], op.s[1]);
      } else if (typeof op.clip === "string" && typeof Path2D === "function" && typeof ctx.clip === "function") {
        ctx.clip(new Path2D(op.clip));
      }
    }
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
  } else if (cmd.kind === "fill" || cmd.kind === "particle") {
    ctx.fillStyle = cmd.fill;
    if (cmd.fillRule === "evenodd" || cmd.fillRule === "nonzero") {
      ctx.fill(path, cmd.fillRule);
    } else {
      ctx.fill(path);
    }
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

/** B141: the haze bands are clipped to their own gap — the terrain side of
 * the horizon — so the four bands never stack over the sky. The sky (above
 * y 340) carries the theme's own gradient, and the mockup's single wash,
 * the sun-coloured backlight haze (B104), is the only wash it carries. */
function drawHaze(ctx, band) {
  ctx.save();
  ctx.globalAlpha = band.opacity;
  ctx.fillStyle = resolve("fill.haze");
  const gap = band && band.gap;
  const path = gap
    ? `M0 ${gap.y0} H1280 V${gap.y1} H0 Z`
    : FULL_FRAME;
  ctx.fill(typeof Path2D === "function" ? new Path2D(path) : path);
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
function defaultCreateCanvas(width, height) {
  if (
    typeof document !== "undefined" &&
    document &&
    typeof document.createElement === "function"
  ) {
    const offscreen = document.createElement("canvas");
    offscreen.width = width;
    offscreen.height = height;
    return offscreen;
  }
  if (typeof OffscreenCanvas === "function") {
    return new OffscreenCanvas(width, height);
  }
  return null;
}

/** B104: the backlight haze is a vertical gradient in the theme's sun
 * colour, y 340 → 620, alpha 0 → 0.28 (Glacier 0.13). Its stops are
 * eight-digit colour strings built from the theme colour (no filter, no
 * literal colour in the renderer). */
function drawBacklightHaze(ctx, haze) {
  ctx.save();
  if (typeof ctx.createLinearGradient === "function") {
    const grad = ctx.createLinearGradient(0, haze.y0, 0, haze.y1);
    for (const stop of haze.stops) {
      const alpha = Math.max(0, Math.min(255, Math.round(stop.alpha * 255)))
        .toString(16)
        .padStart(2, "0");
      grad.addColorStop(stop.offset, `${haze.color}${alpha}`);
    }
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = haze.color;
    if (typeof ctx.globalAlpha === "number") {
      ctx.globalAlpha = haze.stops[haze.stops.length - 1].alpha;
    }
  }
  ctx.fill(typeof Path2D === "function" ? new Path2D(haze.path) : haze.path);
  ctx.restore();
}

export function init(canvas, { context, animate, createCanvas } = {}) {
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
  // B139: the pointer camera. The pointer's x maps to aim = x/640 - 1 (the
  // mockup's own mapping); no pointer (or pointerleave) leaves aim 0, which
  // hands the camera to the mockup's slow idle drift. `cam` is the eased
  // value from the mockup's 0.05 lerp, stepped once per frame.
  let pointerAim = 0;
  let cam = 0;
  if (canvas && typeof canvas.addEventListener === "function") {
    const aimFromPointer = (event) => {
      let designX = Number.isFinite(event?.clientX) ? event.clientX : 0;
      if (typeof canvas.getBoundingClientRect === "function") {
        const rect = canvas.getBoundingClientRect();
        if (rect && rect.width > 0) {
          designX = ((designX - rect.left) / rect.width) * 1280;
        }
      }
      pointerAim = pointerAimFor(designX, 1280);
    };
    canvas.addEventListener("pointermove", aimFromPointer);
    canvas.addEventListener("pointerleave", () => {
      pointerAim = 0;
    });
  }
  // B104: the reduced bakes are upscaled ONCE per theme into full-size
  // 1760×720 layer caches (smoothing on for the soft depth-of-field
  // look). Those full-size layers are then blitted 1:1 with smoothing
  // off, which is the fast path in software canvases.
  //
  // At time 0 (the battle's still frame and reduce motion) the decorative
  // stack is fixed for the theme and camera offsets, so it is composited
  // once per theme/state into a background composite (layers 0..2 + their
  // haze bands + the backlight haze) and a front-frame composite (layer
  // 4, its alpha applied at blit time). Per frame that is one opaque 1:1
  // blit plus the front frame's alpha blit. Animated scenes (time ≠ 0)
  // take the per-layer path below with the same upscaled layer caches.
  const staticCache = new Map();
  const upscaledCache = new Map();
  let lastFrame = null;
  // The mock-up's own level renderer (client/render/mock-scene.js). It runs
  // the mock-up's drawing code verbatim: the sky, the sun, the baked far
  // and middle layers, the live layer, the soft haze, the air and the front
  // frame. When it is available the level IS the mock-up.
  let mockRenderer = null;

  // B149: air particles keep their command geometry independent of the
  // camera (B139: the pan shifts where layers draw, never what they
  // contain). A frame-pinned air recipe (parallax 0) cancels the pass
  // offset here, at draw time; parallax 0.4 rides the middle layer.
  function paintPassCommand(target, cmd, pass) {
    if (cmd.air && Number.isFinite(cmd.parallax)) {
      const scroll = Number.isFinite(pass.scroll) ? pass.scroll : 0;
      const k = scroll > 0 ? cmd.parallax / scroll : 0;
      if (Math.abs(k - 1) > 1e-9) {
        target.save();
        target.translate(-pass.offset[0] * (1 - k), -pass.offset[1] * (1 - k));
        drawCommand(target, cmd);
        target.restore();
        return;
      }
    }
    drawCommand(target, cmd);
  }

  function paintPass(target, pass, makeCanvas, withAlpha = true) {
    target.save();
    target.translate(pass.offset[0], pass.offset[1]);
    if (withAlpha) target.globalAlpha = pass.alpha;
    let baked = null;
    if (pass.bake && pass.bake.themeId) {
      try {
        baked = getBakedLayer({
          themeId: pass.bake.themeId,
          role: pass.bake.role,
          divisor: pass.bake.divisor,
          width: pass.bake.width,
          height: pass.bake.height,
          staticCommands: pass.commands.filter((cmd) => !cmd.live),
          createCanvas: makeCanvas,
          draw: drawCommand,
        });
      } catch {
        baked = null;
      }
    }
    if (baked && typeof target.drawImage === "function") {
      let full = null;
      const upKey = `${pass.bake.themeId}:${pass.bake.role}`;
      if (upscaledCache.has(upKey)) {
        full = upscaledCache.get(upKey);
      } else {
        let up = null;
        try { up = makeCanvas(LAYER_WIDTH, LAYER_HEIGHT); } catch { up = null; }
        if (up && typeof up.getContext === "function") {
          up.width = LAYER_WIDTH; up.height = LAYER_HEIGHT;
          let uctx = null;
          try { uctx = up.getContext("2d"); } catch { uctx = null; }
          if (uctx && typeof uctx.drawImage === "function") {
            uctx.imageSmoothingEnabled = true;
            uctx.drawImage(baked, 0, 0, LAYER_WIDTH, LAYER_HEIGHT);
          } else up = null;
        } else up = null;
        upscaledCache.set(upKey, up);
        full = up;
      }
      if (full) {
        const prevSmooth = target.imageSmoothingEnabled;
        target.imageSmoothingEnabled = false;
        target.drawImage(full, -LAYER_LEFT_OFFSET, 0, LAYER_WIDTH, LAYER_HEIGHT);
        target.imageSmoothingEnabled = prevSmooth;
      } else {
        target.drawImage(baked, -LAYER_LEFT_OFFSET, 0, LAYER_WIDTH, LAYER_HEIGHT);
      }
      for (const cmd of pass.commands) {
        if (cmd.live) paintPassCommand(target, cmd, pass);
      }
    } else {
      for (const cmd of pass.commands) paintPassCommand(target, cmd, pass);
    }
    target.restore();
  }

  function makeComposite(makeCanvas, width, height, opaque, paint) {
    let comp;
    try {
      comp = makeCanvas(width, height);
    } catch {
      return null;
    }
    if (!comp || typeof comp.getContext !== "function") return null;
    comp.width = width;
    comp.height = height;
    let cctx = null;
    try {
      cctx = opaque ? comp.getContext("2d", { alpha: false }) : comp.getContext("2d");
    } catch {
      cctx = null;
    }
    if (!cctx || typeof cctx.drawImage !== "function") return null;
    if (typeof cctx.setTransform === "function") {
      cctx.setTransform(width / 1280, 0, 0, height / 720, 0, 0);
    }
    if (typeof cctx.clearRect === "function") cctx.clearRect(0, 0, 1280, 720);
    paint(cctx);
    return comp;
  }

  function render(state) {
    lastState = state;
    const reduceMotion =
      state.reduceMotion !== undefined ? Boolean(state.reduceMotion) : readReduceMotion();
    // B139: the camera offset is added on top of any explicit state camera,
    // so the renderer's pointer camera only ever shifts where layers are
    // drawn and never touches the simulation's coordinates.
    const baseCamera =
      state.camera && typeof state.camera === "object" ? state.camera : { x: 0, y: 0 };
    const pan = cameraOffsetForCam(cam);
    const camera = {
      x: (Number.isFinite(baseCamera.x) ? baseCamera.x : 0) + pan.x,
      y: (Number.isFinite(baseCamera.y) ? baseCamera.y : 0) + pan.y,
    };
    const frame = buildFrame({ ...state, reduceMotion, camera });
    lastFrame = frame;
    // B94: the backing store is cssWidth × devicePixelRatio, so it can be
    // larger (or smaller) than the 1280 × 720 design space. B131: the design
    // space maps to COVER the frame uniformly — no letterbox and no stretch;
    // a non-16:9 in-game viewport crops the scene at the frame's edges.
    const backingWidth =
      canvas && Number.isFinite(canvas.width) && canvas.width > 0 ? canvas.width : 1280;
    const backingHeight =
      canvas && Number.isFinite(canvas.height) && canvas.height > 0 ? canvas.height : 720;
    const coverScale = Math.max(backingWidth / 1280, backingHeight / 720);
    const coverOffsetX = (backingWidth - 1280 * coverScale) / 2;
    const coverOffsetY = (backingHeight - 720 * coverScale) / 2;
    ctx.save();
    if (typeof ctx.setTransform === "function") {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (typeof ctx.clearRect === "function") {
        ctx.clearRect(0, 0, backingWidth, backingHeight);
      }
      ctx.setTransform(coverScale, 0, 0, coverScale, coverOffsetX, coverOffsetY);
    } else {
      ctx.clearRect(0, 0, 1280, 720);
    }
    const makeCanvas =
      typeof createCanvas === "function"
        ? createCanvas
        : defaultCreateCanvas;
    const layers = frame.passes;
    if (!mockRenderer) {
      mockRenderer = createMockSceneRenderer({ createCanvas: makeCanvas });
    }

    // THE MOCK-UP'S OWN LEVEL. When the level has one, the game draws it
    // with the mock-up's code — the same far / middle / live / front / air
    // functions, the same bakes, the same seeds, the same order. The
    // game's playfield (the terrain and the mobiles) is drawn on top, in
    // the middle of that order, exactly where the mock-up draws it.
    if (frame.mockLevelIndex != null && mockRenderer.available) {
      const mockCam = -camera.x / 90;
      try {
        mockRenderer.paintBackground(ctx, {
          levelIndex: frame.mockLevelIndex,
          time: frame.time,
          cam: mockCam,
        });
        paintPass(ctx, layers[3], makeCanvas);
        mockRenderer.paintForeground(ctx, {
          levelIndex: frame.mockLevelIndex,
          time: frame.time,
          cam: mockCam,
          frontAlpha: layers[4].alpha,
        });
        ctx.restore();
        return frame;
      } catch (err) {
        // The mock-up's own code could not draw this frame — fall back to
        // the game's own level layers rather than drawing a broken frame.
        mockRenderer.available = false;
        if (typeof console !== "undefined" && console.warn) {
          console.warn("mock-scene: falling back to the game's own layers", err);
        }
        ctx.restore();
        ctx.save();
        if (typeof ctx.setTransform === "function") {
          ctx.setTransform(coverScale, 0, 0, coverScale, coverOffsetX, coverOffsetY);
        }
      }
    }

    // B104: at time 0 (the battle still frame / reduce motion) the
    // decorative stack is fixed for the theme and camera offsets, so bake
    // it once into a background composite (layers 0..2 + their haze bands
    // + the backlight haze) and a front-frame composite (layer 4, its
    // alpha applied at blit time). Rebuilt only when the theme, stage,
    // sky (match progress), camera offsets, haze or backing size change.
    if (frame.time === 0 && typeof ctx.drawImage === "function" && layers.length >= 5) {
      const key = [
        frame.theme,
        frame.stage,
        frame.scene,
        frame.sky.stops.map((stop) => `${stop.offset}:${stop.color}`).join(","),
        frame.haze.map((band) => band.opacity.toFixed(4)).join(","),
        layers.map((pass) => `${pass.offset[0].toFixed(2)},${pass.offset[1].toFixed(2)}`).join(";"),
        backingWidth,
        backingHeight,
      ].join("|");
      let entry = staticCache.get(key);
      if (entry === undefined) {
        const background = makeComposite(
          makeCanvas,
          backingWidth,
          backingHeight,
          true,
          (target) => {
            for (let i = 0; i < 3; i += 1) {
              paintPass(target, layers[i], makeCanvas);
              if (i < frame.haze.length) drawHaze(target, frame.haze[i]);
            }
            if (frame.backlightHaze) drawBacklightHaze(target, frame.backlightHaze);
          },
        );
        const front = makeComposite(
          makeCanvas,
          backingWidth,
          backingHeight,
          false,
          (target) => paintPass(target, layers[4], makeCanvas, false),
        );
        entry = background ? { background, front } : null;
        staticCache.set(key, entry);
      }
      if (entry) {
        ctx.drawImage(entry.background, 0, 0, 1280, 720);
        paintPass(ctx, layers[3], makeCanvas);
        const playfieldPassIndex = layers[3].index;
        if (playfieldPassIndex < frame.haze.length) {
          drawHaze(ctx, frame.haze[playfieldPassIndex]);
        }
        if (entry.front) {
          ctx.save();
          ctx.globalAlpha = layers[4].alpha;
          ctx.drawImage(entry.front, 0, 0, 1280, 720);
          ctx.restore();
        } else {
          paintPass(ctx, layers[4], makeCanvas);
        }
        ctx.restore();
        return frame;
      }
    }

    for (let i = 0; i < layers.length; i += 1) {
      const pass = layers[i];
      paintPass(ctx, pass, makeCanvas);
      // Haze sits between every pair of layers (stronger toward the
      // back); the last layer has no outgoing band.
      if (i < frame.haze.length) drawHaze(ctx, frame.haze[i]);
      // B104: the backlight haze sits between the middle layer (2) and the
      // playfield (3), behind the terrain.
      if (i === 2 && frame.backlightHaze) drawBacklightHaze(ctx, frame.backlightHaze);
    }
    ctx.restore();
    return frame;
  }
  function tick(ts) {
    if (lastState) {
      const time = (ts - t0) / 1000;
      const reduceMotion =
        lastState.reduceMotion !== undefined
          ? Boolean(lastState.reduceMotion)
          : readReduceMotion();
      // B139: one step of the mockup's 0.05 camera lerp toward the pointer's
      // aim (or the slow idle drift when no pointer is over the canvas;
      // Reduce motion stops the drift at once — the camera settles to 0
      // rather than easing out, so the reduced frame is still immediately).
      const target = cameraTargetAim({ pointerAim, time, reduceMotion });
      cam = reduceMotion && !pointerAim ? 0 : stepCamera(cam, target);
      render({ ...lastState, time });
    }
    requestAnimationFrame(tick);
  }
  if (canAnimate) {
    requestAnimationFrame(function first(ts) {
      t0 = ts;
      tick(ts);
    });
  }
  return Object.freeze({ render, getLastFrame: () => lastFrame });
}

export default init;
