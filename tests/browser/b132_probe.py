#!/usr/bin/env python3
"""B132 — the mobile animates while it moves — legs, treads and wheels.

Usage: python3 tests/browser/b132_probe.py <page-url>

Opens a live single-player battle in headless Chromium and presses the real
move-right key (ArrowRight). The server answers with the moved position; the
client walks the mobile across that displacement. The probe records:

  - the rendered mobile before the move and the server's new x after it;
  - two crops of the rendered leg / tread / wheel region (the mobility band
    around the mobile's ground anchor) taken at two moments WHILE the mobile
    is moving (`moving === true`, `walkDistance` increasing), and the number
    of differing bytes/pixels between them — the animation is proved by
    pixels, not by the flag;
  - two crops taken after the move has settled (`moving === false`) — they
    are identical (the cycle is still when the mobile is not moving).

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}


def attach_events(page, events):
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


def wait_connected_title(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]') &&"
        " !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def start_battle(page):
    page.wait_for_function(
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().players.length >= 1",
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
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.flow.getState().screen === 'battle' &&"
        " !!document.querySelector('[data-family=\"aimWidget\"]') &&"
        " !!(window.__mjolnir.getLastRendered &&"
        "    window.__mjolnir.getLastRendered().mobiles || []).length",
        timeout=20000,
    )
    page.wait_for_timeout(300)


CROP_JS = r"""
() => {
  const rendered = window.__mjolnir.getLastRendered();
  const m = (rendered.mobiles || [])[0];
  if (!m) return null;
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  // The mobility band around the ground anchor: pack local y 98..128 is
  // the legs / treads / wheels (base = x-105, y-128), with a small margin.
  const x0 = Math.max(0, Math.round(m.x - 75));
  const y0 = Math.max(0, Math.round(m.y - 46));
  const w = Math.min(150, W - x0);
  const h = Math.min(50, H - y0);
  const data = ctx.getImageData(x0, y0, w, h).data;
  return {
    x0, y0, w, h,
    mobile: {
      id: m.id, typeId: m.typeId, x: m.x, y: m.y,
      moving: m.moving, walkDistance: m.walkDistance,
    },
    bytes: Array.from(data),
  };
}
"""


def diff_crops(a, b):
    if not a or not b:
        return None
    n = min(len(a["bytes"]), len(b["bytes"]))
    diff_bytes = 0
    diff_pixels = 0
    for i in range(0, n, 4):
        changed = False
        for k in range(4):
            if a["bytes"][i + k] != b["bytes"][i + k]:
                diff_bytes += 1
                changed = True
        if changed:
            diff_pixels += 1
    return {"diff_bytes": diff_bytes, "diff_pixels": diff_pixels, "pixels": n // 4}


def run_scenario(browser, url):
    events = {
        "console_errors": [],
        "page_errors": [],
        "unhandled_rejections": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    ctx = browser.new_context(viewport=VIEWPORT)
    try:
        page = ctx.new_page()
        page.on(
            "requestfailed",
            lambda req: events["failed_requests"].append(
                {"url": req.url, "failure": req.failure}
            ),
        )
        attach_events(page, events)
        page.goto(url, wait_until="load")
        wait_connected_title(page)
        page.wait_for_timeout(200)
        start_battle(page)

        before = page.evaluate(CROP_JS)
        report = {
            "before": {k: v for k, v in before.items() if k != "bytes"} if before else None,
            "errors": events,
        }

        # Real keyboard move: ArrowRight -> turn:move -> server turn:state.
        page.keyboard.press("ArrowRight")
        page.wait_for_function(
            "() => { const m = (window.__mjolnir.getLastRendered().mobiles || [])[0];"
            " return !!m && m.moving === true && Number(m.walkDistance) > 0.4; }",
            timeout=3000,
        )
        moving_a = page.evaluate(CROP_JS)
        page.wait_for_timeout(90)
        moving_b = page.evaluate(CROP_JS)
        report["moving"] = {
            "a": {k: v for k, v in moving_a.items() if k != "bytes"} if moving_a else None,
            "b": {k: v for k, v in moving_b.items() if k != "bytes"} if moving_b else None,
            "diff": diff_crops(moving_a, moving_b),
            "bothMoving": bool(
                moving_a
                and moving_b
                and moving_a["mobile"]["moving"] is True
                and moving_b["mobile"]["moving"] is True
            ),
            "walkDistanceGrew": bool(
                moving_a
                and moving_b
                and moving_b["mobile"]["walkDistance"] > moving_a["mobile"]["walkDistance"]
            ),
        }

        # Wait for the playback to settle, then two still crops for comparison.
        page.wait_for_function(
            "() => { const m = (window.__mjolnir.getLastRendered().mobiles || [])[0];"
            " return !!m && m.moving === false; }",
            timeout=5000,
        )
        page.wait_for_timeout(120)
        still_a = page.evaluate(CROP_JS)
        page.wait_for_timeout(150)
        still_b = page.evaluate(CROP_JS)
        report["still"] = {
            "a": {k: v for k, v in still_a.items() if k != "bytes"} if still_a else None,
            "b": {k: v for k, v in still_b.items() if k != "bytes"} if still_b else None,
            "diff": diff_crops(still_a, still_b),
            "bothStill": bool(
                still_a
                and still_b
                and still_a["mobile"]["moving"] is False
                and still_b["mobile"]["moving"] is False
            ),
        }
        report["unhandled_rejections"] = page.evaluate(
            "() => window.__unhandledRejections || []"
        )
        return report
    finally:
        ctx.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b132_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b132 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
