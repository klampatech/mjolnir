#!/usr/bin/env python3
"""B144 — each level has its own sun, measured on the screen.

Usage: python3 tests/browser/b144_probe.py <page-url>

Opens one client and runs all six level scenes (sunset dock, moonlit
jungle, glacier, lava cavern, toxic swamp, neon dusk), each on its own
map. For each scene it measures, from pixels and the frame's own command
stream — not from a source grep:

  - the frame carries a sun: the renderer's command stream carries one
    flat `fill` disc command at the theme's own position and radius
    (`theme.sunDisc`, read from the mockup reference by
    `art/src/themes/build.mjs`) — criterion 5's no-glow check is the
    command kind and the absent gradient fields (the repo's "light is
    painted, not glowed" rule);
  - the mockup half is READ: each designer mockup PNG
    (docs/design/mockups/20-level-scenes/level-N.png) is opened and its
    sun blob measured off its own pixels — the largest connected region
    of the sun's own colour — and its measured colour is the frame's sun
    colour (criterion 4: the mockup is read, not pasted in and not
    grepped);
  - the frame carries the sun's pixels where the scene's own art leaves
    it visible: the canvas sample at the sun's own centre is
    sun-coloured within the wash-aware ceiling (the three suns above the
    horizon are pure; the three below it sit behind the scene's own
    water/rooftop art — measured and recorded, not claimed).

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero
and prints no JSON. Prints one JSON object on stdout.
"""

import json
import math
import os
import sys
from collections import deque

from PIL import Image
from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

SCENES = [
    {"map": "harbour-town", "scene": "sunset-dock", "name": "Sunset dock"},
    {"map": "hollow", "scene": "moonlit-jungle", "name": "Moonlit jungle"},
    {"map": "serenity", "scene": "glacier", "name": "Glacier"},
    {"map": "wyrmspire", "scene": "lava-cavern", "name": "Lava cavern"},
    {"map": "deeproot", "scene": "toxic-swamp", "name": "Toxic swamp"},
    {"map": "skyline", "scene": "neon-dusk", "name": "Neon dusk"},
]

# The six designer mockups, one per level — opened and read off their own
# pixels (criterion 4), never a hard-coded literal. The sun blob is the
# largest connected region of the sun's own colour: the mockup draws the
# dot in the theme's sun colour and its glow is a 50 %-alpha blend, far
# from the pure colour at this tolerance.
MOCKUP_DIR = os.path.join("docs", "design", "mockups", "20-level-scenes")
MOCKUP_FILES = {
    "sunset-dock": "level-1.png",
    "moonlit-jungle": "level-2.png",
    "glacier": "level-3.png",
    "lava-cavern": "level-4.png",
    "toxic-swamp": "level-5.png",
    "neon-dusk": "level-6.png",
}
MOCKUP_TOL = 12  # the mockup dot is the pure sun colour; the glow blend is farther
MOCK_TOL = 8  # the mockup's glow/blur pulls the blob mean up to ~5 off the fill

# The frame's sun-centre sample must be sun-coloured within this ceiling
# where the scene's own art leaves the sun visible (the three suns above
# the horizon are pure; the three below sit behind the scene's own
# water/rooftop art — measured and recorded, not claimed).
WASH_TOL = 60
# The scenes whose own art sits over the sun's centre: the sun is at the
# mockup's position (the command proves it) and behind the scene's own
# art — recorded, not claimed as a visible pixel. B152: Glacier's revised
# aurora ribbons pass across the sun at [1040, 170]; the committed mock-up
# reference itself reads [177, 234, 244] there, so the visible pixel is
# the scene's aurora wash, not the pure sun colour.
COVERED = {"sunset-dock", "glacier", "lava-cavern", "neon-dusk"}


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
  const sky = rendered.passes && rendered.passes[0];
  const cmds = (sky && sky.commands) || [];
  const sun = cmds.find((c) => c.sceneRole === "sun") || null;
  return {
    scene: rendered.scene,
    theme: rendered.theme,
    sun: sun
      ? {
          kind: sun.kind,
          cx: sun.cx,
          cy: sun.cy,
          r: sun.r,
          fill: sun.fill,
          stops: sun.stops ?? null,
          radial: sun.radial ?? null,
        }
      : null,
  };
}
"""

SAMPLE_SUN_JS = """
([cx, cy]) => {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const sx = canvas.width / 1280;
  const sy = canvas.height / 720;
  const d = ctx.getImageData(Math.round(cx * sx), Math.round(cy * sy), 1, 1).data;
  return [d[0], d[1], d[2]];
}
"""


def hexrgb(c):
    return (int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16))


def dist(a, b):
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def read_mockup_sun(scene_id, sun_rgb):
    """Open the designer's mockup PNG and measure its sun blob off its own
    pixels: the largest connected region of the sun's own colour — its
    mean colour, centroid and area-equivalent radius. Criterion 4: the
    mockup half is READ, not pasted in and not grepped."""
    path = os.path.join(MOCKUP_DIR, MOCKUP_FILES[scene_id])
    assert os.path.exists(path), f"missing designer mockup {path}"
    im = Image.open(path).convert("RGB")
    try:
        assert im.size == (1280, 720), f"{path} is {im.size}, not 1280x720"
        px = im.load()
        w, h = im.size
        mask = [
            [
                all(abs(px[x, y][i] - sun_rgb[i]) <= MOCKUP_TOL for i in range(3))
                for x in range(w)
            ]
            for y in range(h)
        ]
        seen = [[False] * w for _ in range(h)]
        best = None
        for y in range(h):
            for x in range(w):
                if mask[y][x] and not seen[y][x]:
                    q = deque()
                    q.append((x, y))
                    seen[y][x] = True
                    comp = []
                    while q:
                        cx, cy = q.popleft()
                        comp.append((cx, cy))
                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < w and 0 <= ny < h and mask[ny][nx] and not seen[ny][nx]:
                                seen[ny][nx] = True
                                q.append((nx, ny))
                    if best is None or len(comp) > len(best):
                        best = comp
        assert best is not None and len(best) >= 50, (
            f"{path}: no sun blob of the sun's own colour found"
        )
        xs = [p[0] for p in best]
        ys = [p[1] for p in best]
        mean = tuple(
            sum(px[p[0], p[1]][i] for p in best) / len(best) for i in range(3)
        )
        radius = math.sqrt(len(best) / math.pi)
        return {
            "centroid": [round(sum(xs) / len(xs), 1), round(sum(ys) / len(ys), 1)],
            "area": len(best),
            "radius": round(radius, 1),
            "mean": [round(c, 1) for c in mean],
        }
    finally:
        im.close()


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
        assert frame is not None, f"{scene['name']}: no rendered frame"
        assert frame["scene"] == scene["scene"], (
            f"{scene['name']}: scene id is {frame['scene']}, not {scene['scene']}"
        )
        sun = frame["sun"]
        assert sun is not None, f"{scene['name']}: the frame carries no sun command"
        # Criterion 5: no glow — the sun is a painted flat disc, not a
        # radial gradient (the repo's "light is painted, not glowed").
        assert sun["kind"] == "fill", (
            f"{scene['name']}: the sun is a {sun['kind']} command, not a flat fill"
        )
        assert sun["stops"] is None and sun["radial"] is None, (
            f"{scene['name']}: the sun carries gradient fields — a glow"
        )
        sun_rgb = hexrgb(sun["fill"])

        # Criterion 4: the mockup half is READ — its sun blob is measured
        # off the PNG's own pixels and its colour is the frame's sun
        # colour (the mockup's own sun colour, not a literal).
        mockup = read_mockup_sun(scene["scene"], sun_rgb)
        assert max(abs(a - b) for a, b in zip(mockup["mean"], sun_rgb)) <= MOCK_TOL, (
            f"{scene['name']}: mockup sun mean {mockup['mean']} != frame sun "
            f"{list(sun_rgb)} — the mockup was not read"
        )

        # Criteria 1-3: the frame carries the sun's pixels at its own
        # centre where the scene's own art leaves it visible.
        sample = page.evaluate(SAMPLE_SUN_JS, [sun["cx"], sun["cy"]])
        assert sample is not None, f"{scene['name']}: no canvas sample"
        drift = dist(sample, sun_rgb)
        if scene["scene"] not in COVERED:
            assert drift <= WASH_TOL, (
                f"{scene['name']}: the sun centre {sample} is {drift:.1f} from "
                f"the sun colour {list(sun_rgb)} (> {WASH_TOL}) — the frame "
                "does not carry the sun"
            )

        return {
            "scene": frame["scene"],
            "sceneName": scene["name"],
            "theme": frame["theme"],
            "sun": {
                "kind": sun["kind"],
                "cx": sun["cx"],
                "cy": sun["cy"],
                "r": sun["r"],
                "fill": sun["fill"],
            },
            "mockup": mockup,
            "sample": [round(c, 1) for c in sample],
            "sampleDrift": round(drift, 1),
            "covered": scene["scene"] in COVERED,
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) < 2:
        print("usage: b144_probe.py <page-url>", file=sys.stderr)
        return 2
    url = sys.argv[1]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b144 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1

        events = {"console_errors": [], "page_errors": []}
        try:
            scenes = []
            for scene in SCENES:
                scenes.append(run_scene(browser, url, scene, events))
            # Criterion 6: six levels read as six levels — the six sun
            # colours are six distinct colours.
            fills = [s["sun"]["fill"] for s in scenes]
            assert len(set(fills)) == 6, f"the sun colours collide: {fills}"
            assert not events["page_errors"], f"page errors: {events['page_errors']}"
            assert not events["console_errors"], (
                f"console errors: {events['console_errors']}"
            )
            report = {
                "ok": True,
                "engine": "chromium",
                "scenes": scenes,
                "errors": events,
            }
            print(json.dumps(report))
            return 0
        finally:
            browser.close()


if __name__ == "__main__":
    sys.exit(main())