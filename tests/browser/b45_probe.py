#!/usr/bin/env python3
"""B45 — the battle frame reads like the game, in headless Chromium.

Usage: python3 tests/browser/b45_probe.py <page-url>

Opens the served page (with `?ws=` naming the game server), joins two
clients, starts the match, checks the in-battle instruments are visibly on
the canvas frame with values from the server state, exercises the angle arc
inside and outside the true-angle band, captures the battle frame, fires a
shot, reads the canvas pixels (sky depth, terrain silhouette, the two
mobiles' bodies/accents/rims) and the live screenshot pixels, and reports
state at the instant Fire sends its intent.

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
SHOT_POWER = 60


def charge_to(page, power):
    """B115: the power charges while the shot key is held (CHARGE_RATE
    50 %/s — 20 ms per percent). Hold Enter, advance the controlled clock
    to `power`, wait for the bar to show it, then release — the shot fires
    at the bar's value."""
    page.evaluate(
        """() => {
          if (!window.__advance) {
            window.__t = Date.now();
            Date.now = () => window.__t;
            window.__advance = (ms) => { window.__t += ms; };
          }
        }"""
    )
    page.keyboard.down("Space")
    page.evaluate("(ms) => window.__advance(ms)", power * 20)
    try:
        page.wait_for_function(
            "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === p; }",
            arg=power,
            timeout=8000,
        )
    finally:
        page.keyboard.up("Space")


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


def canvas_hash(page):
    return page.evaluate(
        """() => {
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let h = 2166136261 >>> 0;
          for (let i = 0; i < d.length; i += 4) {
            h ^= d[i]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 1]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 2]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 3]; h = Math.imul(h, 16777619) >>> 0;
          }
          return h;
        }"""
    )


def snapshot_hud(page):
    return page.evaluate(
        """() => {
          const q = (s) => document.querySelector(s);
          const qa = (s) => [...document.querySelectorAll(s)];
          const canvas = document.getElementById('game-canvas');
          const cr = canvas.getBoundingClientRect();
          const info = (sel) => {
            const el = q(sel);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return {
              text: (el.textContent || '').trim(),
              rect: { x: r.x, y: r.y, w: r.width, h: r.height },
              visible: r.width > 0 && r.height > 0 && cs.display !== 'none' &&
                cs.visibility !== 'hidden' && Number(cs.opacity) !== 0,
              insideCanvas: r.x >= cr.x - 1 && r.y >= cr.y - 1 &&
                r.x + r.width <= cr.right + 1 && r.y + r.height <= cr.bottom + 1,
            };
          };
          const selectors = {
            turn: '[data-role="turn"]',
            delay: '[data-element="delayReadout"]',
            wind: '[data-element="windGauge"]',
            hp: '[data-kind="hp"]',
            itemSlots: '[data-role="item-slots"]',
            roster: '[data-role="roster"]',
            aimTrack: '[data-role="clamp-track"]',
            powerTrack: '[data-role="power-track"]',
            fire: '[data-role="fire"]',
            tankPanel: '[data-instrument="tank-panel"]',
            tankPortrait: '[data-role="tank-portrait"]',
            tankSilhouette: '[data-role="tank-silhouette"]',
            hpBar: '[data-element="hpBar"]',
            shieldBar: '[data-element="shieldBar"]',
            delayCells: '[data-role="delay-cells"]',
            itemBar: '[data-element="itemBar"]',
            windPanel: '[data-instrument="wind-panel"]',
            windDial: '[data-role="wind-dial"]',
            windNeedle: '[data-role="wind-needle"]',
            orderPanel: '[data-instrument="turn-order"]',
            aimWidget: '[data-element="aimWidget"]',
            angleArc: '[data-role="angle-arc"]',
            arcTrack: '[data-role="arc-track"]',
            arcClamp: '[data-role="arc-clamp"]',
            arcBand: '[data-role="arc-band"]',
            arcMarker: '[data-role="arc-marker"]',
            powerFill: '[data-role="power-fill"]',
            forecastStrip: '[data-element="forecastStrip"]',
            turnTimer: '[data-element="turnTimer"]',
          };
          const panes = {};
          for (const [key, sel] of Object.entries(selectors)) {
            panes[key] = info(sel);
          }
          const panelSelectors = {
            tank: '[data-instrument="tank-panel"]',
            wind: '[data-instrument="wind-panel"]',
            order: '[data-instrument="turn-order"]',
            angle: '[data-panel="angle-gauge"]',
            power: '[data-panel="power"]',
            moon: '[data-panel="moon"]',
            timer: '[data-panel="timer"]',
          };
          const panels = {};
          for (const [key, sel] of Object.entries(panelSelectors)) {
            const el = q(sel);
            const r = el ? el.getBoundingClientRect() : null;
            panels[key] = r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
          }
          const arcBand = q('[data-role="arc-band"]');
          const arcClamp = q('[data-role="arc-clamp"]');
          const windDial = q('[data-role="wind-dial"]');
          const windNeedle = q('[data-role="wind-needle"]');
          const rendered = window.__mjolnir.getLastRendered();
          const mobiles = (rendered && rendered.mobiles ? rendered.mobiles : []).map((m) => {
            const sx = cr.x + (m.x / 1280) * cr.width;
            const sy = cr.y + ((m.y - 100) / 720) * cr.height;
            const sw = (160 / 1280) * cr.width;
            const sh = (120 / 720) * cr.height;
            const overlaps = {};
            for (const [key, r] of Object.entries(panels)) {
              if (!r) continue;
              overlaps[key] = !(sx + sw <= r.x || sx >= r.x + r.w ||
                sy + sh <= r.y || sy >= r.y + r.h);
            }
            return {
              id: m.id,
              typeId: m.typeId,
              seatColor: m.seatColor,
              x: m.x,
              y: m.y,
              rect: { x: sx, y: sy, w: sw, h: sh },
              overlaps,
            };
          });
          return {
            screen: q('[data-screen]')?.getAttribute('data-screen') || null,
            source: q('[data-screen]')?.getAttribute('data-source') || null,
            canvas: { x: cr.x, y: cr.y, w: cr.width, h: cr.height, right: cr.right, bottom: cr.bottom },
            turn: q('[data-role="turn"]')?.textContent || null,
            turnAttr: q('[data-role="turn"]')?.getAttribute('data-turn') || null,
            delay: q('[data-element="delayReadout"]')?.textContent || null,
            delayAttr: q('[data-element="delayReadout"]')?.getAttribute('data-delay') || null,
            windForce: q('[data-element="windGauge"]')?.getAttribute('data-force') || null,
            windDirection: q('[data-element="windGauge"]')?.getAttribute('data-direction') || null,
            windDirectionText: q('[data-role="wind-direction"]')?.textContent || null,
            windSigned: windDial?.getAttribute('data-signed-force') || null,
            windNeedleDeg: windNeedle?.getAttribute('data-needle-deg') || null,
            hp: q('[data-kind="hp"]')?.getAttribute('data-value') || null,
            hpMax: q('[data-kind="hp"]')?.getAttribute('data-max') || null,
            itemSlotsCount: q('[data-role="item-slots"]')?.getAttribute('data-count') || null,
            itemSlotsEmpty: qa('[data-role="item-slot"][data-filled="false"]').length,
            delayCells: qa('[data-role="delay-cell"]').length,
            delayCellsFilled: qa('[data-role="delay-cell"][data-filled="true"]').length,
            portraitTypeId: q('[data-role="tank-portrait"]')?.getAttribute('data-type-id') || null,
            portraitMobile: q('[data-role="tank-portrait"]')?.getAttribute('data-mobile') || null,
            // B89: the portrait is the character rig at rest — one svg
            // on LIGHT paper carrying the character's own accent.
            portraitSvg: qa('[data-role="tank-silhouette"]').length,
            portraitFills: qa('[data-role="tank-silhouette"] path').map((e) => e.getAttribute('fill')),
            portraitBg: q('[data-role="tank-portrait"]')
              ? getComputedStyle(q('[data-role="tank-portrait"]')).backgroundColor
              : null,
            arcBandMin: arcBand?.getAttribute('data-min') || null,
            arcBandMax: arcBand?.getAttribute('data-max') || null,
            arcBandStroke: arcBand?.getAttribute('stroke') || null,
            arcClampMin: arcClamp?.getAttribute('data-min') || null,
            arcClampMax: arcClamp?.getAttribute('data-max') || null,
            arcMarkerStroke: q('[data-role="arc-marker"]')?.getAttribute('stroke') || null,
            powerFillWidth: q('[data-role="power-fill"]')?.style.width || null,
            powerSections: qa('[data-role="power-section"]').length,
            powerSlit: q('[data-role="power-slit"]')?.getAttribute('data-power') || null,
            roster: qa('[data-role="roster-player"]').map((e) => ({
              text: e.textContent,
              slot: e.getAttribute('data-player-slot'),
              team: e.getAttribute('data-player-team'),
              typeId: e.getAttribute('data-player-type-id'),
              delay: e.getAttribute('data-delay'),
              hp: e.getAttribute('data-hp'),
              active: e.getAttribute('data-active'),
            })),
            rosterBars: qa('[data-role="roster-bar"]').map((e) => ({
              slot: e.getAttribute('data-player-slot'),
              fraction: e.getAttribute('data-fraction'),
              width: e.style.width,
            })),
            mobiles,
            panes,
            panels,
          };
        }"""
    )


def aim_click_state(page, angle):
    """Click the angle track at `angle` degrees and return the visible aim state."""
    track = page.locator('[data-role="clamp-track"]').bounding_box()
    x = track["x"] + track["width"] * (angle / 180.0)
    y = track["y"] + track["height"] / 2.0
    page.mouse.move(track["x"] + 1, y)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.up()
    return page.evaluate(
        """() => {
          const w = document.querySelector('[data-family="aimWidget"]');
          const marker = document.querySelector('[data-role="marker"]');
          const bandState = document.querySelector('[data-role="band-state"]');
          const arcMarker = document.querySelector('[data-role="arc-marker"]');
          return {
            angle: Number(w.getAttribute('data-angle')),
            inBand: w.getAttribute('data-in-band'),
            state: w.getAttribute('data-state'),
            penalty: w.getAttribute('data-penalty'),
            bandState: bandState ? bandState.textContent : null,
            markerColor: marker ? getComputedStyle(marker).backgroundColor : null,
            bandStateColor: bandState ? getComputedStyle(bandState).color : null,
            arcStroke: arcMarker ? arcMarker.getAttribute('stroke') : null,
            readout: document.querySelector('[data-role="angle"]')?.textContent || null,
          };
        }"""
    )


def canvas_scene_metrics(page):
    return page.evaluate(
        """async () => {
          const palette = await import('/art/src/palette.js');
          const lighting = await import('/render/lighting.js');
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const W = canvas.width;
          const H = canvas.height;
          const data = ctx.getImageData(0, 0, W, H).data;
          const rendered = window.__mjolnir.getLastRendered();
          const hexRgb = (hex) => {
            const n = parseInt(hex.slice(1), 16);
            return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
          };
          // The rim is the key light's colour: warm in clear weather, the
          // weathered light when the server says weather is active (B36).
          // B161: the rim is composited under the 0.16 haze bounce and the
          // 0.08 layer-3→4 haze band, so measure the rendered colour, not
          // the raw token. The mobile carries B89's hard drop shadow in the
          // level's own theme.shadow (also under the 0.08 haze band).
          const keyRgb = hexRgb(lighting.keyColorFor(rendered.weather));
          const hazeRgb = hexRgb(palette.resolve('fill.haze'));
          const blend = (fg, bg, alpha) =>
            fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha)));
          const terrainRimRgb = blend(hazeRgb, blend(hazeRgb, keyRgb, 0.16), 0.08);
          const themeShadow = rendered.theme && rendered.theme.shadow
            ? rendered.theme.shadow
            : lighting.keyColorFor(rendered.weather);
          const mobileShadowRgb = blend(hazeRgb, hexRgb(themeShadow), 0.08);
          const px = (x, y) => {
            const i = (y * W + x) * 4;
            return [data[i], data[i + 1], data[i + 2]];
          };
          const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          const heights = rendered.terrain.heights;
          const surfaceCol = 64;
          const hover = heights[surfaceCol] * 10;
          const skyColors = new Set();
          let skyMin = 999;
          let skyMax = -1;
          for (let y = 2; y < hover - 12; y += 3) {
            const c = px(640, y);
            skyColors.add(c.join(','));
            const l = luma(c);
            if (l < skyMin) skyMin = l;
            if (l > skyMax) skyMax = l;
          }
          // Terrain body below the surface (a near-black mass) and its rim
          // along the surface on the lit side.
          let terrainDark = 0;
          for (let y = hover + 20; y < H; y += 4) {
            for (let x = 0; x < W; x += 4) {
              const c = px(x, y);
              if (c[0] < 90 && c[1] < 90 && c[2] < 90) terrainDark += 1;
            }
          }
          let terrainRim = 0;
          // Follow the generated surface column by column: each column's
          // rim sits at its own height, so a level is sampled along its slope.
          for (let x = 0; x < 640; x += 1) {
            const col = Math.min(heights.length - 1, Math.floor(x / 10));
            const surface = heights[col] * 10;
            for (let y = Math.max(0, surface - 5); y <= Math.min(H - 1, surface + 5); y += 1) {
              if (dist(px(x, y), terrainRimRgb) < 26) terrainRim += 1;
            }
          }
          // Mobile boxes: dark body, the character's own-colour accent,
          // and the warm key-light rim inside each mobile's own viewBox
          // at its position. B89: the accent is the character's own
          // signature colour — Bastion #FF3B3B (red family), Sweep
          // #19C29A (teal family); the seat colour lives on the name
          // plate and the team chip, never on the mobile.
          const mobiles = (rendered.mobiles || []).map((m) => {
            const mCol = Math.max(0, Math.min(heights.length - 1, Math.floor(m.x / 10)));
            const mSurface = heights[mCol] * 10;
            let dark = 0;
            let aboveDark = 0;
            let accent = 0;
            let rim = 0;
            let accentColours = new Set();
            const x0 = Math.max(0, Math.floor(m.x - 4));
            const x1 = Math.min(W - 1, Math.ceil(m.x + 160 + 4));
            const y0 = Math.max(0, Math.floor(m.y - 100 - 4));
            const y1 = Math.min(H - 1, Math.ceil(m.y + 20 + 4));
            for (let y = y0; y <= y1; y += 1) {
              for (let x = x0; x <= x1; x += 1) {
                const c = px(x, y);
                const isDarkPx = c[0] < 90 && c[1] < 90 && c[2] < 90;
                if (isDarkPx) {
                  dark += 1;
                  if (y < mSurface) aboveDark += 1;
                }
                const red = c[0] > 200 && c[1] < 140 && c[2] < 140 && c[0] - c[1] > 100;
                const teal = c[1] > 150 && c[2] > 100 && c[0] < 100 && c[1] - c[0] > 60;
                if ((m.typeId === 0 && red) || (m.typeId === 5 && teal)) {
                  accent += 1;
                  accentColours.add(c.join(','));
                }
                if (dist(c, mobileShadowRgb) < 32) rim += 1;
              }
            }
            return {
              id: m.id,
              typeId: m.typeId,
              seatColor: m.seatColor,
              x: m.x,
              y: m.y,
              dark,
              aboveDark,
              accent,
              accentColours: [...accentColours].slice(0, 4),
              rim,
            };
          });
          return {
            hover,
            progress: rendered.progress,
            terrainHeights: heights,
            skyColors: skyColors.size,
            skyLumaMin: Number(skyMin.toFixed(2)),
            skyLumaMax: Number(skyMax.toFixed(2)),
            terrainDark,
            terrainRim,
            mobiles,
          };
        }"""
    )


def screenshot_metrics(page, path, canvas_rect, rendered_mobiles):
    page.screenshot(path=path)
    metrics = {
        "path": path,
        "bytes": os.path.getsize(path),
        "pixels": None,
    }
    try:
        from PIL import Image

        img = Image.open(path).convert("RGB")
        # B161/B89: the mobile's mark is the hard drop shadow in the level's
        # own theme.shadow, composited under the 0.08 layer-3→4 haze band.
        rim_rgb = page.evaluate(
            """async () => {
              const palette = await import('/art/src/palette.js');
              const rendered = window.__mjolnir.getLastRendered();
              const hexRgb = (hex) => {
                const n = parseInt(hex.slice(1), 16);
                return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
              };
              const haze = hexRgb(palette.resolve('fill.haze'));
              const shadow = hexRgb(rendered.theme.shadow);
              return shadow.map((c, i) => Math.round(c * 0.92 + haze[i] * 0.08));
            }"""
        )
        cr = canvas_rect
        # A clear vertical strip of sky: left of the top strip, right of the
        # tank panel, away from the heading.
        x = int(cr["x"] + cr["w"] * 0.30)
        y0 = int(cr["y"] + cr["h"] * 0.18)
        y1 = int(cr["y"] + cr["h"] * 0.50)
        colours = set()
        lumas = []
        for y in range(y0, y1, 2):
            c = img.getpixel((x, y))
            colours.add(c)
            lumas.append(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])
        # The terrain mass below the horizon at the same clear x.
        ty0 = int(cr["y"] + cr["h"] * 0.62)
        ty1 = int(cr["y"] + cr["h"] * 0.84)
        dark = 0
        for y in range(ty0, ty1):
            c = img.getpixel((x, y))
            if c[0] < 90 and c[1] < 90 and c[2] < 90:
                dark += 1
        # The horizon in screenshot coordinates: each mobile stands on the
        # generated surface under it (its standing y is the surface minus the
        # 12 px ground offset), so compare against that local surface rather
        # than one flat row.
        boxes = []
        for m in rendered_mobiles:
            bx0 = int(round(m["rect"]["x"]))
            by0 = int(round(m["rect"]["y"]))
            bx1 = int(round(m["rect"]["x"] + m["rect"]["w"]))
            by1 = int(round(m["rect"]["y"] + m["rect"]["h"]))
            horizon_y = cr["y"] + ((m["y"] + 12.0) / 720.0) * cr["h"]
            # B89: the accent is the character's own signature colour —
            # Bastion #FF3B3B (red family), Sweep #19C29A (teal family).
            own = str(m["typeId"])
            dark_px = above_dark = accent = rim = 0
            for yy in range(max(0, by0), min(img.height, by1)):
                for xx in range(max(0, bx0), min(img.width, bx1)):
                    c = img.getpixel((xx, yy))
                    if c[0] < 90 and c[1] < 90 and c[2] < 90:
                        dark_px += 1
                        if yy < horizon_y:
                            above_dark += 1
                    red = c[0] > 200 and c[1] < 140 and c[2] < 140 and c[0] - c[1] > 100
                    teal = c[1] > 150 and c[2] > 100 and c[0] < 100 and c[1] - c[0] > 60
                    if (own == "0" and red) or (own == "5" and teal):
                        accent += 1
                    if math.hypot(c[0] - rim_rgb[0], c[1] - rim_rgb[1], c[2] - rim_rgb[2]) < 32:
                        rim += 1
            boxes.append({
                "id": m["id"],
                "dark": dark_px,
                "above_dark": above_dark,
                "accent": accent,
                "rim": rim,
            })
        metrics["pixels"] = {
            "size": {"w": img.width, "h": img.height},
            "sky_colours": len(colours),
            "sky_luma_min": round(min(lumas), 2) if lumas else None,
            "sky_luma_max": round(max(lumas), 2) if lumas else None,
            "terrain_dark": dark,
            "mobile_boxes": boxes,
        }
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
    out_dir = Path(os.environ.get("MJOLNIR_B45_SCREENSHOTS") or "/tmp")
    out_dir.mkdir(parents=True, exist_ok=True)
    before_path = str(out_dir / "mjolnir-b45-battle-before.png")
    after_path = str(out_dir / "mjolnir-b45-battle-after.png")
    # B94: the design stage is 1280 × 720 and scales to fit the window; the
    # probe measures the design frame at 1:1 (the fitted sizes are B94's own
    # browser probe, tests/browser/b94_probe.py).
    context = browser.new_context(viewport={"width": 1280, "height": 720})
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
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some(m => m.type === 'turn:order') &&"
                " ms.some(m => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2 && m.players.some(p => p.delay === 480)); }",
                timeout=15000,
            )
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-screen=\"battle\"]') &&"
                " !!document.querySelector('[data-role=\"turn\"]') &&"
                " !!document.querySelector('[data-role=\"roster\"]') &&"
                " !!document.querySelector('[data-element=\"aimWidget\"]')",
                timeout=15000,
            )

        page2.wait_for_timeout(150)
        hud_before = snapshot_hud(page2)
        last_state = page2.evaluate(
            """() => {
              const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
              return ms[ms.length - 1];
            }"""
        )
        before_scene_state = page2.evaluate(
            """() => {
              const s = window.__mjolnir.shell.getState();
              return {
                turn: s.turn,
                craters: s.craters.length,
                shotResults: s.shotResults.length,
                results: s.serverResult,
                notices: (s.notices || []).length,
                terrain: s.terrain ? [...s.terrain.heights] : null,
                hp: document.querySelector('[data-kind="hp"]')?.getAttribute('data-value') || null,
              };
            }"""
        )
        hash_before = canvas_hash(page2)

        # ── click the angle arc outside and inside the true-angle band ─────
        clamp_info = page2.evaluate(
            """() => {
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                min: Number(w.getAttribute('data-clamp-min')),
                max: Number(w.getAttribute('data-clamp-max')),
                bandMin: Number(w.getAttribute('data-band-min')),
                bandMax: Number(w.getAttribute('data-band-max')),
                angle: Number(w.getAttribute('data-angle')),
                power: Number(w.getAttribute('data-power')),
              };
            }"""
        )
        inside_angle = clamp_info["bandMin"]
        outside_angle = (
            clamp_info["min"]
            if clamp_info["bandMin"] > clamp_info["min"]
            else clamp_info["max"]
        )
        aim_outside = aim_click_state(page2, outside_angle)
        aim_inside = aim_click_state(page2, inside_angle)

        # Then the shot aim through the same pointer path. B115: the power
        # is no longer clicked on the track — it charges while the shot key
        # is held; charge_to() below holds the fire key to SHOT_POWER and
        # the release fires.
        target_angle = min(clamp_info["max"], max(clamp_info["min"], 60))
        aim_at_target = aim_click_state(page2, target_angle)
        aim_after_pointer = page2.evaluate(
            """() => {
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                angle: w.getAttribute('data-angle'),
                power: w.getAttribute('data-power'),
                readout: document.querySelector('[data-role="angle"]')?.textContent,
                powerReadout: document.querySelector('[data-role="power-readout"]')?.textContent,
                inBand: w.getAttribute('data-in-band'),
                state: w.getAttribute('data-state'),
                local: { ...window.__mjolnir.aim },
              };
            }"""
        )

        page2.wait_for_timeout(100)
        scene_before = canvas_scene_metrics(page2)
        screenshot_before = screenshot_metrics(
            page2, before_path, hud_before["canvas"], hud_before["mobiles"]
        )

        # Capture state at the instant Fire sends its intent.
        page2.evaluate(
            """() => {
              window.__b45Capture = {};
              const orig = window.__mjolnir.net.sendIntent.bind(window.__mjolnir.net);
              window.__mjolnir.net.sendIntent = (message) => {
                const s = window.__mjolnir.shell.getState();
                window.__b45Capture = {
                  sent: message,
                  atSend: {
                    craters: s.craters.length,
                    shotResults: s.shotResults.length,
                    turn: s.turn,
                    hp: document.querySelector('[data-kind="hp"]')?.getAttribute('data-value') || null,
                    results: s.serverResult,
                    notices: (s.notices || []).length,
                    terrain: s.terrain ? [...s.terrain.heights] : null,
                  },
                };
                return orig(message);
              };
            }"""
        )
        # B115: hold the shot key to SHOT_POWER; the release fires.
        charge_to(page2, SHOT_POWER)
        for page in (page1, page2):
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " return s.turn >= 1 && s.craters.length >= 1 &&"
                " s.shotResults.length >= 1; }",
                timeout=15000,
            )
        page2.wait_for_timeout(150)
        hash_after = canvas_hash(page2)
        hud_after = snapshot_hud(page2)
        scene_after = canvas_scene_metrics(page2)
        screenshot_after = screenshot_metrics(
            page2, after_path, hud_after["canvas"], hud_after["mobiles"]
        )
        after = page2.evaluate(
            """() => {
              const mj = window.__mjolnir;
              const s = mj.shell.getState();
              const rendered = mj.getLastRendered();
              return {
                capture: window.__b45Capture,
                turn: s.turn,
                activeSlot: s.activeSlot,
                orders: s.turnOrder,
                craters: s.craters,
                shotResults: s.shotResults,
                results: s.serverResult,
                renderedTerrainHeights: rendered && rendered.terrain ? rendered.terrain.heights : null,
                messageTypes: mj.messages.map((m) => m.type),
                battleDamageEvents: mj.messages
                  .filter((m) => m.type === 'battle:damage')
                  .flatMap((m) => m.events.map((e) => e.type)),
              };
            }"""
        )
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
            "hud_before": hud_before,
            "last_state": last_state,
            "hud_after": hud_after,
            "before_scene_state": before_scene_state,
            "hash_before": hash_before,
            "hash_after": hash_after,
            "clamp": clamp_info,
            "aim_outside": aim_outside,
            "aim_inside": aim_inside,
            "aim_at_target": aim_at_target,
            "aim_after_pointer": aim_after_pointer,
            "target_angle": target_angle,
            "scene_before": scene_before,
            "scene_after": scene_after,
            "screenshot_before": screenshot_before,
            "screenshot_after": screenshot_after,
            "after": after,
        }
    finally:
        context.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b45_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
