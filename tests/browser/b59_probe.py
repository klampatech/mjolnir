#!/usr/bin/env python3
"""B59 — the title menu fits inside its panel and is reachable by pointer.

Usage: python3 tests/browser/b59_probe.py <page-url> <screenshot-path>

Loads the real booted client at 1280 × 720 in headless Chromium, waits for
the title screen, measures the title-menu panel and each of the six menu
items, and clicks every item with a real pointer (page.mouse at the item's
centre) after re-loading the title each time. Reports the measured boxes,
the elementFromPoint hit at each centre, whether the click was delivered to
the button, and which screen the click entered. Fails non-zero (and prints
no JSON) when Chromium cannot launch — it never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
ITEMS = ["play", "store", "settings", "help", "credits", "exit"]
# Play leaves the title (and has no back control yet), so it is clicked last.
CLICK_ORDER = ["store", "settings", "help", "credits", "exit", "play"]

MEASURE_JS = """
() => {
  const panel = document.querySelector('[data-panel="title-menu"]');
  const root = document.querySelector('[data-screen="title"]');
  if (!panel || !root) return { missing: true };
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  const pr = panel.getBoundingClientRect();
  const items = [];
  for (const item of %s) {
    const b = document.querySelector(`[data-menu-item="${item}"]`);
    if (!b) { items.push({ item, missing: true }); continue; }
    const r = b.getBoundingClientRect();
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    const hitItem = hit && hit.closest ? hit.closest('[data-menu-item]') : null;
    items.push({
      item,
      text: b.textContent,
      rect: rect(b),
      insidePanel:
        r.x >= pr.x - 0.5 && r.y >= pr.y - 0.5 &&
        r.right <= pr.right + 0.5 && r.bottom <= pr.bottom + 0.5,
      insideViewport:
        r.x >= -0.5 && r.y >= -0.5 &&
        r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5,
      hitItem: hitItem ? hitItem.getAttribute('data-menu-item') : null,
      hitTag: hit ? hit.tagName : null,
      centre: { x: cx, y: cy },
    });
  }
  return {
    missing: false,
    panel: rect(panel),
    root: rect(root),
    nav: panel.querySelector('nav') ? rect(panel.querySelector('nav')) : null,
    items,
  };
}
""" % json.dumps(ITEMS)

ARM_CLICK_JS = """
(item) => {
  const b = document.querySelector(`[data-menu-item="${item}"]`);
  window.__b59click = 0;
  if (!b) return null;
  b.addEventListener('click', () => { window.__b59click += 1; }, { capture: true });
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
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
    page.wait_for_timeout(250)


def main():
    if len(sys.argv) < 3:
        print("usage: b59_probe.py <page-url> <screenshot-path>", file=sys.stderr)
        sys.exit(2)
    url, screenshot_path = sys.argv[1], sys.argv[2]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
    }

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b59 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        context = browser.new_context(viewport=VIEWPORT)
        page = context.new_page()
        page.on(
            "console",
            lambda msg: report["events"]["console_errors"].append(msg.text)
            if msg.type == "error"
            else None,
        )
        page.on(
            "pageerror",
            lambda err: report["events"]["page_errors"].append(str(err)),
        )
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

        os.makedirs(os.path.dirname(os.path.abspath(screenshot_path)), exist_ok=True)
        page.screenshot(path=screenshot_path)
        report["screenshot"] = {
            "path": screenshot_path,
            "bytes": os.path.getsize(screenshot_path),
        }

        measured = page.evaluate(MEASURE_JS)
        report["measure"] = measured

        def wait_screen(name, timeout=8000):
            page.wait_for_function(
                f"() => document.querySelector('[data-screen=\"{name}\"]') !== null",
                timeout=timeout,
            )

        def real_click(item):
            centre = page.evaluate(ARM_CLICK_JS, item)
            if centre is None:
                return {"item": item, "missing": True}
            # A real pointer click at the measured button centre. If anything
            # intercepts the point, the button's listener never fires.
            page.mouse.move(centre["x"], centre["y"])
            page.mouse.down()
            page.mouse.up()
            return None

        clicks = []
        for item in CLICK_ORDER:
            missing = real_click(item)
            if missing:
                clicks.append(missing)
                continue
            # Read the delivered click before any reload wipes the page.
            clicked = int(page.evaluate("() => window.__b59click || 0"))
            if item == "store":
                wait_screen("store")
                screen = page.evaluate("() => window.__mjolnir.flow.getState().screen")
                # The store's Back goes to the lobby (B56); re-boot to title.
                page.reload(wait_until="load")
                wait_title(page)
            elif item == "settings":
                wait_screen("settings")
                screen = page.evaluate("() => window.__mjolnir.flow.getState().screen")
                page.locator('[data-action="back"]').first.click(timeout=5000)
                wait_title(page)
            elif item == "help":
                wait_screen("help")
                screen = page.evaluate("() => window.__mjolnir.flow.getState().screen")
                # B60: Help's close is still a no-op, so re-boot to the title.
                page.reload(wait_until="load")
                wait_title(page)
            elif item == "play":
                page.wait_for_function(
                    "() => window.__mjolnir.flow.getState().screen !== 'title'",
                    timeout=8000,
                )
                screen = page.evaluate("() => window.__mjolnir.flow.getState().screen")
            else:
                page.wait_for_timeout(150)
                screen = page.evaluate("() => window.__mjolnir.flow.getState().screen")
            credits_panel = page.locator('[data-credits="true"]').count() > 0
            clicks.append({
                "item": item,
                "clicked": clicked,
                "screen": screen,
                "creditsPanel": credits_panel,
            })
        report["clicks"] = clicks
        browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
