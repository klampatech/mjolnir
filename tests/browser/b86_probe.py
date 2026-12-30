#!/usr/bin/env python3
"""B86 — the stage screen shows the hazards and toggles, and the chosen stage
reaches the server.

Usage: python3 tests/browser/b86_probe.py <page-url>

Opens two real clients against the live host, reaches the ready room, and:

  1. reads the stage screen: three stage hazards (eight spawn slots each),
     eight feature toggles (seven changeable; version read-only), eleven map
     buttons, and the current stage (hollow);
  2. page 1 picks the Serenity map through the stage panel's map picker;
     both clients' shell and DOM follow the server's authoritative stage;
  3. page 2 switches the Return toggle off; both clients and the server follow;
  4. asserts zero console errors, page errors, unhandled rejections, failed
     requests or 4xx/5xx responses.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

READ_JS = """
() => {
  const panel = document.querySelector('[data-panel="stage"]');
  if (!panel) return { missing: true };
  const hazards = [...panel.querySelectorAll('[data-role="stage-hazard"]')].map((el) => ({
    id: el.getAttribute('data-hazard-id'),
    name: el.getAttribute('data-hazard-name'),
    spawnSlots: Number(el.getAttribute('data-spawn-slots')),
    text: (el.textContent || '').trim(),
  }));
  const toggles = [...panel.querySelectorAll('[data-role="stage-toggle"]')].map((el) => ({
    id: el.getAttribute('data-toggle-id'),
    name: el.getAttribute('data-toggle-name'),
    enabled: el.getAttribute('data-enabled'),
    changeable: el.getAttribute('data-changeable') === 'true',
    text: (el.textContent || '').trim(),
  }));
  const heading = panel.querySelector('h2');
  const toggleAttr = (id) => {
    const el = panel.querySelector(`[data-role="stage-toggle"][data-toggle-id="${id}"]`);
    return el ? el.getAttribute('data-enabled') : null;
  };
  const s = window.__mjolnir.shell.getState();
  return {
    missing: false,
    stageMapId: panel.getAttribute('data-stage-map-id'),
    stageName: panel.getAttribute('data-stage-name'),
    heading: heading ? heading.textContent.trim() : null,
    hazards,
    toggles,
    mapButtons: panel.querySelectorAll('[data-map-id]').length,
    windOn: toggleAttr('wind'),
    returnOn: toggleAttr('return'),
    shellMapId: s.mapId,
    shellToggles: s.stageToggles,
    shellReturn: s.stageToggles ? s.stageToggles.return : null,
    shellWind: s.stageToggles ? s.stageToggles.wind : null,
  };
}
"""


def attach_events(page, events):
    def on_console(msg):
        if msg.type == "error":
            events["console_errors"].append(msg.text)

    page.on("console", on_console)
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.on(
        "requestfailed",
        lambda req: events["failed_requests"].append(
            {"url": req.url, "failure": req.failure}
        ),
    )
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


def wait_connected(page):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=15000,
    )


def run_scenario(browser, url):
    events = {
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    ctx1 = browser.new_context(viewport=VIEWPORT)
    ctx2 = browser.new_context(viewport=VIEWPORT)
    try:
        pages = []
        for ctx in (ctx1, ctx2):
            page = ctx.new_page()
            attach_events(page, events)
            page.goto(url, wait_until="load")
            wait_connected(page)
            page.wait_for_function(
                "() => document.querySelector('[data-screen=\"title\"]') !== null",
                timeout=15000,
            )
            pages.append(page)
        page1, page2 = pages
        for page in pages:
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
            page.locator('[data-menu-item="play"]').click()
            page.wait_for_function(
                "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null &&"
                " document.querySelectorAll('[data-player-index]').length === 2",
                timeout=15000,
            )
        for page in pages:
            page.wait_for_function(
                "() => document.querySelector('[data-role=\"stage-screen\"]') !== null &&"
                " document.querySelectorAll('[data-role=\"stage-toggle\"]').length === 8",
                timeout=15000,
            )

        before = page1.evaluate(READ_JS)

        # page 1 picks the Serenity stage through the map picker.
        page1.locator(
            '[data-panel="stage"] [data-map-id="serenity"] [data-family="button"]'
        ).click(timeout=8000)
        for page in pages:
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().mapId === 'serenity' &&"
                " document.querySelector('[data-role=\"stage-screen\"]')?.getAttribute('data-stage-map-id') === 'serenity'",
                timeout=15000,
            )

        # page 2 switches the Return toggle off: the server decides, both
        # clients follow from the authoritative room:stage broadcast.
        page2.locator(
            '[data-role="stage-toggle"][data-toggle-id="return"]'
        ).click(timeout=8000)
        for page in pages:
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " const el = document.querySelector('[data-role=\"stage-toggle\"][data-toggle-id=\"return\"]');"
                " return s.stageToggles && s.stageToggles.return === false &&"
                " el && el.getAttribute('data-enabled') === 'false'; }",
                timeout=15000,
            )
        page1.wait_for_timeout(120)

        unhandled = []
        for page in pages:
            unhandled.extend(page.evaluate("() => window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "before": before,
            "page1": page1.evaluate(READ_JS),
            "page2": page2.evaluate(READ_JS),
        }
    finally:
        for ctx in (ctx1, ctx2):
            try:
                ctx.close()
            except Exception:  # noqa: BLE001
                pass


def main():
    if len(sys.argv) < 2:
        print("usage: b86_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b86 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))


if __name__ == "__main__":
    main()
