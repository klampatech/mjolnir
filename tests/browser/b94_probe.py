#!/usr/bin/env python3
"""B94 — the game is a full screen, measured in a real headless browser.

Usage: python3 tests/browser/b94_probe.py <page-url> <screenshot-dir>

Boots the real client in headless Chromium and measures, at 1280 × 720,
1440 × 900, 1920 × 1080 and 1280 × 1600:
  - the app fills the viewport (no scrollbar, no dead area);
  - the 1280 × 720 design stage is scaled to FIT (contain, never cropped)
    and centred, and the title panel's design coordinates land where the
    design puts them;
  - the menu background (gradient + pattern) covers the whole viewport and
    the pixels outside the frame are the same scene, not a flat gutter;
  - the canvas backing store is cssWidth × devicePixelRatio and changes on
    resize and on a different devicePixelRatio (zoom);
  - the ready room's and the battle HUD's design boxes still land where the
    design puts them at every size (B65's and B67's rect claims scaled);
  - the Fullscreen checkbox asks the browser's Fullscreen API for OS-level
    fullscreen and follows the browser's real state;
  - four 1280 × 720, 1440 × 900, 1920 × 1080, 1280 × 1600 screenshots are
    written to <screenshot-dir>.

Fails non-zero (no JSON) when Chromium cannot launch — never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

SIZES = [(1280, 720), (1440, 900), (1920, 1080), (1280, 1600)]
DESIGN_W, DESIGN_H = 1280, 720

READY_PANELS = {
    "title-bar": (24, 18, 1232, 64),
    "slots": (24, 96, 836, 380),
    "stage": (876, 96, 380, 200),
    "mobile": (876, 308, 380, 200),
    "chat": (24, 494, 600, 206),
    "turn-time": (636, 494, 224, 206),
    "items": (24, 586, 600, 114),
}
HUD_PANELS = {
    "moon": (24, 16, 220, 90),
    "wind": (540, 16, 200, 90),
    "timer": (1100, 16, 156, 90),
    "turn-order": (24, 536, 250, 166),
    "angle-gauge": (286, 536, 344, 166),
    "power": (640, 536, 610, 166),
}

STAGE_JS = """
() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
  const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  };
  const stage = document.getElementById('stage');
  const backdrop = document.getElementById('menu-backdrop');
  const bg = backdrop ? backdrop.querySelector('[data-family="menuBackground"]') : null;
  const grad = backdrop ? backdrop.querySelector('[data-layer="gradient"]') : null;
  const pattern = backdrop ? backdrop.querySelector('[data-layer="pattern"]') : null;
  const gradStyle = grad ? getComputedStyle(grad) : null;
  const gradCover = grad
    ? {
        left: num(gradStyle.left),
        top: num(gradStyle.top),
        width: num(gradStyle.width),
        height: num(gradStyle.height),
        backgroundImage: gradStyle.backgroundImage,
      }
    : null;
  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    scroll: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
    app: rect(document.getElementById('app')),
    stage: rect(stage),
    stageScale: num(stage ? stage.getAttribute('data-stage-scale') : null),
    backdrop: rect(backdrop),
    background: bg
      ? {
          family: bg.getAttribute('data-family'),
          icon: bg.getAttribute('data-icon'),
          rect: rect(bg),
          insideScreenRoot: !!bg.closest('[data-screen]'),
        }
      : null,
    gradient: gradCover,
    pattern: rect(pattern),
  };
}
"""

TITLE_JS = """
() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
  const root = document.querySelector('[data-screen="title"]');
  const panel = document.querySelector('[data-panel="title-menu"]');
  const canvas = document.getElementById('game-canvas');
  return {
    root: rect(root),
    panel: rect(panel),
    menuItems: [...document.querySelectorAll('[data-menu-item]')].map((el) => ({
      item: el.getAttribute('data-menu-item'),
      rect: rect(el),
    })),
    canvas: {
      width: canvas.width,
      height: canvas.height,
      rect: rect(canvas),
    },
  };
}
"""

READY_JS = """
() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
  const root = document.querySelector('[data-screen="readyRoom"]');
  const stage = document.getElementById('stage');
  const panels = {};
  for (const panel of document.querySelectorAll('[data-screen="readyRoom"] [data-panel]')) {
    panels[panel.getAttribute('data-panel')] = rect(panel);
  }
  const ready = [...document.querySelectorAll('[data-family="button"]')].find(
    (b) => b.textContent.trim() === 'Ready'
  );
  const leave = document.querySelector('[data-action="leave"]');
  const canvas = document.getElementById('game-canvas');
  return {
    stage: rect(stage),
    stageScale: parseFloat(stage ? stage.getAttribute('data-stage-scale') : 'NaN'),
    root: rect(root),
    panels,
    ready: ready ? rect(ready) : null,
    leave: leave ? rect(leave) : null,
    scroll: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    canvas: { width: canvas.width, height: canvas.height },
  };
}
"""

HUD_JS = """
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
  const stage = document.getElementById('stage');
  const canvasRect = rect(canvas);
  if (!hud) return { missing: true, canvas: canvasRect, stage: rect(stage) };
  const panels = {};
  for (const panel of hud.querySelectorAll('[data-panel]')) {
    panels[panel.getAttribute('data-panel')] = rect(panel);
  }
  const texts = [];
  for (const panel of hud.querySelectorAll('[data-panel]')) {
    const name = panel.getAttribute('data-panel');
    const pr = panels[name];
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
        texts.push({ panel: name, text: raw.trim(), rect: box, insidePanel: inside(box, pr) });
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
  return {
    stage: rect(stage),
    stageScale: parseFloat(stage ? stage.getAttribute('data-stage-scale') : 'NaN'),
    canvas: canvasRect,
    canvasBacking: { width: canvas.width, height: canvas.height },
    panels,
    textCount: texts.length,
    outside: texts.filter((t) => !t.insidePanel),
    overlaps: overlapList,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    scroll: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
  };
}
"""

SETTINGS_JS = """
() => {
  const box = document.querySelector('[data-setting="video.fullscreen"]');
  return {
    present: !!box,
    checked: box ? box.checked : null,
    dataValue: box ? box.getAttribute('data-value') : null,
    fullscreenElement: document.fullscreenElement
      ? document.fullscreenElement.tagName
      : null,
    apiSupported: typeof document.documentElement.requestFullscreen === 'function',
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


def wait_connected(page, timeout=20000):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def wait_title(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]')",
        timeout=timeout,
    )
    wait_connected(page, timeout=timeout)


def settle_fonts(page):
    page.evaluate(
        "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
    )
    page.wait_for_timeout(250)


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def pixel_at(path, x, y):
    from PIL import Image

    img = Image.open(path).convert("RGB")
    w, h = img.size
    sx = max(0, min(w - 1, int(round(x))))
    sy = max(0, min(h - 1, int(round(y))))
    return list(img.getpixel((sx, sy)))


def outside_pixels(shot, stage, viewport):
    """Sample the scene outside the 16:9 frame, where the window is taller/wider."""
    points = []
    sx, sy, sw, sh = stage["x"], stage["y"], stage["w"], stage["h"]
    vw, vh = viewport["width"], viewport["height"]
    if sy > 8:
        points.append(("top", vw / 2.0, max(2.0, sy / 2.0)))
    if sy + sh < vh - 8:
        points.append(("bottom", vw / 2.0, min(vh - 3.0, sy + sh + (vh - (sy + sh)) / 2.0)))
    if sx > 8:
        points.append(("left", max(2.0, sx / 2.0), vh / 2.0))
    if sx + sw < vw - 8:
        points.append(("right", min(vw - 3.0, sx + sw + (vw - (sx + sw)) / 2.0), vh / 2.0))
    out = {}
    for name, x, y in points:
        out[name] = {"x": x, "y": y, "rgb": pixel_at(shot, x, y)}
    return out


def main():
    if len(sys.argv) < 3:
        print("usage: b94_probe.py <page-url> <screenshot-dir>", file=sys.stderr)
        sys.exit(2)
    url, shot_dir = sys.argv[1], sys.argv[2]
    os.makedirs(shot_dir, exist_ok=True)
    events = {"console_errors": [], "page_errors": [], "bad_responses": []}
    report = {
        "engine": "chromium",
        "sizes": {},
        "dpr2": {},
        "fullscreen": {},
        "events": events,
    }

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b94 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)

        try:
            # ── phase A: title at the four sizes + screenshots ─────────────
            ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            page = ctx.new_page()
            attach_events(page, events)
            page.goto(url, wait_until="load")
            wait_title(page)
            settle_fonts(page)
            for w, h in SIZES:
                page.set_viewport_size({"width": w, "height": h})
                page.wait_for_timeout(350)
                settle_fonts(page)
                shot = os.path.join(shot_dir, f"b94-{w}x{h}.png")
                page.screenshot(path=shot)
                stage = page.evaluate(STAGE_JS)
                title = page.evaluate(TITLE_JS)
                report["sizes"][f"{w}x{h}"] = {
                    "stage": stage,
                    "title": title,
                    "screenshot": {"path": shot, "bytes": os.path.getsize(shot)},
                    "outside_pixels": outside_pixels(shot, stage["stage"], stage["viewport"]),
                }

            # ── phase B: Fullscreen setting is wired to the browser API ────
            page.set_viewport_size({"width": 1280, "height": 720})
            page.wait_for_timeout(250)
            page.locator('[data-menu-item="settings"]').first.click(timeout=8000)
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"settings\"]')",
                timeout=15000,
            )
            page.wait_for_timeout(200)
            before = page.evaluate(SETTINGS_JS)
            page.locator('[data-setting="video.fullscreen"]').click()
            page.wait_for_timeout(500)
            after_on = page.evaluate(SETTINGS_JS)
            page.locator('[data-setting="video.fullscreen"]').click()
            page.wait_for_timeout(500)
            after_off = page.evaluate(SETTINGS_JS)
            report["fullscreen"] = {
                "before": before,
                "after_on": after_on,
                "after_off": after_off,
            }
            ctx.close()

            # ── phase C: dpr 2 (a zoomed / HiDPI window) ───────────────────
            ctx2 = browser.new_context(
                viewport={"width": 1280, "height": 720}, device_scale_factor=2
            )
            page2 = ctx2.new_page()
            attach_events(page2, events)
            page2.goto(url, wait_until="load")
            wait_title(page2)
            page2.wait_for_timeout(300)
            dpr2_1280 = page2.evaluate(TITLE_JS)
            dpr2_stage_1280 = page2.evaluate(STAGE_JS)
            page2.set_viewport_size({"width": 1440, "height": 900})
            page2.wait_for_timeout(350)
            dpr2_1440 = page2.evaluate(TITLE_JS)
            report["dpr2"] = {
                "at_1280x720": {"title": dpr2_1280, "stage": dpr2_stage_1280},
                "at_1440x900": {"title": dpr2_1440},
            }
            ctx2.close()

            # ── phase D: ready room and battle HUD at all four sizes ───────
            ctx3 = browser.new_context(viewport={"width": 1280, "height": 720})
            page1 = ctx3.new_page()
            other = ctx3.new_page()
            for pg in (page1, other):
                attach_events(pg, events)

            page1.goto(url, wait_until="load")
            wait_title(page1)
            page1.locator('[data-menu-item="play"]').first.click(timeout=8000)
            page1.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                timeout=15000,
            )

            other.goto(url, wait_until="load")
            wait_title(other)
            for pg in (page1, other):
                pg.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.length === 2",
                    timeout=15000,
                )
            other.locator('[data-menu-item="play"]').first.click(timeout=8000)
            other.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                timeout=15000,
            )
            for pg in (page1, other):
                pg.wait_for_function(
                    "() => document.querySelectorAll('[data-player-index]').length === 2",
                    timeout=15000,
                )
            settle_fonts(page1)

            report["readyRoom"] = {}
            for w, h in SIZES:
                page1.set_viewport_size({"width": w, "height": h})
                page1.wait_for_timeout(300)
                report["readyRoom"][f"{w}x{h}"] = page1.evaluate(READY_JS)

            # Start the match the way B67 does.
            send_intent(page1, "room:tankSelect", {"typeId": 0})
            send_intent(other, "room:tankSelect", {"typeId": 5})
            send_intent(other, "room:team", {"team": "tide"})
            for pg in (page1, other):
                pg.wait_for_function(
                    "() => { const ps = window.__mjolnir.shell.getState().players;"
                    " return ps.some(p => p.slot === 0 && p.typeId === 0) &&"
                    " ps.some(p => p.slot === 1 && p.typeId === 5 && p.team === 'tide'); }",
                    timeout=15000,
                )
            send_intent(page1, "room:ready", {"ready": True})
            send_intent(other, "room:ready", {"ready": True})
            for pg in (page1, other):
                pg.wait_for_function(
                    "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                    " !!document.querySelector('[data-screen=\"battle\"]')",
                    timeout=15000,
                )
            # Bring the measuring page back to 1280×720 before cycling sizes.
            page1.set_viewport_size({"width": 1280, "height": 720})
            other.set_viewport_size({"width": 1280, "height": 720})
            page1.wait_for_timeout(300)
            other.wait_for_timeout(300)

            report["battle"] = {}
            for w, h in SIZES:
                page1.set_viewport_size({"width": w, "height": h})
                other.set_viewport_size({"width": w, "height": h})
                other.wait_for_timeout(350)
                report["battle"][f"{w}x{h}"] = other.evaluate(HUD_JS)
            ctx3.close()
        finally:
            browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
