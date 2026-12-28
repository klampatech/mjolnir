#!/usr/bin/env python3
"""B34 — render states with the repo's own 2D renderer and report pixels.

Usage: python3 tests/browser/pixel_probe.py <url>  (reads JSON from stdin)

The test passes a browser-side async function (``js``) and a map of plain
render states (``states``). This probe opens the served page in headless
Chromium, lets the function import the real ``/render/canvas2d.js`` module,
render each state to a real canvas and read its pixels with
``getImageData``, then prints the function's report as one JSON line.

The WebSocket endpoint is mocked (accepted, no messages) so the page's own
boot does not depend on a running game server; the renderer and art modules
are fetched over HTTP from the same static server the browser-load test uses.
"""

import json
import sys

from playwright.sync_api import sync_playwright


def main():
    if len(sys.argv) != 2:
        print("usage: pixel_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    payload = json.load(sys.stdin)
    js = payload["js"]
    states = payload["states"]

    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        page = browser.new_page()
        page.route_web_socket("**/ws", lambda route: None)
        page.goto(url, wait_until="load")
        report = page.evaluate(js, states)
        browser.close()

    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
