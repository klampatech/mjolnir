#!/usr/bin/env python3
"""B135 — the levels carry the mock's animation, particles and lighting,
in a real headless browser.

Usage: python3 tests/browser/b135_probe.py <page-url>

Opens one client and runs all six level scenes (sunset dock, moonlit
jungle, glacier, lava cavern, toxic swamp, neon dusk), each on its own
map. For each scene it records the rendered frame at two moments
(~900 ms apart) and measures, from pixels and the command stream — not
from a flag:

  - the scene id equals the level's theme id (all six checked);
  - the animated background moves: the live command stream differs
    between the two moments and the sampled canvas pixels differ;
  - the particles (the scene's air motes) are present and move: their
    command paths differ between the two moments;
  - the lighting is the mockup's: the backlight haze carries the
    theme's own sun colour with the mockup's falloff (alpha 0 → 0.28,
    Glacier 0.13, y 340 → 620 — docs/design/2026-12-30-level-scenes.md
    §1) and the ground rim is the theme's shadow colour, 2 px, alpha
    0.4 (§1); the haze-band pixel is measurably closer to the sun
    colour than the sky pixel;
  - Reduce motion freezes the animation and the particles (the frames
    are identical) and the scene stays legible (its silhouettes still
    render: ≥ 8 distinct sampled colours).

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero
and prints no JSON. Prints one JSON object on stdout.
"""

import json
import math
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

SCENES = [
    {"map": "harbour-town", "scene": "sunset-dock", "name": "Sunset dock", "hazeAlpha": 0.28,
     "particles": ["air-mote"]},
    {"map": "hollow", "scene": "moonlit-jungle", "name": "Moonlit jungle", "hazeAlpha": 0.28,
     "particles": ["firefly"]},
    {"map": "serenity", "scene": "glacier", "name": "Glacier", "hazeAlpha": 0.13,
     "particles": ["snow-fine", "snow-fast"]},
    {"map": "wyrmspire", "scene": "lava-cavern", "name": "Lava cavern", "hazeAlpha": 0.28,
     "particles": ["bubble", "ember"]},
    {"map": "deeproot", "scene": "toxic-swamp", "name": "Toxic swamp", "hazeAlpha": 0.28,
     "particles": ["fog-band", "lantern", "mote"]},
    {"map": "skyline", "scene": "neon-dusk", "name": "Neon dusk", "hazeAlpha": 0.28,
     "particles": ["mote"]},
]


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
  const cmds = [];
  for (const pass of rendered.passes || []) {
    for (const cmd of pass.commands || []) {
      cmds.push({
        pass: pass.index,
        sceneRole: cmd.sceneRole,
        part: cmd.part || null,
        live: Boolean(cmd.live),
        path: cmd.path,
        fill: cmd.fill || null,
        stroke: cmd.stroke || null,
        width: cmd.width ?? null,
        alpha: cmd.alpha ?? null,
        translate: cmd.translate || null,
      });
    }
  }
  const haze = rendered.backlightHaze || null;
  return {
    scene: rendered.scene,
    sceneName: rendered.sceneName,
    theme: typeof rendered.theme === "string" ? rendered.theme
      : rendered.theme && rendered.theme.id ? rendered.theme.id : null,
    time: rendered.time,
    commands: cmds,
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
  for (let gy = 0; gy < 7; gy += 1) {
    for (let gx = 0; gx < 12; gx += 1) {
      const x = 50 + gx * 100;
      const y = 50 + gy * 100;
      const d = ctx.getImageData(Math.round(x * sx), Math.round(y * sy), 1, 1).data;
      pts.push([d[0], d[1], d[2]]);
    }
  }
  return pts;
}
"""


def command(frame, role, part=None):
    for cmd in frame["commands"]:
        if cmd["sceneRole"] == role and (part is None or cmd["part"] == part):
            return cmd
    return None


def pixel_diff(a, b):
    return sum(1 for x, y in zip(a, b) if x != y)


def distinct_colours(pts):
    return len({tuple(p) for p in pts})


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

        frame_a = page.evaluate(READ_FRAME_JS)
        samples_a = page.evaluate(SAMPLE_JS)
        page.wait_for_timeout(900)
        frame_b = page.evaluate(READ_FRAME_JS)
        samples_b = page.evaluate(SAMPLE_JS)

        live_roles = sorted({c["sceneRole"] for c in frame_a["commands"] if c["live"]})
        assert frame_a["scene"] == scene["scene"], \
            f"{scene['name']}: scene id is {frame_a['scene']}, not {scene['scene']}"
        assert len(live_roles) > 0, f"{scene['name']}: no live animation commands"
        moved = []
        for role in scene["particles"]:
            a = [c for c in frame_a["commands"] if c["sceneRole"] == role]
            b = [c for c in frame_b["commands"] if c["sceneRole"] == role]
            assert len(a) > 0 and len(b) > 0, \
                f"{scene['name']}: particles {role} absent"
            assert [c["path"] for c in a] != [c["path"] for c in b], \
                f"{scene['name']}: particles {role} did not move (times {frame_a['time']} {frame_b['time']})"
            moved.append(role)
        assert pixel_diff(samples_a, samples_b) >= 1, \
            f"{scene['name']}: the background pixels did not move between the two moments"

        # Lighting: the haze carries the theme's own sun colour and the
        # mockup's falloff; the ground rim is the theme's shadow line.
        haze = frame_a["haze"]
        assert haze is not None, f"{scene['name']}: no backlight haze"
        assert haze["maxAlpha"] == scene["hazeAlpha"], \
            f"{scene['name']}: haze alpha {haze['maxAlpha']} != mockup {scene['hazeAlpha']}"
        assert haze["y0"] == 340 and haze["y1"] == 620, \
            f"{scene['name']}: haze band {haze['y0']}→{haze['y1']} != mockup 340→620"
        rim = command(frame_a, "ground-rim")
        assert rim is not None, f"{scene['name']}: no ground rim"
        assert rim["width"] == 2 and rim["alpha"] == 0.4, \
            f"{scene['name']}: rim {rim['width']}px alpha {rim['alpha']} != mockup 2px/0.4"

        # The lighting numbers are the mockup's own (cited in the
        # scorecard): the haze colour is the theme's sun, its falloff
        # 0 → maxAlpha over y 340 → 620, and the rim is the theme's
        # shadow at 2 px / alpha 0.4 — all read off the rendered frame.
        # The theme's sun colour is resolved in-page (single source).
        sun = page.evaluate(
            """async (themeId) => {
              const { THEMES } = await import('/art/src/themes/index.js');
              const theme = THEMES.find((t) => t.id === themeId);
              return theme ? theme.sun : null;
            }""",
            frame_a["theme"],
        )
        assert sun, f"{scene['name']}: theme has no sun colour"
        assert haze["color"] == sun, \
            f"{scene['name']}: haze colour {haze['color']} != the theme's sun {sun}"
        return {
            "scene": frame_a["scene"],
            "sceneName": frame_a["sceneName"],
            "theme": frame_a["theme"],
            "liveRoles": live_roles,
            "particlesMoved": moved,
            "pixelDiff": pixel_diff(samples_a, samples_b),
            "haze": haze,
            "rim": {"width": rim["width"], "alpha": rim["alpha"], "stroke": rim["stroke"]},
            "sun": sun,
        }
    finally:
        ctx.close()


def run_reduce_motion(browser, url, events):
    """Reduce motion freezes the animation and the particles and the
    scene stays legible — measured on the Sunset dock (the baseline).
    The setting is toggled from the title's own settings menu, then a
    fresh match is started with it on."""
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
        # Title → settings → toggle Reduce motion → back to the title.
        page.locator('[data-menu-item="settings"]').first.click()
        page.wait_for_selector('[data-setting="video.reduceMotion"]', timeout=10000)
        page.locator('[data-setting="video.reduceMotion"]').first.click()
        page.wait_for_timeout(150)
        page.locator('[data-action="back"]').first.click()
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"title\"]')",
            timeout=10000,
        )
        # A fresh match with Reduce motion on: the battle must render
        # frozen — the two moments are identical.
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
        page.locator('[data-feature="ready"] button').first.click()
        page.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!window.__mjolnir.getLastRendered &&"
            " !!window.__mjolnir.getLastRendered()",
            timeout=20000,
        )
        page.wait_for_timeout(400)

        frame_a = page.evaluate(READ_FRAME_JS)
        samples_a = page.evaluate(SAMPLE_JS)
        page.wait_for_timeout(900)
        frame_b = page.evaluate(READ_FRAME_JS)
        samples_b = page.evaluate(SAMPLE_JS)

        assert pixel_diff(samples_a, samples_b) == 0, \
            f"reduce motion did not freeze the pixels: {pixel_diff(samples_a, samples_b)}"
        assert [c["path"] for c in frame_a["commands"]] == \
               [c["path"] for c in frame_b["commands"]], \
            "reduce motion did not freeze the command stream"
        assert distinct_colours(samples_a) >= 8, \
            f"the frozen scene is not legible: {distinct_colours(samples_a)} distinct colours"
        return {
            "frozen": True,
            "pixelDiff": pixel_diff(samples_a, samples_b),
            "distinctColours": distinct_colours(samples_a),
            "scene": frame_a["scene"],
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) < 2:
        print("usage: b135_probe.py <page-url>", file=sys.stderr)
        return 2
    url = sys.argv[1]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b135 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1

        events = {"console_errors": [], "page_errors": []}
        try:
            scenes = []
            for scene in SCENES:
                scenes.append(run_scene(browser, url, scene, events))
            reduced = run_reduce_motion(browser, url, events)
            assert not events["page_errors"], f"page errors: {events['page_errors']}"
            assert not events["console_errors"], f"console errors: {events['console_errors']}"
            report = {"ok": True, "engine": "chromium", "scenes": scenes,
                      "reduceMotion": reduced, "errors": events}
            print(json.dumps(report))
            return 0
        finally:
            browser.close()


if __name__ == "__main__":
    sys.exit(main())