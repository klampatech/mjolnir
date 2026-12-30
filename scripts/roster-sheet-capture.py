#!/usr/bin/env python3
"""Regenerate docs/art/character-sheet.png from docs/art/character-sheet.html.

Serves the repository root over HTTP (so the sheet's relative ES-module
imports resolve), loads the sheet in headless Chromium and captures the
full page. Run: python3 scripts/roster-sheet-capture.py
"""
import functools
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHEET = os.path.join(REPO, "docs", "art", "character-sheet.html")
OUT = os.path.join(REPO, "docs", "art", "character-sheet.png")


def main() -> int:
    handler = functools.partial(
        http.server.SimpleHTTPRequestHandler, directory=REPO
    )
    with socketserver.TCPServer(("127.0.0.1", 0), handler) as httpd:
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch()
                page = browser.new_page(viewport={"width": 1600, "height": 900})
                page.goto(f"http://127.0.0.1:{port}/docs/art/character-sheet.html")
                page.wait_for_selector(".card .rig svg, .card .rig")
                page.wait_for_timeout(300)
                page.screenshot(path=OUT, full_page=True)
                browser.close()
        finally:
            httpd.shutdown()
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())