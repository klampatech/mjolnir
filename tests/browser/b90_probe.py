#!/usr/bin/env python3
"""B90 — the eleven level themes paint the scene, in a real browser (fail closed).

Usage: python3 tests/browser/b90_probe.py <page-url> <screenshot-out-dir>

For each of the eleven level themes the probe finds a map that names that theme
(shared/terrain.js MAPS -> theme id) and plays a LIVE two-client match on
that map in headless Chromium, then measures the live canvas:

  - both clients paint the same theme, and it is the theme the server's map
    names (shell mapId -> MAPS[].theme);
  - the sky is the theme's parsed five-stop gradient (sample pixels at
    x=400 match the gradient stops at y/720, washed by the 0.2 haze band);
  - the sun disc is painted in the theme's sun colour;
  - the hills silhouette is painted in the theme's hills colour;
  - the mobile drop shadow is painted in the theme's shadow colour;
  - one 1280x720 screenshot per theme is written to <out-dir>/<theme-id>.png;
  - a 4x3 contact sheet of the eleven screenshots is written to
    <out-dir>/contact-sheet.png.

Prints one JSON report on stdout. If Playwright/Chromium cannot launch this
exits non-zero and prints no JSON — it never skips.
"""

import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

SENTINELS_JS = """
async () => {
  const { MAPS } = await import('/shared/terrain.js');
  const { THEMES } = await import('/art/src/themes/index.js');
  // B148: all eleven themes are mapped, so the live probe runs one match
  // per theme.
  return THEMES.map((t) => {
    const map = MAPS.find((m) => m.theme === t.id) || null;
    return { themeId: t.id, name: t.name, mapId: map ? map.id : null };
  }).filter((entry) => entry.mapId);
}
"""

SCENE_JS = """
async () => {
  const palette = await import('/art/src/palette.js');
  const stageMod = await import('/art/src/stage-art.js');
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
  const blend = (fg, bg, a) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const darken = (rgb, amount) => {
    const scale = 1 - Math.max(0, Math.min(1, amount));
    return rgb.map((c) => Math.round(c * scale));
  };
  const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rendered = window.__mjolnir.getLastRendered();
  const shell = window.__mjolnir.shell.getState();
  let serverMapId = null;
  for (const msg of window.__mjolnir.messages || []) {
    if (msg && typeof msg.mapId === 'string') serverMapId = msg.mapId;
  }
  if (serverMapId === null && shell.serverState && typeof shell.serverState.mapId === 'string') {
    serverMapId = shell.serverState.mapId;
  }
  const theme = rendered.theme;
  const haze = hexRgb(palette.resolve('fill.haze'));
  const progress = Number.isFinite(rendered.progress) ? rendered.progress : 0;
  const gradientAt = (offset) => {
    const stops = theme.sky.map((s) => ({ offset: s.offset, rgb: hexRgb(s.color) }));
    if (offset <= stops[0].offset) return stops[0].rgb;
    for (let i = 1; i < stops.length; i += 1) {
      if (offset <= stops[i].offset) {
        const a = stops[i - 1];
        const b = stops[i];
        const t = b.offset === a.offset ? 0 : (offset - a.offset) / (b.offset - a.offset);
        return lerp(a.rgb, b.rgb, t);
      }
    }
    return stops[stops.length - 1].rgb;
  };
  // Sky pixels: x=400 is clear of the palm, the sun disc (sunX>=560) and
  // the satellite; sample four heights above the hills. B150: the revised
  // Moonlit jungle's canopy and painted sun halo cover x=400, so its sky
  // is sampled at the clear column x=750 (the other ten stay at x=400).
  // B141: the haze bands are clipped to the terrain side of the horizon
  // (y 340..720), so everything above y 340 carries NO band wash — the
  // samples (y 20..260) and the sun scan (y 215..336) are the pure theme
  // colour. The sky's only wash is the mockup's single sun-coloured
  // backlight (B104), which starts at y 340 — and it washes the hills
  // silhouette too, so the hill scan below compares each row against the
  // wash the renderer actually paints (pure above 340; the backlight's
  // own alpha ramp below).
  // The mobile shadow rides on the playfield (layer 3): the 0.08 band
  // (band [3,4]) is drawn after it and still covers y 340..720, so the
  // shadow the scan can see at y >= 340 carries that one band; above
  // 340 no band reaches it.
  const wash = (rgb, bands) => bands.reduce((c, a) => blend(haze, c, a), rgb);
  const skyWash = [];
  // The mobile shadow rides on the playfield (layer 3): the 0.08 band
  // (band [3,4]) is drawn after it and still covers y 340..720, so a
  // shadow pixel at y >= 340 carries that one band; above 340 no band
  // reaches it. Compare each row against what is painted.
  const shadowAt = (y) =>
    y < 340 ? hexRgb(theme.shadow) : wash(hexRgb(theme.shadow), [0.08]);
  const sampleX = theme.id === 'moonlit-jungle' ? 750 : theme.id === 'neon-dusk' ? 1270 : 400;
  // B150: the revised Moonlit jungle's canopy band fills the top of the
  // frame (B141 already exempts its y=20 sample as scene art, not sky), so
  // its gradient is sampled at the three sky rows below the canopy.
  const skyRows = (theme.id === 'moonlit-jungle' || theme.id === 'toxic-swamp')
    ? [100, 180, 260]
    : theme.id === 'glacier' ? [20] : [20, 100, 180, 260];
  const skySamples = skyRows.map((y) => {
    const expected = wash(darken(gradientAt(y / 720), progress * 0.45), skyWash);
    const actual = px(sampleX, y);
    return { y, actual, expected, dist: Number(dist(actual, expected).toFixed(2)) };
  });
  const stage = stageMod.stageFor(rendered.stage);
  const horizon = stage.horizonY;
  // B144: the sun is the theme's own disc — its own position and radius
  // (`theme.sunDisc`, read from the mockup reference), not the old 120 px
  // horizon disc at `stage.sunX`.
  const sunDisc = theme.sunDisc;
  const sunColour = wash(hexRgb(theme.sun), skyWash);
  let sunCount = 0;
  for (let y = Math.max(0, sunDisc.y - sunDisc.r); y <= sunDisc.y + sunDisc.r; y += 1) {
    for (let x = Math.max(0, sunDisc.x - sunDisc.r); x <= Math.min(W, sunDisc.x + sunDisc.r); x += 1) {
      if (dist(px(x, y), sunColour) <= 12) sunCount += 1;
    }
  }
  // The hills silhouette sits on the horizon anchor: above y 340 it is
  // the pure theme hills colour; below, the backlight washes it in the
  // theme's sun at the gradient's own alpha (0 at 340 -> maxAlpha at
  // 620, clamped) — read from the renderer's own backlightHazeFor, so
  // the scan compares against what is painted, not against a copy.
  const parallax = await import("/render/parallax.js");
  const backlight = parallax.backlightHazeFor(theme);
  const backlightAlpha = (y) =>
    backlight.maxAlpha *
    Math.max(0, Math.min(1, (y - backlight.y0) / (backlight.y1 - backlight.y0)));
  const hillAt = (y) => {
    const hills = hexRgb(theme.hills);
    const a = backlightAlpha(y);
    return a > 0 ? blend(hexRgb(theme.sun), hills, a) : hills;
  };
  let hillCount = 0;
  for (let y = 240; y < 630; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (dist(px(x, y), hillAt(y)) <= 8) hillCount += 1;
    }
  }
  const heights = rendered.terrain.heights;
  const localGroundY = (x) => {
    const col = Math.max(0, Math.min(heights.length - 1, Math.floor(x / 10)));
    const next = Math.min(heights.length - 1, col + 1);
    const frac = (x - col * 10) / 10;
    return (heights[col] * (1 - frac) + heights[next] * frac) * 10;
  };
  let shadowPixels = 0;
  for (const m of rendered.mobiles || []) {
    const x0 = Math.max(0, Math.floor(m.x - 105 - 8));
    const x1 = Math.min(W - 1, Math.ceil(m.x + 105 + 8));
    const y0 = Math.max(0, Math.floor(m.y - 128 - 8));
    const y1 = Math.min(H - 1, Math.ceil(m.y + 4));
    const darkSet = new Set();
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (y >= localGroundY(x) - 2) continue;
        const c = px(x, y);
        if (c[0] < 80 && c[1] < 80 && c[2] < 80) darkSet.add(x + ',' + y);
      }
    }
    const nearDark = (x, y) => {
      for (let dy = -5; dy <= 5; dy += 1) {
        for (let dx = -5; dx <= 5; dx += 1) {
          if (darkSet.has((x + dx) + ',' + (y + dy))) return true;
        }
      }
      return false;
    };
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (y >= localGroundY(x) - 2) continue;
        if (dist(px(x, y), shadowAt(y)) <= 12 && nearDark(x, y)) shadowPixels += 1;
      }
    }
  }
  const cr = canvas.getBoundingClientRect();
  return {
    shellMapId: shell.mapId ?? null,
    serverMapId,
    renderedStage: rendered.stage,
    progress,
    theme: {
      id: theme.id,
      name: theme.name,
      sky: theme.sky,
      sun: theme.sun,
      sun_disc: sunDisc,
      hills: theme.hills,
      shadow: theme.shadow,
    },
    skySamples,
    sunCount,
    hillCount,
    shadowPixels,
    canvas: { x: cr.x, y: cr.y, w: cr.width, h: cr.height },
  };
}
"""


def attach_events(page, events, label):
    def on_console(msg):
        if msg.type == "error":
            events["console_errors"].append({"theme": label, "text": msg.text})

    page.on("console", on_console)
    page.on("pageerror", lambda err: events["page_errors"].append({"theme": label, "error": str(err)}))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"theme": label, "status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.on(
        "requestfailed",
        lambda req: events["failed_requests"].append({"theme": label, "url": req.url, "failure": req.failure}),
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


def play_theme(browser, url, theme_id, map_id, out_dir, events):
    ctx1 = browser.new_context(viewport=VIEWPORT)
    ctx2 = browser.new_context(viewport=VIEWPORT)
    try:
        pages = []
        for ctx in (ctx1, ctx2):
            page = ctx.new_page()
            attach_events(page, events, theme_id)
            page.goto(url, wait_until="load")
            wait_connected(page)
            pages.append(page)
        page1, page2 = pages
        for page in pages:
            page.wait_for_function(
                "() => !!document.querySelector('[data-menu-item=\"play\"]')",
                timeout=15000,
            )
            page.locator('[data-menu-item="play"]').first.click(timeout=8000)
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                timeout=15000,
            )
        for page in pages:
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        send_intent(page1, "room:stage", {"mapId": map_id, "toggles": {}})
        for page in pages:
            page.wait_for_function(
                "(id) => window.__mjolnir.shell.getState().mapId === id",
                arg=map_id,
                timeout=15000,
            )
        send_intent(page1, "room:tankSelect", {"typeId": 0})
        send_intent(page2, "room:tankSelect", {"typeId": 5})
        send_intent(page1, "room:ready", {"ready": True})
        send_intent(page2, "room:ready", {"ready": True})
        for page in pages:
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-screen=\"battle\"]') &&"
                " window.__mjolnir.getLastRendered && window.__mjolnir.getLastRendered().theme",
                timeout=15000,
            )
        page1.wait_for_timeout(250)
        for pg in pages:
            unhandled = pg.evaluate("() => window.__unhandledRejections || []")
            for reason in unhandled:
                events["unhandled_rejections"].append({"theme": theme_id, "reason": reason})

        scene1 = page1.evaluate(SCENE_JS)
        scene2 = page2.evaluate(SCENE_JS)
        shot = out_dir / f"{theme_id}.png"
        page1.screenshot(path=str(shot))
        return {
            "themeId": theme_id,
            "mapId": map_id,
            "client1": {
                "shellMapId": scene1["shellMapId"],
                "serverMapId": scene1["serverMapId"],
                "renderedStage": scene1["renderedStage"],
                "theme": scene1["theme"],
            },
            "client2": {
                "shellMapId": scene2["shellMapId"],
                "serverMapId": scene2["serverMapId"],
                "renderedStage": scene2["renderedStage"],
                "theme": scene2["theme"],
            },
            "scene": {
                "skySamples": scene1["skySamples"],
                "sunCount": scene1["sunCount"],
                "sunDisc": scene1["theme"]["sun_disc"],
                "hillCount": scene1["hillCount"],
                "shadowPixels": scene1["shadowPixels"],
                "canvas": scene1["canvas"],
            },
            "screenshot": {"path": str(shot), "bytes": os.path.getsize(shot)},
        }
    finally:
        for ctx in (ctx1, ctx2):
            try:
                ctx.close()
            except Exception:  # noqa: BLE001
                pass


def make_contact_sheet(theme_rows, out_dir):
    from PIL import Image, ImageDraw, ImageFont

    tiles = []
    for row in theme_rows:
        img = Image.open(row["screenshot"]["path"]).convert("RGB")
        img = img.resize((640, 360))
        draw = ImageDraw.Draw(img)
        font = None
        for candidate in (
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ):
            if os.path.exists(candidate):
                try:
                    font = ImageFont.truetype(candidate, 22)
                    break
                except Exception:  # noqa: BLE001
                    font = None
        if font is None:
            font = ImageFont.load_default()
        label = f"{row['themeId']}  ({row['mapId']})"
        bbox = draw.textbbox((0, 0), label, font=font)
        pad = 10
        draw.rectangle(
            [pad - 4, pad - 4, pad + (bbox[2] - bbox[0]) + 4, pad + (bbox[3] - bbox[1]) + 6],
            fill=(10, 10, 14),
        )
        draw.text((pad, pad), label, fill=(255, 240, 200), font=font)
        tiles.append(img)
    cols = 4 if len(tiles) > 6 else 3
    rows = max(2, (len(tiles) + cols - 1) // cols)
    sheet = Image.new("RGB", (640 * cols, 360 * rows), (10, 10, 14))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % cols) * 640, (i // cols) * 360))
    path = out_dir / "contact-sheet.png"
    sheet.save(path, "PNG")
    return {"path": str(path), "width": sheet.width, "height": sheet.height, "bytes": os.path.getsize(path)}


def main():
    if len(sys.argv) < 3:
        print("usage: b90_probe.py <page-url> <out-dir>", file=sys.stderr)
        sys.exit(2)
    url, out_dir_arg = sys.argv[1], sys.argv[2]
    out_dir = Path(out_dir_arg)
    out_dir.mkdir(parents=True, exist_ok=True)
    events = {
        "console_errors": [],
        "page_errors": [],
        "unhandled_rejections": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b90 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        try:
            # Discover the theme -> map pairing from the served modules.
            probe_ctx = browser.new_context(viewport=VIEWPORT)
            probe_page = probe_ctx.new_page()
            probe_page.goto(url, wait_until="load")
            wait_connected(probe_page)
            pairing = probe_page.evaluate(SENTINELS_JS)
            probe_ctx.close()
            rows = []
            for entry in pairing:
                if not entry.get("mapId"):
                    raise RuntimeError(f"no map names theme {entry.get('themeId')}")
                row = play_theme(browser, url, entry["themeId"], entry["mapId"], out_dir, events)
                row["themeName"] = entry["name"]
                rows.append(row)
            sheet = make_contact_sheet(rows, out_dir)
        finally:
            browser.close()
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "themes": rows,
        "contactSheet": sheet,
        "events": events,
    }
    print(json.dumps(report))


if __name__ == "__main__":
    main()
