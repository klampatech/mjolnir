#!/usr/bin/env python3
"""B130 — the in-game menu covers the game screen — no HUD behind the settings.

Usage: python3 tests/browser/b130_probe.py <page-url>

Opens a live single-player battle, opens the battle's option menu (pause
overlay), then its Settings screen, and measures in real headless Chromium:

  1. the pause overlay is opaque over the game screen and the battle HUD is
     HIDDEN (not merely covered) while it is open;
  2. the settings screen opened from the pause menu is opaque over the game
     screen (computed background is not transparent) and no HUD element is
     visible behind it — every HUD panel is hidden or fully covered;
  3. the Sound / Display / Controls panels and the Back / Save changes
     buttons sit inside the settings screen's own bounds and no pair of them
     overlaps.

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
        " !!document.querySelector('[data-family=\"hud\"]') &&"
        " !!document.querySelector('[data-family=\"aimWidget\"]') &&"
        " !!document.querySelector('[data-role=\"open-options\"]')",
        timeout=20000,
    )
    page.wait_for_timeout(250)


MEASURE_JS = r"""
(kind) => {
  const screenSel = kind === "pause" ? '[data-screen="pause"]' : '[data-screen="settings"]';
  const root = document.querySelector(screenSel);
  const rectObj = (r) => r
    ? { x: r.x, y: r.y, width: r.width, height: r.height,
        right: r.right, bottom: r.bottom }
    : null;

  const opacityOf = (bg) => {
    if (!bg) return null;
    const m = bg.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const parts = m[1].split(",").map((s) => s.trim());
    return parts.length >= 4 ? Number(parts[3]) : 1;
  };

  const rootBox = root ? rectObj(root.getBoundingClientRect()) : null;
  const rootStyle = root ? getComputedStyle(root) : null;

  const hud = document.querySelector('[data-family="hud"]');
  const hudEls = hud
    ? [hud, ...hud.querySelectorAll('[data-panel], [data-element], [data-role], [data-family]')]
    : [];
  const visibleHud = [];
  const uncoveredHud = [];
  for (const el of hudEls) {
    if (el === hud && !el.getAttribute("data-family")) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const rectShown = r.width > 0 && r.height > 0 && el.getClientRects().length > 0;
    const cssShown = cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0;
    if (!rectShown || !cssShown) continue;
    const name =
      el.getAttribute("data-role") ||
      el.getAttribute("data-element") ||
      el.getAttribute("data-panel") ||
      el.getAttribute("data-family") ||
      el.tagName;
    visibleHud.push(name);
    const cx = Math.min(window.innerWidth - 1, Math.max(0, r.x + r.width / 2));
    const cy = Math.min(window.innerHeight - 1, Math.max(0, r.y + r.height / 2));
    const top = document.elementFromPoint(cx, cy);
    if (!top || !(el === top || el.contains(top) || top.contains(el))) {
      uncoveredHud.push(name);
    }
  }

  const overlay = document.getElementById("battle-overlay");
  const hudRoot = document.querySelector('[data-family="hud"]');
  const hudRootRect = hudRoot ? hudRoot.getBoundingClientRect() : null;
  const out = {
    rootBox,
    rootBackgroundColor: rootStyle ? rootStyle.backgroundColor : null,
    rootBackgroundAlpha: rootStyle ? opacityOf(rootStyle.backgroundColor) : null,
    rootBackgroundImage: rootStyle ? rootStyle.backgroundImage : null,
    rootPosition: rootStyle ? rootStyle.position : null,
    rootZIndex: rootStyle ? rootStyle.zIndex : null,
    battleOverlayDisplay: overlay ? getComputedStyle(overlay).display : null,
    battleOverlayDataHudHidden: overlay ? overlay.getAttribute("data-hud-hidden") : null,
    hudRootVisible: hudRootRect
      ? hudRootRect.width > 0 &&
        hudRootRect.height > 0 &&
        hudRoot.getClientRects().length > 0 &&
        getComputedStyle(hudRoot).display !== "none"
      : false,
    hudElementsChecked: hudEls.length,
    visibleHud,
    uncoveredHud,
  };

  if (kind === "settings" && root) {
    const named = (sel) => root.querySelector(sel);
    const panels = [
      ["Sound", named('[data-panel="sound"]')],
      ["Display", named('[data-panel="display"]')],
      ["Controls", named('[data-panel="controls"]')],
      ["Back", named('[data-action="back"]')],
      ["Save changes", named('[data-action="save"]')],
    ].filter(([, el]) => !!el);
    const boxes = panels.map(([name, el]) => {
      const r = el.getBoundingClientRect();
      return {
        name,
        box: rectObj(r),
        withinRoot:
          !!rootBox &&
          r.x >= rootBox.x - 0.5 &&
          r.y >= rootBox.y - 0.5 &&
          r.right <= rootBox.right + 0.5 &&
          r.bottom <= rootBox.bottom + 0.5,
      };
    });
    const overlaps = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i].box;
        const b = boxes[j].box;
        const w = Math.min(a.right, b.right) - Math.max(a.x, b.x);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
        if (w > 0.5 && h > 0.5) {
          overlaps.push({ a: boxes[i].name, b: boxes[j].name, w, h });
        }
      }
    }
    out.panels = boxes;
    out.panelOverlaps = overlaps;
    out.allPanelsWithinRoot = boxes.length === 5 && boxes.every((p) => p.withinRoot);
  }
  return out;
}
"""


def run_scenario(browser, url):
    events = {
        "console_errors": [],
        "page_errors": [],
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

        report = {
            "initial": {
                "hudRootVisible": page.evaluate(
                    "() => { const h = document.querySelector('[data-family=\"hud\"]');"
                    " if (!h) return false; const r = h.getBoundingClientRect();"
                    " return r.width > 0 && r.height > 0 && h.getClientRects().length > 0"
                    " && getComputedStyle(h).display !== 'none'; }"
                ),
                "battleOverlayDisplay": page.evaluate(
                    "() => { const o = document.getElementById('battle-overlay');"
                    " return o ? getComputedStyle(o).display : null; }"
                ),
            }
        }

        # 1. the pause / option menu over the live battle
        page.locator('[data-role="open-options"]').first.click(timeout=8000)
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.flow) &&"
            " window.__mjolnir.flow.getState().overlay === 'pause' &&"
            " !!document.querySelector('[data-screen=\"pause\"]')",
            timeout=10000,
        )
        page.wait_for_timeout(120)
        report["pause"] = page.evaluate(MEASURE_JS, "pause")

        # 2. Settings from the pause menu
        page.locator('[data-screen="pause"] [data-action="settings"]').first.click(timeout=8000)
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.flow) &&"
            " window.__mjolnir.flow.getState().screen === 'settings' &&"
            " !!document.querySelector('[data-screen=\"settings\"]')",
            timeout=10000,
        )
        page.wait_for_timeout(150)
        report["settings"] = page.evaluate(MEASURE_JS, "settings")

        unhandled = page.evaluate("() => window.__unhandledRejections || []")
        report["errors"] = {
            "console_errors": list(events["console_errors"]),
            "page_errors": list(events["page_errors"]),
            "unhandled_rejections": unhandled,
            "bad_responses": list(events["bad_responses"]),
            "failed_requests": list(events["failed_requests"]),
        }
        return report
    finally:
        ctx.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b130_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b130 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
