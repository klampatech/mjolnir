// tests/b98-mobile-parts.test.mjs — B98: the mobile is drawn in its own
// colours, and the drop shadow follows the WHOLE silhouette.
//
// The pack's rule (art/pack/roster-2026-12-29/DESIGN-NOTES.md):
//
//   "Drop shadow: draw the legs, wheels, barrel and hull (not accents or
//    muzzle flash) in the level's shadow color at +2.5, -2.5, then draw
//    the mobile on top."
//
// The shadow is a COPY of the character's silhouette. It never REPLACES a
// part of the character: before B98 the battle renderer painted the
// mobility layer and the barrel ONLY as the shadow, so the characters
// arrived with no legs, no wheels, no treads and no gun — a cream ghost
// standing in for them — and the hull had no shadow copy at all, so the
// shadow did not follow the overall shape.
//
// This test asserts the command stream for ALL SIXTEEN mobiles:
//   1. the shadow copy carries the mobility, the barrel AND the hull;
//   2. the mobility, the barrel and the hull are ALSO drawn live, in the
//      pack's own colours (the near-black fills, the signature accent);
//   3. no shadow command ever carries the accent colour.

import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildFrame } from "../client/render/canvas2d.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { resolve } from "../art/src/palette.js";
import LEVEL_THEMES from "../art/pack/roster-2026-12-29/level-themes.json" with { type: "json" };

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/** One mobile on the map, as the renderer sees it. */
function fixture(mobiles) {
  return {
    camera: { x: 0, y: 0 },
    terrain: { heights: [] },
    mobiles,
    stage: "hollow",
  };
}

function commandsFor(typeId, facing = "right") {
  const frame = buildFrame(
    fixture([{ id: `m${typeId}`, typeId, x: 120, y: 100, facing }]),
  );
  return frame.passes.flatMap((pass) => pass.commands);
}

/** Every distinct shape path in a part group (the mobility tree, the
 * barrel, the body), flattened out of the nested part nodes. */
function shapePaths(nodes, out = []) {
  for (const node of nodes ?? []) {
    if (node.d) out.push(node.d);
    if (node.nodes) shapePaths(node.nodes, out);
  }
  return out;
}

test("B98.1 every one of the 16 mobiles draws its legs, wheels, treads and barrel in its OWN colours", () => {
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const art = BY_TYPE_ID[typeId];
    const commands = commandsFor(typeId);
    const live = commands.filter((c) => String(c.sceneRole ?? "").startsWith("mobile-"));
    const parts = live.filter((c) => c.sceneRole === "mobile-part");
    const barrels = live.filter((c) => c.sceneRole === "mobile-barrel");
    const bodies = live.filter((c) => c.sceneRole === "mobile-body");

    // The mobility, the barrel and the hull are all drawn LIVE.
    assert.ok(parts.length > 0, `mobile ${typeId} (${art.id}): no live mobility parts`);
    assert.ok(barrels.length > 0, `mobile ${typeId} (${art.id}): no live barrel`);
    assert.ok(bodies.length > 0, `mobile ${typeId} (${art.id}): no live hull`);

    // The live parts carry the PACK's own colours — the near-black fills
    // and the signature accent strokes. A part painted in the level's
    // shadow colour is the B98 defect wearing a different hat.
    const near = resolve("fill.near");
    const accent = resolve(art.accentToken);
    const shadowColor = LEVEL_THEMES[0].shadow;
    for (const command of [...parts, ...barrels, ...bodies]) {
      const colour = command.fill ?? command.stroke;
      assert.notEqual(
        colour,
        shadowColor,
        `mobile ${typeId} (${art.id}): a live part is painted in the level's shadow colour`,
      );
      assert.ok(
        colour === near || colour === accent,
        `mobile ${typeId} (${art.id}): a live part carries ${colour}, which is neither the near-black nor the accent`,
      );
    }
    // The hull is the near-black silhouette.
    for (const body of bodies) {
      if (body.kind === "fill") {
        assert.equal(body.fill, near, `mobile ${typeId} (${art.id}): the hull is not the near-black`);
      }
    }
    // The barrel carries the slim signature band at the muzzle: at least
    // one of its commands is the accent colour.
    assert.ok(
      barrels.some((c) => (c.fill ?? c.stroke) === accent),
      `mobile ${typeId} (${art.id}): the barrel carries no signature colour at the muzzle`,
    );
  }
});

test("B98.2 the drop shadow follows the WHOLE silhouette — mobility, barrel and hull — in the level's shadow colour", () => {
  const shadowColor = LEVEL_THEMES[0].shadow;
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const art = BY_TYPE_ID[typeId];
    const commands = commandsFor(typeId);
    const shadows = commands.filter((c) => c.sceneRole === "mobile-shadow");
    assert.ok(shadows.length > 0, `mobile ${typeId} (${art.id}): no drop shadow`);

    // Every shadow command is the level's shadow colour: monochrome.
    for (const shadow of shadows) {
      assert.equal(
        shadow.fill ?? shadow.stroke,
        shadowColor,
        `mobile ${typeId} (${art.id}): the shadow is not monochrome in the level's colour`,
      );
    }

    // The shadow carries EVERY shape of the character: the mobility, the
    // barrel and the hull. A silhouette that is missing the hull does not
    // follow the character's overall shape.
    // A shape with fill="none" and a stroke (the mobility's dashed accent
    // lines, the rotor circles) is drawn as a STROKE command, so the
    // shadow's path set carries both kinds.
    const shadowPaths = new Set(shadows.map((c) => c.path));
    const mobilityPaths = shapePaths(art.mobility);
    const barrelPaths = shapePaths(art.barrel.shapes);
    const bodyPaths = shapePaths(art.body.shapes);
    for (const [label, paths] of [
      ["mobility", mobilityPaths],
      ["barrel", barrelPaths],
      ["hull", bodyPaths],
    ]) {
      for (const path of paths) {
        assert.ok(
          shadowPaths.has(path),
          `mobile ${typeId} (${art.id}): the shadow does not carry the ${label}`,
        );
      }
    }
  }
});

test("B98.4 the mobile's own copy animates with the shadow's — the treads dash, the legs walk, the wheels spin", () => {
  // The pack: "Walk, tread and wheel motion run only while moving."
  // The live copy and the shadow copy ride the SAME chains, so they move
  // together; only the tread's dash offset differs (the shadow's dash
  // does not crawl).
  const art = BY_TYPE_ID[0];
  const frame = buildFrame({
    ...fixture([{ id: "m", typeId: 0, x: 120, y: 100, facing: "right", moving: true }]),
    // the tread's dash crawls with the clock; at t=0 it has not moved yet
    time: 0.37,
  });
  const commands = frame.passes.flatMap((pass) => pass.commands);
  const liveDash = commands.filter(
    (c) => c.sceneRole === "mobile-part" && c.kind === "stroke" && c.dash,
  );
  const shadowDash = commands.filter(
    (c) => c.sceneRole === "mobile-shadow" && c.kind === "stroke" && c.dash,
  );
  assert.ok(liveDash.length > 0, "the live mobility has a dashed part (the tread line)");
  assert.ok(shadowDash.length > 0, "the shadow's mobility has the same dashed part");
  assert.ok(
    liveDash.some((c) => (c.dashOffset ?? 0) !== 0),
    "the live tread's dash crawls while the mobile moves",
  );
  for (const dash of shadowDash) {
    assert.equal(dash.dashOffset ?? 0, 0, "the shadow's dash does not crawl");
  }
  // The leg's walk: the live and the shadow copies carry the same chain,
  // so the shadow's leg swings with the mobile's.
  const livePart = commands.find(
    (c) => c.sceneRole === "mobile-part" && Array.isArray(c.chain),
  );
  const shadowPart = commands.find(
    (c) => c.sceneRole === "mobile-shadow" && c.mobileId === "m" && Array.isArray(c.chain),
  );
  assert.ok(livePart && shadowPart, "both copies carry a chain");
  assert.deepEqual(
    livePart.chain,
    shadowPart.chain,
    "the live part and its shadow ride the same chain (they move together)",
  );
});

test("B98.3 the shadow never carries the accents, and the character is drawn ON TOP of its shadow", () => {
  for (let typeId = 0; typeId < 16; typeId += 1) {
    const art = BY_TYPE_ID[typeId];
    const commands = commandsFor(typeId);
    const accent = resolve(art.accentToken);
    const shadows = commands.filter((c) => c.sceneRole === "mobile-shadow");
    for (const shadow of shadows) {
      assert.notEqual(
        shadow.fill ?? shadow.stroke,
        accent,
        `mobile ${typeId} (${art.id}): the shadow carries the accent`,
      );
    }
    // The last shadow command comes before the first live mobile command:
    // the character is painted over its shadow, not under it.
    const firstLive = commands.findIndex(
      (c) => c.sceneRole === "mobile-part" || c.sceneRole === "mobile-barrel" || c.sceneRole === "mobile-body",
    );
    const lastShadow = commands.reduce(
      (last, c, index) => (c.sceneRole === "mobile-shadow" ? index : last),
      -1,
    );
    assert.ok(
      lastShadow < firstLive,
      `mobile ${typeId} (${art.id}): the character is not drawn on top of its shadow`,
    );
  }
});
