#!/usr/bin/env python3
"""B136 — the in-game UI reads as icons, in a real headless browser.

Usage: python3 tests/browser/b136_probe.py <page-url>

Opens one client into a live battle at five viewport sizes and measures:
  - every control is an ICON, not a word: the toolbar (help, pause, chat,
    spectate, options) and the action buttons (skip, fire) each carry a
    drawn <svg> glyph (from the art pipeline's UI-icon set) plus a
    non-empty accessible name (aria-label) and a tooltip (title);
  - the key-hint block is gone: no printed keycaps anywhere in the frame;
  - the toolbar's measured width drops below the ~370px words width and
    the controls row stays inside the frame at every size;
  - the power gauge is styled to the design's language: the inverted drop
    shadow (a sun-coloured copy behind the track) is present, the fill
    carries the named motion, and the scale marks are the game's own
    0 · 25 · 50 · 75 · 100 range.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero
and prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SIZES = [
    (1024, 768),
    (1280, 720),
    (1440, 900),
    (1550, 1150),
    (1920, 1080),
]

MEASURE_JS = """
() => {
  const screen = document.querySelector('[data-screen="battle"]');
  if (!screen) throw new Error('battle screen not mounted');
  const controls = screen.querySelector('[data-role="controls"]');
  const iconButtons = [...screen.querySelectorAll('[data-action], [data-role="fire"], [data-role="skip"]')]
    .filter((n) => n.tagName === 'BUTTON')
    .map((n) => ({
      action: n.getAttribute('data-action') ?? n.getAttribute('data-role'),
      label: n.getAttribute('aria-label'),
      title: n.getAttribute('title'),
      hasSvg: Boolean(n.querySelector('svg')),
      text: n.textContent.trim(),
    }));
  const keyHints = screen.querySelectorAll('[data-role="battle-key-hints"], kbd');
  const gauge = {
    shadow: Boolean(screen.querySelector('[data-role="power-shadow"]')),
    fillTransition: (() => {
      const fill = screen.querySelector('[data-role="power-fill"]');
      return fill ? getComputedStyle(fill).transitionProperty : null;
    })(),
    scaleLabels: [...screen.querySelectorAll('[data-role="power-scale-label"]')]
      .map((n) => n.textContent.trim()),
  };
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom,
             width: r.width };
  };
  return {
    viewport: { w: innerWidth, h: innerHeight },
    controls: rect(controls),
    iconButtons,
    keyHintCount: keyHints.length,
    gauge,
  };
}
"""


def main():
    if len(sys.argv) < 2:
        print("usage: b136_probe.py <page-url>", file=sys.stderr)
        return 2
    url = sys.argv[1]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b136 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1

        context = browser.new_context(viewport={"width": 1280, "height": 720})
        try:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on("console",
                      lambda msg: errors.append(msg.text) if msg.type == "error" else None)

            page.goto(url, wait_until="load")
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"title\"]') &&"
                " window.__mjolnir && window.__mjolnir.shell &&"
                " window.__mjolnir.shell.getState().connection === 'connected'",
                timeout=20000,
            )
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length >= 1",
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
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!window.__mjolnir.getLastRendered &&"
                " !!window.__mjolnir.getLastRendered()",
                timeout=20000,
            )
            page.wait_for_timeout(400)

            sizes = []
            for w, h in SIZES:
                page.set_viewport_size({"width": w, "height": h})
                page.wait_for_timeout(250)
                report = page.evaluate(MEASURE_JS)
                sizes.append(report)

            # Every control is an icon with an accessible name + tooltip.
            base = sizes[1]  # 1280×720
            actions = {b["action"] for b in base["iconButtons"]}
            assert {"help", "pause", "chat", "spectate", "options", "skip",
                    "fire"} <= actions, f"missing icon controls: {actions}"
            for button in base["iconButtons"]:
                assert button["hasSvg"], f"{button['action']} has no drawn glyph"
                assert button["label"], f"{button['action']} has no accessible name"
                assert button["title"], f"{button['action']} has no tooltip"
                assert button["text"] == "", f"{button['action']} still prints words"
            # The key-hint block is gone.
            assert base["keyHintCount"] == 0, \
                f"printed keycaps remain: {base['keyHintCount']}"
            # The toolbar's width dropped and stays inside the frame at
            # every size.
            for report in sizes:
                assert report["controls"]["right"] <= report["viewport"]["w"], \
                    f"controls overflow at {report['viewport']}"
                assert report["controls"]["left"] >= 0 and \
                    report["controls"]["top"] >= 0, \
                    f"controls escape the frame at {report['viewport']}"
            assert base["controls"]["width"] < 370, \
                f"toolbar width did not drop: {base['controls']['width']}"
            # The gauge: shadow copy, named motion, own-range marks.
            assert base["gauge"]["shadow"], "no inverted drop shadow on the gauge"
            assert "width" in (base["gauge"]["fillTransition"] or ""), \
                f"the fill has no named motion: {base['gauge']['fillTransition']}"
            assert base["gauge"]["scaleLabels"] == ["0", "25", "50", "75", "100"], \
                f"scale marks are not the game's own range: {base['gauge']['scaleLabels']}"
            assert not errors, f"page errors: {errors}"

            report = {"ok": True, "engine": "chromium", "sizes": sizes,
                      "errors": errors}
            print(json.dumps(report))
            return 0
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    sys.exit(main())