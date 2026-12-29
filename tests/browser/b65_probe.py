#!/usr/bin/env python3
"""B65 — the ready room renders clean at 1280 × 720 (no overlaps, no clips).

Usage: python3 tests/browser/b65_probe.py <page-url> <screenshot-path>

Opens two real clients against the game host (the live room has two players),
presses Play on both to reach the ready room, waits for the two-player roster
and the fonts, takes the 1280 × 720 screenshot, and measures the live frame:
the root and panels at the design's boxes, the pseudo-element labels of the
old room-engine features gone, every text-bearing element's text rect inside
its panel and the viewport with no scroll overflow, and no two text rects
overlapping. Fails non-zero (no JSON) when Chromium cannot launch — never
skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

MEASURE_JS = """
() => {
  const root = document.querySelector('[data-screen="readyRoom"]');
  if (!root) return { missing: true };
  const rect = (r) => ({
    x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10,
    w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
    right: Math.round(r.right * 10) / 10, bottom: Math.round(r.bottom * 10) / 10,
  });
  const textRect = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (!rects.length) return null;
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    const right = Math.max(...rects.map((r) => r.right));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    return { x: left, y: top, right, bottom, width: right - left, height: bottom - top };
  };
  const panels = {};
  for (const p of root.querySelectorAll('[data-panel]')) {
    panels[p.getAttribute('data-panel')] = rect(p.getBoundingClientRect());
  }
  const features = [...root.querySelectorAll('[data-feature]')].map((f) => ({
    name: f.getAttribute('data-feature'),
    before: getComputedStyle(f, '::before').content,
  }));
  const leaves = [];
  for (const el of root.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (['style', 'script', 'svg', 'path', 'g'].includes(tag)) continue;
    const hasOwnText = [...el.childNodes].some(
      (n) => n.nodeType === 3 && n.textContent.trim()
    );
    if (!hasOwnText) continue;
    const tr = textRect(el);
    if (!tr) continue;
    const pr = el.closest('[data-panel]');
    const pan = pr ? pr.getBoundingClientRect() : null;
    const cs = getComputedStyle(el);
    leaves.push({
      tag: el.tagName,
      id: el.id,
      text: el.textContent.trim().slice(0, 48),
      panel: pr ? pr.getAttribute('data-panel') : null,
      rect: rect(tr),
      inPanel:
        !pan ||
        (tr.x >= pan.left - 0.5 && tr.y >= pan.top - 0.5 &&
          tr.right <= pan.right + 0.5 && tr.bottom <= pan.bottom + 0.5),
      inViewport:
        tr.x >= -0.5 && tr.y >= -0.5 &&
        tr.right <= window.innerWidth + 0.5 && tr.bottom <= window.innerHeight + 0.5,
      overflows:
        el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      fontSize: parseFloat(cs.fontSize),
      visible: cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0',
    });
  }
  const overlaps = [];
  for (let i = 0; i < leaves.length; i += 1) {
    for (let j = i + 1; j < leaves.length; j += 1) {
      const a = leaves[i].rect;
      const b = leaves[j].rect;
      const hit = a.x < b.right - 0.5 && a.right > b.x + 0.5 &&
        a.y < b.bottom - 0.5 && a.bottom > b.y + 0.5;
      if (hit) overlaps.push([leaves[i].text, leaves[j].text]);
    }
  }
  const ready = [...root.querySelectorAll('[data-family="button"]')].find(
    (b) => b.textContent.trim() === 'Ready'
  );
  const leave = root.querySelector('[data-action="leave"]');
  return {
    missing: false,
    root: rect(root.getBoundingClientRect()),
    viewport: { width: window.innerWidth, height: window.innerHeight },
    scroll: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
    panels,
    features,
    leaves,
    overlaps,
    ready: ready ? rect(ready.getBoundingClientRect()) : null,
    leave: leave ? rect(leave.getBoundingClientRect()) : null,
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
    if len(sys.argv) < 3:
        print("usage: b65_probe.py <page-url> <screenshot-path>", file=sys.stderr)
        sys.exit(2)
    url, screenshot_path = sys.argv[1], sys.argv[2]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
    }

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b65 probe: chromium could not launch: {err}", file=sys.stderr)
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

            for _, page in pages:
                page.locator('[data-menu-item="play"]').first.click(timeout=8000)
                page.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                    timeout=15000,
                )
            for _, page in pages:
                page.wait_for_function(
                    "() => document.querySelectorAll('[data-player-index]').length === 2",
                    timeout=15000,
                )

            page = pages[0][1]
            page.evaluate(
                "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
            )
            page.wait_for_timeout(450)

            os.makedirs(os.path.dirname(os.path.abspath(screenshot_path)), exist_ok=True)
            page.screenshot(path=screenshot_path)
            report["screenshot"] = {
                "path": screenshot_path,
                "bytes": os.path.getsize(screenshot_path),
            }
            report["measure"] = page.evaluate(MEASURE_JS)
        finally:
            for ctx, _ in pages:
                try:
                    ctx.close()
                except Exception:  # noqa: B001
                    pass
            browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
