#!/usr/bin/env python3
"""B74 — the player list is the original's list (real browser, two live clients).

Usage: python3 tests/browser/b74_probe.py <page-url> [screenshot-path]

Opens two independent browser contexts against the live host, presses Play
on both, readies both and measures the battle frame's roster, then mounts
the real HUD module with an eight-player state and measures that roster:

  1. the live two-player frame: exactly one row is the local player's
     (`data-delay-state="self"`) and shows its own delay ABSOLUTE (no
     sign); every other row shows a SIGNED RELATIVE value against it
     (live delays are equal at match start, so the other row reads "0"
     and is "even"); every row carries the portrait, the name plate with
     its team plate, the HP bar, the five delay cells and the number;
     the rows sit inside the turn-order panel and do not overlap;
  2. the eight-player mount: all eight rows render; the local row is
     absolute and the others are signed relative — negative (earlier
     than you) is AHEAD and coloured the cool signal, positive (later
     than you) is BEHIND and coloured the warm ember, zero is EVEN —
     and the eight-row stack fits the 250x166 turn-order panel with no
     row overlapping another;
  3. the live battle frame is captured to the screenshot path (default
     docs/playtest/battle.png).

Prints one JSON object on stdout. Fails non-zero (no JSON) when Chromium
cannot launch — never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

MEASURE_LIVE_JS = """
() => {
  const root = document.querySelector('[data-screen="battle"]');
  const panel = root ? root.querySelector('[data-panel="turn-order"]') : null;
  const rows = root ? [...root.querySelectorAll('[data-role="roster-player"]')] : [];
  const panelRect = panel ? panel.getBoundingClientRect() : null;
  return {
    panel: panelRect
      ? {
          left: panelRect.left,
          top: panelRect.top,
          width: panelRect.width,
          height: panelRect.height,
        }
      : null,
    rows: rows.map((row) => {
      const num = row.querySelector('[data-role="delay-number"]');
      const rect = row.getBoundingClientRect();
      const style = num ? getComputedStyle(num) : null;
      const cells = row.querySelectorAll('[data-role="row-delay-cell"]').length;
      return {
        slot: row.getAttribute('data-player-slot'),
        self: num ? num.getAttribute('data-delay-state') === 'self' : false,
        state: num ? num.getAttribute('data-delay-state') : null,
        number: num ? num.textContent : null,
        color: style ? style.color : null,
        fontSize: style ? parseFloat(style.fontSize) : null,
        cells,
        portrait: !!row.querySelector('[data-role="roster-portrait"] svg'),
        namePlate: row.querySelector('[data-role="name-plate"]')?.textContent || null,
        teamPlate: row.querySelector('[data-role="team-plate"]')?.textContent || null,
        bar: !!row.querySelector('[data-role="roster-bar"]'),
        nowTag: row.querySelector('[data-role="now-tag"]')?.textContent || null,
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
      };
    }),
    overflow: {
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
    },
  };
}
"""

# The eight-player mount uses the real HUD module with a synthetic
# eight-player state: self at slot 0 (delay 500) and a deliberate mix of
# earlier (negative, ahead), later (positive, behind) and equal rows.
MOUNT_EIGHT_JS = """
async () => {
  const mod = await import('/ui/hud.js');
  const state = {
    source: 'server',
    mobile: 0,
    players: [
      { id: 'm0', slot: 0, displayName: 'You', team: 'cinder', typeId: 0, delay: 500, ready: true, hp: 900 },
      { id: 'm1', slot: 1, displayName: 'One', team: 'tide', typeId: 1, delay: 463, ready: true, hp: 850 },
      { id: 'm2', slot: 2, displayName: 'Two', team: 'cinder', typeId: 2, delay: 537, ready: true, hp: 800 },
      { id: 'm3', slot: 3, displayName: 'Three', team: 'tide', typeId: 3, delay: 500, ready: true, hp: 750 },
      { id: 'm4', slot: 4, displayName: 'Four', team: 'cinder', typeId: 4, delay: 480, ready: true, hp: 700 },
      { id: 'm5', slot: 5, displayName: 'Five', team: 'tide', typeId: 5, delay: 520, ready: true, hp: 650 },
      { id: 'm6', slot: 6, displayName: 'Six', team: 'cinder', typeId: 6, delay: 555, ready: true, hp: 600 },
      { id: 'm7', slot: 7, displayName: 'Seven', team: 'tide', typeId: 7, delay: 470, ready: true, hp: 550 },
    ],
    activeSlot: 3,
    selfSlot: 0,
  };
  const root = mod.createHud(state).render(document);
  const holder = document.createElement('div');
  holder.id = 'b74-eight';
  holder.style.position = 'absolute';
  holder.style.left = '0';
  holder.style.top = '0';
  holder.style.width = '1280px';
  holder.style.height = '720px';
  holder.style.zIndex = '9999';
  document.body.appendChild(holder);
  holder.appendChild(root);

  const panel = root.querySelector('[data-panel="turn-order"]');
  const panelRect = panel ? panel.getBoundingClientRect() : null;
  const rows = [...root.querySelectorAll('[data-role="roster-player"]')];
  const rects = rows.map((row) => {
    const num = row.querySelector('[data-role="delay-number"]');
    const style = num ? getComputedStyle(num) : null;
    const rect = row.getBoundingClientRect();
    return {
      slot: row.getAttribute('data-player-slot'),
      self: num ? num.getAttribute('data-delay-state') === 'self' : false,
      state: num ? num.getAttribute('data-delay-state') : null,
      number: num ? num.textContent : null,
      color: style ? style.color : null,
      fontSize: style ? parseFloat(style.fontSize) : null,
      cells: row.querySelectorAll('[data-role="row-delay-cell"]').length,
      portrait: !!row.querySelector('[data-role="roster-portrait"] svg'),
      bar: !!row.querySelector('[data-role="roster-bar"]'),
      nowTag: row.querySelector('[data-role="now-tag"]')?.textContent || null,
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
    };
  });
  // Pairwise row overlap and panel containment.
  let overlaps = [];
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i];
      const b = rects[j];
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
        overlaps.push([a.slot, b.slot]);
      }
    }
  }
  const inside = panelRect
    ? rects.every(
        (r) =>
          r.left >= panelRect.left &&
          r.right <= panelRect.left + panelRect.width &&
          r.top >= panelRect.top &&
          r.bottom <= panelRect.top + panelRect.height,
      )
    : false;
  const stack = rects.length
    ? Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top))
    : 0;
  return {
    panel: panelRect
      ? {
          left: panelRect.left,
          top: panelRect.top,
          width: panelRect.width,
          height: panelRect.height,
        }
      : null,
    rows: rects,
    overlaps,
    inside,
    stack,
  };
}
"""


def wait_title(page):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]')",
        timeout=20000,
    )
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=20000,
    )


def main():
    if len(sys.argv) < 2:
        print("usage: b74_probe.py <page-url> [screenshot-path]", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]
    shot = sys.argv[2] if len(sys.argv) > 2 else "docs/playtest/battle.png"
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
    }
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b74 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        pages = []
        try:
            for _ in range(2):
                ctx = browser.new_context(viewport=VIEWPORT)
                page = ctx.new_page()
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
                pages.append((ctx, page))

            page1 = pages[0][1]
            page2 = pages[1][1]
            for pg in (page1, page2):
                pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
                pg.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                    timeout=15000,
                )
            # Ready both clients: the match starts and the battle frame
            # mounts with the two-player roster.
            for pg in (page1, page2):
                pg.evaluate(
                    """async () => {
                      const protocol = await import('/shared/protocol.js');
                      window.__mjolnir.net.sendIntent(
                        protocol.createMessage('room:ready', { ready: true }),
                      );
                    }"""
                )
            for pg in (page1, page2):
                pg.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"battle\"]') &&"
                    " document.querySelectorAll('[data-screen=\"battle\"]"
                    " [data-role=\"roster-player\"]').length === 2",
                    timeout=15000,
                )
            page1.wait_for_timeout(200)
            report["live"] = page1.evaluate(MEASURE_LIVE_JS)
            page1.screenshot(path=shot)

            # The eight-player mount: the real HUD module with a synthetic
            # eight-player state — the signed/coloured relative display and
            # the eight-row stack, measured in the real browser.
            report["eight"] = page1.evaluate(MOUNT_EIGHT_JS)
            page1.wait_for_timeout(150)
        finally:
            for ctx, _ in pages:
                try:
                    ctx.close()
                except Exception:  # noqa: BLE001
                    pass
            browser.close()
    print(json.dumps(report))


if __name__ == "__main__":
    main()