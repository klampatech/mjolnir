// tests/b104-baked-layers-depth.test.mjs — B104: the scenes' baked layers
// and their depth.
//
// Criteria 1–10 from queue/b104-the-scenes-baked-layers-and-their-depth.md:
//  1. the far/front layers bake at 1/3, the middle at 1/2, and are drawn
//     scaled back up to 1760×720;
//  2. no canvas filter appears anywhere in the renderer;
//  3. layer geometry is 1760×720 with a 240 px left offset; world 1280×720;
//  4. the backlight haze is the theme sun colour, y 340→620, alpha 0→0.28
//     (Glacier 0.13), drawn between the middle layer and the playfield;
//  5. the ground rim line is the theme shadow colour, 2 px, alpha 0.4,
//     along the heightmap (so it follows a crater);
//  6. a surface prop is anchored to a terrain column and vanishes when
//     that column is carved; no parallax element is solid;
//  7. the front frame fades to 25 % while a shot is high/near the sides
//     or the Warden is firing, opaque otherwise;
//  8. Reduce motion (setting + media query) stops ambient loops and the
//     camera drift while shots still play;
//  9. parallax geometry is never derived from the simulation;
// 10. art/src/scenes/ exists, holds the six scenes + the Warden, and the
//     renderer resolves a scene by its id.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame, init } from "../client/render/canvas2d.js";
import {
  buildLayerStack,
  nearLayerAlpha,
  frontFrameShouldFade,
  backlightHazeFor,
  BACKLIGHT_HAZE,
  GROUND_RIM,
  FRONT_FRAME_MID_HEIGHT,
  FRONT_FRAME_NEAR_LEFT,
  FRONT_FRAME_NEAR_RIGHT,
  NEAR_FADE_ALPHA,
  LAYER_WIDTH,
  LAYER_HEIGHT,
  LAYER_LEFT_OFFSET,
  WORLD_WIDTH,
  WORLD_HEIGHT,
} from "../client/render/parallax.js";
import {
  BAKE_DIVISORS,
  BAKE_DIMENSIONS,
  BAKE_ROLE_BY_INDEX,
  bakeDimensions,
  bakeCacheInfo,
  clearBakeCache,
} from "../client/render/bake.js";
import { PALM } from "../art/src/stage-art.js";
import { MAPS, carveCrater, createTerrainForMap } from "../shared/terrain.js";
import { THEMES, THEME_BY_ID, themeFor } from "../art/src/themes/index.js";
import { resolve } from "../art/src/palette.js";
import {
  MOTION_TIMINGS,
  REDUCED_MOTION_ATTRIBUTE,
  REDUCED_MOTION_QUERY,
  prefersReducedMotion,
} from "../art/src/ui/motion.js";
import { buildRenderState } from "../client/app.js";
import {
  SCENES,
  LEVEL_SCENES,
  SCENE_BY_ID,
  WARDEN_SCENE_ID,
  sceneFor,
} from "../art/src/scenes/index.js";
import { PROP_SHAPES, placeProps, activeSurfaceProps } from "../art/src/scenes/props.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function fixture(overrides = {}) {
  return {
    camera: { x: 0, y: 0 },
    progress: 0,
    weather: 0,
    time: 0,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [],
    ...overrides,
  };
}

// ── a recording 2D context + canvas factory (node has no document) ─────────

function makeContext(events = []) {
  let fillStyle = null;
  let strokeStyle = null;
  let lineWidth = 0;
  let globalAlpha = 1;
  let lineDashOffset = 0;
  const ctx = {
    events,
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v) {
      fillStyle = v;
      events.push({ op: "fillStyle", value: v });
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v) {
      strokeStyle = v;
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(v) {
      lineWidth = v;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(v) {
      globalAlpha = v;
      events.push({ op: "globalAlpha", value: v });
    },
    get lineDashOffset() {
      return lineDashOffset;
    },
    set lineDashOffset(v) {
      lineDashOffset = v;
    },
    save() {
      events.push({ op: "save" });
    },
    restore() {
      events.push({ op: "restore" });
    },
    scale(x, y) {
      events.push({ op: "scale", x, y });
    },
    translate(x, y) {
      events.push({ op: "translate", x, y });
    },
    rotate(angle) {
      events.push({ op: "rotate", angle });
    },
    setTransform(...args) {
      events.push({ op: "setTransform", args });
    },
    clearRect(...args) {
      events.push({ op: "clearRect", args });
    },
    beginPath() {},
    rect(...args) {
      events.push({ op: "rect", args });
    },
    clip() {},
    setLineDash(dash) {
      events.push({ op: "setLineDash", dash });
    },
    createLinearGradient(x0, y0, x1, y1) {
      const grad = {
        kind: "linear-gradient",
        x0,
        y0,
        x1,
        y1,
        stops: [],
        addColorStop(offset, color) {
          this.stops.push({ offset, color });
        },
      };
      events.push({ op: "createLinearGradient", grad });
      return grad;
    },
    fill(path, rule) {
      events.push({ op: "fill", fillStyle, path, rule });
    },
    stroke(path) {
      events.push({ op: "stroke", strokeStyle, path });
    },
    drawImage(img, x, y, w, h) {
      events.push({ op: "drawImage", img, x, y, w, h });
    },
  };
  return ctx;
}

function makeCanvasFactory(created) {
  return (width, height) => {
    const events = [];
    const ctx = makeContext(events);
    const canvas = {
      width,
      height,
      events,
      getContext() {
        return ctx;
      },
    };
    created.push({ width, height, canvas });
    return canvas;
  };
}

// ── 1. the layers are baked small and drawn scaled back up ────────────────

test("B104.1 far and front bake at 1/3, middle at 1/2, and the renderer draws them scaled back up to 1760×720", () => {
  clearBakeCache();
  const created = [];
  const mainEvents = [];
  const mainCtx = makeContext(mainEvents);
  const renderer = init(null, {
    context: mainCtx,
    createCanvas: makeCanvasFactory(created),
  });
  const state = fixture({ theme: THEMES[0] });
  const frame = renderer.render(state);

  // Rounding: 1760/3 -> 587 whole pixels, 720/3 = 240; 1760/2 = 880, 720/2 = 360.
  assert.equal(Math.ceil(1760 / 3), 587);
  assert.deepEqual({ ...BAKE_DIMENSIONS.far }, { width: 587, height: 240 });
  assert.deepEqual({ ...BAKE_DIMENSIONS.mid }, { width: 880, height: 360 });
  assert.deepEqual({ ...BAKE_DIMENSIONS.front }, { width: 587, height: 240 });
  assert.deepEqual({ ...bakeDimensions(3) }, { width: 587, height: 240 });
  assert.deepEqual({ ...bakeDimensions(2) }, { width: 880, height: 360 });
  assert.deepEqual({ ...BAKE_DIVISORS }, { far: 3, mid: 2, front: 3 });
  assert.deepEqual({ ...BAKE_ROLE_BY_INDEX }, { 1: "far", 2: "mid", 4: "front" });
  // The pass metadata names the three baked layers and their divisors.
  const bakeMeta = frame.passes.map((p) => p.bake).filter(Boolean);
  assert.deepEqual(
    bakeMeta.map((b) => [b.role, b.divisor, b.width, b.height, b.themeId]),
    [
      ["far", 3, 587, 240, "sunset-dock"],
      ["mid", 2, 880, 360, "sunset-dock"],
      ["front", 3, 587, 240, "sunset-dock"],
    ],
  );

  // The offscreen canvases were created at the reduced sizes: the three
  // baked layer canvases (587×240, 880×360, 587×240), three 1760×720
  // upscaled layer caches and the two 1280×720 full-size composites the
  // renderer blits 1:1 per frame.
  const bakeCanvases = created.filter(
    (c) => (c.width === 587 && c.height === 240) || (c.width === 880 && c.height === 360),
  );
  assert.deepEqual(
    bakeCanvases.map((c) => [c.width, c.height]),
    [
      [587, 240],
      [880, 360],
      [587, 240],
    ],
  );
  const upscaledCanvases = created.filter((c) => c.width === 1760 && c.height === 720);
  assert.equal(upscaledCanvases.length, 3, "three full-size upscaled layer canvases");
  const composites = created.filter(
    (c) =>
      c.width === 1280 &&
      c.height === 720 &&
      !bakeCanvases.includes(c) &&
      !upscaledCanvases.includes(c),
  );
  assert.equal(composites.length, 2, "background + front-frame composites");
  for (const entry of bakeCanvases) {
    assert.ok(entry.canvas.events.some((e) => e.op === "scale"), "offscreen 1/k scale");
    assert.ok(entry.canvas.events.some((e) => e.op === "translate" && e.x === 240 && e.y === 0));
    const sc = entry.canvas.events.find((e) => e.op === "scale");
    const divisor = entry.width === 880 ? 1 / 2 : 1 / 3;
    assert.equal(sc.x, divisor);
    assert.equal(sc.y, divisor);
  }

  // Each reduced canvas is drawn scaled back up to the full 1760×720 layer
  // into its upscaled layer cache, then that cache is blitted at the 240 px
  // left offset into a composite (or the main context in animated frames),
  // and the main context blits the composites 1:1 each frame.
  const draws = created.flatMap((c) =>
    c.canvas.events
      .filter((e) => e.op === "drawImage")
      .map((e) => ({ owner: c, event: e })),
  );
  for (const entry of bakeCanvases) {
    const up = draws.find((item) => item.event.img === entry.canvas);
    assert.ok(up, "the reduced baked canvas is drawn scaled back up");
    assert.equal(up.owner.width, LAYER_WIDTH);
    assert.equal(up.owner.height, LAYER_HEIGHT);
    assert.equal(up.event.x, 0);
    assert.equal(up.event.y, 0);
    assert.equal(up.event.w, LAYER_WIDTH);
    assert.equal(up.event.h, LAYER_HEIGHT);
  }
  for (const entry of upscaledCanvases) {
    const blit = draws.find((item) => item.event.img === entry.canvas);
    assert.ok(blit, "the upscaled layer cache is blitted at the layer offset");
    assert.equal(blit.event.x, -LAYER_LEFT_OFFSET);
    assert.equal(blit.event.y, 0);
    assert.equal(blit.event.w, LAYER_WIDTH);
    assert.equal(blit.event.h, LAYER_HEIGHT);
  }
  const images = mainEvents.filter((e) => e.op === "drawImage");
  assert.equal(images.length, 2, "background + front composite drawn per frame");
  for (const img of images) {
    assert.equal(img.x, 0);
    assert.equal(img.y, 0);
    assert.equal(img.w, 1280);
    assert.equal(img.h, 720);
    assert.ok(composites.some((c) => c.canvas === img.img), "a full-size composite");
  }

  // The bake is a module-level cache keyed by the theme id: a second render
  // of the same theme creates no new canvases; another theme adds one key.
  const beforeSecond = created.length;
  renderer.render(state);
  assert.equal(created.length, beforeSecond, "cached by theme id");
  let cache = bakeCacheInfo();
  assert.equal(cache.length, 1);
  assert.equal(cache[0].themeId, "sunset-dock");
  assert.deepEqual(
    cache[0].layers.map((l) => [l.role, l.divisor, l.width, l.height]),
    [
      ["far", 3, 587, 240],
      ["mid", 2, 880, 360],
      ["front", 3, 587, 240],
    ],
  );
  renderer.render(fixture({ theme: THEMES[2] }));
  assert.equal(created.length, beforeSecond + 8, "a new theme bakes its own layers + upscales + composites");
  cache = bakeCacheInfo();
  assert.deepEqual(cache.map((c) => c.themeId), ["sunset-dock", "glacier"]);
  clearBakeCache();
  assert.equal(bakeCacheInfo().length, 0);
});

// ── 2. no canvas blur filter ──────────────────────────────────────────────

test("B104.2 there is no canvas blur filter anywhere in the renderer (ctx.filter / filter = on a context)", () => {
  const files = [
    ...readdirSync(join(ROOT, "client", "render"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => `client/render/${f}`),
    ...readdirSync(join(ROOT, "art", "src", "parallax"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => `art/src/parallax/${f}`),
    ...readdirSync(join(ROOT, "art", "src", "scenes"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => `art/src/scenes/${f}`),
  ];
  for (const file of files) {
    const src = read(file);
    assert.doesNotMatch(src, /\b(?:ctx|context)\.filter\b/, `${file} names ctx.filter`);
    assert.doesNotMatch(src, /\b(?:ctx|context)\.filter\s*=/, `${file} sets ctx.filter`);
    assert.doesNotMatch(src, /(?:^|[^\w.])filter\s*=\s*["']?blur/i, `${file} sets a blur filter`);
  }
  // Rendered commands carry no blur/filter either.
  const frame = buildFrame(fixture({ mobiles: [{ id: "m", typeId: 0, x: 249, y: 388 }] }));
  for (const pass of frame.passes) {
    for (const cmd of pass.commands) {
      assert.equal(cmd.filter, undefined, `${cmd.sceneRole}: no filter field`);
      assert.ok(!cmd.blur || cmd.blur === 0, `${cmd.sceneRole}: no blur`);
    }
  }
});

// ── 3. layer geometry ─────────────────────────────────────────────────────

test("B104.3 layer geometry is 1760×720 with a 240 px left offset; the world stays 1280×720", () => {
  assert.equal(WORLD_WIDTH, 1280);
  assert.equal(WORLD_HEIGHT, 720);
  assert.equal(LAYER_WIDTH, 1760);
  assert.equal(LAYER_HEIGHT, 720);
  assert.equal(LAYER_LEFT_OFFSET, 240);
  // 1.45× scroll × ±90 px camera travel = ±130.5 px < the 240 px margin.
  assert.ok(240 >= 1.45 * 90, "slides the full camera travel without a gap");
  const stack = buildLayerStack({ camera: { x: 0, y: 0 }, palette: {}, theme: THEMES[0] });
  for (const layer of stack.layers) {
    assert.equal(layer.geometry.width, 1760);
    assert.equal(layer.geometry.height, 720);
    assert.equal(layer.geometry.leftOffset, 240);
    assert.equal(layer.geometry.worldWidth, 1280);
    assert.equal(layer.geometry.worldHeight, 720);
  }
  // The frame's sky stays the 1280×720 world.
  const frame = buildFrame(fixture({ theme: THEMES[0] }));
  const sky = frame.passes[0].commands.find((c) => c.sceneRole === "sky-gradient");
  assert.match(sky.path, /^M0 0 H1280 V720 H0 Z$/);
});

// ── 4. the backlight haze ─────────────────────────────────────────────────

test("B104.4 the backlight haze is the theme's sun colour, y 340→620, alpha 0→0.28 (Glacier 0.13), drawn between middle and playfield", () => {
  assert.equal(BACKLIGHT_HAZE.y0, 340);
  assert.equal(BACKLIGHT_HAZE.y1, 620);
  assert.equal(BACKLIGHT_HAZE.maxAlpha, 0.28);
  assert.equal(BACKLIGHT_HAZE.glacierMaxAlpha, 0.13);
  assert.deepEqual([...BACKLIGHT_HAZE.between], [2, 3]);
  for (const theme of THEMES) {
    const frame = buildFrame(fixture({ theme }));
    const haze = frame.backlightHaze;
    assert.equal(haze.role, "backlight-haze");
    assert.equal(haze.color, theme.sun, `${theme.id}: the theme's sun colour`);
    assert.equal(haze.theme, theme.id);
    assert.equal(haze.y0, 340);
    assert.equal(haze.y1, 620);
    assert.deepEqual(
      haze.stops.map((s) => [s.offset, s.alpha]),
      [
        [0, 0],
        [1, theme.id === "glacier" ? 0.13 : 0.28],
      ],
    );
    assert.deepEqual([...haze.between], [2, 3]);
    assert.deepEqual(backlightHazeFor(theme), haze);
  }
  assert.equal(backlightHazeFor(THEME_BY_ID.glacier).maxAlpha, 0.13);
  assert.equal(backlightHazeFor(THEME_BY_ID["sunset-dock"]).maxAlpha, 0.28);

  // Runtime order: the gradient is created in the cached background
  // composite, after the middle layer's palm (pass 2) and before the
  // playfield's terrain body (pass 3, drawn on the main context after the
  // background composite is blitted) — behind the terrain.
  clearBakeCache();
  const created = [];
  const events = [];
  const ctx = makeContext(events);
  init(null, { context: ctx, createCanvas: makeCanvasFactory(created) }).render(
    fixture({ theme: THEME_BY_ID.glacier }),
  );
  const background = created.find((c) =>
    c.canvas.events.some(
      (e) => e.op === "createLinearGradient" && e.grad.y0 === 340 && e.grad.y1 === 620,
    ),
  );
  assert.ok(background, "the background composite carries the backlight gradient");
  const bgEvents = background.canvas.events;
  const gradient = bgEvents.find(
    (e) => e.op === "createLinearGradient" && e.grad.y0 === 340 && e.grad.y1 === 620,
  );
  assert.ok(gradient, "the backlight gradient spans y 340..620");
  // B120: the glacier scene owns its middle layer (sceneWithArt), so the
  // shared palm is not in the composite; the ordering claim (middle drawn
  // before the haze, haze before the playfield) is pinned on the first
  // middle fill preceding the haze gradient creation.
  const firstFill = bgEvents.findIndex((e) => e.op === "fill");
  const hazeCreate = bgEvents.findIndex(
    (e) => e.op === "createLinearGradient" && e.grad.y0 === 340 && e.grad.y1 === 620,
  );
  assert.ok(firstFill >= 0, "the middle layer is drawn into the background composite");
  assert.ok(firstFill < hazeCreate, "the middle layer is drawn before the backlight haze");
  const backlightFill = bgEvents.findIndex(
    (e) =>
      e.op === "fill" &&
      e.fillStyle === gradient.grad &&
      typeof e.path === "string" &&
      e.path === backlightHazeFor(THEME_BY_ID.glacier).path,
  );
  assert.ok(backlightFill > firstFill, "backlight after the middle layer");
  // The background composite (with the backlight haze) is blitted before
  // the playfield terrain body is drawn.
  const bgBlit = events.findIndex(
    (e) => e.op === "drawImage" && e.img === background.canvas,
  );
  const terrainFill = events.findIndex(
    (e) =>
      e.op === "fill" &&
      e.fillStyle === resolve("fill.near") &&
      typeof e.path === "string" &&
      e.path.startsWith("M0 720 L0 "),
  );
  assert.ok(bgBlit >= 0, "the background composite is drawn");
  assert.ok(terrainFill > bgBlit, "backlight before the playfield (behind terrain)");
  // The theme's sun colour drives the stops (Glacier's 0.13 => alpha 0x21).
  assert.equal(gradient.grad.stops[0].offset, 0);
  assert.equal(gradient.grad.stops[0].color, `${THEME_BY_ID.glacier.sun}00`);
  assert.equal(gradient.grad.stops[1].offset, 1);
  assert.equal(gradient.grad.stops[1].color, `${THEME_BY_ID.glacier.sun}21`);
  clearBakeCache();
});

// ── 5. the ground rim line ────────────────────────────────────────────────

test("B104.5 the ground rim line is the theme's shadow colour, 2 px, alpha 0.4, along the surface, and follows a crater", () => {
  assert.equal(GROUND_RIM.sceneRole, "ground-rim");
  assert.equal(GROUND_RIM.width, 2);
  assert.equal(GROUND_RIM.alpha, 0.4);
  for (const map of MAPS) {
    const theme = themeFor(map.theme);
    const frame = buildFrame(
      fixture({ stage: map.id, theme, terrain: { heights: map.heights } }),
    );
    const rim = frame.passes[3].commands.find((c) => c.sceneRole === "ground-rim");
    assert.ok(rim, `${map.id}: the rim line is drawn`);
    assert.equal(rim.kind, "stroke");
    assert.equal(rim.gameplay, true);
    assert.equal(rim.layer, 3);
    assert.equal(rim.stroke, theme.shadow, `${map.id}: the theme's shadow colour`);
    assert.equal(rim.width, 2);
    assert.equal(rim.alpha, 0.4);
    const surface = frame.passes[3].commands.find((c) => c.sceneRole === "terrain-rim");
    assert.equal(rim.path, surface.path, `${map.id}: along the surface polyline`);
    assert.equal(rim.side, undefined, `${map.id}: the rim line follows the whole surface`);
    // The colour changes with the map's theme.
    assert.equal(rim.stroke, THEME_BY_ID[map.theme].shadow);
  }
  // It is drawn from the heightmap: a carved crater moves the rim path.
  const terrain = createTerrainForMap("hollow");
  const beforeFrame = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] } }),
  );
  const before = beforeFrame.passes[3].commands.find((c) => c.sceneRole === "ground-rim");
  const col = 60;
  const oldHeight = terrain.heights[col];
  carveCrater(terrain, { col, row: oldHeight }, 4, 12345);
  const newHeight = terrain.heights[col];
  assert.ok(newHeight > oldHeight, "the crater lowered the surface");
  const afterFrame = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] } }),
  );
  const after = afterFrame.passes[3].commands.find((c) => c.sceneRole === "ground-rim");
  assert.notEqual(after.path, before.path, "the rim line moved with the crater");
  assert.ok(after.path.includes(`L${col * 10} ${newHeight * 10}`));
});

// ── 6. surface props belong to a column and vanish when carved ─────────────

test("B104.6 a surface prop belongs to a terrain column and vanishes when that column is carved; no parallax element is ever solid", () => {
  const scene = sceneFor("sunset-dock");
  assert.ok(scene && scene.props.length >= 1, "the scene carries a prop recipe");
  const terrain = createTerrainForMap("hollow");
  const placed = placeProps(scene.props, terrain.heights);
  assert.equal(placed.length, scene.props.length);
  const first = placed[0];
  assert.equal(first.baseHeight, terrain.heights[first.column]);
  assert.equal(first.solid, false);
  assert.ok(PROP_SHAPES[first.shape], "a known prop shape");

  const frame = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const props = frame.passes[3].commands.filter((c) => c.sceneRole === "surface-prop");
  assert.equal(props.length, placed.length);
  for (const cmd of props) {
    assert.equal(cmd.kind, "fill");
    assert.equal(cmd.gameplay, false);
    assert.equal(cmd.solid, false, "a surface prop is never solid");
    assert.equal(cmd.layer, 3);
    assert.equal(cmd.fill, resolve("fill.near"));
    const prop = placed.find((p) => p.id === cmd.propId);
    assert.ok(prop);
    assert.equal(cmd.column, prop.column);
    assert.equal(cmd.at[0], prop.column * 10 + prop.offsetX);
    assert.equal(cmd.at[1], terrain.heights[prop.column] * 10);
  }

  // Carve the first prop's column: that prop is gone; its neighbours stay.
  const col = first.column;
  const oldHeight = terrain.heights[col];
  carveCrater(terrain, { col, row: oldHeight }, 4, 4242);
  assert.notEqual(terrain.heights[col], oldHeight, "the column's height changed");
  const active = activeSurfaceProps(placed, terrain.heights);
  assert.ok(!active.some((p) => p.column === col), "the carved column's prop is gone");
  const afterFrame = buildFrame(
    fixture({ terrain: { heights: [...terrain.heights] }, surfaceProps: placed }),
  );
  const afterProps = afterFrame.passes[3].commands.filter(
    (c) => c.sceneRole === "surface-prop",
  );
  assert.ok(!afterProps.some((c) => c.column === col), "the prop vanished with its column");
  assert.ok(afterProps.length >= 1, "props on untouched columns remain");
  for (const cmd of afterProps) {
    const prop = placed.find((p) => p.id === cmd.propId);
    assert.equal(cmd.at[1], terrain.heights[prop.column] * 10, "still sitting on its column");
  }

  // Background scenery is never solid: no layer, no parallax element and no
  // parallax command is solid, and shared/ never imports the scenery.
  const stack = buildLayerStack({ camera: { x: 0, y: 0 }, palette: {}, theme: THEMES[0] });
  for (const layer of stack.layers) {
    assert.equal(layer.solid, false, `layer ${layer.index} is not solid`);
    for (const el of layer.elements ?? []) {
      assert.notEqual(el.solid, true, `${el.name} is not solid`);
      assert.notEqual(el.collidable, true);
    }
  }
  const frame2 = buildFrame(fixture({ camera: { x: 40, y: 0 }, theme: THEMES[0] }));
  for (const pass of frame2.passes) {
    assert.equal(pass.solid, false, `pass ${pass.index} is not solid`);
    if (pass.index !== 3) {
      for (const cmd of pass.commands) {
        assert.notEqual(cmd.gameplay, true, `pass ${pass.index} draws no gameplay`);
        assert.notEqual(cmd.solid, true, `pass ${pass.index} command is not solid`);
      }
    }
  }
  for (const sceneEntry of SCENES) {
    assert.equal(sceneEntry.solid, false, `${sceneEntry.id} scenery is not solid`);
  }
  for (const map of MAPS) {
    const frame3 = buildFrame(
      fixture({ stage: map.id, theme: themeFor(map.theme), terrain: { heights: map.heights } }),
    );
    for (const pass of frame3.passes) {
      for (const cmd of pass.commands) {
        if (pass.index !== 3) assert.notEqual(cmd.solid, true, `${map.id} ${cmd.sceneRole} is solid`);
      }
    }
  }
  for (const file of readdirSync(join(ROOT, "shared")).filter((f) => f.endsWith(".js"))) {
    const src = read(`shared/${file}`);
    assert.ok(!/art\/src\/(?:parallax|scenes)/.test(src), `shared/${file} does not read scenery`);
  }
  // buildRenderState anchors the scene's props to the map's original heights.
  const render = buildRenderState({ mapId: "hollow" });
  assert.ok(Array.isArray(render.surfaceProps) && render.surfaceProps.length >= 1);
  for (const prop of render.surfaceProps) assert.equal(prop.solid, false);
});

// ── 7. the front frame fades to 25 % ──────────────────────────────────────

test("B104.7 the front frame fades to 25 % while a shot is high (above mid-height), near the sides (x<180 or x>1100), or the Warden is firing — and is opaque otherwise", () => {
  assert.equal(FRONT_FRAME_MID_HEIGHT, 360);
  assert.equal(FRONT_FRAME_NEAR_LEFT, 180);
  assert.equal(FRONT_FRAME_NEAR_RIGHT, 1100);
  assert.equal(NEAR_FADE_ALPHA, 0.25);

  const alphaFor = (overrides) =>
    buildFrame(fixture(overrides)).passes[4].alpha;

  // Opaque: no shot, no Warden firing.
  assert.equal(alphaFor({ projectiles: [] }), 1.0);
  // High: above the frame's mid-height (y = 360).
  assert.equal(alphaFor({ projectiles: [{ id: "p", x: 640, y: 359 }] }), 0.25);
  assert.equal(alphaFor({ projectiles: [{ id: "p", x: 640, y: 360 }] }), 1.0);
  // Near the sides: x < 180 or x > 1100.
  assert.equal(alphaFor({ projectiles: [{ id: "p", x: 179, y: 500 }] }), 0.25);
  assert.equal(alphaFor({ projectiles: [{ id: "p", x: 180, y: 500 }] }), 1.0);
  assert.equal(alphaFor({ projectiles: [{ id: "p", x: 1100, y: 500 }] }), 1.0);
  assert.equal(alphaFor({ projectiles: [{ id: "p", x: 1101, y: 500 }] }), 0.25);
  // Low and central: opaque.
  assert.equal(alphaFor({ projectiles: [{ id: "p", x: 640, y: 500 }] }), 1.0);
  // The Warden firing fades the frame even with no shot in the air.
  assert.equal(alphaFor({ projectiles: [], wardenFiring: true }), 0.25);
  assert.equal(alphaFor({ projectiles: [], warden: { firing: true } }), 0.25);
  // The pure helpers agree.
  assert.equal(frontFrameShouldFade({ projectiles: [{ x: 640, y: 200 }] }), true);
  assert.equal(frontFrameShouldFade({ projectiles: [{ x: 640, y: 500 }] }), false);
  assert.equal(frontFrameShouldFade({ wardenFiring: true }), true);
  assert.equal(nearLayerAlpha({ projectiles: [{ x: 640, y: 500 }] }), 1.0);
  assert.equal(nearLayerAlpha({ projectiles: [{ x: 640, y: 200 }] }), 0.25);
  assert.equal(nearLayerAlpha({ wardenFiring: true }), 0.25);
  // The legacy B24 flag still works.
  assert.equal(nearLayerAlpha({ projectileInFlight: true }), 0.25);
  assert.equal(nearLayerAlpha({ projectileInFlight: false }), 1.0);
  // A frame carries the fade state.
  const faded = buildFrame(fixture({ projectiles: [{ id: "p", x: 640, y: 200 }] }));
  assert.equal(faded.frontFrame.alpha, 0.25);
  assert.equal(faded.frontFrame.wardenFiring, false);
  // buildRenderState passes the Warden-firing override through.
  const render = buildRenderState({}, { wardenFiring: true });
  const renderFrame = buildFrame(render);
  assert.equal(renderFrame.frontFrame.wardenFiring, true);
  assert.equal(renderFrame.passes[4].alpha, 0.25);
});

// ── 8. Reduce motion ──────────────────────────────────────────────────────

test("B104.8 Reduce motion (setting + media query) stops ambient loops and camera drift; shots still play", () => {
  const withMotion = fixture({
    time: 5,
    mobiles: [{ id: "m", typeId: 0, x: 249, y: 388, facing: "right" }],
  });
  const reduced = buildFrame({ ...withMotion, reduceMotion: true });
  const reducedAtZero = buildFrame({ ...withMotion, time: 0, reduceMotion: true });
  assert.deepEqual(reduced, reducedAtZero, "Reduce motion stops every ambient loop");

  // Ambient loops are frozen (B118: the Sunset dock scene's own live layer —
  // sun rays, reflection, swinging crate, crossing gulls, air motes and the
  // front lanterns — matches the time-0 still exactly), and the camera crawl.
  const glint = reduced.passes[2].commands.find((c) => c.sceneRole === "water-glint");
  const glintZero = reducedAtZero.passes[2].commands.find((c) => c.sceneRole === "water-glint");
  assert.ok(glint, "the reflection glint exists");
  assert.deepEqual(glint.translate, glintZero.translate, "reflection shimmer stopped");
  const glintLive = reduced.passes[2].commands.find((c) => c.sceneRole === "water-glint");
  assert.ok(glintLive && glintLive.live === true, "the reflection glints exist");
  const crate = reduced.passes[2].commands.find(
    (c) => c.sceneRole === "dock-crate" && c.part === "crate",
  );
  assert.ok(crate && crate.live === true, "the swinging crate exists");
  const gull = reduced.passes[2].commands.find((c) => c.sceneRole === "dock-gull");
  assert.ok(gull && gull.live === true, "the gulls exist");
  const mote = reduced.passes[2].commands.find((c) => c.sceneRole === "air-mote");
  assert.ok(mote && mote.live === true, "the air motes exist");
  const lantern = reduced.passes[4].commands.find((c) => c.sceneRole === "lantern");
  assert.ok(lantern && lantern.live === true, "the front lanterns exist");
  // The camera drift (crawl) is zero with Reduce motion: with the camera at
  // rest, every offset is zero even at t = 5.
  assert.deepEqual(
    reduced.passes.map((p) => p.offset[0]),
    [0, 0, 0, 0, 0],
    "camera drift stopped",
  );
  // Haze drift is zero at the baseline opacities.
  assert.deepEqual(reduced.haze.map((b) => b.opacity), [0.2, 0.16, 0.12, 0.08]);
  // The same state without Reduce motion does move.
  const moving = buildFrame(withMotion);
  assert.notEqual(moving.passes[4].offset[0], 0, "the crawl runs without Reduce motion");
  assert.notEqual(moving.haze[0].opacity, 0.2, "the haze drifts without Reduce motion");

  // Shots still play: the shot's recoil/kick/flash and the projectile's own
  // animation are pure functions of their playback clock, not the ambient
  // time, so Reduce motion does not freeze them.
  const shotState = {
    reduceMotion: true,
    time: 5,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [{ id: "m", typeId: 0, x: 249, y: 388, facing: "right" }],
    shotFx: { typeId: 0, since: 0.2 },
  };
  const shotFrame = buildFrame(shotState);
  const flash = shotFrame.passes[3].commands.find((c) => c.sceneRole === "mobile-flash");
  assert.ok(flash, "the muzzle flash plays under Reduce motion");
  assert.ok(flash.alpha > 0, "the flash is lit");
  const restFrame = buildFrame({ ...shotState, shotFx: { typeId: 0, since: 0 } });
  const restFlash = restFrame.passes[3].commands.find((c) => c.sceneRole === "mobile-flash");
  assert.ok(restFlash);
  assert.notEqual(flash.flashCenter.x, restFlash.flashCenter.x, "the flash travels");
  // The shell's motion plays from its playback seconds.
  const shellState = {
    reduceMotion: true,
    time: 5,
    terrain: { heights: new Array(128).fill(40) },
    mobiles: [],
    projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0.4 }],
  };
  const shellMoving = buildFrame(shellState);
  const shellRest = buildFrame({
    ...shellState,
    projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0 }],
  });
  const shellCmd = (f) => f.passes[3].commands.find((c) => c.sceneRole === "projectile");
  assert.ok(shellCmd(shellMoving));
  assert.notDeepEqual(shellCmd(shellMoving), shellCmd(shellRest), "the shell animates under Reduce motion");

  // The setting (data-reduce-motion="true") works through init().
  const minimalCtx = makeContext([]);
  const prevDocument = globalThis.document;
  try {
    globalThis.document = {
      documentElement: {
        getAttribute: (name) =>
          name === REDUCED_MOTION_ATTRIBUTE ? "true" : null,
      },
    };
    const frame = init(null, { context: minimalCtx }).render(
      fixture({ time: 5, theme: THEMES[0] }),
    );
    assert.equal(frame.reduceMotion, true, "the setting turns Reduce motion on");
    assert.deepEqual(frame.passes.map((p) => p.offset[0]), [0, 0, 0, 0, 0]);
  } finally {
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }
  // The media query works through prefersReducedMotion and init().
  assert.equal(
    prefersReducedMotion({ matchMedia: (q) => ({ matches: q === REDUCED_MOTION_QUERY }) }),
    true,
  );
  assert.equal(
    prefersReducedMotion({ matchMedia: () => ({ matches: false }) }),
    false,
  );
  const prevMatchMedia = globalThis.matchMedia;
  try {
    globalThis.matchMedia = (q) => ({ matches: q === REDUCED_MOTION_QUERY });
    const frame = init(null, { context: makeContext([]) }).render(
      fixture({ time: 5, theme: THEMES[0] }),
    );
    assert.equal(frame.reduceMotion, true, "the media query turns Reduce motion on");
    globalThis.matchMedia = () => ({ matches: false });
    const movingFrame = init(null, { context: makeContext([]) }).render(
      fixture({ time: 5, theme: THEMES[0] }),
    );
    assert.equal(movingFrame.reduceMotion, false);
  } finally {
    if (prevMatchMedia === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = prevMatchMedia;
  }
  // Both mechanisms exist in the stylesheet too.
  const css = read("client/styles.css");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /\[data-reduce-motion="true"\]/);
  assert.equal(MOTION_TIMINGS.palmSway, 7);
});

// ── 9. parallax geometry is never derived from the simulation ─────────────

test("B104.9 parallax geometry carries no gameplay state: the camera offset shifts where a layer is drawn, never what it contains", () => {
  const a = buildFrame(fixture({ camera: { x: 10, y: 5 }, theme: THEMES[0] }));
  const b = buildFrame(fixture({ camera: { x: -80, y: 12 }, theme: THEMES[0] }));
  for (const index of [0, 1, 2, 4]) {
    assert.deepEqual(
      a.passes[index].commands.map((c) => c.path).join("|"),
      b.passes[index].commands.map((c) => c.path).join("|"),
      `layer ${index}: geometry does not change with the camera`,
    );
    assert.equal(a.passes[index].bake?.themeId ?? null, b.passes[index].bake?.themeId ?? null);
  }
  assert.notDeepEqual(a.passes.map((p) => p.offset), b.passes.map((p) => p.offset));
  // Terrain, mobiles and projectiles do not leak into the decorative layers.
  const busy = buildFrame(
    fixture({
      camera: { x: 61, y: 0 },
      theme: THEMES[0],
      terrain: { heights: new Array(128).fill(30) },
      mobiles: [{ id: "m", typeId: 0, x: 249, y: 388 }],
      projectiles: [{ id: "p", typeId: 0, x: 500, y: 200, seconds: 0.2 }],
    }),
  );
  for (const index of [0, 1, 2, 4]) {
    assert.ok(
      busy.passes[index].commands.every((c) => !c.gameplay && c.solid !== true),
      `layer ${index}: no gameplay entity`,
    );
  }
  // The decorative module sources import no shared/ game state.
  for (const file of [
    "client/render/parallax.js",
    "client/render/bake.js",
    "client/render/props.js",
    ...readdirSync(join(ROOT, "art", "src", "scenes"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => `art/src/scenes/${f}`),
  ]) {
    assert.ok(!/from\s+["'][^"']*shared\//.test(read(file)), `${file} imports shared/`);
  }
});

// ── 10. the scene system's home exists and resolves scenes by id ──────────

test("B104.10 art/src/scenes/ exists, holds the eleven level scenes (B148: one slot per theme) and the Warden, and the renderer resolves a scene by its id", () => {
  const dir = join(ROOT, "art", "src", "scenes");
  assert.ok(existsSync(dir), "art/src/scenes/ exists");
  for (const name of [
    "sunset-dock.js",
    "moonlit-jungle.js",
    "glacier.js",
    "lava-cavern.js",
    "toxic-swamp.js",
    "neon-dusk.js",
    "rosewreck-shore.js",
    "terracotta-noon.js",
    "windmill-meadow.js",
    "starfall-crater.js",
    "iron-headframe.js",
    "warden.js",
    "index.js",
  ]) {
    assert.ok(existsSync(join(dir, name)), `${name} exists`);
  }
  assert.equal(LEVEL_SCENES.length, 11, "eleven level scenes, one per theme (B148)");
  assert.equal(SCENES.length, 12, "eleven level scenes + the Warden");
  assert.equal(WARDEN_SCENE_ID, "warden");
  assert.equal(SCENE_BY_ID.warden.id, "warden");
  assert.equal(THEMES.length, 11, "eleven generated themes (B147)");
  for (const theme of THEMES) {
    const scene = sceneFor(theme.id);
    if (scene) {
      assert.equal(scene.id, theme.id);
      assert.equal(scene.theme, theme.id);
      assert.equal(scene.kind, "level");
      assert.equal(scene.solid, false);
    } else {
      assert.equal(LEVEL_SCENES.some((s) => s.theme === theme.id), false);
    }
  }
  for (const scene of LEVEL_SCENES) {
    assert.ok(sceneFor(scene.theme), `scene ${scene.theme} resolves by id`);
  }
  assert.equal(sceneFor("sunset-dock").id, "sunset-dock");
  assert.equal(sceneFor("Warden").id, "warden");
  assert.equal(sceneFor({ id: "glacier" }).id, "glacier");
  assert.equal(sceneFor("no-such-scene"), null);

  // The renderer resolves the scene by id — the frame carries the resolved
  // scene, and an explicit sceneId wins when it names a known scene.
  for (const theme of THEMES) {
    const frame = buildFrame(fixture({ theme }));
    assert.equal(frame.scene, theme.id);
  }
  assert.equal(buildFrame(fixture({ theme: THEMES[0], sceneId: "glacier" })).scene, "glacier");
  assert.equal(buildFrame(fixture({ theme: THEMES[0], sceneId: "warden" })).scene, "warden");
  // Unknown ids fall back to the theme's scene, never crash.
  assert.equal(buildFrame(fixture({ theme: THEMES[0], sceneId: "nope" })).scene, THEMES[0].id);
  // The layout's deferred list no longer defers the directory (it landed).
  const layout = read("scripts/check-layout.mjs");
  assert.ok(!/"art\/src\/scenes":\s*"B104"/.test(layout), "art/src/scenes is no longer deferred");
  assert.ok(existsSync(dir));
});
