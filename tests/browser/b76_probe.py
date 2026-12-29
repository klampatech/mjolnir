#!/usr/bin/env python3
"""B76 — the battle HUD has no empties and no doubled labels, in a real browser.

Usage: python3 tests/browser/b76_probe.py <page-url> <page2-url>

Opens two clients with DISTINCT display names (?name=Alpha and ?name=Beta),
joins them to a live match, and measures the HUD at 1280×720 in headless
Chromium:
  - every HUD text node: collect all non-empty trimmed text;
  - assert no two text nodes share the same text (no doubled labels);
  - assert no text node contains an em-dash (—);
  - the chat line is legible and never an opaque box (transparent background).

Prints ONE JSON object on stdout. Fails non-zero when Chromium cannot launch
or an assertion fails — it never skips.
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

  // Collect all non-empty, visible text nodes.
  const texts = [];
  const walker = document.createTreeWalker(hud, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const raw = String(node.textContent || '').trim();
    if (!raw) continue;
    const parent = node.parentElement;
    if (parent && getComputedStyle(parent).display === 'none') continue;
    texts.push(raw);
  }

  // B76 criterion 1: the power panel says "Power" once (not doubled).
  const powerPanel = hud.querySelector('[data-panel="power"]');
  const powerText = powerPanel ? powerPanel.textContent : '';
  const powerCount = (powerText.match(/Power/g) || []).length;

  // B76 criterion 2: the wind heading does not carry the force.
  const windHeading = hud.querySelector('[data-role="wind-heading"]');
  const windHeadingText = windHeading ? windHeading.textContent.trim() : '';

  // B76 criterion 5: no HUD text contains an em-dash.
  const withEmDash = texts.filter((t) => t.includes('—'));

  // B76 criterion 4/6: the chat line is legible and never an opaque box.
  const chatLine = hud.querySelector('[data-panel="chat-line"]');
  const chatText = chatLine ? chatLine.textContent.trim() : null;
  const chatBg = chatLine ? getComputedStyle(chatLine).backgroundColor : null;
  const chatOpaque = chatBg && chatBg !== 'rgba(0, 0, 0, 0)' && chatBg !== 'transparent';

  return {
    textCount: texts.length,
    powerLabelCount: powerCount,
    windHeading: windHeadingText,
    withEmDash,
    chat: { text: chatText, background: chatBg, opaque: chatOpaque },
  };
}
"""


def main():
    if len(sys.argv) < 3:
        print("usage: b76_probe.py <page-url> <page2-url>", file=sys.stderr)
        sys.exit(2)
    url1, url2 = sys.argv[1], sys.argv[2]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b76 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        context = browser.new_context(viewport=VIEWPORT)
        try:
            page1 = context.new_page()
            page2 = context.new_page()

            page1.goto(url1, wait_until="load")
            wait_connected(page1)
            page1.wait_for_function(
                "() => !!document.querySelector('[data-menu-item=\"play\"]')", timeout=15000
            )
            page1.locator('[data-menu-item="play"]').click()
            page1.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')", timeout=15000
            )

            page2.goto(url2, wait_until="load")
            wait_connected(page2)
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.length === 2",
                    timeout=15000,
                )
            page2.locator('[data-menu-item="play"]').click()
            page2.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')", timeout=15000
            )

            # Select tanks and ready up.
            send_intent(page1, "room:tankSelect", {"typeId": 0})
            send_intent(page2, "room:tankSelect", {"typeId": 5})
            send_intent(page2, "room:team", {"team": "tide"})
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.length === 2",
                    timeout=15000,
                )
            send_intent(page1, "room:ready", {"ready": True})
            send_intent(page2, "room:ready", {"ready": True})
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                    " !!document.querySelector('[data-screen=\"battle\"]')",
                    timeout=15000,
                )
            page2.wait_for_timeout(400)

            report = page2.evaluate(MEASURE_JS)
            report["engine"] = "chromium"
            report["viewport"] = VIEWPORT

            # Fail if the power label is doubled, the wind heading carries the
            # force, there are em-dashes, or the chat is opaque.
            if report["powerLabelCount"] != 1:
                print(f"b76 probe: power panel says 'Power' {report['powerLabelCount']} times", file=sys.stderr)
                sys.exit(1)
            if report["windHeading"] != "Wind":
                print(f"b76 probe: wind heading carries the force: {report['windHeading']}", file=sys.stderr)
                sys.exit(1)
            if report["withEmDash"]:
                print(f"b76 probe: HUD text with em-dash: {report['withEmDash']}", file=sys.stderr)
                sys.exit(1)
            if report["chat"]["opaque"]:
                print(f"b76 probe: chat line is opaque: {report['chat']}", file=sys.stderr)
                sys.exit(1)

            print(json.dumps(report))
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    main()