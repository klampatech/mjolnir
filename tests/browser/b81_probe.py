#!/usr/bin/env python3
"""B81 — the roster shows the server's HP and delay, in a real browser.

Usage: python3 tests/browser/b81_probe.py <page-url>

Opens two clients (Bastion typeId 0 in slot 0, Sweep typeId 5 in slot 1),
starts a live match and measures the battle HUD's roster before and after a
real hit:

  1. the opening roster's HP and delay are the server's turn:state values
     (both rows non-zero, 520/480, not a table default);
  2. slot 1 passes with a harmless off-map shot, then slot 0 fires a real
     hit at (30°, 55%) — inside B83's measured 25 px blast radius — dealing
     the measured 20 damage to slot 1;
  3. after the hit, both clients' roster rows carry the server's exact HP in
     `data-hp`, a whole number in `data-hp-display`/the row's accessible
     text, and a bar whose fraction and rendered fill width fall below full;
  4. the roster's delay is the server's post-shot delay, not zero.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # Bastion
SLOT1_TANK = 5  # Sweep
VIEWPORT = {"width": 1280, "height": 720}
PASS_SHOT = {"angle": 45, "power": 60}
HIT_SHOT = {"angle": 30, "power": 55}


def attach_events(page, events):
    def on_console(msg):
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


READ_ROSTER_JS = """
() => {
  const rows = [...document.querySelectorAll('[data-role="roster-player"]')].map((row) => {
    const bar = row.querySelector('[data-role="roster-bar"]');
    const fill = row.querySelector('[data-role="roster-fill"]');
    const num = row.querySelector('[data-role="delay-number"]');
    const barRect = bar ? bar.getBoundingClientRect() : null;
    const fillRect = fill ? fill.getBoundingClientRect() : null;
    return {
      slot: row.getAttribute('data-player-slot'),
      hp: row.getAttribute('data-hp'),
      hpDisplay: row.getAttribute('data-hp-display'),
      hpMax: row.getAttribute('data-hp-max'),
      delay: row.getAttribute('data-delay'),
      aria: row.getAttribute('aria-label'),
      fraction: bar ? bar.getAttribute('data-fraction') : null,
      fillAttr: fill ? fill.getAttribute('data-width') : null,
      fillStyle: fill ? fill.style.width : null,
      barWidth: barRect ? barRect.width : null,
      fillWidth: fillRect ? fillRect.width : null,
      delayNumber: num ? num.textContent.trim() : null,
      delayState: num ? num.getAttribute('data-delay-state') : null,
    };
  });
  const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
  const st = ms.length ? ms[ms.length - 1] : null;
  const shell = window.__mjolnir.shell.getState();
  return {
    rows,
    activeSlot: shell.activeSlot,
    turn: shell.turn,
    shotCount: (shell.shotResults || []).length,
    statePlayers: st
      ? st.players.map((p) => ({
          id: p.id ?? null,
          slot: p.slot,
          hp: p.hp,
          maxHp: p.maxHp,
          delay: p.delay,
          alive: p.alive,
        }))
      : null,
  };
}
"""


def wait_roster_synced(page, timeout_ms=8000):
    """Wait for the roster's RENDERED delay to catch up with the server's
    last turn:state.

    The HUD is re-mounted asynchronously whenever the shell's state changes,
    so the DOM lags the state by one mount cycle. Reading it in the same
    tick as the message therefore catches the PREVIOUS frame's delay — the
    server's post-shot delay is already in the shell's state, but the DOM
    still shows the one before it. Waiting for the two to agree removes the
    race; the assertion itself is unchanged (the delay must be the
    server's value, not zero).
    """
    page.wait_for_function(
        """() => {
          const msgs = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const st = msgs.length ? msgs[msgs.length - 1] : null;
          if (!st || !Array.isArray(st.players)) return false;
          const rows = [...document.querySelectorAll('[data-role="roster-player"]')];
          if (!rows.length) return false;
          return st.players.every((p) => {
            const row = rows.find(
              (r) => r.getAttribute('data-player-slot') === String(p.slot),
            );
            return row && row.getAttribute('data-delay') === String(p.delay);
          });
        }""",
        timeout=timeout_ms,
    )


def read_roster(page):
    return page.evaluate(READ_ROSTER_JS)


def read_aim(page):
    return page.evaluate(
        """() => {
          const w = document.querySelector('[data-family="aimWidget"]');
          if (!w) return null;
          return {
            angle: Number(w.getAttribute('data-angle')),
            power: Number(w.getAttribute('data-power')),
            min: Number(w.getAttribute('data-clamp-min')),
            max: Number(w.getAttribute('data-clamp-max')),
          };
        }"""
    )


def point(page, role, current, target, span):
    box = page.locator(f'[data-role="{role}"]').bounding_box()
    if not box or not (box["width"] > 0):
        raise AssertionError(f"{role}: no bounding box for the pointer track")
    step = box["width"] / float(span)
    x = box["x"] + step * target
    if target == span:
        x = box["x"] + box["width"] - 1.0
    y = box["y"] + box["height"] / 2.0
    value = current
    for _ in range(8):
        page.mouse.move(box["x"] + 2.0, y)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(25)
        now = read_aim(page)
        value = now["angle"] if role == "clamp-track" else now["power"]
        if value == target:
            return now
        x += (target - value) * step
    return read_aim(page)


def drive_aim(page, angle, power):
    cur = read_aim(page)
    if cur is None:
        raise AssertionError("aim widget is not mounted")
    if not (cur["min"] <= angle <= cur["max"]):
        raise AssertionError(f"target angle {angle} outside clamp {cur['min']}..{cur['max']}")
    cur = point(page, "clamp-track", cur["angle"], angle, 180)
    cur = point(page, "power-track", cur["power"], power, 100)
    return cur


def fire_and_wait(page, all_pages, expected_count):
    page.locator('[data-role="fire"]').click(timeout=8000)
    for p in all_pages:
        p.wait_for_function(
            "n => (window.__mjolnir.shell.getState().shotResults || []).length >= n",
            arg=expected_count,
            timeout=15000,
        )
    all_pages[0].wait_for_timeout(120)


def last_damage_events(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
          return ms.length ? ms[ms.length - 1].events : [];
        }"""
    )


def run_scenario(browser, url):
    events = {
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    ctx1 = browser.new_context(viewport=VIEWPORT)
    ctx2 = browser.new_context(viewport=VIEWPORT)
    try:
        page1 = ctx1.new_page()
        attach_events(page1, events)
        page1.goto(url, wait_until="load")
        wait_connected(page1)
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') !== null",
            timeout=15000,
        )
        page2 = ctx2.new_page()
        attach_events(page2, events)
        page2.goto(url, wait_until="load")
        wait_connected(page2)
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') !== null",
            timeout=15000,
        )
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        page1.locator('[data-menu-item="play"]').click()
        page2.locator('[data-menu-item="play"]').click()
        for page in (page1, page2):
            page.wait_for_function(
                "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null &&"
                " document.querySelectorAll('[data-player-index]').length === 2",
                timeout=15000,
            )
        send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
        send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
        for page in (page1, page2):
            page.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" return ps.some(p => p.slot === 0 && p.typeId === {SLOT0_TANK}) &&"
                f" ps.some(p => p.slot === 1 && p.typeId === {SLOT1_TANK}); }}",
                timeout=15000,
            )
        send_intent(page1, "room:ready", {"ready": True})
        send_intent(page2, "room:ready", {"ready": True})
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]') &&"
                " document.querySelectorAll('[data-role=\"roster-player\"]').length === 2;",
                timeout=15000,
            )
        page1.wait_for_timeout(150)
        pages = {0: page1, 1: page2}
        all_pages = (page1, page2)

        before = {"page1": read_roster(page1), "page2": read_roster(page2)}
        active = before["page1"]["activeSlot"]
        if active != 1:
            raise AssertionError(f"active slot was {active}, expected 1 (Sweep)")

        # Slot 1 passes with a harmless off-map shot, handing the turn to slot 0.
        drive_aim(page2, PASS_SHOT["angle"], PASS_SHOT["power"])
        fire_and_wait(page2, all_pages, 1)
        active = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
        if active != 0:
            raise AssertionError(f"after the pass shot active slot was {active}, expected 0")

        # Slot 0 fires a real hit at slot 1 (30°, 55% — inside the 25 px
        # measured blast radius).
        drive_aim(page1, HIT_SHOT["angle"], HIT_SHOT["power"])
        fire_and_wait(page1, all_pages, 2)
        events_payload = last_damage_events(page1)
        damage_ev = next((e for e in events_payload if e.get("type") == "damage"), None)
        if not damage_ev:
            raise AssertionError(f"the hit shot dealt no damage: {events_payload}")
        hit = next((h for h in damage_ev["hits"] if h.get("slot") == 1), damage_ev["hits"][0])

        # The HUD re-mounts asynchronously; wait for the rendered roster to
        # carry the server's post-shot delay before reading it.
        for page in all_pages:
            wait_roster_synced(page)
        after = {"page1": read_roster(page1), "page2": read_roster(page2)}

        unhandled = []
        for page in all_pages:
            unhandled.extend(page.evaluate("() => window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "before": before,
            "hit": hit,
            "after": after,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b81_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b81 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
