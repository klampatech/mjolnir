// client/render/canvas2d.js
//
// Owned by B24 — THE default renderer (Canvas 2D), and the fallback
// (PLAN.md §2, style-bible §8). B45 recomposed the battle frame from the
// title screen's one art direction (art/src/title-art.js): the same five
// gradient sky bands, the same shaped ridges with lit rims, the same cloud
// and haze treatment. One composition language, not two.
//
// B46 — the scene comes alive: light, depth, air. The frame's motion is
// a PURE function of an explicit `time` input (seconds) and is exactly
// zero at time 0, so the still composition B45 built is unchanged; the
// haze drifts, the sun's glow breathes and the parallax crawls at
// different rates — nothing bounces, nothing spins, nothing draws the
// eye (style-bible: the frame feels ALIVE when it is still and quiet).
// The simulation is untouched (style-bible §8): the motion is decoration
// and never feeds back into the rules. init() re-renders the last state
// with an advancing `time` when the platform provides a frame clock (a
// real browser); node tests get no frame clock and render the still frame.
//
// Pure draw-command model: buildFrame(state) turns plain data (camera,
// entities, palette, time) into a deterministic command stream; init(canvas)
// executes it on a 2D context (injectable for tests). No DOM type is an
// input, so a `?renderer=three` path cannot change the 2D output — the
// 2D path's output is identical with and without the flag (B24 criterion
// 10). The renderer never writes back into the simulation (style-bible
// §8).
//
// Draw order (style-bible §4): sky (0.00×) → haze 0–1 → far (0.15×) →
// haze 1–2 → mid (0.40×) → haze 2–3 → PLAYFIELD (1.00×: terrain,
// mobiles, projectiles — the only layer with crisp edges) → haze 3–4 →
// near foreground (1.60×, faded to 25 % while a projectile is in flight,
// so layer 4 can never hide a mobile in flight).
//
// The fight happens on layer 3: terrain, mobiles and projectiles are
// drawn ONLY by the playfield pass; layers 0/1/2/4 draw no gameplay
// entity (B24 criterion 2). Parallax is decoration, never information —
// no parallax geometry is derived from the simulation (B24 criterion 3).

import { resolve, TOKENS } from "../../art/src/palette.js";
import { BY_TYPE_ID } from "../../art/src/mobiles/index.js";
import {
  SKY_BANDS,
  TITLE_CLOUDS,
  TITLE_HAZE,
  TITLE_KEY_LIGHT,
  TITLE_SILHOUETTES,
} from "../../art/src/title-art.js";
import {
  buildLayerStack,
  nearLayerAlpha,
  HAZE_BANDS,
  PLAYFIELD_INDEX,
  NEAR_INDEX,
} from "./parallax.js";
import { createLighting } from "./lighting.js";
import { terrainRender } from "./terrain.js";

/** The 1–2 px near-black keyline around every splash (style-bible §3). */
const KEYLINE = "#0B0810";
const FULL_FRAME = "M0 0 H1280 V720 H0 Z";
/** Sky ramp: dawn → night, drifted by match progress (style-bible §4:
 * layers 0–2 drift in colour over a match, dawn → dusk → night). The six
 * stops are the title screen's sky tokens in its own order. */
const DAWN = Object.freeze(["#1B1B3A", "#4A2C5C", "#A63D5B", "#E86A3C", "#FFC24B", "#FFF1C9"]);
const NIGHT = Object.freeze(["#0A0A18", "#1A1226", "#2A1622", "#3A221A", "#4A3418", "#6A5A3A"]);
/** Where the title silhouettes sit below the horizon vs above it: in the
 * title composition they frame the bottom of the screen; on the battle
 * frame the playfield terrain owns that band, so the same ridges are
 * raised into the sky behind the horizon (one composition, re-framed). */
export const TITLE_BACKDROP_OFFSET = -110;
/** The mobile rim stroke is centered on the silhouette edge; the silhouette
 * fill covers its inner half, leaving a 1 px lit-side rim (style-bible §3.3). */
const MOBILE_RIM_WIDTH = 2;

// ── B46 — subtle animation: alive but calm ─────────────────────────────
// Every motion below is a pure function of `time` (seconds) and is exactly
// zero at time 0, so the still frame B45 composed is unchanged. The haze
// drifts (its washes breathe and its title bands wobble), the sun's glow
// breathes, and the parallax crawls — the background layers drift at
// different rates, so the frame is alive when it is still and quiet, and
// nothing bounces, spins or draws the eye (style-bible §4: the fight
// happens on layer 3; layers 0–2 and 4 are decoration).
/** Haze washes breathe ±6 % opacity (the atmosphere drifts). */
const HAZE_DRIFT = 0.06;
/** Radians per second for the haze/glow oscillation (a ~6-12 s breath). */
const HAZE_RATE = 0.5;
/** The title haze bands wobble ±2 px — the haze drifts, slowly. */
const HAZE_WOBBLE = 2;
/** The sun's glow breathes 8 % alpha (cos envelope: 1 at time 0). */
const GLOW_BREATH = 0.08;
/** Radians per second for the glow breath. */
const GLOW_RATE = 0.8;
/** The parallax crawls: px/s added to each decorative layer's x offset —
 * sky still, far slow, mid faster, playfield still (the fight never
 * drifts), near fastest. Different rates = the layers crawl apart. */
const CRAWL = Object.freeze([0, 0.5, 1.0, 0, 2.0]);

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

/**
 * The sky ramp colour: a PURE function of the match-progress value
 * (style-bible §4: "Layers 0–2 drift in colour over a match (dawn →
 * dusk → night) so a long match visibly progresses without any gameplay
 * change"). Deterministic — the same progress always yields the same
 * colour, so the drift is reproducible and cannot leak into the sim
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

const TITLE_LAYER_BY_KEY = Object.freeze(
  Object.fromEntries(TITLE_SILHOUETTES.map((layer) => [layer.key, layer])),
);
/** The title's far and mid ridges stand behind the playfield (layers 1
 * and 2). The near title figures are the foreground's job on the battle
 * frame (layer 4's own art), so only the two backdrop layers are reused. */
const TITLE_LAYER_FOR_BATTLE = Object.freeze([
  Object.freeze({ key: "far", index: 1 }),
  Object.freeze({ key: "mid", index: 2 }),
]);
const TITLE_HAZE_AFTER_INDEX = Object.freeze({ far: 1, mid: 2, near: 4 });

/**
 * Build the deterministic draw-command stream for `state` (plain data:
 * camera, terrain heightmap, mobiles, projectiles, match progress,
 * weather). Gameplay entities (terrain, mobiles, projectiles) are tagged
 * `gameplay: true` and drawn ONLY on the playfield pass (layer 3).
 */
export function buildFrame(state) {
  const {
    camera,
    progress = 0,
    weather = 0,
    time = 0,
    terrain,
    mobiles = [],
    projectiles = [],
  } = state;
  const lighting = createLighting({ sun: state.sun, weather });
  const stack = buildLayerStack({ camera, palette: TOKENS });
  const inFlight = projectiles.length > 0;
  const nearAlpha = nearLayerAlpha({ projectileInFlight: inFlight });
  const ramp = skyRampFor(progress);
  const t = terrainRender(terrain.heights, lighting);
  const keyColor = lighting.key.color;

  // The sky is the title screen's five-band gradient composition: each
  // band uses the same tokens and blend as art/src/title-art.js, drifted
  // by the match-progress ramp (at progress 0 it is the title's exact
  // gradient). The horizon closes on the key light's colour.
  const skyCommands = SKY_BANDS.map((band, i) => {
    const y0 = (band.top / 100) * 720;
    const y1 = ((band.top + band.height) / 100) * 720;
    return {
      kind: "gradient",
      gameplay: false,
      layer: 0,
      path: rectPath(y0, y1),
      from: ramp[i],
      to: band.keyLight ? keyColor : ramp[i + 1],
      band: band.key,
      token: band.token,
      toToken: band.to,
      y0,
      y1,
    };
  });
  // The title's cloud bands, reused at their own haze opacities.
  const cloudCommands = TITLE_CLOUDS.map((cloud) => ({
    kind: "fill",
    gameplay: false,
    layer: 0,
    path: cloud.path,
    fill: resolve("fill.haze"),
    alpha: cloud.opacity,
    cloud: cloud.name,
  }));

  const passes = stack.layers.map((layer) => {
    const commands = [];
    const alpha = layer.index === NEAR_INDEX ? nearAlpha : 1;
    if (layer.index === 0) {
      commands.push(...skyCommands);
      // The sun keeps its layer-0 art element (the title's sky glow) —
      // B46: the glow breathes (alpha oscillates around 1, zero drift at
      // time 0, so the still frame is B45's frame).
      commands.push({
        kind: "fill",
        gameplay: false,
        layer: 0,
        path: layer.elements[5].path,
        fill: resolve("sky.sunCore"),
        alpha: 1 - GLOW_BREATH * (0.5 - 0.5 * Math.cos(time * GLOW_RATE)),
      });
      commands.push(...cloudCommands);
    } else if (layer.index === PLAYFIELD_INDEX) {
      // The playfield: terrain, mobiles, projectiles — the only layer
      // that draws gameplay entities (the fight happens on layer 3).
      commands.push({ kind: "fill", gameplay: true, layer: 3, path: t.body, fill: resolve("fill.near") });
      commands.push({ kind: "stroke", gameplay: true, layer: 3, path: t.rim.path, stroke: t.rim.color, width: t.rim.width, side: t.rim.side });
      commands.push({ kind: "stroke", gameplay: true, layer: 3, path: t.bounce.path, stroke: resolve("fill.haze"), width: t.bounce.width, alpha: t.bounce.alpha });
      for (const m of mobiles) {
        const art = BY_TYPE_ID[m.typeId];
        const [vx, vy, vw, vh] = art.viewBox;
        const half = vw / 2;
        const litClip =
          lighting.side === "left"
            ? [vx, vy, half, vh]
            : [vx + half, vy, half, vh];
        // The silhouette's lit edge carries the key light's colour (never
        // a seat colour). Strokes are drawn BEFORE the fills, so the body
        // covers the inner half and the rim reads as a 1 px edge; accents
        // draw after, so the splash keeps its flat fill and keyline with
        // no rim light on top of it.
        for (const shape of art.shapes) {
          if (shape.role === "silhouette") {
            commands.push({
              kind: "stroke",
              gameplay: true,
              layer: 3,
              path: shape.path,
              stroke: lighting.key.color,
              width: MOBILE_RIM_WIDTH,
              at: [m.x, m.y],
              clipRect: litClip,
            });
          }
        }
        for (const shape of art.shapes) {
          if (shape.role === "accent") {
            // The signature splash: the mobile's shape, the player's hue,
            // bounded by the near-black keyline (style-bible §3.1).
            commands.push({ kind: "fill", gameplay: true, layer: 3, path: shape.path, fill: m.seatColor, at: [m.x, m.y] });
            commands.push({ kind: "stroke", gameplay: true, layer: 3, path: shape.path, stroke: KEYLINE, width: 1, at: [m.x, m.y] });
          } else {
            commands.push({ kind: "fill", gameplay: true, layer: 3, path: shape.path, fill: resolve(shape.fill), at: [m.x, m.y] });
          }
        }
      }
      for (const p of projectiles) {
        // Every projectile carries its own light — the brightest thing.
        commands.push({ kind: "fill", gameplay: true, layer: 3, path: dotPath(p.x, p.y, 6), fill: resolve("accent.neutral") });
      }
    } else {
      // Layers 1, 2 and 4: decorative art elements only — no gameplay
      // entity. Layer 4 (the near foreground) carries the fade alpha so
      // it can never hide a mobile in flight.
      for (const el of layer.elements) {
        commands.push({ kind: "fill", gameplay: false, layer: layer.index, path: el.path, fill: resolve(el.fill), alpha });
      }
      // The title screen's shaped ridges (far on layer 1, mid on layer 2)
      // stand behind the playfield in the same lit-rim language; they ride
      // the layer's own camera offset so parallax moves them.
      for (const entry of TITLE_LAYER_FOR_BATTLE) {
        if (entry.index !== layer.index) continue;
        const art = TITLE_LAYER_BY_KEY[entry.key];
        if (!art) continue;
        for (const shape of art.shapes) {
          commands.push({
            kind: "fill",
            gameplay: false,
            layer: layer.index,
            path: shape.path,
            fill: resolve(art.fill),
            at: [0, TITLE_BACKDROP_OFFSET],
            titleSilhouette: art.key,
            alpha,
          });
        }
        for (const rim of art.rims) {
          commands.push({
            kind: "stroke",
            gameplay: false,
            layer: layer.index,
            path: rim,
            stroke: keyColor,
            width: art.rimWidth,
            alpha: Math.min(alpha, art.rimOpacity),
            at: [0, TITLE_BACKDROP_OFFSET],
            titleSilhouette: art.key,
          });
        }
      }
    }
    return Object.freeze({
      index: layer.index,
      scroll: layer.scroll,
      role: layer.role,
      // B46: the parallax crawls — each decorative layer's x offset gains
      // its own crawl rate × time (zero at time 0; the playfield never
      // drifts, so the fight never moves).
      offset: [layer.offset[0] + CRAWL[layer.index] * time, layer.offset[1]],
      alpha,
      commands: Object.freeze(commands),
    });
  });

  // The title's atmospheric haze bands, same heights/opacities/treatment,
  // re-framed with the backdrop ridges. Drawn after the named layer.
  // B46: the haze drifts — the bands wobble ±2 px slowly (zero at time 0,
  // so the still frame is B45's frame); the washes between the layers
  // breathe their opacity (below).
  const titleHaze = TITLE_HAZE.map((band) => {
    const y = band.y + TITLE_BACKDROP_OFFSET + HAZE_WOBBLE * Math.sin(time * HAZE_RATE);
    return Object.freeze({
      key: band.key,
      after: band.after,
      afterIndex: TITLE_HAZE_AFTER_INDEX[band.after],
      y,
      height: band.height,
      opacity: band.opacity,
      token: "fill.haze",
      path: rectPath(y, y + band.height),
    });
  });

  return Object.freeze({
    passes: Object.freeze(passes),
    // B46: the between-layer washes breathe ±6 % opacity (zero drift at
    // time 0); the module's HAZE_BANDS data stays the static contract.
    haze: HAZE_BANDS.map((band) =>
      Object.freeze({
        ...band,
        opacity: band.opacity * (1 + HAZE_DRIFT * Math.sin(time * HAZE_RATE)),
      }),
    ),
    titleHaze: Object.freeze(titleHaze),
    backdropOffset: TITLE_BACKDROP_OFFSET,
    skyBands: SKY_BANDS,
    keyLightToken: TITLE_KEY_LIGHT,
    time,
  });
}

/** The world is 1280×720 (FULL_FRAME); a rim's `side` names the lit half. */
const HALF_W = 640;
const WORLD_H = 720;

function drawCommand(ctx, cmd) {
  const path = typeof Path2D === "function" ? new Path2D(cmd.path) : cmd.path;
  // Every command runs in its own saved context so a one-off alpha, a
  // translation or a clip can never leak into the next command.
  ctx.save();
  if (cmd.alpha !== undefined) ctx.globalAlpha = cmd.alpha;
  // The mobile body, its accent splash and its keyline carry their world
  // position on the command (`at`): translate for both fill and stroke so
  // they land on the same pixel and the body/keyline stay together.
  if (Array.isArray(cmd.at) && cmd.at.length === 2) {
    ctx.translate(cmd.at[0], cmd.at[1]);
  }
  // The terrain rim is stroked on the lit side only (style-bible §5):
  // clip the stroke to the half the key light names in `side`.
  if (cmd.kind === "stroke" && (cmd.side === "left" || cmd.side === "right")) {
    ctx.beginPath();
    if (cmd.side === "left") ctx.rect(0, 0, HALF_W, WORLD_H);
    else ctx.rect(HALF_W, 0, HALF_W, WORLD_H);
    ctx.clip();
  }
  // A mobile rim stroke is clipped to the lit half of its own viewBox
  // (local coordinates after the `at` translation).
  if (cmd.kind === "stroke" && Array.isArray(cmd.clipRect) && cmd.clipRect.length === 4) {
    ctx.beginPath();
    ctx.rect(cmd.clipRect[0], cmd.clipRect[1], cmd.clipRect[2], cmd.clipRect[3]);
    ctx.clip();
  }
  if (cmd.kind === "gradient") {
    // The title's sky ramp: a vertical linear-gradient band from its token
    // to the next stop. Contexts without createLinearGradient (the plain
    // command-stream test double) fall back to the band's first stop.
    if (
      typeof ctx.createLinearGradient === "function" &&
      typeof cmd.y0 === "number" &&
      typeof cmd.y1 === "number"
    ) {
      const grad = ctx.createLinearGradient(0, cmd.y0, 0, cmd.y1);
      grad.addColorStop(0, cmd.from);
      grad.addColorStop(1, cmd.to);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = cmd.from;
    }
    ctx.fill(path);
  } else if (cmd.kind === "fill") {
    ctx.fillStyle = cmd.fill;
    ctx.fill(path);
  } else {
    ctx.strokeStyle = cmd.stroke;
    ctx.lineWidth = cmd.width;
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

function drawTitleHaze(ctx, band) {
  ctx.save();
  ctx.globalAlpha = band.opacity;
  ctx.fillStyle = resolve("fill.haze");
  ctx.fill(typeof Path2D === "function" ? new Path2D(band.path) : band.path);
  ctx.restore();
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
  // B46 — the scene comes alive: the frame-loop (haze drift, glow breath,
  // parallax crawl) is OPT-IN — the platform provides a frame clock only
  // when the page asks for motion (?anim=1). The default page renders
  // B45's still frame, so the deterministic scenario runs (B33.6) stay
  // byte-identical; B46's probe loads ?anim=1 and captures the two frames
  // a second apart (C5). The loop's clock is the requestAnimationFrame
  // timestamp — the render path itself consults no clock or random source
  // (B24), and the simulation never sees the clock (style-bible §8).
  const search = typeof location !== "undefined" && location ? location.search : "";
  const canAnimate = animate ?? /(?:^|[?&])anim=1(?:&|$)/.test(search);
  let lastState = null;
  let t0 = 0;
  function render(state) {
    lastState = state;
    const frame = buildFrame(state);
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
        // The title's horizon haze treatment, after its named layer.
        for (const band of frame.titleHaze) {
          if (band.afterIndex === i) drawTitleHaze(ctx, band);
        }
      }
      ctx.restore();
      return frame;
  }
  // B46 — the frame clock: while the page asks for motion, the last state
  // is re-rendered with an advancing `time` (the haze drifts, the glow
  // breathes, the parallax crawls). The clock is the requestAnimationFrame
  // timestamp; render never mutates the state.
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
