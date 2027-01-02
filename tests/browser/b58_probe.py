#!/usr/bin/env python3
"""B58 — the battle scene in the new design, in headless Chromium.

Usage: python3 tests/browser/b58_probe.py <page-url>

Opens the served page (?ws=...&anim=1), joins two clients, starts the match,
and measures the LIVE battle scene from the canvas pixels:
  - the sunset sky (gradient colours, value separation, warm vs cool sides),
    the sun disc on the horizon, the water and the ground silhouette;
  - the two mobiles' gold rim copies: gold pixels beside the black body on
    the sunlit side, opposite sides when they face each other, hard-edged
    (no soft glow spreading past the 3 % offset);
  - motion (two frames differ, by little) and Reduce motion (two frames
    identical once data-reduce-motion="true");
  - the HUD overlap proof (the mobiles are not hidden by any panel);
  - the layout at 1280 × 720 and 1920 × 1080;
  - a real screenshot (bytes + the sun pixel from the screenshot);
  - zero console errors.

Prints one JSON object on stdout. If Playwright or Chromium cannot launch,
this exits non-zero — it never skips.
"""

import json
import math
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0
SLOT1_TANK = 5
SLOT1_TEAM = "tide"


def attach_events(page, events):
    def on_console(msg):
        events["console_messages"].append({"type": msg.type, "text": msg.text})
        if msg.type == "error":
            events["console_errors"].append(msg.text)

    page.on("console", on_console)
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
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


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


def scene_metrics(page):
    return page.evaluate(
        """async () => {
          const stageMod = await import('/art/src/stage-art.js');
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const W = canvas.width;
          const H = canvas.height;
          const data = ctx.getImageData(0, 0, W, H).data;
          // B131: the battle canvas fills the viewport and maps the 1280 × 720
          // design space with the uniform COVER transform; read pixels by
          // DESIGN coordinates through that same transform.
          const rawPx = (x, y) => {
            const i = (y * W + x) * 4;
            return [data[i], data[i + 1], data[i + 2]];
          };
          const coverScale = Math.max(W / 1280, H / 720);
          const coverOffX = (W - 1280 * coverScale) / 2;
          const coverOffY = (H - 720 * coverScale) / 2;
          const px = (dx, dy) => {
            const x = Math.round(coverOffX + dx * coverScale);
            const y = Math.round(coverOffY + dy * coverScale);
            if (x < 0 || y < 0 || x >= W || y >= H) return [0, 0, 0];
            return rawPx(x, y);
          };
          const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          const rendered = window.__mjolnir.getLastRendered();
          const stage = stageMod.stageFor(rendered.stage);
          const horizon = stage.horizonY;
          const sunX = stage.sunX;
          const colors = new Set();
          let minL = 999;
          let maxL = -1;
          for (let y = 2; y < horizon - 10; y += 2) {
            const c = px(640, y);
            colors.add(c.join(','));
            const l = luma(c);
            if (l < minL) minL = l;
            if (l > maxL) maxL = l;
          }
          const warmthOf = (x0, x1, y0, y1) => {
            let sum = 0;
            let n = 0;
            for (let y = y0; y < y1; y += 4) {
              for (let x = x0; x < x1; x += 4) {
                const c = px(x, y);
                sum += c[0] - c[2];
                n += 1;
              }
            }
            return n ? sum / n : 0;
          };
          const palette = await import('/art/src/palette.js');
          const hexRgb = (hex) => {
            const n = parseInt(hex.slice(1), 16);
            return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
          };
          const blend = (fg, bg, a) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)));
          const distC = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          // B90: the sky and sun are the map's level theme, so the probe
          // reads the theme the renderer actually painted.
          const theme = rendered.theme;
          const haze = hexRgb(palette.resolve('fill.haze'));
          const sunColour = blend(haze, hexRgb(theme.sun), 0.2);
          // B144: the sun is the theme's own disc — its own position and
          // radius (`theme.sunDisc`, read from the mockup reference), not the
          // old single 120 px horizon disc at `stage.sunX`.
          const sunDisc = theme.sunDisc;
          let sunCount = 0;
          for (let y = sunDisc.y - sunDisc.r; y <= sunDisc.y + sunDisc.r; y += 1) {
            for (let x = sunDisc.x - sunDisc.r; x <= sunDisc.x + sunDisc.r; x += 1) {
              if (x < 0 || y < 0 || x >= 1280 || y >= 720) continue;
              if (distC(px(x, y), sunColour) <= 32) sunCount += 1;
            }
          }
          let waterCount = 0;
          for (let y = horizon + 8; y < Math.min(720, horizon + 54); y += 1) {
            for (let x = 0; x < 1280; x += 2) {
              const c = px(x, y);
              if (c[0] > 140 && c[0] - c[1] > 30 && c[1] > c[2]) waterCount += 1;
            }
          }
          let terrainDark = 0;
          for (let y = horizon + 80; y < 720; y += 3) {
            for (let x = 0; x < 1280; x += 3) {
              const c = px(x, y);
              if (c[0] < 90 && c[1] < 90 && c[2] < 90) terrainDark += 1;
            }
          }
          const cr = canvas.getBoundingClientRect();
          const panels = {};
          for (const [key, sel] of Object.entries({
            moon: '[data-panel="moon"]',
            wind: '[data-instrument="wind-panel"]',
            timer: '[data-panel="timer"]',
            order: '[data-instrument="turn-order"]',
            angle: '[data-panel="angle-gauge"]',
            power: '[data-panel="power"]',
          })) {
            const el = document.querySelector(sel);
            const r = el ? el.getBoundingClientRect() : null;
            panels[key] = r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
          }
          const isDark = (c) => c[0] < 80 && c[1] < 80 && c[2] < 80;
          // B90: the mobile's hard drop shadow is the level theme's shadow
          // colour, washed by the 0.08 haze band after layer 3.
          const shadowColour = blend(haze, hexRgb(theme.shadow), 0.08);
          const isShadow = (c) => distC(c, shadowColour) <= 32;
          // The terrain surface under a mobile: skip pixels at or below it
          // so the terrain's own key-lit rim cannot be mistaken for the
          // mobile's drop shadow.
          const heights = rendered.terrain.heights;
          const localGroundY = (x) => {
            const col = Math.max(0, Math.min(heights.length - 1, Math.floor(x / 10)));
            const next = Math.min(heights.length - 1, col + 1);
            const frac = (x - col * 10) / 10;
            return (heights[col] * (1 - frac) + heights[next] * frac) * 10;
          };
          const mobiles = (rendered.mobiles || []).map((m) => {
            // B89: 1:1 pack scale, ground anchor (105, 128) at (m.x, m.y).
            const x0 = Math.max(0, Math.floor(m.x - 105 - 8));
            const x1 = Math.min(1279, Math.ceil(m.x + 105 + 8));
            const y0 = Math.max(0, Math.floor(m.y - 128 - 8));
            const y1 = Math.min(719, Math.ceil(m.y + 4));
            let dark = 0;
            let shadow = 0;
            let darkX = 0;
            let shadowX = 0;
            const darkBox = [W, H, -1, -1];
            const shadowBox = [W, H, -1, -1];
            const darkSet = new Set();
            for (let y = y0; y <= y1; y += 1) {
              for (let x = x0; x <= x1; x += 1) {
                if (y >= localGroundY(x) - 2) continue;
                const c = px(x, y);
                if (isDark(c)) {
                  dark += 1;
                  darkX += x;
                  darkSet.add(x + "," + y);
                  if (x < darkBox[0]) darkBox[0] = x;
                  if (y < darkBox[1]) darkBox[1] = y;
                  if (x > darkBox[2]) darkBox[2] = x;
                  if (y > darkBox[3]) darkBox[3] = y;
                }
              }
            }
            // The drop shadow hugs the black silhouette: count only
            // theme-shadow pixels beside the dark body, so a backdrop of the
            // same colour cannot be mistaken for the shadow.
            const nearDark = (x, y) => {
              for (let dy = -5; dy <= 5; dy += 1) {
                for (let dx = -5; dx <= 5; dx += 1) {
                  if (darkSet.has((x + dx) + "," + (y + dy))) return true;
                }
              }
              return false;
            };
            for (let y = y0; y <= y1; y += 1) {
              for (let x = x0; x <= x1; x += 1) {
                if (y >= localGroundY(x) - 2) continue;
                const c = px(x, y);
                if (isShadow(c) && nearDark(x, y)) {
                  shadow += 1;
                  shadowX += x;
                  if (x < shadowBox[0]) shadowBox[0] = x;
                  if (y < shadowBox[1]) shadowBox[1] = y;
                  if (x > shadowBox[2]) shadowBox[2] = x;
                  if (y > shadowBox[3]) shadowBox[3] = y;
                }
              }
            }
            const darkCentroidX = dark ? darkX / dark : 0;
            const shadowCentroidX = shadow ? shadowX / shadow : 0;
            let overhang = 0;
            if (dark && shadow) {
              overhang = Math.max(
                0,
                darkBox[0] - shadowBox[0],
                shadowBox[2] - darkBox[2],
                darkBox[1] - shadowBox[1],
                shadowBox[3] - darkBox[3],
              );
            }
            const crScale = Math.max(cr.width / 1280, cr.height / 720);
            const crOffX = cr.x + (cr.width - 1280 * crScale) / 2;
            const crOffY = cr.y + (cr.height - 720 * crScale) / 2;
            const sx = crOffX + (m.x - 80) * crScale;
            const sy = crOffY + (m.y - 100) * crScale;
            const sw = 160 * crScale;
            const sh = 120 * crScale;
            const overlaps = {};
            for (const [key, r] of Object.entries(panels)) {
              if (!r) continue;
              overlaps[key] = !(
                sx + sw <= r.x || sx >= r.x + r.w ||
                sy + sh <= r.y || sy >= r.y + r.h
              );
            }
            return {
              id: m.id,
              typeId: m.typeId,
              facing: m.facing,
              x: m.x,
              y: m.y,
              dark,
              shadow,
              shadow_side: shadowCentroidX - darkCentroidX,
              overhang,
              overlaps,
            };
          });
          return {
            stage: rendered.stage,
            horizon_y: horizon,
            sun_x: sunX,
            sun_disc: sunDisc,
            sky_colors: colors.size,
            sky_luma_min: Number(minL.toFixed(2)),
            sky_luma_max: Number(maxL.toFixed(2)),
            left_warmth: Number(warmthOf(4, 636, 4, horizon - 10).toFixed(2)),
            right_warmth: Number(warmthOf(644, 1276, 4, horizon - 10).toFixed(2)),
            upper_warmth: Number(warmthOf(4, 1276, 4, 160).toFixed(2)),
            lower_warmth: Number(warmthOf(4, 1276, 180, horizon - 10).toFixed(2)),
            warm_side_warmth: Number(warmthOf(540, 1276, 170, horizon - 10).toFixed(2)),
            cool_side_warmth: Number(warmthOf(4, 636, 4, 160).toFixed(2)),
            sun_count: sunCount,
            water_count: waterCount,
            water_pixels: waterCount,
            terrain_dark: terrainDark,
            mobiles,
            canvas_rect: { x: cr.x, y: cr.y, w: cr.width, h: cr.height },
          };
        }"""
    )


def motion_metrics(page):
    return page.evaluate(
        """async () => {
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const w = canvas.width;
          const h = canvas.height;
          const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const grab = () => ctx.getImageData(0, 0, w, h).data;
          const hash = (d) => {
            let hsh = 2166136261 >>> 0;
            for (let i = 0; i < d.length; i += 4) {
              hsh ^= d[i]; hsh = Math.imul(hsh, 16777619) >>> 0;
              hsh ^= d[i + 1]; hsh = Math.imul(hsh, 16777619) >>> 0;
              hsh ^= d[i + 2]; hsh = Math.imul(hsh, 16777619) >>> 0;
              hsh ^= d[i + 3]; hsh = Math.imul(hsh, 16777619) >>> 0;
            }
            return hsh;
          };
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const a = grab();
          await wait(600);
          const b = grab();
          let sum = 0;
          for (let i = 0; i < a.length; i += 4) {
            sum += Math.abs(
              luma(a[i], a[i + 1], a[i + 2]) - luma(b[i], b[i + 1], b[i + 2])
            );
          }
          const meanDelta = sum / (a.length / 4 || 1);
          document.documentElement.setAttribute('data-reduce-motion', 'true');
          await wait(300);
          const c = grab();
          await wait(600);
          const d = grab();
          const reducedEqual = hash(c) === hash(d);
          document.documentElement.setAttribute('data-reduce-motion', 'false');
          return {
            meanDelta,
            reducedEqual,
            framesDiffer: hash(a) !== hash(b),
          };
        }"""
    )


def layout_metrics(page):
    return page.evaluate(
        """() => {
          const canvas = document.getElementById('game-canvas');
          const r = canvas.getBoundingClientRect();
          return {
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            scrollWidth: document.documentElement.scrollWidth,
            canvas: { x: r.x, y: r.y, w: r.width, h: r.height },
          };
        }"""
    )


def screenshot_metrics(page, path, scene):
    page.screenshot(path=path)
    metrics = {"path": path, "bytes": os.path.getsize(path), "sun_dist": None, "sun_pixel": None}
    try:
        from PIL import Image

        img = Image.open(path).convert("RGB")
        cr = scene["canvas_rect"]
        # B131: map a DESIGN point through the canvas's uniform COVER mapping
        # (the canvas fills the viewport and crops the design's edges). Sample
        # the sun's interior above the hill silhouette (horizon - 70), not the
        # hill edge at horizon - 40.
        cover_scale = max(cr["w"] / 1280.0, cr["h"] / 720.0)
        off_x = cr["x"] + (cr["w"] - 1280.0 * cover_scale) / 2.0
        off_y = cr["y"] + (cr["h"] - 720.0 * cover_scale) / 2.0
        design_x = float(scene.get("sun_x", 680))
        design_y = float(scene.get("horizon_y", 340)) - 70.0
        sx = int(round(off_x + design_x * cover_scale))
        sy = int(round(off_y + design_y * cover_scale))
        c = img.getpixel((sx, sy))
        metrics["sun_pixel"] = list(c)
        # B90: the sun is the map's theme sun, washed by the 0.2 haze band
        # over the sky layer.
        expected = page.evaluate(
            """async () => {
              const palette = await import('/art/src/palette.js');
              const theme = window.__mjolnir.getLastRendered().theme;
              const hexRgb = (hex) => {
                const n = parseInt(hex.slice(1), 16);
                return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
              };
              const blend = (fg, bg, a) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)));
              return blend(hexRgb(palette.resolve('fill.haze')), hexRgb(theme.sun), 0.2);
            }"""
        )
        metrics["sun_expected"] = expected
        metrics["sun_dist"] = round(
            math.hypot(c[0] - expected[0], c[1] - expected[1], c[2] - expected[2]), 2
        )
    except Exception as err:  # pragma: no cover - Pillow is present here
        metrics["pixels_error"] = str(err)
    return metrics


def run_scenario(browser, url):
    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    out_dir = Path(os.environ.get("MJOLNIR_B58_SCREENSHOTS") or "/tmp")
    out_dir.mkdir(parents=True, exist_ok=True)
    shot_path = str(out_dir / "mjolnir-b58-battle.png")
    context = browser.new_context(viewport={"width": 1360, "height": 820})
    try:
        page1 = context.new_page()
        attach_events(page1, events)
        page1.goto(url, wait_until="load")
        wait_connected(page1)
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') &&"
            " document.querySelector('[data-role=\"title-art\"]')",
            timeout=15000,
        )
        page1.locator('[data-menu-item="play"]').click()
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )

        page2 = context.new_page()
        attach_events(page2, events)
        page2.goto(url, wait_until="load")
        wait_connected(page2)
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        page2.locator('[data-menu-item="play"]').click()
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )
        # B148: Harbour Town is the Sunset dock map after the Hollow swap.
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
        send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
        send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
        send_intent(page2, "room:team", {"team": SLOT1_TEAM})
        for page in (page1, page2):
            page.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" return ps.some(p => p.slot === 0 && p.typeId === {SLOT0_TANK}) &&"
                f" ps.some(p => p.slot === 1 && p.typeId === {SLOT1_TANK} && p.team === '{SLOT1_TEAM}'); }}",
                timeout=15000,
            )
        send_intent(page1, "room:ready", {"ready": True})
        send_intent(page2, "room:ready", {"ready": True})
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-screen=\"battle\"]')",
                timeout=15000,
            )
        page2.wait_for_timeout(200)
        scene = scene_metrics(page2)
        screenshot = screenshot_metrics(page2, shot_path, scene)
        motion = motion_metrics(page2)

        page2.set_viewport_size({"width": 1280, "height": 720})
        page2.wait_for_timeout(100)
        layout_1280 = layout_metrics(page2)
        page2.set_viewport_size({"width": 1920, "height": 1080})
        page2.wait_for_timeout(100)
        layout_1920 = layout_metrics(page2)
        unhandled = []
        for page in (page1, page2):
            unhandled.extend(page.evaluate("window.__unhandledRejections || []"))
        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "scene": scene,
            "motion": motion,
            "mobiles": scene["mobiles"],
            "layout": {"1280x720": layout_1280, "1920x1080": layout_1920},
            "screenshot": screenshot,
        }
    finally:
        context.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b58_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
