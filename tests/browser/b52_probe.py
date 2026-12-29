#!/usr/bin/env python3
"""B52 — the title's Exit closes the tab, or shows the documented exit notice.

Usage: python3 tests/browser/b52_probe.py <page-url>

Loads the real booted client at 1280 × 720 in headless Chromium twice:

  1. A real pointer click on the title's Exit menu item. The probe records
     whether the tab closed, and when the browser refuses a script-close on
     a tab it did not open (hosted build) it checks the documented exit
     notice ([data-exited="true"], the notice text, and that the client
     disconnected). It also counts calls to window.close().
  2. A real keyboard walk: Tab from the top of the page until the Exit
     control has focus, then Enter to activate it — the exit control stays
     keyboard-reachable (B40's menu invariant). Then the same closed/notice
     check.

Fails non-zero (and prints no JSON) when Chromium cannot launch — never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

COUNT_CLOSE_JS = """
(() => {
  window.__b52closeCalls = 0;
  const original = window.close.bind(window);
  window.close = function () {
    window.__b52closeCalls += 1;
    try { return original(); } catch (err) { return undefined; }
  };
})();
"""


def wait_title(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]')",
        timeout=timeout,
    )
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def settle(page):
    page.evaluate(
        "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
    )
    page.wait_for_timeout(150)


def attach(page, report):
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


def outcome(page):
    """Closed, or still open with the exit notice — the report's evidence."""
    try:
        if page.is_closed():
            return {"closed": True}
    except Exception:  # noqa: BLE001 — a closed page raises on some engines
        return {"closed": True}
    try:
        return page.evaluate(
            """() => {
              const notice = document.querySelector('[data-panel="exit-notice"]');
              const root = document.querySelector('[data-screen="title"]');
              const heading = notice ? notice.querySelector('h2') : null;
              const body = notice ? notice.querySelector('p') : null;
              return {
                closed: false,
                closeCalls: window.__b52closeCalls || 0,
                titleExitedAttr: root ? root.getAttribute('data-exited') : null,
                notice: notice ? {
                  text: notice.textContent,
                  role: notice.getAttribute('role'),
                  exitedAttr: notice.getAttribute('data-exited'),
                  heading: heading ? heading.textContent : null,
                  body: body ? body.textContent : null,
                } : null,
                connection: window.__mjolnir && window.__mjolnir.shell
                  ? window.__mjolnir.shell.getState().connection
                  : null,
                overlay: window.__mjolnir && window.__mjolnir.flow
                  ? window.__mjolnir.flow.getState().overlay
                  : null,
                wsGone: !(window.__mjolnir && window.__mjolnir.net && window.__mjolnir.net.ws),
                netClosing: window.__mjolnir && window.__mjolnir.net
                  ? Boolean(window.__mjolnir.net.closing)
                  : null,
              };
            }"""
        )
    except Exception as err:  # noqa: BLE001 — target closed between checks
        return {"closed": True, "closedDuringEvaluate": str(err)}


def main():
    if len(sys.argv) < 2:
        print("usage: b52_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
        "click": None,
        "keyboard": None,
    }

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b52 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        # 1. Real pointer click on Exit.
        ctx1 = browser.new_context(viewport=VIEWPORT)
        ctx1.add_init_script(COUNT_CLOSE_JS)
        page1 = ctx1.new_page()
        attach(page1, report)
        page1.goto(url, wait_until="load")
        wait_title(page1)
        settle(page1)
        page1.locator('[data-menu-item="exit"]').first.click(timeout=8000)
        page1.wait_for_timeout(500)
        report["click"] = outcome(page1)

        # 2. Keyboard reachability: Tab to Exit, then Enter activates it.
        ctx2 = browser.new_context(viewport=VIEWPORT)
        ctx2.add_init_script(COUNT_CLOSE_JS)
        page2 = ctx2.new_page()
        attach(page2, report)
        page2.goto(url, wait_until="load")
        wait_title(page2)
        settle(page2)

        reached = None
        for presses in range(1, 41):
            page2.keyboard.press("Tab")
            focused = page2.evaluate(
                """() => {
                  const el = document.activeElement;
                  return {
                    item: el && el.getAttribute ? el.getAttribute('data-menu-item') : null,
                    tag: el ? el.tagName : null,
                    tabindex: el && el.getAttribute ? el.getAttribute('tabindex') : null,
                    text: el ? el.textContent : null,
                  };
                }"""
            )
            if focused.get("item") == "exit":
                reached = {"tabPresses": presses, **focused}
                break
        keyboard = {"reached": reached}
        if reached:
            page2.keyboard.press("Enter")
            page2.wait_for_timeout(500)
            keyboard["activated"] = outcome(page2)
        report["keyboard"] = keyboard

        try:
            ctx1.close()
        except Exception:  # noqa: BLE001 — closed with its page
            pass
        try:
            ctx2.close()
        except Exception:  # noqa: BLE001 — closed with its page
            pass
        browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
