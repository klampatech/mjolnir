// client/render/canvas2d.js
//
// Owned by B24 — THE default renderer (Canvas 2D), and the fallback
// (PLAN.md §2, style-bible §8).
//
// Pure draw-command model: buildFrame(state) turns plain data (camera,
// entities, palette) into a deterministic command stream; init(canvas)
// executes it on a 2D context (injectable for tests). No DOM type is an
// input, so a `?renderer=three` path cannot change the 2D output — the
// 2D path's output is identical with and without the flag (B24 criterion
// 10). The renderer never writes back into the simulation (style-bible
// §8) and consults no clock or random source (PLAN.md §2).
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
/** Sky ramp: dawn → night, drifted by match progress (style-bible §4:
 * layers 0–2 drift in colour over a match, dawn → dusk → night). */
const DAWN = Object.freeze(["#1B1B3A", "#4A2C5C", "#A63D5B", "#E86A3C", "#FFC24B", "#FFF1C9"]);
const NIGHT = Object.freeze(["#0A0A18", "#1A1226", "#2A1622", "#3A221A", "#4A3418", "#6A5A3A"]);
const FULL_FRAME = "M0 0 H1280 V720 H0 Z";
/** Cloud bands use the haze token at its mid alpha (B04: 12–20 %). */
const CLOUD_ALPHA = 0.16;
const FILL_COOL = "#4A3A5A"; // the weak fill's cool tone
/** The mobile rim stroke is centered on the silhouette edge; the silhouette
 * fill covers its inner half, leaving a 1 px lit-side rim (style-bible §3.3). */
const MOBILE_RIM_WIDTH = 2;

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

  const passes = stack.layers.map((layer) => {
    const commands = [];
    const alpha = layer.index === NEAR_INDEX ? nearAlpha : 1;
    if (layer.index === 0) {
      // Sky: the art layer's 8 elements — 5 gradient bands, the sun, 2
      // cloud bands — drawn with the drifting ramp colours.
      for (let i = 0; i < 5; i += 1) {
        commands.push({ kind: "fill", gameplay: false, layer: 0, path: layer.elements[i].path, fill: ramp[i] });
      }
      commands.push({ kind: "fill", gameplay: false, layer: 0, path: layer.elements[5].path, fill: ramp[5] });
      for (let i = 6; i < 8; i += 1) {
        commands.push({ kind: "fill", gameplay: false, layer: 0, path: layer.elements[i].path, fill: resolve("fill.haze"), alpha: CLOUD_ALPHA });
      }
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
    }
    return Object.freeze({
      index: layer.index,
      scroll: layer.scroll,
      role: layer.role,
      offset: layer.offset,
      alpha,
      commands: Object.freeze(commands),
    });
  });

  return Object.freeze({ passes: Object.freeze(passes), haze: HAZE_BANDS });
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
  if (cmd.kind === "fill") {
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

/**
 * The Canvas 2D renderer instance. `init(canvas)` (or an injected
 * `context`) returns `{ render(state) }`, which executes buildFrame's
 * command stream: each parallax pass translates by its camera offset,
 * layer 4 runs at the fade alpha, and the four haze bands wash between
 * the layer pairs. Render never mutates `state` (B24 criterion 12).
 */
export function init(canvas, { context } = {}) {
  const ctx =
    context ??
    (canvas && typeof canvas.getContext === "function"
      ? canvas.getContext("2d")
      : null);
  if (!ctx) throw new Error("canvas2d: no 2D context available");
  return Object.freeze({
    render(state) {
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
      }
      ctx.restore();
      return frame;
    },
  });
}

export default init;