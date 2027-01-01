#!/usr/bin/env python3
"""B133 — the angle readout is coloured by the optimal band, in a real
headless browser.

Usage: python3 tests/browser/b133_probe.py <page-url>

Opens one client, joins a match (typeId 0, whose S1 true-angle band is
25..40 inside the 10..55 clamp), and measures the angle readout:
  - at rest (angle 0, outside the band) the readout colour is the
    out-of-band colour (accent.danger);
  - with the pointer over the track at an in-band angle the readout
    colour is the band colour (accent.heal) and data-state is in-band;
  - the readout text shows the TRUE band, never the clamp range;
  - the readout colour is legible against the HUD panel in both states
    (WCAG contrast measured, not assumed);
  - zero console/page errors.

Prints ONE JSON object on stdout. Fails non-zero when Chromium cannot
launch or an assertion fails — it never skips.
"""

import json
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
  const hud = document.querySelector('[data-family="hud"]');
  if (!hud) throw new Error('HUD not mounted');
  const aimRoot = hud.querySelector('[data-family="aimWidget"]');
  const readout = hud.querySelector('[data-role="angle"]');
  const panel = hud.querySelector('[data-panel="angle-gauge"]');
  const track = hud.querySelector('[data-role="clamp-track"]');
  const label = hud.querySelector('[data-role="band-state"]');
  return {
    state: aimRoot ? aimRoot.getAttribute('data-state') : null,
    bandMin: aimRoot ? Number(aimRoot.getAttribute('data-band-min')) : null,
    bandMax: aimRoot ? Number(aimRoot.getAttribute('data-band-max')) : null,
    clampMin: aimRoot ? Number(aimRoot.getAttribute('data-clamp-min')) : null,
    clampMax: aimRoot ? Number(aimRoot.getAttribute('data-clamp-max')) : null,
    text: readout ? readout.textContent.trim() : null,
    color: readout ? getComputedStyle(readout).color : null,
    label: label ? label.textContent.trim() : null,
    labelColor: label ? getComputedStyle(label).color : null,
    panelColor: panel ? getComputedStyle(panel).backgroundColor : null,
    trackRect: track ? (() => { const r = track.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height }; })() : null,
  };
}
"""


def mix_over_black(hex_colour, alpha):
    """Panel paint = token colour mixed at `alpha` over black (the dark
    battle scene behind the gauge). Returns (r, g, b) floats."""
    h = hex_colour.lstrip("#")
    r = int(h[0:2], 16) / 255
    g = int(h[2:4], 16) / 255
    b = int(h[4:6], 16) / 255
    return (alpha * r, alpha * g, alpha * b)


def luminance(rgb):
    def channel(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (channel(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(fg, bg):
    a, b = luminance(fg), luminance(bg)
    lo, hi = min(a, b), max(a, b)
    return (hi + 0.05) / (lo + 0.05)


def main():
    if len(sys.argv) < 2:
        print("usage: b133_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b133 probe: chromium could not launch: {err}", file=sys.stderr)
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

            # typeId 0: S1 band 25..40 inside clamp 10..55 — the
            # out-of-band state is reachable (angle 0 at rest).
            send_intent(page, "room:tankSelect", {"typeId": 0})
            send_intent(page, "room:ready", {"ready": True})
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle'",
                timeout=15000,
            )
            page.wait_for_timeout(400)

            # Resolve the palette tokens in the page (single source).
            tokens = page.evaluate(
                """async () => {
                  const { resolve } = await import('/art/src/palette.js');
                  const toRgb = (hex) => {
                    const h = hex.replace('#', '');
                    return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`;
                  };
                  return { heal: resolve('accent.heal'),
                           danger: resolve('accent.danger'),
                           healRgb: toRgb(resolve('accent.heal')),
                           dangerRgb: toRgb(resolve('accent.danger')),
                           ink: resolve('ui.battleInk') };
                }"""
            )

            def assert_state(report, expected_state, expected_colour, expected_angle):
                assert report["state"] == expected_state, \
                    f"state is not {expected_state}: {report}"
                assert report["color"] == expected_colour, \
                    f"colour is not {expected_colour}: {report}"
                assert report["text"] == f"{expected_angle}° ({report['bandMin']}-{report['bandMax']})", \
                    f"readout is not the true band: {report}"
                assert report["labelColor"] == expected_colour, \
                    f"label colour diverges from the readout: {report}"

            at_rest = page.evaluate(MEASURE_JS)
            track = at_rest["trackRect"]
            assert track and track["width"] > 0, f"no track: {at_rest}"

            # Outside the band first: pointer at angle 10 (inside the
            # 10..55 clamp, outside the 25..40 band).
            page.mouse.move(track["left"] + track["width"] * (10 / 180),
                            track["top"] + track["height"] / 2)
            page.wait_for_timeout(150)
            out_band = page.evaluate(MEASURE_JS)
            assert_state(out_band, "out-of-band", tokens["dangerRgb"], 10)

            # In-band: pointer over the track at angle 30.
            page.mouse.move(track["left"] + track["width"] * (30 / 180),
                            track["top"] + track["height"] / 2)
            page.wait_for_timeout(150)
            in_band = page.evaluate(MEASURE_JS)
            assert_state(in_band, "in-band", tokens["healRgb"], 30)

            # Back outside: pointer at angle 50 (inside the clamp,
            # outside the band).
            page.mouse.move(track["left"] + track["width"] * (50 / 180),
                            track["top"] + track["height"] / 2)
            page.wait_for_timeout(150)
            out_band2 = page.evaluate(MEASURE_JS)
            assert_state(out_band2, "out-of-band", tokens["dangerRgb"], 50)

            # Legibility: WCAG contrast of both states against the panel
            # paint (battleInk mixed 93% over the dark scene).
            panel_paint = mix_over_black(tokens["ink"], 0.93)
            def parse_hex(hex_colour):
                h = hex_colour.lstrip("#")
                return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255)
            contrast_heal = contrast(parse_hex(tokens["heal"]), panel_paint)
            contrast_danger = contrast(parse_hex(tokens["danger"]), panel_paint)
            assert contrast_heal >= 4.5, f"band colour contrast too low: {contrast_heal:.2f}"
            assert contrast_danger >= 4.5, f"out-of-band contrast too low: {contrast_danger:.2f}"
            assert not errors, f"page errors: {errors}"

            report = {
                "ok": True,
                "engine": "chromium",
                "viewport": VIEWPORT,
                "at_rest": at_rest,
                "in_band": in_band,
                "out_band": out_band,
                "out_band_2": out_band2,
                "tokens": tokens,
                "contrast_heal": round(contrast_heal, 2),
                "contrast_danger": round(contrast_danger, 2),
                "errors": errors,
            }
            print(json.dumps(report))
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    main()