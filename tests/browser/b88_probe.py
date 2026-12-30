#!/usr/bin/env python3
"""B88 — the mobiles are readable, in a real headless browser.

Usage: python3 tests/browser/b88_probe.py <page-url> <screenshot-path>

Opens two clients, starts a live match (Bastion slot 0, Sweep slot 1) and
measures the rendered canvas and the battle HUD at 1280×720:

  1. each mobile's drawn silhouette is at least 44 px tall above its
     terrain surface;
  2. each mobile's hull and barrel are distinguishable: the bore path
     protrudes beyond the hull by ≥ 7 px and is ≥ 20 px tall, and the
     protrusion really has dark rendered pixels in the live canvas;
  3. the rim light sits on the sunlit side of each mobile and its contrast
     against the dark body/ground separates the shapes;
  4. each mobile stands on its terrain surface at its real position;
  5. the HUD's name plate is attached to the active mobile (centred over
     it, just above its silhouette, with a stem reaching the mobile) and is
     no longer at the fixed sky point;
  6. the 1280×720 screenshot is captured for the manual frame check.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # Bastion
SLOT1_TANK = 5  # Sweep
VIEWPORT = {"width": 1280, "height": 720}

ANALYZE_JS = """
async () => {
  const palette = await import('/art/src/palette.js');
  const lighting = await import('/render/lighting.js');
  const mobilesMod = await import('/art/src/mobiles/index.js');
  const renderMod = await import('/render/canvas2d.js');
  const scale = renderMod.MOBILE_RENDER_SCALE;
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
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const haze = hexRgb(palette.resolve('fill.haze'));
  const groundColour = (token) => blend(haze, hexRgb(palette.resolve(token)), 0.08);
  const near = groundColour('fill.near');
  const rendered = window.__mjolnir.getLastRendered();
  const heights = rendered.terrain.heights;
  const mobiles = rendered.mobiles || [];
  const surfaceY = (col) => heights[Math.max(0, Math.min(heights.length - 1, col))] * 10;
  const localGroundY = (x) => {
    const col = Math.max(0, Math.min(heights.length - 1, Math.floor(x / 10)));
    const next = Math.min(heights.length - 1, col + 1);
    const frac = (x - col * 10) / 10;
    return (heights[col] * (1 - frac) + heights[next] * frac) * 10;
  };
  const parsePoints = (path) => {
    const nums = (path.match(/-?\\d+(?:\\.\\d+)?/g) || []).map(Number);
    const pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return pts;
  };
  const bbox = (pts) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };
  const isDark = (c) => dist(c, near) <= 14;
  // B89: no rim light — the mobile carries a hard drop shadow in the
  // level's shadow colour (theme data), washed by the same haze band.
  const shadowToken = rendered.theme.shadow;
  const shadowColour = blend(haze, hexRgb(shadowToken), 0.08);
  const isShadow = (c) => dist(c, shadowColour) <= 36;
  const stage = (await import('/art/src/stage-art.js')).stageFor(rendered.stage);
  const sunX = stage.sunX;
  // B89: the pack's ground anchor sits on the mobile's position.
  const anchorY = 128;

  const metrics = mobiles.map((m) => {
    const art = mobilesMod.BY_TYPE_ID[m.typeId];
    const [, , vw, vh] = art.viewBox;
    const mirror = m.facing === 'left';
    const toWorld = ([x, y]) => [
      m.x + (mirror ? vw - x : x) * scale,
      m.y + (y - anchorY) * scale,
    ];
    // B89: the hull and the barrel are separate shape groups; the barrel
    // renders dark pixels beyond the hull edge.
    const bodyPts = parsePoints(art.body.shapes[0].d).map(toWorld);
    const bodyBox = bbox(bodyPts);
    // Barrel shapes are pivot-relative; seat them on the pivot so the
    // world bbox reflects where the barrel actually draws.
    const barrelPts = art.barrel.shapes
      .flatMap((s) => parsePoints(s.d))
      .map(([x, y]) => toWorld([x + art.barrel.pivot[0], y + art.barrel.pivot[1]]));
    const barrelBox = bbox(barrelPts);
    const protrLeft = mirror ? barrelBox.minX : bodyBox.maxX;
    const protrRight = mirror ? bodyBox.minX : barrelBox.maxX;
    const protrTop = Math.max(barrelBox.minY, bodyBox.minY);
    const protrBottom = Math.min(barrelBox.maxY, bodyBox.maxY);
    let protrDark = 0;
    let protrArea = 0;
    for (let y = Math.ceil(protrTop); y <= Math.floor(protrBottom); y += 1) {
      for (let x = Math.ceil(protrLeft); x <= Math.floor(protrRight); x += 1) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        protrArea += 1;
        if (isDark(px(x, y))) protrDark += 1;
      }
    }

    const surf = m.y + 12;
    const x0 = Math.max(0, Math.floor(m.x - 4));
    const x1 = Math.min(W - 1, Math.ceil(m.x + 160 + 4));
    const y0 = Math.max(0, Math.floor(m.y - 100 - 4));
    const y1 = Math.min(H - 1, Math.ceil(surf - 2));
    let dark = 0;
    let darkX = 0;
    const darkBox = [W, H, -1, -1];
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (y >= localGroundY(x) - 2) continue;
        if (isDark(px(x, y))) {
          dark += 1;
          darkX += x;
          if (x < darkBox[0]) darkBox[0] = x;
          if (y < darkBox[1]) darkBox[1] = y;
          if (x > darkBox[2]) darkBox[2] = x;
          if (y > darkBox[3]) darkBox[3] = y;
        }
      }
    }
    let shadow = 0;
    let shadowX = 0;
    let shadowLumaSum = 0;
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
            shadowLumaSum += luma(c);
          }
        }
      }
    }
    const darkTop = dark ? darkBox[1] : null;
    const bg = dark ? px(Math.max(0, Math.min(W - 1, Math.round(m.x + 80))), Math.max(0, Math.min(H - 1, darkTop - 3))) : [0, 0, 0];
    return {
      id: m.id,
      typeId: m.typeId,
      facing: m.facing,
      x: m.x,
      y: m.y,
      surface: surf,
      surfaceExpected: surfaceY(Math.floor(m.x / 10)),
      dark,
      darkHeight: dark ? darkBox[3] - darkBox[1] + 1 : 0,
      darkWidth: dark ? darkBox[2] - darkBox[0] + 1 : 0,
      darkTop,
      darkBottom: dark ? darkBox[3] : null,
      darkCentroidX: dark ? darkX / dark : 0,
      bodyBox,
      barrelShapes: art.barrel.shapes.length,
      protrArea,
      protrDark,
      shadow,
      shadowCentroidX: shadow ? shadowX / shadow : 0,
      shadowColour: shadowColour.map((c) => Math.round(c)),
      bodyLuma: luma(near),
      backgroundLuma: luma(bg),
      shadowContrast: luma(shadowColour) - luma(near),
    };
  });

  const label = document.querySelector('[data-panel="mobile-label"]');
  const labelRect = label ? label.getBoundingClientRect() : null;
  const stem = document.querySelector('[data-role="mobile-label-stem"]');
  const stemRect = stem ? stem.getBoundingClientRect() : null;
  const s = window.__mjolnir.shell.getState();
  const players = Array.isArray(s.players) ? s.players : [];
  const active = players.find((p) => p.slot === s.activeSlot) || null;
  const activeMobile = active
    ? mobiles.find((m) => m.id === active.id) || mobiles.find((m) => m.typeId === active.typeId) || null
    : (mobiles[0] || null);
  const canvasRect = canvas.getBoundingClientRect();
  const overlay = document.getElementById('battle-overlay');
  const overlayRect = overlay ? overlay.getBoundingClientRect() : null;
  const hudRoot = document.querySelector('[data-family="hud"]');
  const hudRect = hudRoot ? hudRoot.getBoundingClientRect() : null;
  return {
    engine: 'chromium',
    viewport: { width: W, height: H },
    canvasRect: { x: canvasRect.x, y: canvasRect.y, w: canvasRect.width, h: canvasRect.height },
    overlayRect: overlayRect ? { x: overlayRect.x, y: overlayRect.y, w: overlayRect.width, h: overlayRect.height } : null,
    hudRect: hudRect ? { x: hudRect.x, y: hudRect.y, w: hudRect.width, h: hudRect.height } : null,
    stage: rendered.stage,
    weather: rendered.weather,
    activeSlot: s.activeSlot,
    activeMobileId: activeMobile ? activeMobile.id : null,
    mobiles: metrics,
    label: label
      ? {
          text: (label.innerText || '').trim(),
          attached: label.getAttribute('data-attached'),
          anchorX: label.getAttribute('data-anchor-x'),
          anchorY: label.getAttribute('data-anchor-y'),
          rect: { x: labelRect.x, y: labelRect.y, w: labelRect.width, h: labelRect.height, bottom: labelRect.bottom, right: labelRect.right },
          stem: stemRect ? { x: stemRect.x, y: stemRect.y, w: stemRect.width, h: stemRect.height, bottom: stemRect.bottom } : null,
        }
      : null,
  };
}
"""


def wait_connected(page):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=15000,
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
        print("usage: b88_probe.py <page-url> <screenshot-path>", file=sys.stderr)
        return 2
    url, shot = sys.argv[1], sys.argv[2]
    events = {"console_errors": [], "page_errors": [], "bad_responses": [], "failed_requests": []}
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b88 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        ctx1 = browser.new_context(viewport=VIEWPORT)
        ctx2 = browser.new_context(viewport=VIEWPORT)
        try:
            pages = [ctx1.new_page(), ctx2.new_page()]
            for page in pages:
                page.on(
                    "console",
                    lambda msg: events["console_errors"].append(msg.text)
                    if msg.type == "error"
                    else None,
                )
                page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
                page.on(
                    "response",
                    lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
                    if res.status >= 400
                    else None,
                )
                page.on(
                    "requestfailed",
                    lambda req: events["failed_requests"].append(
                        {"url": req.url, "failure": req.failure}
                    ),
                )
                page.goto(url, wait_until="load")
                wait_connected(page)
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"title\"]') !== null",
                    timeout=15000,
                )
            page1, page2 = pages
            for page in pages:
                page.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.length === 2",
                    timeout=15000,
                )
            page1.locator('[data-menu-item="play"]').click()
            page2.locator('[data-menu-item="play"]').click()
            for page in pages:
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null &&"
                    " document.querySelectorAll('[data-player-index]').length === 2",
                    timeout=15000,
                )
            send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
            send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
            for page in pages:
                page.wait_for_function(
                    f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                    f" return ps.some(p => p.slot === 0 && p.typeId === {SLOT0_TANK}) &&"
                    f" ps.some(p => p.slot === 1 && p.typeId === {SLOT1_TANK}); }}",
                    timeout=15000,
                )
            send_intent(page1, "room:ready", {"ready": True})
            send_intent(page2, "room:ready", {"ready": True})
            for page in pages:
                page.wait_for_function(
                    "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                    " !!document.querySelector('[data-screen=\"battle\"]') &&"
                    " document.querySelectorAll('[data-role=\"roster-player\"]').length === 2;",
                    timeout=15000,
                )
            page1.wait_for_timeout(250)
            report = page1.evaluate(ANALYZE_JS)
            report["errors"] = events
            page1.screenshot(path=shot)
            report["screenshotBytes"] = os.path.getsize(shot)
            print(json.dumps(report))
        finally:
            ctx1.close()
            ctx2.close()
            browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
