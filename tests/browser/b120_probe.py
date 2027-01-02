#!/usr/bin/env python3
"""B120 — the Glacier scene, live in a real browser.

Usage: python3 tests/browser/b120_probe.py <page-url> <screenshot.png> <side-by-side.png>

Opens the served page with ?anim=1, starts a live match on Serenity
(the Glacier map), waits for the battle frame, then:

  - records the rendered scene and its live-layer commands at two moments
    to prove the aurora ribbons roll, the glint sweeps and the snow falls
    (not a still picture);
  - writes one 1280×720 PNG of the live frame and a 2560×720 side-by-side
    with the designer's mock-up (docs/design/mockups/20-level-scenes/level-3.png).

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
MOCKUP = os.path.join("docs", "design", "mockups", "20-level-scenes", "level-3.png")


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
        alpha: cmd.alpha === undefined ? null : cmd.alpha,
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
        # The Glacier map is picked through the stage picker.
        page.wait_for_function(
            "() => !!document.querySelector('[data-panel=\"stage\"]')",
            timeout=15000,
        )
        page.locator(
            '[data-panel="stage"] [data-map-id="serenity"] [data-family="button"]'
        ).first.click(timeout=8000)
        page.wait_for_function(
            "() => window.__mjolnir.shell.getState().mapId === 'serenity'",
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
        # The glint is visible only inside its 1.5 s window of the 6 s
        # cycle; wait for it to appear so the two samples prove the sweep
        # wherever the battle clock happens to be.
        deadline = time.time() + 7.0
        while time.time() < deadline:
            frame = page.evaluate(READ_FRAME_JS)
            gcmd = signature(frame, "glint")
            if gcmd and (gcmd.get("alpha") or 0) > 0.05:
                break
            page.wait_for_timeout(60)
        page.wait_for_timeout(150)
        frame_a = page.evaluate(READ_FRAME_JS)
        page.wait_for_timeout(400)
        frame_b = page.evaluate(READ_FRAME_JS)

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
                "aurora": (
                    (signature(frame_a, "aurora") or {}).get("path")
                    != (signature(frame_b, "aurora") or {}).get("path")
                ),
                "glint": (
                    (signature(frame_a, "glint") or {}).get("alpha")
                    != (signature(frame_b, "glint") or {}).get("alpha")
                    or (signature(frame_a, "glint") or {}).get("path")
                    != (signature(frame_b, "glint") or {}).get("path")
                ),
                "snow": (
                    (signature(frame_a, "snow-fine") or {}).get("path")
                    != (signature(frame_b, "snow-fine") or {}).get("path")
                ),
            },
            "timings": {
                "aurora": (signature(frame_a, "aurora") or {}).get("duration"),
                "glint": (signature(frame_a, "glint") or {}).get("duration"),
                "snowFine": (signature(frame_a, "snow-fine") or {}).get("duration"),
                "snowFast": (signature(frame_a, "snow-fast") or {}).get("duration"),
            },
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) != 4:
        print("usage: b120_probe.py <url> <screenshot.png> <side-by-side.png>", file=sys.stderr)
        return 2
    url, shot_path, side_path = sys.argv[1], sys.argv[2], sys.argv[3]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b120 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url, shot_path, side_path)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())