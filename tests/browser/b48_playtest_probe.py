#!/usr/bin/env python3
"""B48 — the playtest harness: the whole path, in a real browser.

Usage: python3 tests/browser/b48_playtest_probe.py <url> <screenshot-dir>

Walks Kyle's loop — title → Play → ready room → Mark ready → battle →
aim → FIRE — against a real game server (same-origin WebSocket), asserts
each step, writes four screenshots (title, room, battle, after-shot) to
the screenshot dir, measures 120 requestAnimationFrame deltas of the
live battle (median + p95 frame time — the render budget), and prints
ONE JSON object on stdout.

The harness asserts the shot was the server's: at the instant Fire sends
the intent the client has computed nothing durable (no crater, no shot
result, no turn advance), and afterwards the turn has advanced and the
crater/shot result arrived from the server. Any failing step raises —
the probe exits non-zero and prints no JSON, and scripts/playtest.sh
propagates that as a non-zero exit. If Playwright or Chromium cannot
launch, this exits non-zero too; it never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

FRAME_COUNT = 120
TARGET_ANGLE = 60
SHOT_POWER = 60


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


def wait_screen(page, screen):
    page.wait_for_function(
        f"() => document.querySelector('[data-screen=\"{screen}\"]') !== null",
        timeout=15000,
    )


def measure_frames(page, count):
    """Median + p95 of `count` requestAnimationFrame deltas — the render budget."""
    return page.evaluate(
        """(n) => new Promise((resolve) => {
          const deltas = [];
          let last = performance.now();
          let i = 0;
          const round = (x) => Math.round(x * 10) / 10;
          function tick(now) {
            deltas.push(now - last);
            last = now;
            i += 1;
            if (i >= n) {
              const sorted = [...deltas].sort((a, b) => a - b);
              const median = sorted.length % 2
                ? sorted[(sorted.length - 1) / 2]
                : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
              resolve({
                frames: n,
                median_ms: round(median),
                p95_ms: round(sorted[Math.ceil(0.95 * sorted.length) - 1]),
              });
              return;
            }
            requestAnimationFrame(tick);
          }
          requestAnimationFrame((now) => {
            last = now;
            requestAnimationFrame(tick);
          });
        })""",
        count,
    )



def charge_hold(page, power):
    """B115: the power charges while the shot key is held (CHARGE_RATE
    50 %/s, 20 ms per percent). Hold Enter, advance the controlled clock to
    `power` and wait for the bar to show it; the key STAYS HELD so the
    caller can fire by releasing it."""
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
    page.wait_for_function(
        "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
        " return !!el && Number(el.getAttribute('data-power')) === p; }",
        arg=power,
        timeout=8000,
    )

def run_scenario(browser, url, shot_dir):
    os.makedirs(shot_dir, exist_ok=True)
    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    context = browser.new_context(viewport={"width": 1280, "height": 720})
    try:
        # ── title ────────────────────────────────────────────────────────
        page1 = context.new_page()
        attach_events(page1, events)
        page1.goto(url, wait_until="load")
        wait_connected(page1)
        wait_screen(page1, "title")
        title_shot = os.path.join(shot_dir, "title.png")
        page1.screenshot(path=title_shot)

        # ── Play → ready room ────────────────────────────────────────────
        page1.locator('[data-menu-item="play"]').click()
        wait_screen(page1, "readyRoom")

        page2 = context.new_page()
        attach_events(page2, events)
        page2.goto(url, wait_until="load")
        wait_connected(page2)
        wait_screen(page2, "title")
        page2.locator('[data-menu-item="play"]').click()
        wait_screen(page2, "readyRoom")

        # Both clients are in the ready room; the roster shows two players.
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        room_shot = os.path.join(shot_dir, "room.png")
        page1.screenshot(path=room_shot)

        # ── Mark ready — through the room screen's own control ────────────
        # Click both, then wait: the match starts only when EVERY player is
        # ready, so a per-page wait after the first click would deadlock.
        for page in (page1, page2):
            page.locator('button:has-text("Mark ready")').first.click()
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.every((p) => p.ready)",
                timeout=15000,
            )

        # ── battle: the match starts on all-ready (server-owned turn) ─────
        for page in (page1, page2):
            page.wait_for_function(
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some(m => m.type === 'turn:order') &&"
                " ms.some(m => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2); }",
                timeout=15000,
            )
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]')",
                timeout=15000,
            )

        turn_before = page1.evaluate(
            """() => {
              const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
              return ms[ms.length - 1].turn;
            }"""
        )

        # ── the render budget: 120 frames of the live battle ──────────────
        render = measure_frames(page1, FRAME_COUNT)
        battle_shot = os.path.join(shot_dir, "battle.png")
        page1.screenshot(path=battle_shot)

        # ── aim: the pointer drives the mounted widget ────────────────────
        clamp = page1.evaluate(
            """() => {
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                min: Number(w.getAttribute('data-clamp-min')),
                max: Number(w.getAttribute('data-clamp-max')),
              };
            }"""
        )
        target_angle = min(clamp["max"], max(clamp["min"], TARGET_ANGLE))
        track = page1.locator('[data-role="clamp-track"]').bounding_box()
        tx = track["x"] + track["width"] * (target_angle / 180.0)
        ty = track["y"] + track["height"] / 2.0
        page1.mouse.move(track["x"] + 2, ty)
        page1.mouse.move(tx, ty)
        page1.mouse.down()
        page1.mouse.up()

        # B115: the power is charged while the shot key is held — hold it to
        # SHOT_POWER; the release below (after the intent capture is armed)
        # fires at the bar's value.
        charge_hold(page1, SHOT_POWER)

        aim = page1.evaluate(
            """() => {
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                angle: w.getAttribute('data-angle'),
                power: w.getAttribute('data-power'),
                readout: document.querySelector('[data-role="angle"]')?.textContent,
                powerReadout: document.querySelector('[data-role="power-readout"]')?.textContent,
              };
            }"""
        )
        assert aim["angle"] == str(target_angle), (
            f"the pointer did not drive the angle: {aim['angle']} != {target_angle}"
        )
        assert aim["power"] == str(SHOT_POWER), (
            f"the charge did not reach the power: {aim['power']} != {SHOT_POWER}"
        )

        # ── FIRE: capture the intent and the client's state at send ───────
        page1.evaluate(
            """() => {
              window.__b48Capture = {};
              const orig = window.__mjolnir.net.sendIntent.bind(window.__mjolnir.net);
              window.__mjolnir.net.sendIntent = (message) => {
                const s = window.__mjolnir.shell.getState();
                window.__b48Capture.sent = message;
                window.__b48Capture.atSend = {
                  craters: s.craters.length,
                  shotResults: s.shotResults.length,
                  turn: s.turn,
                };
                return orig(message);
              };
            }"""
        )
        # B115: the release fires at the bar's value.
        page1.keyboard.up("Space")

        for page in (page1, page2):
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " return s.turn >= 1 && s.craters.length >= 1 &&"
                " s.shotResults.length >= 1; }",
                timeout=15000,
            )
        page1.wait_for_timeout(150)  # let the HUD re-render settle
        after_shot = os.path.join(shot_dir, "after-shot.png")
        page1.screenshot(path=after_shot)

        after = page1.evaluate(
            """() => {
              const mj = window.__mjolnir;
              const s = mj.shell.getState();
              const states = mj.messages.filter((m) => m.type === 'turn:state');
              return {
                capture: window.__b48Capture,
                turn: s.turn,
                activeSlot: s.activeSlot,
                craters: s.craters.length,
                shotResults: s.shotResults.length,
                lastStateTurn: states[states.length - 1].turn,
                messageTypes: mj.messages.map((m) => m.type),
                battleDamageEvents: mj.messages
                  .filter((m) => m.type === 'battle:damage')
                  .flatMap((m) => m.events.map((e) => e.type)),
              };
            }"""
        )

        # ── the harness asserts the shot was the server's ─────────────────
        capture = after["capture"]
        assert capture["sent"]["type"] == "turn:shot", "Fire did not send a turn:shot"
        assert capture["sent"]["angle"] == target_angle, "the intent did not carry the aim"
        assert capture["sent"]["power"] == SHOT_POWER, "the intent did not carry the power"
        assert capture["atSend"]["craters"] == 0, "the client computed a crater before the server"
        assert capture["atSend"]["shotResults"] == 0, "the client computed a shot result before the server"
        assert capture["atSend"]["turn"] == turn_before, "the client advanced the turn before the server"
        assert after["turn"] == turn_before + 1, (
            f"the turn did not advance: {turn_before} -> {after['turn']}"
        )
        assert after["lastStateTurn"] == after["turn"], "the server's state did not advance"
        assert after["craters"] >= 1, "the server's crater never reached the client"
        assert after["shotResults"] >= 1, "the server's shot result never reached the client"
        assert "turn:state" in after["messageTypes"], "no turn:state arrived"

        unhandled = []
        for page in (page1, page2):
            unhandled.extend(page.evaluate("window.__unhandledRejections || []"))

        return {
            "ok": True,
            "url": url,
            "turn_before": turn_before,
            "turn_after": after["turn"],
            "console_errors": len(events["console_errors"]),
            "console_error_texts": list(events["console_errors"]),
            "render": render,
            "aim": {"target_angle": target_angle, "shot_power": SHOT_POWER, **aim},
            "fire": after,
            "screenshots": {
                name: {"path": path, "bytes": os.path.getsize(path)}
                for name, path in [
                    ("title", title_shot),
                    ("room", room_shot),
                    ("battle", battle_shot),
                    ("after_shot", after_shot),
                ]
            },
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
        }
    finally:
        context.close()


def main():
    if len(sys.argv) != 3:
        print("usage: b48_playtest_probe.py <url> <screenshot-dir>", file=sys.stderr)
        return 2
    url, shot_dir = sys.argv[1], sys.argv[2]
    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        try:
            report = run_scenario(browser, url, shot_dir)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())