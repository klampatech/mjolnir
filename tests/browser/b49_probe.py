#!/usr/bin/env python3
"""B49 — online multiplayer: two clients, one authoritative server, one room.

Usage: python3 tests/browser/b49_probe.py <page-url>

Opens the served page (with `?ws=` naming the game server) in TWO
independent browser contexts, joins one room, and proves the whole
two-player path against the real server:

  1. both rosters show both players;
  2. four S1 shots fired through the mounted Fire control alternate the
     turns and each turn belongs to the right player;
  3. every shot is shared: both browsers show the crater, the damage and
     the advanced turn, from the SERVER's messages;
  4. a forged out-of-turn shot and a forged out-of-range-angle shot are
     refused: state does not change;
  5. the client predicts nothing: wrapping sendIntent shows craters,
     damage, turn and HP unchanged synchronously, then changed after the
     server's event commits;
  6. a reload is survivable: page 2 reloads mid-match and comes back into
     the same match with its turn state intact, and play continues;
  7. a departure is survivable: page 2 closes mid-match and page 1 keeps
     a valid match with a repaired queue.

Prints one JSON object on stdout. If Playwright or Chromium cannot
launch, this exits non-zero — it never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # baseDelay 520
SLOT1_TANK = 5  # baseDelay 480 — the lower cell fires first
SHOTS = 4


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


def snapshot(page):
    """The client's durable state, exactly as rendered."""
    return page.evaluate(
        """() => {
          const q = (s) => document.querySelector(s);
          const s = window.__mjolnir.shell.getState();
          const ms = window.__mjolnir.messages;
          const damage = ms.filter((m) => m.type === 'battle:damage');
          return {
            connection: s.connection,
            turn: s.turn,
            craters: s.craters.length,
            shotResults: s.shotResults.length,
            damageEvents: s.damageEvents.length,
            players: s.players.map((p) => ({ slot: p.slot, delay: p.delay ?? null })),
            messages: ms.length,
            lastDamage: damage.length ? damage[damage.length - 1] : null,
            hud: {
              delay: q('[data-element="delayReadout"]')?.textContent ?? null,
              hp: q('[data-element="hpBar"]')?.textContent ?? null,
            },
          };
        }"""
    )



def charge_fire(page, power=60):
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
    page.keyboard.down("Enter")
    page.evaluate("(ms) => window.__advance(ms)", power * 20)
    try:
        page.wait_for_function(
            "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === p; }",
            arg=power,
            timeout=8000,
        )
    finally:
        page.keyboard.up("Enter")

def run_scenario(browser, url):
    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
        "unhandled_pre_reload": [],
    }
    ctx1 = browser.new_context(viewport={"width": 1280, "height": 720})
    ctx2 = browser.new_context(viewport={"width": 1280, "height": 720})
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

        # Both sockets have opened and joined the one room before either
        # player presses PLAY, so both ready rooms mount with the full
        # two-player roster.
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

        pages = {0: page1, 1: page2}

        # ── 1. two clients share a room: each roster shows both players ──
        roster = {
            "page1": page1.evaluate(
                "() => [...document.querySelectorAll('[data-player-index]')].map((e) => e.textContent.trim())"
            ),
            "page2": page2.evaluate(
                "() => [...document.querySelectorAll('[data-player-index]')].map((e) => e.textContent.trim())"
            ),
        }

        # ── tank select + ready: the match starts ──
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
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some(m => m.type === 'turn:order') &&"
                " ms.some(m => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2 && m.players.some(p => p.delay === 480)); }",
                timeout=15000,
            )
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]')",
                timeout=15000,
            )

        # ── 2+3. four S1 shots: turns alternate, the shot is shared ──
        steps = []
        for shot_number in range(1, SHOTS + 1):
            before = snapshot(page1)
            active_slot = page1.evaluate(
                "() => window.__mjolnir.shell.getState().activeSlot"
            )
            firing_page = pages[active_slot]
            charge_fire(firing_page, 60)
            for page in (page1, page2):
                page.wait_for_function(
                    "() => { const s = window.__mjolnir.shell.getState();"
                    " const ms = window.__mjolnir.messages;"
                    f" return s.turn >= {shot_number} &&"
                    f" s.shotResults.length >= {shot_number} &&"
                    f" ms.some(m => m.type === 'turn:state' && m.turn >= {shot_number}); }}",
                    timeout=15000,
                )
            page1.wait_for_timeout(120)
            after = snapshot(page1)
            after2 = snapshot(page2)
            steps.append(
                {
                    "shot": shot_number,
                    "active_slot": active_slot,
                    "fired_from_slot": active_slot,
                    "state_after_page1": after,
                    "state_after_page2": after2,
                }
            )

        # ── 4. forged shots are refused: state does not change ──
        forged = {}
        active_slot = page1.evaluate(
            "() => window.__mjolnir.shell.getState().activeSlot"
        )
        other_slot = 1 - active_slot
        other_page = pages[other_slot]
        before = snapshot(page1)
        before2 = snapshot(page2)
        send_intent(
            other_page,
            "turn:shot",
            {"typeId": SLOT0_TANK if other_slot == 0 else SLOT1_TANK,
             "shot": "S1", "angle": 45, "power": 60, "itemId": None},
        )
        page1.wait_for_timeout(300)
        forged["out_of_turn"] = {
            "from_slot": other_slot,
            "before_page1": before,
            "before_page2": before2,
            "after_page1": snapshot(page1),
            "after_page2": snapshot(page2),
        }

        before = snapshot(page1)
        before2 = snapshot(page2)
        send_intent(
            pages[active_slot],
            "turn:shot",
            {"typeId": SLOT1_TANK if active_slot == 1 else SLOT0_TANK,
             "shot": "S1", "angle": 999, "power": 60, "itemId": None},
        )
        page1.wait_for_timeout(300)
        forged["bad_angle"] = {
            "from_slot": active_slot,
            "before_page1": before,
            "before_page2": before2,
            "after_page1": snapshot(page1),
            "after_page2": snapshot(page2),
        }

        # ── 5. the client predicts nothing: wrap sendIntent ──
        active_slot = page1.evaluate(
            "() => window.__mjolnir.shell.getState().activeSlot"
        )
        active_page = pages[active_slot]
        active_page.evaluate(
            """() => {
              const net = window.__mjolnir.net;
              const original = net.sendIntent.bind(net);
              window.__authority = null;
              net.sendIntent = (message) => {
                const s = window.__mjolnir.shell.getState();
                const q = (sel) => document.querySelector(sel);
                const before = {
                  craters: s.craters.length,
                  shotResults: s.shotResults.length,
                  turn: s.turn,
                  hp: q('[data-element="hpBar"]')?.textContent ?? null,
                  messages: window.__mjolnir.messages.length,
                };
                original(message);
                window.__authority = {
                  before,
                  sync: {
                    craters: s.craters.length,
                    shotResults: s.shotResults.length,
                    turn: s.turn,
                    hp: q('[data-element="hpBar"]')?.textContent ?? null,
                    messages: window.__mjolnir.messages.length,
                  },
                };
              };
            }"""
        )
        before_snapshot = snapshot(active_page)
        charge_fire(active_page, 60)
        authority = active_page.evaluate("() => window.__authority")
        active_page.wait_for_function(
            f"() => window.__mjolnir.shell.getState().turn >= {SHOTS + 1}",
            timeout=15000,
        )
        committed = snapshot(active_page)

        # ── 6. a reload is survivable ──
        events["unhandled_pre_reload"] = page2.evaluate(
            "() => window.__unhandledRejections || []"
        )
        turn_before_reload = page1.evaluate(
            "() => window.__mjolnir.shell.getState().turn"
        )
        page2.reload(wait_until="load")
        wait_connected(page2)
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') !== null",
            timeout=15000,
        )
        page2.locator('[data-menu-item="play"]').click()
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )
        reload_state = page2.evaluate(
            """() => {
              const s = window.__mjolnir.shell.getState();
              return {
                turn: s.turn,
                players: s.players.map((p) => ({ slot: p.slot, delay: p.delay ?? null })),
                craters: s.craters.length,
                screen: window.__mjolnir.flow.getState().screen,
              };
            }"""
        )
        # The match continues: page 1 (slot 0) fires, then the reloaded
        # page 2 takes its turn (slot 1, 0 cells) and fires.
        charge_fire(page1, 60)
        page2.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!document.querySelector('[data-role=\"fire\"]')",
            timeout=15000,
        )
        charge_fire(page2, 60)
        for page in (page1, page2):
            page.wait_for_function(
                f"() => window.__mjolnir.shell.getState().turn >= {turn_before_reload + 2}",
                timeout=15000,
            )
        reload_continues = {
            "turn_before_reload": turn_before_reload,
            "reloaded_state": reload_state,
            "after_two_shots": {
                "page1": snapshot(page1),
                "page2": snapshot(page2),
            },
        }

        # ── 7. a departure is survivable ──
        ctx2.close()
        page1.wait_for_function(
            "() => window.__mjolnir.shell.getState().players.length === 1",
            timeout=15000,
        )
        departure_roster = page1.evaluate(
            "() => window.__mjolnir.shell.getState().players.map((p) => p.slot)"
        )
        turn_before_departure = page1.evaluate(
            "() => window.__mjolnir.shell.getState().turn"
        )
        charge_fire(page1, 60)
        page1.wait_for_function(
            f"() => window.__mjolnir.shell.getState().turn >= {turn_before_departure + 1}"
            " && window.__mjolnir.shell.getState().craters.length >= 1",
            timeout=15000,
        )
        departure = {
            "roster_after": departure_roster,
            "turn_before": turn_before_departure,
            "state_after": snapshot(page1),
        }

        unhandled = list(events["unhandled_pre_reload"])
        unhandled.extend(page1.evaluate("() => window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "roster": roster,
            "steps": steps,
            "forged": forged,
            "authority": {
                "wrap": authority,
                "committed": committed,
            },
            "reload": reload_continues,
            "departure": departure,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b49_probe.py <url>", file=sys.stderr)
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