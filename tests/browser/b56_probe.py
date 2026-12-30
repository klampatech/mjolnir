#!/usr/bin/env python3
"""B56 — the shop, results and settings screens, in a real headless browser.

Usage: python3 tests/browser/b56_probe.py <page-url> <screenshot-dir>

Mounts store, results and settings with our own server payloads inside a
real Chromium page, takes a 1280 × 720 screenshot of each, and reports the
computed fonts/colours and real bounding boxes. Fails non-zero when
Chromium cannot launch; never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

ITEMS = [
    {"id": "dawn-ridge", "name": "Dawn Ridge", "category": "banner", "price": 1200, "stat": "Attack +3"},
    {"id": "tidal-pines", "name": "Tidal Pines", "category": "banner", "price": 1500, "stat": "Defense +4"},
    {"id": "ember-pass", "name": "Ember Pass", "category": "banner", "price": 900, "stat": "Delay -2"},
    {"id": "basalt-dusk", "name": "Basalt Dusk", "category": "palette", "price": 2100, "stat": "Move +3"},
    {"id": "sunlit-ash", "name": "Sunlit Ash", "category": "palette", "price": 1700, "stat": "Angle guide +1"},
    {"id": "cold-current", "name": "Cold Current", "category": "palette", "price": 3000, "stat": "Gold +5%"},
]

RESULT_PAYLOAD = {
    "winner": "Kiko",
    "scores": [
        {"name": "Kiko", "score": 1240},
        {"name": "Mako", "score": 980},
        {"name": "Tiki", "score": 610},
        {"name": "PalmReader", "score": 720},
        {"name": "Barnacle", "score": 540},
    ],
    "goldEarned": 560,
    "cashEarned": 12,
}

MOUNT_JS = """
async ({ screenId, options }) => {
  const mod = await import(`/ui/${screenId}.js`);
  const screen = mod.createScreen(options);
  const old = document.getElementById('b56-mount');
  if (old) old.remove();
  const app = document.getElementById('app');
  if (app) app.style.display = 'none';
  const holder = document.createElement('div');
  holder.id = 'b56-mount';
  holder.style.position = 'absolute';
  holder.style.left = '0';
  holder.style.top = '0';
  holder.style.width = '100%';
  holder.style.height = '720px';
  holder.style.zIndex = '9999';
  holder.style.overflow = 'hidden';
  document.body.appendChild(holder);
  const root = screen.render(document);
  holder.appendChild(root);
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  window.scrollTo(0, 0);
  return screen.namespace;
}
"""

MEASURE_JS = """
() => {
  const scope = document.getElementById('b56-mount');
  const q = (s) => scope.querySelector(s);
  const qa = (s) => [...scope.querySelectorAll(s)];
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  const style = (el) => {
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight,
      backgroundColor: s.backgroundColor, color: s.color,
      clipPath: s.clipPath, borderTopWidth: s.borderTopWidth,
      borderTopColor: s.borderTopColor, animationName: s.animationName,
    };
  };
  const root = scope.querySelector(':scope > main');
  return {
    screen: root ? root.getAttribute('data-screen') : null,
    backgroundIcon: root ? root.getAttribute('data-background-icon') : null,
    backgroundModeIcon: q('[data-family="menuBackground"]')?.getAttribute('data-icon') || null,
    titleBar: q('[data-panel="title-bar"]') ? { rect: rect(q('[data-panel="title-bar"]')), text: q('[data-panel="title-bar"]').innerText } : null,
    previewPanel: q('[data-panel="preview"]') ? rect(q('[data-panel="preview"]')) : null,
    preview: q('[data-role="preview"]') ? { rect: rect(q('[data-role="preview"]')), triedOn: q('[data-role="preview"]').getAttribute('data-tried-on'), itemText: q('[data-role="preview-item"]')?.textContent || null } : null,
    backButton: q('[data-action="back"]') ? { rect: rect(q('[data-action="back"]')), text: q('[data-action="back"]').textContent, style: style(q('[data-action="back"]')) } : null,
    tabs: qa('[data-tab]').map((t) => ({ key: t.getAttribute('data-tab'), text: t.textContent, rect: rect(t) })),
    cards: qa('[data-category]').filter((c) => c.hasAttribute('data-item-id') && c.tagName === 'ARTICLE').map((card) => ({
      id: card.getAttribute('data-item-id'),
      rect: rect(card),
      text: card.innerText,
      buy: card.querySelector('[data-action="buy"]') ? {
        rect: rect(card.querySelector('[data-action="buy"]')),
        style: style(card.querySelector('[data-action="buy"]')),
        text: card.querySelector('[data-action="buy"]').textContent,
      } : null,
    })),
    confirm: q('[data-role="buy-confirm"]') ? {
      visible: q('[data-role="buy-confirm"]').getAttribute('data-visible'),
      pending: q('[data-role="buy-confirm"]').getAttribute('data-pending-id'),
      text: q('[data-role="buy-confirm"]').innerText,
    } : null,
    resultsPanel: q('[data-panel="results"]') ? { rect: rect(q('[data-panel="results"]')), style: style(q('[data-panel="results"]')) } : null,
    headline: q('[data-panel="results"] h1') ? {
      text: q('[data-panel="results"] h1').textContent,
      style: style(q('[data-panel="results"] h1')),
      rect: rect(q('[data-panel="results"] h1')),
    } : null,
    resultButtons: {
      again: q('[data-action="play-again"]') ? { rect: rect(q('[data-action="play-again"]')), style: style(q('[data-action="play-again"]')), text: q('[data-action="play-again"]').textContent } : null,
      back: q('[data-action="back"]') ? { rect: rect(q('[data-action="back"]')), style: style(q('[data-action="back"]')), text: q('[data-action="back"]').textContent } : null,
    },
    resultRows: qa('[data-score]').filter((n) => n.hasAttribute('data-player')).map((n) => ({ player: n.getAttribute('data-player'), score: n.getAttribute('data-score'), text: n.textContent })),
    settingsPanels: Object.fromEntries(
      ['sound', 'display', 'controls'].map((key) => [key, rect(q(`[data-panel="${key}"]`))])
    ),
    sliders: qa('[data-panel="sound"] input[type="range"]').map((n) => ({ id: n.id, value: n.value, rect: rect(n) })),
    checkboxes: qa('[data-panel="display"] input[type="checkbox"]').map((n) => ({ setting: n.getAttribute('data-setting'), rect: rect(n) })),
    controlRows: qa('[data-panel="controls"] > div').map((row) => ({
      id: row.id,
      text: row.innerText,
      key: row.getAttribute('data-key'),
      action: row.getAttribute('data-control-action'),
      inputs: [...row.querySelectorAll('input')].map((n) => n.value),
    })),
    saveButton: q('[data-action="save"]') ? { rect: rect(q('[data-action="save"]')), style: style(q('[data-action="save"]')), text: q('[data-action="save"]').textContent } : null,
    settingsBack: q('[data-action="back"]') ? { rect: rect(q('[data-action="back"]')), style: style(q('[data-action="back"]')), text: q('[data-action="back"]').textContent } : null,
    reduceMotionAttr: document.documentElement.getAttribute('data-reduce-motion'),
    gradientAnimation: q('[data-layer="gradient"]') ? getComputedStyle(q('[data-layer="gradient"]')).animationName : null,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  };
}
"""


def attach_events(page, events):
    page.on("console", lambda msg: events["console_errors"].append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400 else None,
    )


def mount(page, screen_id, options):
    page.evaluate(MOUNT_JS, {"screenId": screen_id, "options": options})
    page.wait_for_timeout(100)


def measure(page, shot_path):
    data = page.evaluate(MEASURE_JS)
    page.screenshot(path=shot_path)
    data["screenshot_bytes"] = os.path.getsize(shot_path)
    return data


def main():
    url = sys.argv[1]
    shot_dir = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
    events = {"console_errors": [], "page_errors": [], "bad_responses": []}
    report = {"screens": {}, "events": events, "layout": {}}

    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(viewport={"width": 1280, "height": 720})
        page = context.new_page()
        attach_events(page, events)
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => document.documentElement.style.getPropertyValue('--mjolnir-design-night') !== ''",
            timeout=15000,
        )

        # store
        mount(page, "store", {"language": "en", "items": ITEMS, "gold": 4210, "pearls": 30})
        store_shot = measure(page, os.path.join(shot_dir, "mjolnir-b56-store.png"))
        store_shot["previewBefore"] = store_shot["preview"]
        page.evaluate("""() => {
          const scope = document.getElementById('b56-mount');
          scope.querySelector('article[data-category]').click();
        }""")
        page.wait_for_timeout(60)
        store_shot["previewAfterTryOn"] = page.evaluate(MEASURE_JS)["preview"]
        page.evaluate("""() => {
          const scope = document.getElementById('b56-mount');
          scope.querySelector('article[data-category] [data-action="buy"]').click();
        }""")
        page.wait_for_timeout(60)
        store_shot["confirmAfterBuy"] = page.evaluate(MEASURE_JS)["confirm"]
        report["screens"]["store"] = store_shot

        # results
        mount(page, "results", {"language": "en", "payload": RESULT_PAYLOAD})
        report["screens"]["results"] = measure(page, os.path.join(shot_dir, "mjolnir-b56-results.png"))

        # settings
        mount(page, "settings", {"language": "en"})
        page.evaluate("""() => {
          const scope = document.getElementById('b56-mount');
          const box = scope.querySelector('[data-setting="video.reduceMotion"]');
          box.click();
        }""")
        page.wait_for_timeout(100)
        report["screens"]["settings"] = measure(page, os.path.join(shot_dir, "mjolnir-b56-settings.png"))

        # 1920 × 1080 layout
        page.set_viewport_size({"width": 1920, "height": 1080})
        for screen_id, options in [
            ("store", {"language": "en", "items": ITEMS, "gold": 4210, "pearls": 30}),
            ("results", {"language": "en", "payload": RESULT_PAYLOAD}),
            ("settings", {"language": "en"}),
        ]:
            mount(page, screen_id, options)
            report["layout"][screen_id] = page.evaluate(
                """() => {
                  const root = document.querySelector('#b56-mount > main');
                  const r = root.getBoundingClientRect();
                  return {
                    x: r.x, y: r.y, w: r.width, h: r.height,
                    scrollWidth: document.documentElement.scrollWidth,
                    innerWidth: window.innerWidth,
                    overflowX: getComputedStyle(root).overflowX,
                  };
                }"""
            )
        browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
