#!/usr/bin/env python3
"""B96 — the character select tints the background, proved in a browser.

Usage: python3 tests/browser/b96_probe.py <page-url> <screenshot-dir>

Opens two real clients in the same room at 1280 × 720, clicks two different
mobiles in the ready room's tank select (with real pointer clicks), and
measures:

  - the local player's pick drives the tint layer's computed background
    colour — it equals that mobile's accent.mobile.<id> token resolved from
    the art data, NOT the other player's pick;
  - the tint layer's computed opacity is the treatment strength and its
    transition is the named 0.3 s timing;
  - changing the pick (page 1) eases the computed colour through
    intermediate values rather than snapping, and settles on the new
    mobile's colour;
  - clicking "Random" emits a real pick, the server records the chosen
    typeId, and the tint becomes that ACTUAL mobile's colour (not a
    neutral);
  - the panels, text and buttons keep their palette computed styles across
    the pick;
  - two committed screenshots of the same ready room with different local
    picks differ in the background pixels outside the panels.

Fails non-zero (no JSON) when Chromium cannot launch — never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

# Background sampling points on the 1280 × 720 ready room, outside the panels.
BACKGROUND_POINTS = [
    (4, 4), (640, 4), (1276, 4),
    (4, 360), (868, 200), (868, 600), (1276, 360),
    (4, 716), (640, 716), (1276, 716),
]

TINT_JS = """
() => {
  const bg = document.querySelector('#menu-backdrop [data-family="menuBackground"]')
    || document.querySelector('[data-family="menuBackground"]');
  const tint = bg ? bg.querySelector('[data-layer="tint"]') : null;
  const root = document.querySelector('[data-screen="readyRoom"]');
  const cs = tint ? getComputedStyle(tint) : null;
  return {
    hasBackground: !!bg,
    inBackdrop: !!(bg && bg.closest('#menu-backdrop')),
    hasTint: !!tint,
    backgroundColor: cs ? cs.backgroundColor : null,
    opacity: cs ? Number(cs.opacity) : null,
    transitionProperty: cs ? cs.transitionProperty : null,
    transitionDuration: cs ? cs.transitionDuration : null,
    transitionTimingFunction: cs ? cs.transitionTimingFunction : null,
    rootTypeId: root ? root.getAttribute('data-tint-type-id') : null,
    rootMobile: root ? root.getAttribute('data-tint-mobile') : null,
    rootToken: root ? root.getAttribute('data-tint-token') : null,
    rootColor: root ? root.getAttribute('data-tint-color') : null,
    rootStrength: root ? root.getAttribute('data-tint-strength') : null,
    mobileCount: document.querySelectorAll('[data-feature="tankSelect"] [data-type-id]').length,
    hasRandom: !!document.querySelector('[data-role="tank-random"] button'),
    randomLabel: document.querySelector('[data-role="tank-random"] button')
      ? document.querySelector('[data-role="tank-random"] button').textContent.trim()
      : null,
  };
}
"""

STYLE_SNAPSHOT_JS = """
() => {
  const pick = (sel, props) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]));
  };
  return {
    titleBar: pick('[data-panel="title-bar"]', ['background-color', 'color']),
    mobilePanel: pick('[data-panel="mobile"]', ['background-color', 'color']),
    turnValue: pick('[data-role="turn-time-value"]', ['color']),
    ready: pick('[data-feature="ready"] button[data-variant="commit"]', ['background-color', 'color']),
    firstMobile: pick('[data-feature="tankSelect"] [data-type-id] button', ['background-color', 'color']),
    heading: pick('[data-screen="readyRoom"] h2', ['color']),
    leave: pick('[data-action="leave"]', ['background-color', 'color']),
  };
}
"""

EXPECTED_JS = """
async (typeId) => {
  const mobiles = await import('/art/src/mobiles/index.js');
  const palette = await import('/art/src/palette.js');
  const mobile = mobiles.BY_TYPE_ID[typeId];
  const hex = palette.resolve(mobile.accentToken);
  const n = parseInt(hex.slice(1), 16);
  return {
    id: mobile.id,
    typeId: mobile.typeId,
    token: mobile.accentToken,
    hex,
    rgb: `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`,
  };
}
"""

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


def wait_ready(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
        timeout=timeout,
    )
    page.wait_for_function(
        "() => document.querySelectorAll('[data-player-index]').length === 2",
        timeout=timeout,
    )


def pick_mobile(page, type_id):
    page.locator(
        f'[data-feature="tankSelect"] [data-type-id="{type_id}"] button'
    ).click(timeout=8000)


def wait_tint_type(page, type_id, timeout=15000):
    page.wait_for_function(
        "() => { const el = document.querySelector('[data-screen=\"readyRoom\"]');"
        f" return !!el && el.getAttribute('data-tint-type-id') === '{type_id}'; }}",
        timeout=timeout,
    )



def main():
    if len(sys.argv) < 3:
        print("usage: b96_probe.py <page-url> <screenshot-dir>", file=sys.stderr)
        sys.exit(2)
    url, shot_dir = sys.argv[1], sys.argv[2]
    os.makedirs(shot_dir, exist_ok=True)
    shot_a = os.path.join(shot_dir, "b96-ready-room-a.png")
    shot_b = os.path.join(shot_dir, "b96-ready-room-b.png")
    events = {"console_errors": [], "page_errors": [], "bad_responses": []}
    report = {"engine": "chromium", "viewport": VIEWPORT, "events": events}

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b96 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        try:
            ctx = browser.new_context(viewport=VIEWPORT)
            page1 = ctx.new_page()
            page2 = ctx.new_page()
            for pg in (page1, page2):
                attach_events(pg, events)

            page1.goto(url, wait_until="load")
            wait_title(page1)
            page1.locator('[data-menu-item="play"]').first.click(timeout=8000)
            page1.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                timeout=15000,
            )

            page2.goto(url, wait_until="load")
            wait_title(page2)
            page2.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
            page2.locator('[data-menu-item="play"]').first.click(timeout=8000)
            for pg in (page1, page2):
                wait_ready(pg)

            # Pick a different mobile on each player. The pick travels through
            # the real button -> room:tankSelect -> server -> turn:state path.
            pick_mobile(page1, 0)
            pick_mobile(page2, 5)
            wait_tint_type(page1, "0")
            wait_tint_type(page2, "5")
            page1.wait_for_timeout(450)
            page2.wait_for_timeout(450)

            expected_a = page1.evaluate(EXPECTED_JS, 0)
            expected_other = page1.evaluate(EXPECTED_JS, 5)
            expected_b = page1.evaluate(EXPECTED_JS, 1)

            report["pick_a"] = {
                "expected": expected_a,
                "tint": page1.evaluate(TINT_JS),
                "other_expected": expected_other,
            }
            report["page2_pick"] = {
                "expected": expected_other,
                "tint": page2.evaluate(TINT_JS),
            }
            report["styles_a"] = page1.evaluate(STYLE_SNAPSHOT_JS)
            page1.screenshot(path=shot_a)

            # Change page 1's pick (0 -> 1) and sample the tint colour across
            # the transition: it must pass through intermediate colours, not
            # snap, and settle on the new mobile's colour.
            import time

            tint_color_js = """() => {
              const bg = document.querySelector('#menu-backdrop [data-family="menuBackground"]')
                || document.querySelector('[data-family="menuBackground"]');
              const tint = bg ? bg.querySelector('[data-layer="tint"]') : null;
              if (!tint) return null;
              const cs = getComputedStyle(tint);
              const root = document.querySelector('[data-screen="readyRoom"]');
              return {
                color: cs.backgroundColor,
                opacity: Number(cs.opacity),
                typeId: root ? root.getAttribute('data-tint-type-id') : null,
              };
            }"""
            samples = [page1.evaluate(tint_color_js)]
            started = time.monotonic()
            pick_mobile(page1, 1)
            while time.monotonic() - started < 0.8:
                samples.append(page1.evaluate(tint_color_js))
                time.sleep(0.02)
            wait_tint_type(page1, "1")
            page1.wait_for_timeout(350)
            samples.append(page1.evaluate(tint_color_js))
            report["easing"] = samples
            report["pick_b"] = {
                "expected": expected_b,
                "tint": page1.evaluate(TINT_JS),
            }
            report["styles_b"] = page1.evaluate(STYLE_SNAPSHOT_JS)
            page1.screenshot(path=shot_b)

            # Random: page 2 clicks Random; the server records the chosen
            # typeId and the tint becomes that ACTUAL mobile's colour.
            before_state = page2.evaluate(
                "() => window.__mjolnir.shell.getState().players[1]?.typeId"
            )
            page2.locator('[data-role="tank-random"] button').click(timeout=8000)
            page2.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" const p = ps[1]; const el = document.querySelector('[data-screen=\"readyRoom\"]');"
                f" return !!p && p.typeId !== {before_state} && !!el &&"
                f" el.getAttribute('data-tint-type-id') === String(p.typeId); }}",
                timeout=15000,
            )
            page2.wait_for_timeout(450)
            after_state = page2.evaluate(
                "() => window.__mjolnir.shell.getState().players[1]?.typeId"
            )
            report["random"] = {
                "before_type_id": before_state,
                "after_type_id": after_state,
                "expected": page2.evaluate(EXPECTED_JS, after_state),
                "tint": page2.evaluate(TINT_JS),
            }

            # Page 1's tint stayed its own pick while page 2 picked.
            report["page1_after_other_picks"] = page1.evaluate(TINT_JS)

            try:
                from PIL import Image

                img_a = Image.open(shot_a).convert("RGB")
                img_b = Image.open(shot_b).convert("RGB")
                pa = {f"{x},{y}": list(img_a.getpixel((x, y))) for x, y in BACKGROUND_POINTS}
                pb = {f"{x},{y}": list(img_b.getpixel((x, y))) for x, y in BACKGROUND_POINTS}
                diffs = []
                for key in pa:
                    diffs.append(
                        sum(abs(pa[key][i] - pb[key][i]) for i in range(3)) / 3.0
                    )
                report["pixels"] = {
                    "a": pa,
                    "b": pb,
                    "mean_diff": round(sum(diffs) / len(diffs), 2),
                    "max_diff": round(max(diffs), 2),
                    "size": {"w": img_a.width, "h": img_a.height},
                }
            except Exception as err:  # pragma: no cover
                report["pixel_error"] = str(err)

            report["screenshots"] = {
                "a": {"path": shot_a, "bytes": os.path.getsize(shot_a)},
                "b": {"path": shot_b, "bytes": os.path.getsize(shot_b)},
            }
            ctx.close()
        finally:
            browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
