#!/usr/bin/env python3
"""B118 — the Sunset dock scene, live in a real browser.

Usage: python3 tests/browser/b118_probe.py <page-url> <screenshot.png> <side-by-side.png>

Opens the served page with ?anim=1, starts a live match on the Sunset dock map
(Harbour Town after B148's swap), waits for the battle frame, then:

  - records the rendered scene and its live-layer commands at two moments
    to prove the sun rays, reflection, swinging crate, crossing gulls and
    front lanterns are running (not a still picture);
  - measures the silhouette-against-sky contrast from the live canvas
    (a crane mast against the sky) — the Sunset dock is the baseline the
    other five scenes are compared against;
  - writes one 1280×720 PNG of the live frame and a 2560×720 side-by-side
    with the designer's mock-up (docs/design/mockups/20-level-scenes/level-1.png).

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
MOCKUP = os.path.join("docs", "design", "mockups", "20-level-scenes", "level-1.png")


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
        translate: cmd.translate || null,
        duration: cmd.motion ? cmd.motion.duration : null,
        loop: cmd.motion ? cmd.motion.loop : null,
      });
    }
  }
  return {
    scene: rendered.scene,
    sceneName: rendered.sceneName,
    stage: rendered.stage,
    theme: typeof rendered.theme === "string"
      ? rendered.theme
      : rendered.theme && rendered.theme.id
        ? rendered.theme.id
        : null,
    time: rendered.time,
    commands: cmds,
  };
}
"""

READ_CONTRAST_JS = """
() => {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const sx = canvas.width / 1280;
  const sy = canvas.height / 720;
  const sample = (x, y) => {
    const d = ctx.getImageData(Math.round(x * sx), Math.round(y * sy), 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  const sky = sample(400, 150);
  const crane = sample(167, 250);
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  const a = lum(sky);
  const b = lum(crane);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return {
    sky,
    silhouette: crane,
    skyLuma: a,
    silhouetteLuma: b,
    ratio: (hi + 0.05) / (lo + 0.05),
  };
}
"""


def signature(frame, role, part=None):
    for cmd in frame["commands"]:
        if cmd["sceneRole"] == role and (part is None or cmd["part"] == part):
            return cmd
    return None


def run_scenario(browser, url, shot_path, side_path):
    events = {"console_errors": [], "page_errors": []}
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
        # B148: Harbour Town is the Sunset dock map after the Hollow swap.
        page.wait_for_function(
            "() => !!document.querySelector('[data-panel=\"stage\"]')",
            timeout=15000,
        )
        page.locator(
            '[data-panel="stage"] [data-map-id="harbour-town"] [data-family="button"]'
        ).first.click(timeout=8000)
        page.wait_for_function(
            "() => window.__mjolnir.shell.getState().mapId === 'harbour-town'",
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
        page.wait_for_timeout(500)
        frame_a = page.evaluate(READ_FRAME_JS)
        page.wait_for_timeout(900)
        frame_b = page.evaluate(READ_FRAME_JS)
        contrast = page.evaluate(READ_CONTRAST_JS)

        page.screenshot(path=shot_path)
        # The designer's mock-up beside the live capture (2560×720).
        try:
            from PIL import Image

            ours = Image.open(shot_path).convert("RGB")
            if ours.size != (1280, 720):
                ours = ours.resize((1280, 720))
            mock = Image.open(MOCKUP).convert("RGB")
            if mock.size != (1280, 720):
                mock = mock.resize((1280, 720))
            side = Image.new("RGB", (2560, 720))
            side.paste(ours, (0, 0))
            side.paste(mock, (1280, 0))
            side.save(side_path)
        except Exception as err:  # noqa: BLE001 — fail closed: no evidence
            raise AssertionError(f"could not compose the side-by-side: {err}")

        return {
            "errors": events,
            "shot": shot_path,
            "sideBySide": side_path,
            "frameA": {
                "scene": frame_a["scene"],
                "sceneName": frame_a["sceneName"],
                "stage": frame_a["stage"],
                "theme": frame_a["theme"],
                "time": frame_a["time"],
                "liveRoles": sorted(
                    {c["sceneRole"] for c in frame_a["commands"] if c["live"]}
                ),
            },
            "moved": {
                "sunRays": (
                    (signature(frame_a, "sun-ray") or {}).get("path")
                    != (signature(frame_b, "sun-ray") or {}).get("path")
                ),
                "reflection": (
                    (signature(frame_a, "water-glint") or {}).get("translate")
                    != (signature(frame_b, "water-glint") or {}).get("translate")
                ),
                "crate": (
                    (signature(frame_a, "dock-crate", "crate") or {}).get("path")
                    != (signature(frame_b, "dock-crate", "crate") or {}).get("path")
                ),
                "gulls": (
                    (signature(frame_a, "dock-gull") or {}).get("path")
                    != (signature(frame_b, "dock-gull") or {}).get("path")
                ),
                "lanterns": (
                    (signature(frame_a, "lantern", "body") or {}).get("path")
                    != (signature(frame_b, "lantern", "body") or {}).get("path")
                ),
            },
            "timings": {
                "sunRays": (signature(frame_a, "sun-ray") or {}).get("duration"),
                "reflection": (signature(frame_a, "water-glint") or {}).get("duration"),
                "crate": (signature(frame_a, "dock-crate", "crate") or {}).get("duration"),
                "gulls": (signature(frame_a, "dock-gull") or {}).get("duration"),
                "lanterns": (signature(frame_a, "lantern", "body") or {}).get("duration"),
            },
            "contrast": contrast,
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) != 4:
        print("usage: b118_probe.py <url> <screenshot.png> <side-by-side.png>", file=sys.stderr)
        return 2
    url, shot_path, side_path = sys.argv[1], sys.argv[2], sys.argv[3]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b118 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url, shot_path, side_path)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
