#!/usr/bin/env python3
"""B46 — the scene comes alive: light, depth, air, in headless Chromium.

Usage: python3 tests/browser/b46_probe.py <page-url>

Opens the served page (with `?ws=` naming the game server), joins two
clients, starts the match, and measures the LIVE battle frame: the depth
strips (layers separated by value), the haze (the far layer's contrast
against the sky vs the near layer's), the alive-but-calm motion (two
frames a second apart differ, and by little), and the render loop's frame
time over 60 frames — then fires a shot and reports the zero-console-error
state. Every pixel claim is sampled from the real canvas in the real
browser.

Prints one JSON object on stdout. If Playwright or Chromium cannot launch,
this exits non-zero — it never skips.
"""

import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0
SLOT1_TANK = 5
SLOT1_TEAM = "tide"
SHOT_POWER = 60
FRAME_SAMPLES = 60


def attach_events(page, events):
    def on_console(msg):
        events["console_messages"].append({"type": msg.type, "text": msg.text})
        if msg.type == "error":
            events["console_errors"].append(msg.text)

    page.on("console", on_console)
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.on(
        "requestfailed",
        lambda req: events["failed_requests"].append(
            {"url": req.url, "failure": req.failure}
        ),
    )
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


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


def canvas_hash(page):
    return page.evaluate(
        """() => {
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let h = 2166136261 >>> 0;
          for (let i = 0; i < d.length; i += 4) {
            h ^= d[i]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 1]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 2]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 3]; h = Math.imul(h, 16777619) >>> 0;
          }
          return h;
        }"""
    )


# ── the live frame's depth, haze and motion, sampled from the canvas ────────


def depth_strips(page):
    """Mean luma of horizontal strips of the live canvas — the layers
    separated by value, read from the still."""
    return page.evaluate(
        """() => {
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const w = canvas.width;
          const d = ctx.getImageData(0, 0, w, canvas.height).data;
          const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const stripMean = (y0, y1) => {
            let sum = 0;
            let n = 0;
            for (let y = y0; y < y1; y += 1) {
              for (let x = 0; x < w; x += 1) {
                const i = (y * w + x) * 4;
                sum += luma(d[i], d[i + 1], d[i + 2]);
                n += 1;
              }
            }
            return n ? sum / n : 0;
          };
          return {
            width: w,
            height: canvas.height,
            skyTop: stripMean(0, 144),
            skyUpper: stripMean(144, 288),
            farBand: stripMean(288, 400),
            nearBand: stripMean(400, 720),
            skyMean: stripMean(0, 288),
          };
        }"""
    )


def haze_contrast(page):
    """The far layer's contrast against the sky vs the near layer's —
    the haze washes the far layer toward the sky (lower contrast); the
    near layer stays crisp (higher contrast)."""
    strips = depth_strips(page)
    return {
        "skyMean": strips["skyMean"],
        "farMean": strips["farBand"],
        "nearMean": strips["nearBand"],
        "farDelta": abs(strips["farBand"] - strips["skyMean"]),
        "nearDelta": abs(strips["nearBand"] - strips["skyMean"]),
    }


def alive_but_calm(page):
    """Two frames a second apart: they differ (something moves) and by
    little (nothing is distracting)."""
    return page.evaluate(
        """async () => {
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const w = canvas.width;
          const h = canvas.height;
          const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const grab = () => {
            const d = ctx.getImageData(0, 0, w, h).data;
            return d;
          };
          const a = grab();
          await new Promise((resolve) => setTimeout(resolve, 1000));
          const b = grab();
          let sum = 0;
          let max = 0;
          let diffPixels = 0;
          for (let i = 0; i < a.length; i += 4) {
            const da = Math.abs(
              luma(a[i], a[i + 1], a[i + 2]) - luma(b[i], b[i + 1], b[i + 2])
            );
            sum += da;
            if (da > max) max = da;
            if (da > 0) diffPixels += 1;
          }
          const n = (a.length / 4) || 1;
          return {
            meanDelta: sum / n,
            maxDelta: max,
            diffFraction: diffPixels / n,
          };
        }"""
    )


def frame_times(page, frames=FRAME_SAMPLES):
    """The render loop's frame time: 60 requestAnimationFrame deltas."""
    return page.evaluate(
        """(frames) => new Promise((resolve) => {
          const deltas = [];
          let last = performance.now();
          function tick() {
            const now = performance.now();
            deltas.push(now - last);
            last = now;
            if (deltas.length >= frames) {
              const sorted = [...deltas].sort((x, y) => x - y);
              const mid = Math.floor(frames / 2);
              resolve({
                median: (sorted[mid - 1] + sorted[mid]) / 2,
                max: sorted[frames - 1],
                samples: deltas.length,
              });
            } else {
              requestAnimationFrame(tick);
            }
          }
          requestAnimationFrame(tick);
        })""",
        frames,
    )



def charge_fire(page, power):
    """B115: the power charges while the shot key is held (CHARGE_RATE
    50 %/s, 20 ms per percent). Hold Enter, advance the controlled clock to
    `power`, wait for the bar to show it, then release — the shot fires at
    the bar's value."""
    page.evaluate(
        """() => {
          if (!window.__advance) {
            window.__t = Date.now();
            Date.now = () => window.__t;
            window.__advance = (ms) => { window.__t += ms; };
          }
        }"""
    )
    page.keyboard.down("Space")
    page.evaluate("(ms) => window.__advance(ms)", power * 20)
    try:
        page.wait_for_function(
            "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === p; }",
            arg=power,
            timeout=8000,
        )
    finally:
        page.keyboard.up("Space")

def run_scenario(browser, url):
    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    out_dir = Path(os.environ.get("MJOLNIR_B46_SCREENSHOTS") or "/tmp")
    out_dir.mkdir(parents=True, exist_ok=True)
    before_path = str(out_dir / "mjolnir-b46-battle-before.png")
    after_path = str(out_dir / "mjolnir-b46-battle-after.png")
    # B94: the design stage is 1280 × 720 and scales to fit the window; the
    # probe measures the design frame at 1:1 (the fitted sizes are B94's own
    # browser probe, tests/browser/b94_probe.py).
    context = browser.new_context(viewport={"width": 1280, "height": 720})
    try:
        page1 = context.new_page()
        attach_events(page1, events)
        page1.goto(url, wait_until="load")
        wait_connected(page1)
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') &&"
            " document.querySelector('[data-role=\"title-art\"]')",
            timeout=15000,
        )
        page1.locator('[data-menu-item="play"]').click()
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )

        page2 = context.new_page()
        attach_events(page2, events)
        page2.goto(url, wait_until="load")
        wait_connected(page2)
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        page2.locator('[data-menu-item="play"]').click()
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )
        # B148: the live frame this probe measures is the Sunset dock, now on
        # Harbour Town (Hollow swapped to Moonlit jungle).
        page1.wait_for_function(
            "() => !!document.querySelector('[data-panel=\"stage\"]')",
            timeout=15000,
        )
        page1.locator(
            '[data-panel="stage"] [data-map-id="harbour-town"] [data-family="button"]'
        ).first.click(timeout=8000)
        page1.wait_for_function(
            "() => window.__mjolnir.shell.getState().mapId === 'harbour-town'",
            timeout=15000,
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
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some(m => m.type === 'turn:order') &&"
                " ms.some(m => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2 && m.players.some(p => p.delay === 480)); }",
                timeout=15000,
            )
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-screen=\"battle\"]')",
                timeout=15000,
            )

        # ── the live frame: depth, haze, motion, frame time ────────────────
        strips = depth_strips(page2)
        haze = haze_contrast(page2)
        alive = alive_but_calm(page2)
        frame_time = frame_times(page2)
        hash_before = canvas_hash(page2)
        page2.screenshot(path=before_path)

        # ── the shot: the aim widget's default aim, through Fire ───────────
        aim = page2.evaluate(
            """() => {
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                angle: Number(w.getAttribute('data-angle')),
                power: Number(w.getAttribute('data-power')),
                inBand: w.getAttribute('data-in-band'),
              };
            }"""
        )
        # B91: from the muzzle, the default 50°/60% shot leaves the map; drive
        # the mounted aim widget with the pointer to an in-bounds shot (20°)
        # and charge the power to 40% (B115) so the server carves a crater.
        for role, value, span in (("clamp-track", 20, 180),):
            # The battle HUD re-renders on the turn timer's 1 s tick, replacing
            # the aim widget's DOM; re-resolve the track until it has a laid-out
            # box (B91's point() retry pattern).
            box = None
            for _ in range(80):
                try:
                    box = page2.locator(f'[data-role="{role}"]').bounding_box()
                except Exception:
                    box = None
                if box and box["width"] > 0:
                    break
                page2.wait_for_timeout(25)
            if not box or not (box["width"] > 0):
                raise AssertionError(f"{role}: no bounding box for the pointer track")
            tx = box["x"] + box["width"] * (value / float(span))
            ty = box["y"] + box["height"] / 2.0
            page2.mouse.move(box["x"] + 2, ty)
            page2.mouse.move(tx, ty)
            page2.mouse.down()
            page2.mouse.up()
            page2.wait_for_timeout(25)
        charge_fire(page2, 40)
        for page in (page1, page2):
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " return s.turn >= 1 && s.craters.length >= 1; }",
                timeout=15000,
            )
        hash_after = canvas_hash(page2)
        page2.screenshot(path=after_path)
        shot = page2.evaluate(
            """() => {
              const mj = window.__mjolnir;
              const s = mj.shell.getState();
              return {
                turn: s.turn,
                craters: s.craters.length,
                messageTypes: mj.messages.map((m) => m.type),
              };
            }"""
        )
        unhandled = []
        for page in (page1, page2):
            unhandled.extend(page.evaluate("window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "strips": strips,
            "haze": haze,
            "alive": alive,
            "frameTime": frame_time,
            "hash_before": hash_before,
            "hash_after": hash_after,
            "aim": aim,
            "shot": shot,
            "screenshots": {"before": before_path, "after": after_path},
        }
    finally:
        context.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b46_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())