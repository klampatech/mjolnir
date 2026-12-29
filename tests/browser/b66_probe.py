#!/usr/bin/env python3
"""B66 — the lobby's room cards show every count clear of every control.

Usage: python3 tests/browser/b66_probe.py <page-url> <screenshot-path>

Loads the real static client at 1280 × 720 in headless Chromium, mounts the
lobby screen (client/ui/roomList.js) with a six-room payload (waiting and
playing rooms), measures every card's name, mode line, count and Join
control, hit-tests the text, and screenshots the frame.

For every card it reports whether the name, mode line and count sit fully
inside the card, whether any text box overlaps the Join control or any
other control, and for a playing room whether the card is dimmed/locked
while its count stays readable through the dim. Fails non-zero (and prints
no JSON) when Chromium cannot launch — never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

ROOMS = [
    {"id": "r1", "name": "Hollow welcome", "mode": "Solo", "stageName": "Hollow", "players": 3, "max": 4, "state": "waiting"},
    {"id": "r2", "name": "Serenity night", "mode": "Tag", "stageName": "Serenity", "players": 8, "max": 8, "state": "playing"},
    {"id": "r3", "name": "Skyline skirmish", "mode": "Score", "stageName": "Skyline", "players": 5, "max": 8, "state": "waiting"},
    {"id": "r4", "name": "Deeproot duel", "mode": "Solo", "stageName": "Deeproot", "players": 1, "max": 2, "state": "waiting"},
    {"id": "r5", "name": "Starfall practice", "mode": "Jewel", "stageName": "Starfall", "players": 6, "max": 8, "state": "waiting"},
    {"id": "r6", "name": "Warmtower club", "mode": "Solo", "stageName": "Warmtower", "players": 4, "max": 4, "state": "playing"},
]

MOUNT_JS = """
async ({ rooms }) => {
  const mod = await import('/ui/roomList.js');
  const screen = mod.createRoomListScreen({
    language: 'en',
    rooms,
    friends: [{ name: 'Mako', presence: 'In lobby' }],
    chat: [{ from: 'Kiko', text: 'wind is wild today' }],
    serverName: 'Lantern Rock',
    gold: 4210,
  });
  const old = document.getElementById('b66-mount');
  if (old) old.remove();
  const app = document.getElementById('app');
  if (app) app.style.display = 'none';
  const holder = document.createElement('div');
  holder.id = 'b66-mount';
  holder.style.position = 'absolute';
  holder.style.left = '0';
  holder.style.top = '0';
  holder.style.width = '100%';
  holder.style.height = '720px';
  holder.style.zIndex = '9999';
  holder.style.overflow = 'hidden';
  document.body.appendChild(holder);
  holder.appendChild(screen.render(document));
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  window.scrollTo(0, 0);
  return screen.namespace;
}
"""

MEASURE_JS = """
() => {
  const scope = document.getElementById('b66-mount');
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
  const textRects = (el) => {
    const out = [];
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !String(node.textContent || '').trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        out.push({ x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom });
      }
    }
    if (out.length === 0) {
      const r = el.getBoundingClientRect();
      out.push({ x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom });
    }
    return out;
  };
  const inside = (r, box) =>
    r.x >= box.x - 0.5 && r.y >= box.y - 0.5 &&
    r.right <= box.right + 0.5 && r.bottom <= box.bottom + 0.5;
  const overlaps = (a, b) =>
    a.x < b.right - 0.5 && a.right > b.x + 0.5 &&
    a.y < b.bottom - 0.5 && a.bottom > b.y + 0.5;
  const hit = (r, card) => {
    const el = document.elementFromPoint(r.x + r.w / 2, r.y + r.h / 2);
    const control = el && el.closest ? el.closest('[data-action]') : null;
    const owner = el && el.closest ? el.closest('[data-room-id]') : null;
    return {
      tag: el ? el.tagName : null,
      control: control ? control.getAttribute('data-action') : null,
      owner: owner ? owner.getAttribute('data-room-id') : null,
      cardId: card.getAttribute('data-room-id'),
    };
  };
  const cards = [...scope.querySelectorAll('[data-room-id][data-max-players]')];
  return cards.map((card) => {
    const cardRect = rect(card);
    const nameEl = card.querySelector('[id$="-name"]');
    const summaryEl = card.querySelector('[id$="-summary"]');
    const countEl = card.querySelector('[id$="-count"]');
    const controls = [...card.querySelectorAll('[data-action]')].map((el) => ({
      action: el.getAttribute('data-action'),
      rect: rect(el),
      disabled: el.hasAttribute('disabled'),
      ariaDisabled: el.getAttribute('aria-disabled'),
    }));
    const fields = {};
    for (const [key, el] of [['name', nameEl], ['summary', summaryEl], ['count', countEl]]) {
      const boxes = textRects(el);
      fields[key] = {
        text: el.textContent,
        rect: rect(el),
        boxes,
        insideCard: boxes.every((b) => inside(b, cardRect)),
        hitTests: boxes.map((b) => hit(b, card)),
      };
    }
    const controlsOverText = [];
    for (const control of controls) {
      for (const key of ['name', 'summary', 'count']) {
        for (const b of fields[key].boxes) {
          if (overlaps(b, control.rect)) {
            controlsOverText.push({ control: control.action, field: key });
          }
        }
      }
    }
    const textHitControls = [];
    for (const key of ['name', 'summary', 'count']) {
      for (const h of fields[key].hitTests) {
        if (h.control) textHitControls.push({ field: key, control: h.control });
      }
    }
    const textOverlapsEachOther = [];
    const keys = ['name', 'summary', 'count'];
    for (let i = 0; i < keys.length; i += 1) {
      for (let j = i + 1; j < keys.length; j += 1) {
        for (const a of fields[keys[i]].boxes) {
          for (const b of fields[keys[j]].boxes) {
            if (overlaps(a, b)) textOverlapsEachOther.push([keys[i], keys[j]]);
          }
        }
      }
    }
    const style = getComputedStyle(card);
    const countStyle = countEl ? getComputedStyle(countEl) : null;
    return {
      id: card.getAttribute('data-room-id'),
      rect: cardRect,
      state: card.getAttribute('data-room-state'),
      locked: card.getAttribute('data-locked'),
      dimmed: card.getAttribute('data-dimmed'),
      opacity: parseFloat(style.opacity),
      backgroundColor: style.backgroundColor,
      fields,
      controls,
      controlsOverText,
      textHitControls,
      textOverlapsEachOther,
      joinInsideCard: controls.every((c) => inside(c.rect, cardRect)),
      joinInsideViewport: controls.every((c) =>
        c.rect.x >= -0.5 && c.rect.y >= -0.5 &&
        c.rect.right <= window.innerWidth + 0.5 && c.rect.bottom <= window.innerHeight + 0.5
      ),
      countColor: countStyle ? countStyle.color : null,
    };
  });
}
"""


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


def main():
    if len(sys.argv) < 3:
        print("usage: b66_probe.py <page-url> <screenshot-path>", file=sys.stderr)
        sys.exit(2)
    url, screenshot_path = sys.argv[1], sys.argv[2]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
        "cards": [],
        "screenshot_bytes": 0,
    }

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b66 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        page = browser.new_context(viewport=VIEWPORT).new_page()
        attach(page, report)
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => document.documentElement.style.getPropertyValue('--mjolnir-design-night') !== ''",
            timeout=15000,
        )
        page.evaluate(MOUNT_JS, {"rooms": ROOMS})
        page.wait_for_timeout(200)
        report["cards"] = page.evaluate(MEASURE_JS)
        page.screenshot(path=screenshot_path)
        report["screenshot_bytes"] = os.path.getsize(screenshot_path)
        browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
