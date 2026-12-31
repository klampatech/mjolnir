#!/usr/bin/env python3
"""B67 — the battle HUD's panels do not collide, in a real headless browser.

Usage: python3 tests/browser/b67_probe.py <page-url> <screenshot-path>

Opens the served page (with ?ws= naming the game server), joins two clients,
starts the match, and measures the LIVE HUD at 1280 × 720 in headless
Chromium:
  - every text node inside every HUD panel: its client rects, whether each
    rect is inside its own panel, whether any two rects overlap, and whether
    elementFromPoint at each rect's centre lands on that text's own element
    (nothing under another element);
  - the power panel: Power heading, Items heading, the original's bar
    (section marks + last-power slit), scale
    labels in order and clear of each other, shot buttons, item buttons,
    Skip and Fire — legible, inside the panel, in the design's order;
  - the wind panel: Wind 5, Blowing east, the force bar and direction
    `right`, with the dial sitting in the panel and not on any text;
  - the chat line: the server's last line or a legible placeholder — never
    a lone dash;
  - the panels' boxes relative to the canvas (B57's design positions);
  - a real screenshot of the live battle.

Prints ONE JSON object on stdout. Fails non-zero (and prints no JSON) when
Chromium cannot launch — it never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
SLOT0_TANK = 0
SLOT1_TANK = 5
SLOT1_TEAM = "tide"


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
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
  const inside = (r, box) =>
    r.x >= box.x - 0.5 && r.y >= box.y - 0.5 &&
    r.right <= box.right + 0.5 && r.bottom <= box.bottom + 0.5;
  const overlaps = (a, b) =>
    a.x < b.right - 0.5 && a.right > b.x + 0.5 &&
    a.y < b.bottom - 0.5 && a.bottom > b.y + 0.5;

  const hud = document.querySelector('[data-family="hud"]');
  const canvas = document.getElementById('game-canvas');
  const canvasRect = rect(canvas);
  const panels = [...hud.querySelectorAll('[data-panel]')].map((panel) => ({
    name: panel.getAttribute('data-panel'),
    rect: rect(panel),
  }));
  const panelRects = Object.fromEntries(panels.map((p) => [p.name, p.rect]));

  const texts = [];
  for (const panel of hud.querySelectorAll('[data-panel]')) {
    const panelName = panel.getAttribute('data-panel');
    const pr = panelRects[panelName];
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const raw = String(node.textContent || '');
      if (!raw.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width < 0.01 || r.height < 0.01) continue;
        const box = { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
        const parent = node.parentElement;
        const hit = document.elementFromPoint(box.x + box.w / 2, box.y + box.h / 2);
        texts.push({
          panel: panelName,
          text: raw.trim(),
          parentTag: parent ? parent.tagName : null,
          parentRole: parent ? (parent.getAttribute('data-role') || parent.id || null) : null,
          rect: box,
          insidePanel: inside(box, pr),
          hitOk: hit ? (hit === parent || parent.contains(hit)) : false,
          hitTag: hit ? hit.tagName : null,
        });
      }
    }
  }

  const overlapsList = [];
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      if (overlaps(texts[i].rect, texts[j].rect)) {
        overlapsList.push({
          a: { panel: texts[i].panel, text: texts[i].text, rect: texts[i].rect },
          b: { panel: texts[j].panel, text: texts[j].text, rect: texts[j].rect },
        });
      }
    }
  }

  const q = (s) => hud.querySelector(s);
  const powerPanel = q('[data-panel="power"]');
  const powerRect = panelRects.power;
  const powerControls = {};
  for (const [key, sel] of Object.entries({
    powerLabel: '[id$="power-label"]',
    itemsLabel: '[id$="itemSlots-label"]',
    powerTrack: '[data-role="power-track"]',
    powerScale: '[data-role="power-scale"]',
    shotTypes: '[data-role="shot-types"]',
    itemButtons: '[data-role="item-buttons"]',
    skip: '[data-role="skip"]',
    fire: '[data-role="fire"]',
  })) {
    const el = q(sel);
    powerControls[key] = el
      ? { rect: rect(el), text: (el.textContent || '').trim(), inside: inside(rect(el), powerRect) }
      : null;
  }
  const scaleLabels = [...hud.querySelectorAll('[data-role="power-scale-label"]')].map((el) => ({
    text: el.textContent,
    rect: rect(el),
  }));
  const scaleSeparators = [...hud.querySelectorAll('[data-role="power-scale-sep"]')].map((el) => el.textContent);
  const powerScaleText = q('[data-role="power-scale"]') ? q('[data-role="power-scale"]').textContent : null;
  const shotButtons = [...hud.querySelectorAll('[data-role="shot-type"]')].map((el) => ({
    text: el.textContent,
    rect: rect(el),
    inside: inside(rect(el), powerRect),
  }));
  const itemButtons = [...hud.querySelectorAll('[data-role="item-button"]')].map((el) => ({
    text: el.textContent,
    rect: rect(el),
    inside: inside(rect(el), powerRect),
  }));
  const powerSections = hud.querySelectorAll('[data-role="power-section"]').length;
  const powerSlit = hud.querySelector('[data-role="power-slit"]')?.getAttribute('data-power') || null;

  const windPanel = q('[data-panel="wind"]');
  const windRect = panelRects.wind;
  const windDial = q('[data-role="wind-dial"]');
  const dialRect = rect(windDial);
  const windGauge = q('[data-element="windGauge"]');
  const windBar = windGauge ? windGauge.querySelector('[data-family="valueBar"]') : null;
  const windFill = windBar ? windBar.querySelector('[data-fill]') : null;
  const windTextRects = texts.filter((t) => t.panel === 'wind').map((t) => t.rect);
  const dialOverlapsText = dialRect
    ? windTextRects.filter((r) => overlaps(dialRect, r))
    : ['no-dial'];
  const wind = {
    rect: windRect,
    heading: q('[data-role="wind-heading"]') ? q('[data-role="wind-heading"]').textContent : null,
    phrase: q('[data-role="wind-phrase"]') ? q('[data-role="wind-phrase"]').textContent : null,
    direction: q('[data-role="wind-direction"]') ? q('[data-role="wind-direction"]').textContent : null,
    bar: windBar
      ? {
          rect: rect(windBar),
          value: windBar.getAttribute('data-value'),
          fraction: windBar.getAttribute('data-fraction'),
          inside: inside(rect(windBar), windRect),
        }
      : null,
    dial: dialRect
      ? {
          rect: dialRect,
          inside: inside(dialRect, windRect),
          overlapsText: dialOverlapsText,
        }
      : null,
  };

  const chatPanel = q('[data-panel="chat-line"]');
  const chat = {
    rect: panelRects['chat-line'],
    text: chatPanel ? chatPanel.textContent.trim() : null,
    lineCount: chatPanel ? chatPanel.getAttribute('data-line-count') : null,
  };

  return {
    canvas: canvasRect,
    panels: panelRects,
    texts,
    overlaps: overlapsList,
    outside: texts.filter((t) => !t.insidePanel),
    hitFailures: texts.filter((t) => !t.hitOk),
    power: {
      rect: powerRect,
      controls: powerControls,
      scaleLabels,
      scaleSeparators,
      scaleText: powerScaleText,
      shotButtons,
      itemButtons,
      sections: powerSections,
      powerSlit,
    },
    wind,
    chat,
  };
}
"""


def main():
    if len(sys.argv) < 3:
        print("usage: b67_probe.py <page-url> <screenshot-path>", file=sys.stderr)
        sys.exit(2)
    url, screenshot_path = sys.argv[1], sys.argv[2]
    events = {
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    report = {"engine": "chromium", "viewport": VIEWPORT, "events": events}

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b67 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        context = browser.new_context(viewport=VIEWPORT)
        try:
            page1 = context.new_page()
            page2 = context.new_page()
            for page in (page1, page2):
                page.on(
                    "console",
                    lambda msg: events["console_errors"].append(msg.text)
                    if msg.type == "error"
                    else None,
                )
                page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
                page.on(
                    "response",
                    lambda res: events["bad_responses"].append(
                        {"status": res.status, "url": res.url}
                    )
                    if res.status >= 400
                    else None,
                )
                page.on(
                    "requestfailed",
                    lambda req: events["failed_requests"].append(
                        {"url": req.url, "failure": req.failure}
                    ),
                )

            page1.goto(url, wait_until="load")
            wait_connected(page1)
            page1.wait_for_function(
                "() => !!document.querySelector('[data-menu-item=\"play\"]')", timeout=15000
            )
            page1.locator('[data-menu-item="play"]').click()
            page1.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')", timeout=15000
            )

            page2.goto(url, wait_until="load")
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

            send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
            send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
            send_intent(page2, "room:team", {"team": SLOT1_TEAM})
            for page in (page1, page2):
                page.wait_for_function(
                    f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                    f" return ps.some(p => p.slot === 0 && p.typeId === {SLOT0_TANK}) &&"
                    f" ps.some(p => p.slot === 1 && p.typeId === {SLOT1_TANK} && p.team === '{SLOT1_TEAM}'); }}",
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
            report.update(page2.evaluate(MEASURE_JS))
            page2.screenshot(path=screenshot_path)
            report["screenshot_bytes"] = os.path.getsize(screenshot_path)
        finally:
            context.close()
            browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
