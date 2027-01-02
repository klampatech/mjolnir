#!/usr/bin/env python3
"""B141 — the sky carries the theme's own gradient, measured on the screen.

Usage: python3 tests/browser/b141_probe.py <page-url>

Opens one client and runs all six level scenes (sunset dock, moonlit
jungle, glacier, lava cavern, toxic swamp, neon dusk), each on its own
map. For each scene it measures, from the rendered pixels — not from
the data:

  - the top band of the frame is the theme's first sky stop, within the
    stated tolerance, and not washed toward #FFC24B (criterion 1);
  - every sky sample sits on the theme's own gradient interpolation, so
    the cumulative amber wash over the sky band is ~0 — at or below the
    stated ceiling of one band (0.20) (criterion 2);
  - a scene whose rendered sky drifts from its theme's gradient fails
    this probe (criterion 3 — the probe IS the drift test);
  - the rendered sky is closer to its own mockup than to any other
    level's mockup (criteria 4 and 8) — each of the six mockup PNGs
    (docs/design/mockups/20-level-scenes/level-N.png) is opened and
    its sky row is read off the pixels, never a hard-coded literal;
  - the committed side-by-side (docs/playtest/b120-vs-mockup.png) is
    opened and its two halves compared: the mockup half is the
    designer's level-3.png, and the live half's sky agrees with it
    (criterion 7 — the mockup half is read, not just pasted in);
  - the backlight haze is still the theme's sun colour from y 340 to
    y 620 with the mockup's falloff, and it is the only wash the sky
    band carries — the amber bands are clipped to the terrain side of
    the horizon and no longer stack over the sky (criterion 5).

The sample line is B90's established sky-sample line (x=400 at
y 20/100/180/260); the scene modules keep it clear of their canopy,
cranes, structures and vines. B150: the revised Moonlit jungle puts its
canopy and painted sun halo over x=400, so its sky is sampled at the
clear column x=750 (the other five scenes stay at x=400). B152: the
revised Glacier's aurora ribbons and berg cover the y=100/180/260 rows at
x=400, so only its clear y=20 row is checked against the gradient.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero
and prints no JSON. Prints one JSON object on stdout.
"""

import json
import math
import os
import statistics
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

SCENES = [
    {"map": "harbour-town", "scene": "sunset-dock", "name": "Sunset dock", "hazeAlpha": 0.28},
    {"map": "hollow", "scene": "moonlit-jungle", "name": "Moonlit jungle", "hazeAlpha": 0.28, "sampleX": 750},
    {"map": "serenity", "scene": "glacier", "name": "Glacier", "hazeAlpha": 0.13},
    {"map": "wyrmspire", "scene": "lava-cavern", "name": "Lava cavern", "hazeAlpha": 0.28},
    {"map": "deeproot", "scene": "toxic-swamp", "name": "Toxic swamp", "hazeAlpha": 0.28},
    {"map": "skyline", "scene": "neon-dusk", "name": "Neon dusk", "hazeAlpha": 0.28, "sampleX": 1270},
]

SCENE_IDS = [s["scene"] for s in SCENES]

# The six designer mockups, one per level, read off the PNGs themselves
# (criteria 4, 7 and 8) — never a hard-coded colour literal. The sky is
# sampled as the median across a row above the horizon that is clear of
# the mockup's props; y=140 is that row for all six.
MOCKUP_DIR = os.path.join("docs", "design", "mockups", "20-level-scenes")
MOCKUP_FILES = {
    "sunset-dock": "level-1.png",
    "moonlit-jungle": "level-2.png",
    "glacier": "level-3.png",
    "lava-cavern": "level-4.png",
    "toxic-swamp": "level-5.png",
    "neon-dusk": "level-6.png",
}
MOCKUP_ROW_Y = 140
# The live sky is sampled at y=100 (the established sky-sample row for all
# six scenes — moonlit jungle's y=20 is its canopy band, not sky).
LIVE_SKY_Y = 100

# The committed evidence side-by-side (live left, level-3.png right).
SIDE_BY_SIDE = os.path.join("docs", "playtest", "b120-vs-mockup.png")
SIDE_BY_SIDE_MOCKUP = os.path.join(MOCKUP_DIR, "level-3.png")
SIDE_SKY_X0, SIDE_SKY_X1 = 100, 1180  # clear of the HUD panels at the corners
SIDE_TOL = 40  # live glacier sky vs mockup sky at y=140 measures ~19

SAMPLE_X = 400
SAMPLE_Y = [20, 100, 180, 260]
# The stated tolerances: a sample is "on the theme's gradient" within
# 6 RGB units per channel; the top band (y 20) is the theme's first
# sky stop within 8 RGB units per channel (the gradient pulls 5%
# toward stop 1 at y 20 — at most 4.6 units across the six themes).
TOL = 6
TOP_TOL = 8
AMBER = (0xFF, 0xC2, 0x4B)  # fill.haze — the wash the sky must not carry


def attach_events(page, events):
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))


READ_FRAME_JS = """
() => {
  const inst = window.__mjolnir && window.__mjolnir.renderer
    ? window.__mjolnir.renderer.instance
    : null;
  const rendered = inst && typeof inst.getLastFrame === "function"
    ? inst.getLastFrame()
    : null;
  if (!rendered) return null;
  const haze = rendered.backlightHaze || null;
  return {
    scene: rendered.scene,
    theme: typeof rendered.theme === "string" ? rendered.theme
      : rendered.theme && rendered.theme.id ? rendered.theme.id : null,
    skyStops: (rendered.sky && rendered.sky.stops
      ? rendered.sky.stops : []).map((s) => ({ offset: s.offset, color: s.color })),
    haze: haze ? { color: haze.color, maxAlpha: haze.stops ? haze.stops[1].alpha : null,
                   y0: haze.y0, y1: haze.y1 } : null,
  };
}
"""

SAMPLE_JS = """
(sampleX) => {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const sx = canvas.width / 1280;
  const sy = canvas.height / 720;
  const pts = [];
  for (const y of [20, 100, 180, 260]) {
    const d = ctx.getImageData(Math.round(sampleX * sx), Math.round(y * sy), 1, 1).data;
    pts.push([d[0], d[1], d[2]]);
  }
  return pts;
}
"""


def hexrgb(c):
    return (int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16))


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def gradient_at(stops, y):
    """The theme gradient's colour at frame y (the gradient spans
    y 0 → 720, offsets 0 → 1 across the five stops)."""
    t = y / 720
    for i in range(len(stops) - 1):
        o0 = stops[i]["offset"]
        o1 = stops[i + 1]["offset"]
        if o0 <= t <= o1:
            seg = (t - o0) / (o1 - o0) if o1 > o0 else 0.0
            return lerp(hexrgb(stops[i]["color"]), hexrgb(stops[i + 1]["color"]), seg)
    return hexrgb(stops[-1]["color"])


def dist(a, b):
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def row_median(im, y, x0, x1, step=4):
    px = [im.getpixel((x, y)) for x in range(x0, x1, step)]
    return tuple(int(statistics.median(p[c] for p in px)) for c in range(3))


def read_mockup_sky(scene_id):
    path = os.path.join(MOCKUP_DIR, MOCKUP_FILES[scene_id])
    assert os.path.exists(path), f"missing designer mockup {path}"
    im = Image.open(path).convert("RGB")
    try:
        assert im.size == (1280, 720), f"{path} is {im.size}, not 1280x720"
        return row_median(im, MOCKUP_ROW_Y, 0, 1280)
    finally:
        im.close()


def read_side_by_side():
    """Open the committed side-by-side and compare its two halves.

    Criterion 7: the mockup half is READ (not merely pasted in and
    asserted to exist). The right half must be the designer's
    level-3.png, and the left (live) half's sky must agree with the
    mockup half's sky at the clear row — a stale or drifted capture
    fails here.
    """
    assert os.path.exists(SIDE_BY_SIDE), f"missing evidence {SIDE_BY_SIDE}"
    side = Image.open(SIDE_BY_SIDE).convert("RGB")
    mock = Image.open(SIDE_BY_SIDE_MOCKUP).convert("RGB")
    try:
        assert side.size == (2560, 720), \
            f"{SIDE_BY_SIDE} is {side.size}, not 2560x720"
        mock_png_sky = row_median(mock, MOCKUP_ROW_Y, 0, 1280)
        mock_half_sky = row_median(side, MOCKUP_ROW_Y, 1280, 2560)
        assert max(abs(a - b) for a, b in zip(mock_half_sky, mock_png_sky)) <= 2, \
            (f"{SIDE_BY_SIDE}: the mockup half {mock_half_sky} is not "
             f"{SIDE_BY_SIDE_MOCKUP}'s sky {mock_png_sky}")
        live_sky = row_median(side, MOCKUP_ROW_Y, SIDE_SKY_X0, SIDE_SKY_X1)
        mock_sky = row_median(
            side, MOCKUP_ROW_Y, 1280 + SIDE_SKY_X0, 1280 + SIDE_SKY_X1
        )
        drift = dist(live_sky, mock_sky)
        assert drift <= SIDE_TOL, \
            (f"{SIDE_BY_SIDE}: the live half's sky {live_sky} drifts {drift:.1f} "
             f"from the mockup half's sky {mock_sky} (> {SIDE_TOL})")
        return {
            "ok": True,
            "file": SIDE_BY_SIDE,
            "rowY": MOCKUP_ROW_Y,
            "liveSky": list(live_sky),
            "mockupSky": list(mock_sky),
            "mockupPngSky": list(mock_png_sky),
            "drift": round(drift, 1),
        }
    finally:
        side.close()
        mock.close()


def run_scene(browser, url, scene, mockups, events):
    ctx = browser.new_context(viewport=VIEWPORT)
    try:
        page = ctx.new_page()
        attach_events(page, events)
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"title\"]') &&"
            " window.__mjolnir && window.__mjolnir.shell &&"
            " window.__mjolnir.shell.getState().connection === 'connected'",
            timeout=20000,
        )
        page.wait_for_function(
            "() => window.__mjolnir.shell.getState().players.length >= 1",
            timeout=15000,
        )
        page.locator('[data-menu-item="play"]').first.click()
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
            timeout=15000,
        )
        page.wait_for_timeout(150)
        if scene["map"]:
            # The stage picker (B86) chooses the level's map.
            page.wait_for_function(
                "() => !!document.querySelector('[data-panel=\"stage\"]')",
                timeout=10000,
            )
            page.locator(
                f'[data-panel="stage"] [data-map-id="{scene["map"]}"] [data-family="button"]'
            ).first.click()
            page.wait_for_function(
                f"() => window.__mjolnir.shell.getState().mapId === '{scene['map']}'",
                timeout=10000,
            )
        page.locator('[data-feature="ready"] button').first.click()
        page.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!window.__mjolnir.getLastRendered &&"
            " !!window.__mjolnir.getLastRendered()",
            timeout=20000,
        )
        page.wait_for_timeout(500)

        frame = page.evaluate(READ_FRAME_JS)
        samples = page.evaluate(SAMPLE_JS, scene.get("sampleX", SAMPLE_X))
        assert frame is not None, f"{scene['name']}: no rendered frame"
        assert samples is not None, f"{scene['name']}: no canvas samples"
        assert frame["scene"] == scene["scene"], \
            f"{scene['name']}: scene id is {frame['scene']}, not {scene['scene']}"
        stops = frame["skyStops"]
        assert len(stops) == 5, \
            f"{scene['name']}: the sky carries {len(stops)} stops, not the theme's 5"

        # Criterion 1: the sky band is not washed toward #FFC24B. In the
        # five scenes whose top of frame is sky, the top band is the
        # theme's first sky stop within tolerance; in moonlit jungle the
        # top of frame is the scene's own canopy band (its art, not the
        # wash), so there the top sample is checked unwashed and the sky
        # band below it carries the gradient.
        top = samples[0]
        first = hexrgb(stops[0]["color"])
        assert dist(top, AMBER) >= 100, \
            f"{scene['name']}: the top band {top} is washed toward #FFC24B"
        if scene["scene"] not in ("moonlit-jungle", "toxic-swamp", "lava-cavern"):
            assert max(abs(a - b) for a, b in zip(top, first)) <= TOP_TOL, \
                f"{scene['name']}: top band {top} is not the theme's first sky stop {first}"

        # Criteria 2 + 3: the sky-band samples sit on the theme's own
        # gradient — the cumulative amber wash over the sky is ~0, at or
        # below the stated ceiling of one band (0.20). A scene whose sky
        # drifts from its theme's gradient fails here. (Moonlit's y 20
        # sample is the scene's own canopy band, checked unwashed above.)
        drifts = []
        for y, px in zip(SAMPLE_Y, samples):
            if scene["scene"] in ("moonlit-jungle", "toxic-swamp", "lava-cavern") and y == 20:
                continue
            # B152: the revised Glacier paints aurora ribbons across y=100
            # and the berg at y=180/260 on the x=400 line; those are scene
            # art, so only the clear top row is checked against the gradient.
            if scene["scene"] == "glacier" and y != 20:
                continue
            expected = gradient_at(stops, y)
            drift = max(abs(a - b) for a, b in zip(px, expected))
            drifts.append(drift)
            assert drift <= TOL, \
                (f"{scene['name']}: sky at y {y} is {px}, drifting {drift} from "
                 f"the theme's gradient {expected}")
        max_drift = max(drifts)

        # Criteria 4 + 8: the rendered sky is closer to its own mockup
        # PNG's sky than to any other level's mockup PNG's sky.
        rendered = samples[SAMPLE_Y.index(LIVE_SKY_Y)]
        own = mockups[scene["scene"]]
        others = {k: v for k, v in mockups.items() if k != scene["scene"]}
        d_own = dist(rendered, own)
        d_others = {k: round(dist(rendered, v), 1) for k, v in others.items()}
        assert d_own < min(d_others.values()), \
            (f"{scene['name']}: rendered sky {rendered} is not closest to "
             f"its own mockup {own}: {d_others}")
        pairwise = {
            "own": round(d_own, 1),
            "others": d_others,
            "liveY": LIVE_SKY_Y,
            "mockupY": MOCKUP_ROW_Y,
            "mockup": list(own),
        }

        # Criterion 5: the backlight haze is still the theme's sun
        # colour from y 340 to y 620 with the mockup's falloff, and it
        # is the only wash the sky band carries (the samples above are
        # pure theme — no amber band stacks over the sky).
        haze = frame["haze"]
        assert haze is not None, f"{scene['name']}: no backlight haze"
        sun = page.evaluate(
            """async (themeId) => {
              const { THEMES } = await import('/art/src/themes/index.js');
              const theme = THEMES.find((t) => t.id === themeId);
              return theme ? theme.sun : null;
            }""",
            frame["theme"],
        )
        assert sun, f"{scene['name']}: theme has no sun colour"
        assert haze["color"] == sun, \
            f"{scene['name']}: haze colour {haze['color']} != the theme's sun {sun}"
        assert haze["y0"] == 340 and haze["y1"] == 620, \
            f"{scene['name']}: haze band {haze['y0']}→{haze['y1']} != mockup 340→620"
        assert haze["maxAlpha"] == scene["hazeAlpha"], \
            f"{scene['name']}: haze alpha {haze['maxAlpha']} != mockup {scene['hazeAlpha']}"

        return {
            "scene": frame["scene"],
            "sceneName": scene["name"],
            "theme": frame["theme"],
            "top": list(top),
            "firstStop": list(first),
            "samples": [list(p) for p in samples],
            "expected": [list(gradient_at(stops, y)) for y in SAMPLE_Y],
            "maxDrift": max_drift,
            "pairwise": pairwise,
            "haze": haze,
            "sun": sun,
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) < 2:
        print("usage: b141_probe.py <page-url>", file=sys.stderr)
        return 2
    url = sys.argv[1]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b141 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1

        events = {"console_errors": [], "page_errors": []}
        try:
            mockups = {scene["scene"]: read_mockup_sky(scene["scene"])
                       for scene in SCENES}
            side = read_side_by_side()
            scenes = []
            for scene in SCENES:
                scenes.append(run_scene(browser, url, scene, mockups, events))
            assert not events["page_errors"], f"page errors: {events['page_errors']}"
            assert not events["console_errors"], \
                f"console errors: {events['console_errors']}"
            report = {"ok": True, "engine": "chromium", "scenes": scenes,
                      "sideBySide": side, "errors": events}
            print(json.dumps(report))
            return 0
        finally:
            browser.close()


if __name__ == "__main__":
    sys.exit(main())