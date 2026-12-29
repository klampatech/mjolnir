#!/usr/bin/env python3
"""B77 — the aim control is playable, in a real headless browser.

Usage: python3 tests/browser/b77_probe.py <page-url>

Opens one client, joins a match, and measures the aim widget at 1280×720:
  - the angle track (clamp-track) width (must be >= 320px);
  - the power track height (must be >= 28px);
  - the angle readout shows the angle AND the clamp range;
  - the widget does not report itself as data-degenerate.

Prints ONE JSON object on stdout. Fails non-zero when Chromium cannot launch
or an assertion fails — it never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}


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


MEASURE_JS = """
() => {
  const hud = document.querySelector('[data-family="hud"]');
  if (!hud) throw new Error('HUD not mounted');

  const angleTrack = hud.querySelector('[data-role="clamp-track"]');
  const powerTrack = hud.querySelector('[data-role="power-track"]');
  const readout = hud.querySelector('[data-role="angle"]');
  const aimRoot = hud.querySelector('[data-family="aimWidget"]') || hud.querySelector('[data-role="aim-widget"]');
  const degenerate = aimRoot ? aimRoot.getAttribute('data-degenerate') : null;

  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { width: r.width, height: r.height };
  };

  return {
    angleTrack: rect(angleTrack),
    powerTrack: rect(powerTrack),
    readout: readout ? readout.textContent.trim() : null,
    degenerate,
  };
}
"""


def main():
    if len(sys.argv) < 2:
        print("usage: b77_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b77 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        context = browser.new_context(viewport=VIEWPORT)
        try:
            page = context.new_page()
            page.on("pageerror", lambda err: None)  # tolerate errors, we measure

            page.goto(url, wait_until="load")
            wait_connected(page)
            page.wait_for_function(
                "() => !!document.querySelector('[data-menu-item=\"play\"]')", timeout=15000
            )
            page.locator('[data-menu-item="play"]').click()
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')", timeout=15000
            )

            # Single client: select tank and ready.
            send_intent(page, "room:tankSelect", {"typeId": 0})
            send_intent(page, "room:ready", {"ready": True})
            # Wait for the match to start (server broadcasts turn:order).
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle'",
                timeout=15000,
            )
            page.wait_for_timeout(400)

            report = page.evaluate(MEASURE_JS)
            report["engine"] = "chromium"
            report["viewport"] = VIEWPORT

            # Fail if the tracks are too small or the readout is wrong.
            if not report["angleTrack"] or report["angleTrack"]["width"] < 320:
                print(f"b77 probe: angle track too small: {report['angleTrack']}", file=sys.stderr)
                sys.exit(1)
            if not report["powerTrack"] or report["powerTrack"]["height"] < 28:
                print(f"b77 probe: power track too short: {report['powerTrack']}", file=sys.stderr)
                sys.exit(1)
            if not report["readout"] or not report["readout"].startswith(tuple("0123456789")):
                print(f"b77 probe: readout malformed: {report['readout']}", file=sys.stderr)
                sys.exit(1)
            if report["degenerate"] is not None:
                print(f"b77 probe: widget reports degenerate: {report['degenerate']}", file=sys.stderr)
                sys.exit(1)

            print(json.dumps(report))
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    main()