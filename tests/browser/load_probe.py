#!/usr/bin/env python3
"""B32 — load a served URL in headless Chromium and report what the page saw.

Usage: python3 tests/browser/load_probe.py <url>

Prints one JSON object on stdout. The WebSocket endpoint is mocked with a
Playwright route (accepted, no messages sent) because B32 tests the STATIC
build alone — the real game server and a real match are B33's; without a
mocked route the absent game server would be an expected handshake error,
not a page-load failure. Every HTTP request, module fetch and import map
resolution is real against the running static server.
"""

import json
import sys

from playwright.sync_api import sync_playwright


def main():
    if len(sys.argv) != 2:
        print("usage: load_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]

    console_errors = []
    console_messages = []
    page_errors = []
    bad_responses = []
    failed_requests = []
    ws_urls = []
    ws_routes = []

    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        page = browser.new_page()
        page.on(
            "console",
            lambda m: (
                console_messages.append({"type": m.type, "text": m.text}),
                console_errors.append(m.text) if m.type == "error" else None,
            ),
        )
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on(
            "response",
            lambda r: bad_responses.append({"status": r.status, "url": r.url})
            if r.status >= 400
            else None,
        )
        page.on(
            "requestfailed",
            lambda r: failed_requests.append(
                {"url": r.url, "failure": r.failure}
            ),
        )

        def on_ws(route):
            ws_urls.append(route.url)
            ws_routes.append(route)

        page.route_web_socket("**/ws", on_ws)
        page.add_init_script(
            "window.__unhandledRejections = [];"
            "window.addEventListener('unhandledrejection', (e) => {"
            "  window.__unhandledRejections.push(String(e.reason));"
            "});"
        )

        page.goto(url, wait_until="load")
        # Boot reaches the WebSocket only after the 2D renderer module has
        # loaded; poll briefly so a healthy boot is fast and a broken one
        # still reports what failed instead of hanging.
        for _ in range(40):
            if ws_urls:
                break
            page.wait_for_timeout(100)
        page.wait_for_timeout(300)

        unhandled = page.evaluate("window.__unhandledRejections || []")
        canvas_count = page.locator("#game-canvas").count()
        ready_state = page.evaluate("document.readyState")
        browser.close()

    print(
        json.dumps(
            {
                "url": url,
                "ready_state": ready_state,
                "console_errors": console_errors,
                "console_messages": console_messages,
                "page_errors": page_errors,
                "unhandled_rejections": unhandled,
                "bad_responses": bad_responses,
                "failed_requests": failed_requests,
                "ws_urls": ws_urls,
                "canvas_count": canvas_count,
            }
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
