#!/usr/bin/env python3
"""B131 — the in-game screen fills the window — no gradient padding, and it scales.

Usage: python3 tests/browser/b131_probe.py <page-url>

Boots the real client in headless Chromium, starts a live single-player
battle, and measures at 1024×768, 1280×720, 1440×900, 1550×1150 and
1920×1080:

  1. the battle stage / canvas fills the whole viewport (no top or bottom
     padding) and the menu gradient behind it is hidden;
  2. the battle HUD frame scales with the viewport on the contain fit, and
     its outer panels (turn timer, power panel, moon disk) are fully on
     screen and fully inside that frame;
  3. the HUD's text rects are re-measured at every size: every text is inside
     its panel and no two text rects overlap;
  4. the canvas backing store is the frame's CSS size × devicePixelRatio and
     the 1280 × 720 scene maps onto it with the uniform COVER transform (no
     letterbox, no stretch);
  5. the Reduce motion and Animated backgrounds settings toggle and persist
     at every size (real clicks in the Settings screen).

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SIZES = [(1024, 768), (1280, 720), (1440, 900), (1550, 1150), (1920, 1080)]
VIEWPORT = {"width": 1280, "height": 720}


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
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


def wait_connected_title(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]') &&"
        " !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def start_battle(page):
    page.wait_for_function(
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().players.length >= 1",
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
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.flow.getState().screen === 'battle' &&"
        " !!document.querySelector('[data-family=\"hud\"]') &&"
        " !!document.querySelector('[data-family=\"aimWidget\"]')",
        timeout=20000,
    )
    page.wait_for_timeout(300)


BATTLE_JS = r"""
() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
  const inside = (r, box) => r.x >= box.x - 0.5 && r.y >= box.y - 0.5 &&
    r.right <= box.right + 0.5 && r.bottom <= box.bottom + 0.5;
  const overlaps = (a, b) => a.x < b.right - 0.5 && a.right > b.x + 0.5 &&
    a.y < b.bottom - 0.5 && a.bottom > b.y + 0.5;
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('game-canvas');
  const hud = document.querySelector('[data-family="hud"]');
  const battleRoot = document.querySelector('[data-screen="battle"]');
  const backdrop = document.getElementById('menu-backdrop');
  const panels = {};
  if (hud) {
    for (const p of hud.querySelectorAll('[data-panel]')) {
      panels[p.getAttribute('data-panel')] = rect(p);
    }
  }
  const texts = [];
  if (hud) {
    for (const panel of hud.querySelectorAll('[data-panel]')) {
      const name = panel.getAttribute('data-panel');
      const pr = rect(panel);
      const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const raw = String(node.textContent || '');
        if (!raw.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rr of range.getClientRects()) {
          if (rr.width < 0.01 || rr.height < 0.01) continue;
          const box = { x: rr.x, y: rr.y, w: rr.width, h: rr.height, right: rr.right, bottom: rr.bottom };
          texts.push({ panel: name, text: raw.trim(), rect: box, insidePanel: inside(box, pr) });
        }
      }
    }
  }
  const overlapList = [];
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      if (overlaps(texts[i].rect, texts[j].rect)) {
        overlapList.push([texts[i].text, texts[j].text]);
      }
    }
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  let canvasSamples = null;
  try {
    const cctx = canvas.getContext("2d");
    if (cctx && typeof cctx.getImageData === "function") {
      const pts = [[5, 5], [canvas.width - 6, 5], [5, canvas.height - 6],
                   [canvas.width - 6, canvas.height - 6],
                   [Math.floor(canvas.width / 2), Math.floor(canvas.height / 2)]];
      canvasSamples = pts.map(([x, y]) => Array.from(cctx.getImageData(x, y, 1, 1).data));
    }
  } catch (e) {
    canvasSamples = null;
  }
  const corners = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]].map(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return {
      x,
      y,
      tag: el ? el.tagName : null,
      id: el ? el.id : null,
      family: el ? el.getAttribute("data-family") : null,
      inMenuBackdrop: !!(el && el.closest && el.closest("#menu-backdrop")),
    };
  });
  return {
    viewport: { width: w, height: h },
    dpr: window.devicePixelRatio,
    stage: rect(stage),
    stageDataBattle: stage ? stage.getAttribute("data-battle") : null,
    canvas: rect(canvas),
    canvasBacking: { width: canvas.width, height: canvas.height },
    canvasSamples,
    battleRoot: rect(battleRoot),
    hud: rect(hud),
    backdropVisibility: backdrop ? getComputedStyle(backdrop).visibility : null,
    corners,
    panels,
    textCount: texts.length,
    textOutside: texts.filter((t) => !t.insidePanel).map((t) => [t.panel, t.text]),
    overlaps: overlapList,
    scroll: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
  };
}
"""

SETTINGS_READ_JS = r"""
() => {
  const stored = (() => {
    try { return JSON.parse(localStorage.getItem('mjolnir.settings.v1') || 'null'); }
    catch (e) { return null; }
  })();
  const box = (sel) => {
    const el = document.querySelector(sel);
    return el
      ? { checked: !!el.checked, value: el.getAttribute('data-value') }
      : null;
  };
  const grad = document.querySelector('[data-family="menuBackground"] [data-layer="gradient"]');
  return {
    htmlReduce: document.documentElement.getAttribute('data-reduce-motion'),
    gradientAnimation: grad ? getComputedStyle(grad).animationName : null,
    reduceMotion: box('[data-setting="video.reduceMotion"]'),
    parallax: box('[data-setting="video.parallax"]'),
    stored: stored ? { reduceMotion: stored.video?.reduceMotion, parallax: stored.video?.parallax } : null,
  };
}
"""


def run_scenario(browser, url):
    events = {
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    report = {"battle": {}, "settings": {}, "errors": events}
    try:
        # ── battle at every size ──────────────────────────────────────────
        ctx = browser.new_context(viewport=VIEWPORT)
        try:
            page = ctx.new_page()
            page.on(
                "requestfailed",
                lambda req: events["failed_requests"].append(
                    {"url": req.url, "failure": req.failure}
                ),
            )
            attach_events(page, events)
            page.goto(url, wait_until="load")
            wait_connected_title(page)
            page.wait_for_timeout(200)
            start_battle(page)
            for w, h in SIZES:
                page.set_viewport_size({"width": w, "height": h})
                page.wait_for_timeout(350)
                report["battle"][f"{w}x{h}"] = page.evaluate(BATTLE_JS)
            report["errors"]["unhandled_rejections"] = page.evaluate(
                "() => window.__unhandledRejections || []"
            )
        finally:
            ctx.close()

        # ── settings at every size ────────────────────────────────────────
        for w, h in SIZES:
            key = f"{w}x{h}"
            sctx = browser.new_context(viewport={"width": w, "height": h})
            try:
                spage = sctx.new_page()
                spage.on(
                    "requestfailed",
                    lambda req: events["failed_requests"].append(
                        {"url": req.url, "failure": req.failure}
                    ),
                )
                attach_events(spage, events)
                spage.goto(url, wait_until="load")
                wait_connected_title(spage)
                spage.wait_for_timeout(150)
                spage.locator('[data-menu-item="settings"]').first.click(timeout=8000)
                spage.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"settings\"]')",
                    timeout=10000,
                )
                spage.wait_for_timeout(150)
                initial = spage.evaluate(SETTINGS_READ_JS)
                spage.locator('[data-setting="video.reduceMotion"]').first.click(timeout=8000)
                spage.wait_for_timeout(120)
                after_reduce = spage.evaluate(SETTINGS_READ_JS)
                spage.locator('[data-setting="video.parallax"]').first.click(timeout=8000)
                spage.wait_for_timeout(120)
                after_parallax = spage.evaluate(SETTINGS_READ_JS)
                report["settings"][key] = {
                    "initial": initial,
                    "afterReduceMotion": after_reduce,
                    "afterAnimatedBackgrounds": after_parallax,
                }
            finally:
                sctx.close()
        return report
    except Exception:
        raise


def main():
    if len(sys.argv) != 2:
        print("usage: b131_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b131 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
