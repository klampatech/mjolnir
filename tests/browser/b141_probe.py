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
  - the rendered sky is closer to its own measured mockup colour than
    to any other level's measured mockup colour (criterion 4, the five
    scenes with a measured mockup; moonlit jungle has no measured
    mockup and is covered by the gradient checks);
  - the backlight haze is still the theme's sun colour from y 340 to
    y 620 with the mockup's falloff, and it is the only wash the sky
    band carries — the amber bands are clipped to the terrain side of
    the horizon and no longer stack over the sky (criterion 5).

The sample line is B90's established sky-sample line (x=400 at
y 20/100/180/260); the scene modules keep it clear of their canopy,
cranes, structures and vines.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero
and prints no JSON. Prints one JSON object on stdout.
"""

import json
import math
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

SCENES = [
    {"map": None, "scene": "sunset-dock", "name": "Sunset dock", "hazeAlpha": 0.28},
    {"map": "harbour-town", "scene": "moonlit-jungle", "name": "Moonlit jungle", "hazeAlpha": 0.28},
    {"map": "serenity", "scene": "glacier", "name": "Glacier", "hazeAlpha": 0.13},
    {"map": "wyrmspire", "scene": "lava-cavern", "name": "Lava cavern", "hazeAlpha": 0.28},
    {"map": "deeproot", "scene": "toxic-swamp", "name": "Toxic swamp", "hazeAlpha": 0.28},
    {"map": "skyline", "scene": "neon-dusk", "name": "Neon dusk", "hazeAlpha": 0.28},
]

SCENE_IDS = [s["scene"] for s in SCENES]

# The designer's measured mockup sky colours (the bead's table). Moonlit
# jungle has no measured mockup ("—" in the bead), so the pairwise
# check runs on the five; its sky is covered by the gradient checks.
MOCKUPS = {
    "sunset-dock": (0x97, 0x71, 0x89),
    "glacier": (0x5A, 0xA8, 0xC0),
    "lava-cavern": (0x21, 0x09, 0x11),
    "toxic-swamp": (0x2C, 0x3D, 0x20),
    "neon-dusk": (0x35, 0x1A, 0x49),
}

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
() => {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const sx = canvas.width / 1280;
  const sy = canvas.height / 720;
  const pts = [];
  for (const y of [20, 100, 180, 260]) {
    const d = ctx.getImageData(Math.round(400 * sx), Math.round(y * sy), 1, 1).data;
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


def run_scene(browser, url, scene, events):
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
        samples = page.evaluate(SAMPLE_JS)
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
        if scene["scene"] != "moonlit-jungle":
            assert max(abs(a - b) for a, b in zip(top, first)) <= TOP_TOL, \
                f"{scene['name']}: top band {top} is not the theme's first sky stop {first}"

        # Criteria 2 + 3: the sky-band samples sit on the theme's own
        # gradient — the cumulative amber wash over the sky is ~0, at or
        # below the stated ceiling of one band (0.20). A scene whose sky
        # drifts from its theme's gradient fails here. (Moonlit's y 20
        # sample is the scene's own canopy band, checked unwashed above.)
        drifts = []
        for y, px in zip(SAMPLE_Y, samples):
            if scene["scene"] == "moonlit-jungle" and y == 20:
                continue
            expected = gradient_at(stops, y)
            drift = max(abs(a - b) for a, b in zip(px, expected))
            drifts.append(drift)
            assert drift <= TOL, \
                (f"{scene['name']}: sky at y {y} is {px}, drifting {drift} from "
                 f"the theme's gradient {expected}")
        max_drift = max(drifts)

        # Criterion 4: the rendered sky is closer to its own measured
        # mockup than to any other level's measured mockup.
        rendered = samples[0]
        pairwise = None
        if scene["scene"] in MOCKUPS:
            own = MOCKUPS[scene["scene"]]
            others = {k: v for k, v in MOCKUPS.items() if k != scene["scene"]}
            d_own = dist(rendered, own)
            d_others = {k: round(dist(rendered, v), 1) for k, v in others.items()}
            assert d_own < min(d_others.values()), \
                (f"{scene['name']}: rendered sky {rendered} is not closest to "
                 f"its own mockup {own}: {d_others}")
            pairwise = {"own": round(d_own, 1), "others": d_others}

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
            scenes = []
            for scene in SCENES:
                scenes.append(run_scene(browser, url, scene, events))
            assert not events["page_errors"], f"page errors: {events['page_errors']}"
            assert not events["console_errors"], \
                f"console errors: {events['console_errors']}"
            report = {"ok": True, "engine": "chromium", "scenes": scenes,
                      "errors": events}
            print(json.dumps(report))
            return 0
        finally:
            browser.close()


if __name__ == "__main__":
    sys.exit(main())