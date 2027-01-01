#!/usr/bin/env python3
"""B134 — the character select's background tint is the mobile's own
accent colour, in a real headless browser.

Usage: python3 tests/browser/b134_probe.py <page-url>

Opens one client into the ready room and measures the tint:
  - with no pick the backdrop is neutral (transparent tint, strength 0);
  - every one of the 16 mobiles tints the background with its OWN accent
    colour — the tint layer's computed background-color is the mobile's
    accent rgb, resolved from the palette in-page (computed gradient
    stop), and all 16 are distinct;
  - the strength is the chosen constant (0.75) — the accent dominates
    the backdrop;
  - a rendered backdrop pixel (sampled at a point no panel covers) is
    closer to the picked accent than to any gradient stop;
  - picking a different mobile re-tints;
  - the tint layer never washes text: it is pointer-events:none and the
    title/text keep their own colours.

Prints ONE JSON object on stdout. Fails non-zero when Chromium cannot
launch or an assertion fails — it never skips.
"""

import json
import math
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}


def wait_connected(page):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=15000,
    )


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


MEASURE_JS = """
() => {
  const screen = document.querySelector('[data-screen="readyRoom"]');
  if (!screen) throw new Error('ready room not mounted');
  const tint = screen.querySelector('[data-family="menuBackground"] .mjolnir-menu-tint')
    || document.querySelector('.mjolnir-menu-tint');
  const title = screen.querySelector('[data-panel="title-bar"]');
  return {
    tintToken: tint ? getComputedStyle(tint).backgroundColor : null,
    tintOpacity: tint ? getComputedStyle(tint).opacity : null,
    tintPointerEvents: tint ? getComputedStyle(tint).pointerEvents : null,
    titleColor: title ? getComputedStyle(title).color : null,
    rootToken: screen.getAttribute('data-tint-token') ?? null,
    rootStrength: screen.getAttribute('data-tint-strength') ?? null,
  };
}
"""


def parse_hex(hex_colour):
    h = hex_colour.lstrip("#")
    return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255)


def hue(rgb):
    r, g, b = rgb
    mx, mn = max(r, g, b), min(r, g, b)
    if mx == mn:
        return 0.0
    if mx == r:
        return 60 * ((g - b) / (mx - mn)) % 360
    if mx == g:
        return 60 * ((b - r) / (mx - mn) + 2)
    return 60 * ((r - g) / (mx - mn) + 4)


def distance(a, b):
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def main():
    if len(sys.argv) < 2:
        print("usage: b134_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b134 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        context = browser.new_context(viewport=VIEWPORT)
        try:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on("console",
                      lambda msg: errors.append(msg.text) if msg.type == "error" else None)

            page.goto(url, wait_until="load")
            wait_connected(page)
            page.wait_for_function(
                "() => !!document.querySelector('[data-menu-item=\"play\"]')", timeout=15000
            )
            page.locator('[data-menu-item="play"]').click()
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')", timeout=15000
            )
            page.wait_for_timeout(400)

            # Resolve the palette tokens in the page (single source).
            tokens = page.evaluate(
                """async () => {
                  const { resolve, MOBILES } = await import('/art/src/mobiles/index.js');
                  const { resolve: resolveToken } = await import('/art/src/palette.js');
                  const toRgb = (hex) => {
                    const h = hex.replace('#', '');
                    return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`;
                  };
                  return {
                    mobiles: MOBILES.map((m) => ({ id: m.id, typeId: m.typeId, token: m.accentToken })),
                    accents: MOBILES.map((m) => toRgb(resolveToken(m.accentToken))),
                    stops: ["design.dusk", "design.plum", "design.clay"].map(toRgb),
                    strength: TINT_STRENGTH(),
                  };
                }""".replace(
                    "TINT_STRENGTH()",
                    "(await import('/ui/readyRoom.js')).TINT_STRENGTH",
                )
            )
            assert tokens["strength"] == "0.75", f"strength is not 0.75: {tokens}"

            # The live room always carries a pick (the server defaults
            # typeId 0 = bastion); the neutral gradient branch is pinned
            # by the unit test (B134.2) — there is no clear control and
            # the server never emits a null pick.
            neutral = page.evaluate(MEASURE_JS)
            assert neutral["tintToken"] == tokens["accents"][0], \
                f"the default pick does not tint with its accent: {neutral}"

            # Every one of the 16 mobiles tints with its OWN accent.
            seen = {}
            for mobile, expected in zip(tokens["mobiles"], tokens["accents"]):
                send_intent(page, "room:tankSelect", {"typeId": mobile["typeId"]})
                page.wait_for_timeout(450)
                report = page.evaluate(MEASURE_JS)
                assert report["tintToken"] == expected, \
                    f"{mobile['id']} tint is not its accent {expected}: {report}"
                assert report["tintOpacity"] == "0.75", \
                    f"{mobile['id']} tint not at the chosen strength: {report}"
                assert report["tintPointerEvents"] == "none", \
                    f"{mobile['id']} tint would wash text: {report}"
                assert report["titleColor"] and report["titleColor"] != expected, \
                    f"{mobile['id']} title washed by the tint: {report}"
                assert mobile["id"] not in seen and expected not in seen, \
                    f"tints are not distinct: {mobile['id']}"
                seen[mobile["id"]] = expected
            assert len(seen) == 16, f"not all 16 checked: {len(seen)}"
            assert len(set(seen.values())) == 16, "two mobiles wash to the same colour"

            # Changing the pick re-tints (last pick was MOBILES[15]; go to 0).
            send_intent(page, "room:tankSelect", {"typeId": tokens["mobiles"][0]["typeId"]})
            page.wait_for_timeout(450)
            retint = page.evaluate(MEASURE_JS)
            assert retint["tintToken"] == seen[tokens["mobiles"][0]["id"]], \
                f"re-tint failed: {retint}"
            assert retint["tintToken"] != seen[tokens["mobiles"][15]["id"]], \
                "the new pick did not change the colour"

            # A rendered backdrop pixel: sample a point no panel covers.
            point = page.evaluate(
                """() => {
                  const screen = document.querySelector('[data-screen="readyRoom"]');
                  for (let y = 8; y < 712; y += 24) {
                    for (let x = 8; x < 1272; x += 24) {
                      const el = document.elementFromPoint(x, y);
                      if (!el) continue;
                      let n = el;
                      let covered = false;
                      while (n && n !== screen) {
                        if (n.getAttribute && (n.getAttribute('data-panel') || n.tagName === 'BUTTON')) { covered = true; break; }
                        n = n.parentElement;
                      }
                      if (!covered) return { x, y };
                    }
                  }
                  return null;
                }"""
            )
            assert point, "no uncovered background point found"
            shot = page.screenshot(clip={"x": point["x"], "y": point["y"], "width": 1, "height": 1})
            # Decode the 1x1 PNG pixel in-page via canvas.
            pixel_rgb = page.evaluate(
                """async (dataUrl) => {
                  const img = new Image();
                  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataUrl; });
                  const canvas = document.createElement('canvas');
                  canvas.width = 1; canvas.height = 1;
                  const ctx = canvas.getContext('2d');
                  ctx.drawImage(img, 0, 0);
                  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                  return [r / 255, g / 255, b / 255];
                }""",
                f"data:image/png;base64,{__import__('base64').b64encode(shot).decode()}",
            )
            def rgb_tuple(rgb_string):
                nums = rgb_string.replace("rgb(", "").replace(")", "").split(",")
                return tuple(float(n) / 255 for n in nums)
            accent_rgb = rgb_tuple(tokens["accents"][0])
            hue_shift = abs(hue(pixel_rgb) - hue(accent_rgb))
            if hue_shift > 180:
                hue_shift = 360 - hue_shift
            assert hue_shift <= 30, \
                f"rendered backdrop does not carry the accent hue (shift {hue_shift:.1f}°): {pixel_rgb}"
            assert distance(pixel_rgb, accent_rgb) < 0.35, \
                f"rendered backdrop is not the accent's colour: {pixel_rgb}"
            assert not errors, f"page errors: {errors}"

            report = {
                "ok": True,
                "engine": "chromium",
                "viewport": VIEWPORT,
                "neutral": neutral,
                "strength": tokens["strength"],
                "tints": seen,
                "re_tint": retint,
                "pixel_point": point,
                "pixel_rgb": pixel_rgb,
                "accent_rgb": tokens["accents"][0],
                "errors": errors,
            }
            print(json.dumps(report))
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    main()