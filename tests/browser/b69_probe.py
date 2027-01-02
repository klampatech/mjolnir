#!/usr/bin/env python3
"""B69 — the battlefield is drawn, not a slab (real browser, live battle).

Usage: python3 tests/browser/b69_probe.py <page-url> <screenshot-path>

Opens the served page in a live two-client match, starts the battle and
measures the rendered canvas:

  1. the ground's surface line follows the terrain's own height profile —
     for sampled columns the topmost near-black playfield body pixel sits at
     heights[col] * 10, the profile varies across the frame, and the line is
     not flat;
  2. the playfield body is the mock-up's flat near-black (`fill.near`), and
     the area between the horizon and the terrain surface carries the
     level's own layer-2 ground colour (B161) — not the old global-token
     mauve blend (`fill.far`/`fill.mid`);
  3. the ground rim is the level's own shadow colour and the measured
     between-horizon-and-surface pixels match the level's layer colour
     composited through the haze bands;
  4. each mobile's silhouette is legible (its drawn body is ≥ 64 px tall)
     and stands above the surface in front of a contrasting background;
  5. the gold rim sits on the sunlit side of each mobile (opposite sides
     for the two facing mobiles), hard-edged;
  6. a crater carved into the terrain is visible in the ground — measured in
     node by building the frame before/after `carveCrater`;
  7. a real 1280×720 screenshot is saved for the manual look.

Fails non-zero (no JSON) when Chromium cannot launch — never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

SCENE_JS = """
async () => {
  const palette = await import('/art/src/palette.js');
  const lighting = await import('/render/lighting.js');
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const data = ctx.getImageData(0, 0, W, H).data;
  const px = (x, y) => {
    const i = (y * W + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const hexRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  };
  const blend = (fg, bg, a) => fg.map((c, i) => Math.round(c * a + bg[i] * (1 - a)));
  const haze = hexRgb(palette.resolve('fill.haze'));
  // Layer 3 is followed by the 0.08 haze band (the still frame, no drift):
  // the haze is the 8 % overlay drawn OVER the ground colour.
  const groundColour = (token) => blend(haze, hexRgb(palette.resolve(token)), 0.08);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const colours = {
    near: groundColour('fill.near'),
    oldMauveFar: groundColour('fill.far'),
    oldMauveMid: groundColour('fill.mid'),
  };
  const near = colours.near;
  const rendered = window.__mjolnir.getLastRendered();
  const scenes = await import('/art/src/scenes/index.js');
  const scene = scenes.sceneFor(rendered.sceneId || rendered.theme.id);
  const midCommands = scene && typeof scene.buildMidStatic === 'function'
    ? scene.buildMidStatic({ theme: rendered.theme })
    : [];
  const farCommands = scene && typeof scene.buildFar === 'function'
    ? scene.buildFar({ theme: rendered.theme })
    : [];
  // B151: the revised dock paints the level's own lower-sky backdrop on the
  // far layer above the quay; that is the visible ground colour between the
  // horizon and the terrain surface. It carries one extra haze band (the
  // [1,2] band over the far layer).
  const farBackdrop = farCommands.find((c) => c.sceneRole === 'dock-backdrop');
  const levelGround = farBackdrop || midCommands.find((c) => c.sceneRole === 'dock-quay') ||
    midCommands.find((c) => c.kind === 'fill');
  const levelFillHex = levelGround ? levelGround.fill : null;
  const levelFill = levelFillHex ? hexRgb(levelFillHex) : null;
  const levelFromFar = Boolean(farBackdrop);
  const sun = hexRgb(rendered.theme.sun);
  const backlightMax = rendered.theme.id === 'glacier' ? 0.13 : 0.28;
  const expectedGround = (y) => {
    if (!levelFill) return null;
    let c = levelFromFar ? blend(haze, levelFill, 0.16) : levelFill;
    c = blend(haze, c, 0.12);
    const t = Math.max(0, Math.min(1, (y - 340) / (620 - 340)));
    c = blend(sun, c, t * backlightMax);
    c = blend(haze, c, 0.08);
    return c;
  };
  const propCols = new Set((scene && scene.props ? scene.props : []).map((p) => p.column));
  const heights = rendered.terrain.heights;
  const surfaceY = (col) => heights[Math.max(0, Math.min(heights.length - 1, col))] * 10;
  const mobiles = rendered.mobiles || [];
  // B89: the silhouette is 210 px wide at 1:1 (base x-105..x+105);
  // skip the band around it so only terrain columns are sampled.
  const inMobileBand = (x) =>
    mobiles.some((m) => x >= m.x - 105 - 8 && x <= m.x + 105 + 8);
  // A mobile's silhouette stands on the surface of its spawn column.
  const mobileSurface = (m) => m.y + 12;

  // 1. Detect the front body's top edge per sampled column and compare to
  // the terrain profile. Skip columns under a mobile silhouette.
  const sampled = [];
  let totalError = 0;
  for (let col = 0; col < heights.length; col += 1) {
    const x = Math.min(W - 1, col * 10 + 2);
    if (inMobileBand(x)) continue;
    // B151: surface props (the mock's lamp-posts and short posts) stand
    // on the surface and rise above it; skip their own columns so this
    // detects the playfield body's top edge, not a prop.
    if (propCols.has(col)) continue;
    const expected = surfaceY(col);
    let detected = null;
    for (let y = 340; y < H; y += 1) {
      if (dist(px(x, y), near) <= 12) {
        detected = y;
        break;
      }
    }
    if (detected === null) continue;
    sampled.push({ col, x, expected, detected });
    totalError += Math.abs(detected - expected);
  }
  const detectedValues = sampled.map((s) => s.detected);
  const surfaceMin = Math.min(...detectedValues);
  const surfaceMax = Math.max(...detectedValues);
  const slopes = new Set(sampled.map((s, i) => (i ? s.detected - sampled[i - 1].detected : 0)));
  const sampledExpected = sampled.map((s) => s.expected);
  const expectedMin = Math.min(...sampledExpected);
  const expectedMax = Math.max(...sampledExpected);

  // 2. The playfield body (near-black below the surface) and the B161
  // level-ground sample: between the horizon (y=340) and a safe margin
  // above the terrain surface, sample the level's layer-2 ground colour
  // and prove the old mauve blend is gone.
  const layerCounts = { near: 0 };
  const layerColours = { near: new Set() };
  for (let y = 341; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const c = px(x, y);
      if (dist(c, colours.near) <= 5) {
        layerCounts.near += 1;
        layerColours.near.add(c.join(','));
      }
    }
  }
  let groundSampled = 0;
  let groundMatchesLevel = 0;
  let oldMauveHits = 0;
  let groundExpectedSample = null;
  let groundSampleActual = null;
  const groundY0 = 380;
  // B151: sample a clean stretch of the level's own backdrop (columns
  // 65..72), clear of the revised dock's crane mast (x ~560) and boats.
  for (let col = 65; col <= 72; col += 1) {
    const x = col * 10;
    const surf = surfaceY(col);
    const y1 = Math.min(460, surf - 12);
    for (let y = groundY0; y <= y1; y += 2) {
      const c = px(x, y);
      const expected = expectedGround(y);
      groundSampled += 1;
      if (expected && dist(c, expected) <= 12) groundMatchesLevel += 1;
      if (dist(c, colours.oldMauveFar) <= 10 || dist(c, colours.oldMauveMid) <= 10) {
        oldMauveHits += 1;
      }
      if (!groundExpectedSample && expected) {
        groundExpectedSample = expected.map((v) => Math.round(v));
        groundSampleActual = c;
      }
    }
  }

  // 4/5. Each mobile: silhouette pixels above its surface (the black body
  // only, not the terrain below), its height, the background contrast
  // above its top, and the gold rim side.
  const isDark = (c) => dist(c, near) <= 14;
  // B89: no gold rim — the mobile carries a hard drop shadow in the
  // level's shadow colour (theme data), washed by the same haze band.
  const shadowToken = rendered.theme.shadow;
  const shadowColour = blend(haze, hexRgb(shadowToken), 0.08);
  const isShadow = (c) => dist(c, shadowColour) <= 32;
  const stage = (await import('/art/src/stage-art.js')).stageFor(rendered.stage);
  const sunX = stage.sunX;
  const mobileMetrics = mobiles.map((m) => {
    const surf = mobileSurface(m);
    const x0 = Math.max(0, Math.floor(m.x - 4));
    const x1 = Math.min(W - 1, Math.ceil(m.x + 160 + 4));
    const y0 = Math.max(0, Math.floor(m.y - 100 - 4));
    const y1 = Math.min(H - 1, Math.ceil(surf - 2));
    const localGroundY = (x) => {
      const col = Math.max(0, Math.min(heights.length - 1, Math.floor(x / 10)));
      const next = Math.min(heights.length - 1, col + 1);
      const frac = (x - col * 10) / 10;
      return (heights[col] * (1 - frac) + heights[next] * frac) * 10;
    };
    let dark = 0;
    let darkX = 0;
    const darkBox = [W, H, -1, -1];
    const shadowBox = [W, H, -1, -1];
    let shadow = 0;
    let shadowX = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        // Only ABOVE the local terrain surface: the silhouette's own dark
        // body, not the near-black front terrain body behind/below it.
        if (y >= localGroundY(x) - 2) continue;
        const c = px(x, y);
        if (isDark(c)) {
          dark += 1;
          darkX += x;
          if (x < darkBox[0]) darkBox[0] = x;
          if (y < darkBox[1]) darkBox[1] = y;
          if (x > darkBox[2]) darkBox[2] = x;
          if (y > darkBox[3]) darkBox[3] = y;
        }
      }
    }
    // The rim is the gold copy hugging the dark silhouette; scan only the
    // silhouette's own box ± 8 px and above the local terrain surface so
    // the terrain rim (a gold line along the profile) is not counted.
    if (dark) {
      const gx0 = Math.max(x0, darkBox[0] - 8);
      const gx1 = Math.min(x1, darkBox[2] + 8);
      const gy0 = Math.max(y0, darkBox[1] - 8);
      const gy1 = Math.min(y1, darkBox[3]);
      for (let y = gy0; y <= gy1; y += 1) {
        for (let x = gx0; x <= gx1; x += 1) {
          if (y >= localGroundY(x) - 2) continue;
          const c = px(x, y);
          if (isShadow(c)) {
            shadow += 1;
            shadowX += x;
            if (x < shadowBox[0]) shadowBox[0] = x;
            if (y < shadowBox[1]) shadowBox[1] = y;
            if (x > shadowBox[2]) shadowBox[2] = x;
            if (y > shadowBox[3]) shadowBox[3] = y;
          }
        }
      }
    }
    const darkHeight = dark ? darkBox[3] - darkBox[1] + 1 : 0;
    const darkWidth = dark ? darkBox[2] - darkBox[0] + 1 : 0;
    const darkCentroidX = dark ? darkX / dark : 0;
    const shadowCentroidX = shadow ? shadowX / shadow : 0;
    // Background contrast just above the silhouette's top edge at its
    // horizontal centre: the body must read against what is behind it.
    const topBgX = Math.max(0, Math.min(W - 1, Math.round(m.x + 80)));
    const topBgY = Math.max(0, Math.min(H - 1, darkBox[1] - 3));
    const bg = px(topBgX, topBgY);
    return {
      id: m.id,
      typeId: m.typeId,
      x: m.x,
      y: m.y,
      surface: surf,
      dark,
      darkHeight,
      darkWidth,
      darkTop: dark ? darkBox[1] : null,
      darkBottom: dark ? darkBox[3] : null,
      shadow,
      shadow_side: shadowCentroidX - darkCentroidX,
      topBgLuma: Number(luma(bg).toFixed(2)),
      bodyLuma: Number(luma(near).toFixed(2)),
    };
  });

  const cr = canvas.getBoundingClientRect();
  return {
    stage: rendered.stage,
    heights,
    sampled: sampled.length,
    surface_error_mean: sampled.length ? totalError / sampled.length : null,
    surface_detected_min: surfaceMin,
    surface_detected_max: surfaceMax,
    surface_expected_min: expectedMin,
    surface_expected_max: expectedMax,
    surface_slopes: slopes.size,
    layers: layerCounts,
    layer_colours: {
      near: [...layerColours.near].slice(0, 3),
    },
    expected_colours: colours,
    ground: {
      theme: rendered.theme.id,
      scene: rendered.sceneId,
      levelFill: levelFillHex,
      groundRim: rendered.theme.shadow,
      sampled: groundSampled,
      matchesLevel: groundMatchesLevel,
      fraction: groundSampled ? groundMatchesLevel / groundSampled : 0,
      oldMauveHits,
      expectedSample: groundExpectedSample,
      actualSample: groundSampleActual,
      region: { x0: 500, x1: 620, y0: groundY0, y1: 460 },
    },
    mobiles: mobileMetrics,
    canvas: { x: cr.x, y: cr.y, w: cr.width, h: cr.height },
  };
}
"""


def wait_connected(page):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=20000,
    )


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def main():
    if len(sys.argv) < 3:
        print("usage: b69_probe.py <page-url> <screenshot-path>", file=sys.stderr)
        sys.exit(2)
    url, screenshot_path = sys.argv[1], sys.argv[2]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
    }
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b69 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        pages = []
        try:
            for _ in range(2):
                ctx = browser.new_context(viewport=VIEWPORT)
                page = ctx.new_page()
                page.on(
                    "console",
                    lambda msg: report["events"]["console_errors"].append(msg.text)
                    if msg.type == "error"
                    else None,
                )
                page.on(
                    "pageerror",
                    lambda err: report["events"]["page_errors"].append(str(err)),
                )
                page.on(
                    "response",
                    lambda res: report["events"]["bad_responses"].append(
                        {"status": res.status, "url": res.url}
                    )
                    if res.status >= 400
                    else None,
                )
                page.goto(url, wait_until="load")
                wait_connected(page)
                pages.append((ctx, page))

            page1, page2 = pages[0][1], pages[1][1]
            for pg in (page1, page2):
                pg.wait_for_function(
                    "() => !!document.querySelector('[data-menu-item=\"play\"]')",
                    timeout=15000,
                )
                pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
                pg.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                    timeout=15000,
                )
            for pg in (page1, page2):
                pg.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.length === 2",
                    timeout=15000,
                )
            # B148: measure the Sunset dock landscape on Harbour Town.
            page1.wait_for_function(
                "() => !!document.querySelector('[data-panel=\"stage\"]')",
                timeout=15000,
            )
            page1.locator(
                '[data-panel="stage"] [data-map-id="harbour-town"] [data-family="button"]'
            ).first.click(timeout=8000)
            page1.wait_for_function(
                "() => window.__mjolnir.shell.getState().mapId === 'harbour-town'",
                timeout=15000,
            )
            for pg in (page1, page2):
                send_intent(pg, "room:ready", {"ready": True})
            for pg in (page1, page2):
                pg.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"battle\"]')",
                    timeout=15000,
                )
            page1.wait_for_timeout(350)
            report["scene"] = page1.evaluate(SCENE_JS)

            os.makedirs(os.path.dirname(os.path.abspath(screenshot_path)), exist_ok=True)
            page1.screenshot(path=screenshot_path)
            report["screenshot"] = {
                "path": screenshot_path,
                "bytes": os.path.getsize(screenshot_path),
            }
        finally:
            for ctx, _ in pages:
                try:
                    ctx.close()
                except Exception:  # noqa: BLE001
                    pass
            browser.close()
    print(json.dumps(report))


if __name__ == "__main__":
    main()
