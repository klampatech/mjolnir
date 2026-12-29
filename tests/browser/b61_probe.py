#!/usr/bin/env python3
"""B61 — the Credits panel opens from the title and its close returns.

Usage: python3 tests/browser/b61_probe.py <page-url>

Loads the real booted client at 1280 × 720 in headless Chromium, clicks the
title's Credits menu item with a real pointer, checks that the credits panel
(`[data-credits="true"]`) appears with its content and that the title was
re-rendered with the state (`data-credits-open="true"`, a new title root),
then clicks the close control and checks the panel is gone, the title root
was re-rendered with `data-credits-open="false"`, and the flow stays on the
title. Fails non-zero (and prints no JSON) when Chromium cannot launch.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}


def wait_title(page):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]')",
        timeout=20000,
    )
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=20000,
    )


def settle(page):
    page.evaluate(
        "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
    )
    page.wait_for_timeout(150)


def credits_state(page):
    return page.evaluate(
        """() => {
          const root = document.querySelector('[data-screen="title"]');
          const panel = document.querySelector('[data-credits="true"]');
          const close = document.querySelector('[data-action="credits-close"]');
          const rect = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height };
          };
          return {
            screen: window.__mjolnir.flow.getState().screen,
            overlay: window.__mjolnir.flow.getState().overlay,
            titleRootReplaced: root !== window.__b61Root,
            creditsOpenAttr: root ? root.getAttribute('data-credits-open') : null,
            panel: panel ? {
              rect: rect(panel),
              text: panel.textContent,
              title: panel.querySelector('h2') ? panel.querySelector('h2').textContent : null,
              body: panel.querySelector('p') ? panel.querySelector('p').textContent : null,
            } : null,
            close: close ? { rect: rect(close), text: close.textContent } : null,
          };
        }"""
    )


def main():
    if len(sys.argv) < 2:
        print("usage: b61_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
    }

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b61 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        page = browser.new_context(viewport=VIEWPORT).new_page()
        page.on(
            "console",
            lambda msg: report["events"]["console_errors"].append(msg.text)
            if msg.type == "error"
            else None,
        )
        page.on("pageerror", lambda err: report["events"]["page_errors"].append(str(err)))
        page.on(
            "response",
            lambda res: report["events"]["bad_responses"].append(
                {"status": res.status, "url": res.url}
            )
            if res.status >= 400
            else None,
        )

        page.goto(url, wait_until="load")
        wait_title(page)
        settle(page)

        # Remember the pre-click title root so the re-render is observable.
        page.evaluate(
            "() => { window.__b61Root = document.querySelector('[data-screen=\"title\"]'); }"
        )
        report["before"] = credits_state(page)

        # Real pointer click on the Credits menu item.
        page.locator('[data-menu-item="credits"]').first.click(timeout=8000)
        page.wait_for_selector('[data-credits="true"]', timeout=5000)
        page.wait_for_timeout(150)
        report["opened"] = credits_state(page)

        # Remember the opened root, then click the close control.
        page.evaluate(
            "() => { window.__b61Root = document.querySelector('[data-screen=\"title\"]'); }"
        )
        page.locator('[data-action="credits-close"]').first.click(timeout=5000)
        page.wait_for_function(
            "() => document.querySelector('[data-credits=\"true\"]') === null",
            timeout=5000,
        )
        page.wait_for_timeout(150)
        report["closed"] = credits_state(page)

        browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
