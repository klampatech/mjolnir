#!/usr/bin/env python3
"""B60 — Help's close control (and Escape) returns to the title.

Usage: python3 tests/browser/b60_probe.py <page-url>

Loads the real booted client at 1280 × 720 in headless Chromium, clicks the
title's Help menu item with a real pointer, waits for the Help screen, checks
that it lists the key bindings, then closes it twice: once with the close
button and once with Escape — asserting each returns to the title screen.
Fails non-zero (and prints no JSON) when Chromium cannot launch — never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}


def wait_screen(page, name, timeout=20000):
    page.wait_for_function(
        f"() => !!document.querySelector('[data-screen=\"{name}\"]')",
        timeout=timeout,
    )


def wait_title(page):
    wait_screen(page, "title")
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


def open_help(page):
    item = page.locator('[data-menu-item="help"]').first
    item.click(timeout=8000)
    wait_screen(page, "help")
    page.wait_for_timeout(150)
    return page.evaluate(
        """() => {
          const root = document.querySelector('[data-screen="help"]');
          if (!root) return null;
          const bindings = [...root.querySelectorAll('[data-keybinding]')].map((n) => ({
            action: n.getAttribute('data-keybinding'),
            key: n.getAttribute('data-key'),
            text: n.textContent,
          }));
          return {
            count: Number(root.getAttribute('data-binding-count') || 0),
            bindings,
            hasClose: !!root.querySelector('[data-action="close"]'),
            screen: window.__mjolnir.flow.getState().screen,
            overlay: window.__mjolnir.flow.getState().overlay,
          };
        }"""
    )


def main():
    if len(sys.argv) < 2:
        print("usage: b60_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
        "opens": [],
    }

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b60 probe: chromium could not launch: {err}", file=sys.stderr)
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

        # 1. Help opened from the title; closed with the close control.
        first = open_help(page)
        page.locator('[data-action="close"]').first.click(timeout=5000)
        wait_title(page)
        first["after"] = page.evaluate(
            "() => ({ screen: window.__mjolnir.flow.getState().screen,"
            " overlay: window.__mjolnir.flow.getState().overlay,"
            " titleMounted: !!document.querySelector('[data-screen=\"title\"]') })"
        )
        report["opens"].append({"via": "close-button", **first})

        # 2. Help opened again; closed with Escape.
        second = open_help(page)
        page.locator('[data-action="close"]').first.focus()
        page.keyboard.press("Escape")
        wait_title(page)
        second["after"] = page.evaluate(
            "() => ({ screen: window.__mjolnir.flow.getState().screen,"
            " overlay: window.__mjolnir.flow.getState().overlay,"
            " titleMounted: !!document.querySelector('[data-screen=\"title\"]') })"
        )
        report["opens"].append({"via": "escape", **second})

        browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
