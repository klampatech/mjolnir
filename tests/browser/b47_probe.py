#!/usr/bin/env python3
"""B47 — a person can finish a match, in a real headless browser.

Usage: python3 tests/browser/b47_probe.py <page-url>

Two independent browser contexts open the served page (with `?ws=` naming
the game server), press PLAY from the title, join one room, pick the same
mobile (Sable, typeId 1), ready up, and play the WHOLE match through the
mounted controls: the angle and power are driven with real mouse pointer
events on the aim widget, and Fire is clicked on whichever side's turn it
is, until the server declares a winner. The probe then asserts the client
entered the RESULTS screen on its own and renders the server's payload.

The match finishes by the server's rules: B83's measured blast rule gives
20 damage inside radius 25, and the B47.7 harness starts slot 1's Sable one
measured hit from death so the real damage -> death -> result path runs.
Slot 0 fires one pass (a miss), slot 1 fires two off-map passes, then slot
0's in-band shot lands inside the 25 px blast radius of slot 1 and kills
it; B51 emits the `result` event and the client's flow enters `results`.
Both sides fire. Zero console errors, page errors, unhandled rejections or
failed requests are allowed.

Prints one JSON object on stdout. If Playwright or Chromium cannot launch,
this exits non-zero — it never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

TANK = 1  # Sable — hp 730, shield 220 (950 effective)

# The two sides' aim plans, one (angle, power) per own shot, re-dialled for
# the B68 generated terrain and the B83 measured blast radius (25 px). Both
# are inside Sable's S1 clamp (15..50) and powers are the UI 0..100 percent
# (the server converts them with nativePower(percent, forceMaxFor(1) = 45)).
# The turn order is 0, 1, 1, 0, 0, 1, 1, 0… because firing charges the
# shooter's delay: slot 0's first shot is a short miss, slot 1 fires two
# off-map passes, then slot 0's second shot (35°, 51%, retuned for B91's
# muzzle launch and B102's ground tilt) lands ~4 px from slot 1 — inside
# the 25 px radius. The
# B47.7 harness starts slot 1 one measured hit (20 HP, no shield) from
# death, so that hit ends the match.
PLANS = {
    0: [(15, 25), (35, 51)],
    1: [(45, 60), (45, 60)],
}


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
    """Move the real pointer on a mounted track until it reads `target`."""
    # The battle HUD re-renders on the turn timer's 1 s tick, replacing the
    # aim widget's DOM; re-resolve the track until it has a laid-out box.
    box = None
    for _ in range(80):
        try:
            box = page.locator(f'[data-role="{role}"]').bounding_box()
        except Exception:
            box = None
        if box and box["width"] > 0:
            break
        page.wait_for_timeout(25)
    if not box or not (box["width"] > 0):
        raise AssertionError(f"{role}: no bounding box for the pointer track")
    step = box["width"] / float(span)
    x = box["x"] + step * target
    if target == span:
        x = box["x"] + box["width"] - 1.0
    y = box["y"] + box["height"] / 2.0
    value = current

    def nudge(px):
        page.mouse.move(box["x"] + 2.0, y)
        page.mouse.move(px, y)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(25)
        now = read_aim(page)
        if now is None:
            page.wait_for_timeout(30)
            now = read_aim(page)
        if now is None:
            return None, value
        return now, (now["angle"] if role == "clamp-track" else now["power"])

    # The track is laid out in fractional CSS pixels and the pointer reports
    # integer clientX, so the exact angle can sit between two whole-pixel
    # positions; try the nearest pixels before falling back to feedback.
    seen = []
    for offset in (0.0, 1.0, -1.0, 2.0, -2.0, 0.5, -0.5, 3.0, -3.0, 4.0, -4.0, 5.0, -5.0, 6.0, -6.0):
        now, value = nudge(x + offset)
        seen.append((offset, value))
        if now is not None and value == target:
            return now
    for _ in range(8):
        x += (target - value) * step
        now, value = nudge(x)
        seen.append(("f", value))
        if now is not None and value == target:
            return now
    raise AssertionError(
        f"{role}: target {target} not reachable from {current} "
        f"(box={box}, step={step}, seen={seen})"
    )

def charge_to(page, power):
    """B115: the power charges while the shot key is held. The clock is
    controlled (fake Date.now, installed once): hold the fire key, advance
    `power` * 20 ms (CHARGE_RATE 50 %/s — a full charge in two seconds),
    let the bar settle at `power`. The hold stays engaged — fire() releases
    to fire at exactly the bar's value."""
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


def drive_aim(page, angle, power):
    """Drive the aim widget: the angle by pointer, the power by charging
    (B115 — hold the shot key to `power`; the release fires)."""
    cur = read_aim(page)
    if cur is None:
        raise AssertionError("aim widget is not mounted")
    if not (cur["min"] <= angle <= cur["max"]):
        raise AssertionError(f"target angle {angle} outside clamp {cur['min']}..{cur['max']}")
    point(page, "clamp-track", cur["angle"], angle, 180)
    charge_to(page, power)
    return read_aim(page)


def results_snapshot(page):
    return page.evaluate(
        """() => {
          const root = document.querySelector('[data-screen="results"]');
          const flow = window.__mjolnir.flow.getState();
          const s = window.__mjolnir.shell.getState();
          if (!root) {
            return {
              mounted: false,
              flowScreen: flow.screen,
              serverResult: s.serverResult,
            };
          }
          const q = (sel) => root.querySelector(sel);
          return {
            mounted: true,
            flowScreen: flow.screen,
            flowResult: flow.result,
            dataSource: root.getAttribute('data-source'),
            dataHasPayload: root.getAttribute('data-has-payload'),
            dataWinner: root.getAttribute('data-winner'),
            dataGoldEarned: root.getAttribute('data-gold-earned'),
            headline: q('h1') ? q('h1').textContent : null,
            winnerField: q('[data-field="winner"]') ? q('[data-field="winner"]').textContent : null,
            goldField: q('[data-field="goldEarned"]') ? q('[data-field="goldEarned"]').textContent : null,
            scores: [...root.querySelectorAll('[data-player]')].map((n) => ({
              player: n.getAttribute('data-player'),
              score: n.getAttribute('data-score'),
              text: n.textContent,
            })),
            backText: q('[data-action="back"]') ? q('[data-action="back"]').textContent : null,
            againText: q('[data-action="play-again"]') ? q('[data-action="play-again"]').textContent : null,
            serverResult: s.serverResult,
            players: s.players.map((p) => ({ slot: p.slot, id: p.id ?? null, name: p.displayName ?? null })),
            resultEvents: window.__mjolnir.messages
              .filter((m) => m.type === 'battle:damage')
              .flatMap((m) => m.events)
              .filter((e) => e.type === 'result'),
          };
        }"""
    )


def run_scenario(browser, url):
    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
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

        path = {"title": True}

        # Both players press PLAY from the title (both join the room on the
        # open socket); the ready room mounts with the full two-player roster.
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
        path["readyRoom"] = True

        pages = {0: page1, 1: page2}

        # Same mobile on both sides; ready up; the server starts the match.
        send_intent(page1, "room:tankSelect", {"typeId": TANK})
        send_intent(page2, "room:tankSelect", {"typeId": TANK})
        for page in (page1, page2):
            page.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" return ps.length === 2 && ps.every(p => p.typeId === {TANK}); }}",
                timeout=15000,
            )
        send_intent(page1, "room:ready", {"ready": True})
        send_intent(page2, "room:ready", {"ready": True})
        for page in (page1, page2):
            page.wait_for_function(
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some(m => m.type === 'turn:order') &&"
                " ms.some(m => m.type === 'turn:state' && m.players && m.players.length === 2); }",
                timeout=15000,
            )
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]') &&"
                " !!document.querySelector('[data-family=\"aimWidget\"]');",
                timeout=15000,
            )
        path["battle"] = True

        turns = []
        counts = {0: 0, 1: 0}
        max_shots = 22
        for shot in range(1, max_shots + 1):
            if page1.evaluate("() => window.__mjolnir.flow.getState().screen === 'results'"):
                break
            active_slot = page1.evaluate(
                "() => window.__mjolnir.shell.getState().activeSlot"
            )
            active_page = pages[active_slot]
            # The active player's battle screen and aim widget are mounted.
            active_page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]') &&"
                " !!document.querySelector('[data-family=\"aimWidget\"]');",
                timeout=15000,
            )
            idx = counts[active_slot]
            if idx >= len(PLANS[active_slot]):
                raise AssertionError(
                    f"no plan shot left for slot {active_slot} at turn {shot}"
                )
            angle, power = PLANS[active_slot][idx]
            counts[active_slot] += 1

            after_aim = drive_aim(active_page, angle, power)
            if after_aim["angle"] != angle or after_aim["power"] < power:
                raise AssertionError(
                    f"turn {shot}: charge aim landed on "
                    f"{after_aim['angle']}/{after_aim['power']}, wanted {angle}/>= {power}"
                )

            # B115: the release fires at the bar's value.
            active_page.keyboard.up("Space")
            for page in (page1, page2):
                page.wait_for_function(
                    """(n) => {
                      const s = window.__mjolnir.shell.getState();
                      const f = window.__mjolnir.flow.getState().screen;
                      return f === 'results' || (s.turn >= n && s.shotResults.length >= n);
                    }""",
                    arg=shot,
                    timeout=15000,
                )

            active = page1.evaluate(
                """() => {
                  const s = window.__mjolnir.shell.getState();
                  const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
                  const last = ms.length ? ms[ms.length - 1] : null;
                  const events = last && Array.isArray(last.events) ? last.events : [];
                  return {
                    screen: window.__mjolnir.flow.getState().screen,
                    turn: s.turn,
                    activeSlot: s.activeSlot,
                    shotResults: s.shotResults,
                    craters: s.craters.length,
                    players: s.players.map((p) => ({
                      slot: p.slot,
                      hp: p.hp ?? null,
                      shield: p.shield ?? null,
                      alive: p.alive ?? null,
                    })),
                    eventTypes: events.map((e) => e.type),
                    result: events.find((e) => e.type === 'result') || null,
                  };
                }"""
            )
            turns.append(
                {
                    "shot": shot,
                    "slot": active_slot,
                    "page": active_slot + 1,
                    "angle": angle,
                    "power": power,
                    "read": {
                        "angle": after_aim["angle"],
                        "power": after_aim["power"],
                    },
                    "state": active,
                }
            )
            if active["screen"] == "results" or active["result"]:
                break

        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'results' &&"
                " !!document.querySelector('[data-screen=\"results\"]');",
                timeout=15000,
            )
        path["results"] = True

        # Let the results screen mount settle on both pages.
        for page in (page1, page2):
            page.wait_for_function(
                "() => { const r = document.querySelector('[data-screen=\"results\"]');"
                " return r && r.getAttribute('data-has-payload') === 'true'; }",
                timeout=10000,
            )

        result1 = results_snapshot(page1)
        result2 = results_snapshot(page2)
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
            "path": path,
            "turns": turns,
            "results": {"page1": result1, "page2": result2},
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b47_probe.py <url>", file=sys.stderr)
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
