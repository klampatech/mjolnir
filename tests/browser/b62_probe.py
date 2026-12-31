#!/usr/bin/env python3
"""B62 — the live shot's power is the UI percent, converted to native P.

Usage: python3 tests/browser/b62_probe.py <page-url>

Opens the served page in TWO independent browser contexts, joins one room
(Bastion typeId 0 in slot 0, Sweep typeId 5 in slot 1), starts the match and
fires four S1 shots through the mounted controls:

  1. slot 1 fires a harmless off-map shot to hand the turn to slot 0;
  2. slot 0 drives the real pointer aim to (10°, 50%) and fires a MISS —
     the shot lands between the players, no damage event, no HP change;
  3. slot 1 fires another harmless shot to hand the turn back;
  4. slot 0 drives the real pointer aim to (35°, 50%) and fires a HIT —
     the server converted the UI percent through nativePower, the shot
     lands in the opponent's blast radius, slot 1's HP drops.

The probe never skips: if Playwright/Chromium cannot launch it exits
non-zero and prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # Bastion: baseDelay 520, HP 1000, S1 clamp 10..55, forceMax 46
SLOT1_TANK = 5  # Sweep:   baseDelay 480, HP 1000, S1 clamp 10..90, forceMax 35
SHOTS = [
    {"slot": 1, "angle": 45, "power": 60, "kind": "pass"},
    {"slot": 0, "angle": 10, "power": 50, "kind": "miss"},
    {"slot": 1, "angle": 45, "power": 60, "kind": "pass"},
    {"slot": 0, "angle": 35, "power": 50, "kind": "hit"},
]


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
    for _ in range(8):
        page.mouse.move(box["x"] + 2.0, y)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(25)
        now = read_aim(page)
        if now is None:
            page.wait_for_timeout(30)
            now = read_aim(page)
        if now is None:
            continue
        value = now["angle"] if role == "clamp-track" else now["power"]
        if value == target:
            return now
        x += (target - value) * step
    return read_aim(page)


def charge_to(page, power):
    """B115: the power charges while the shot key is held; the release
    fires at the bar's value. The clock is controlled (fake Date.now,
    installed once): hold the fire key, advance `power` * 20 ms (CHARGE_RATE
    50 %/s — a full charge in two seconds), let the bar settle at `power`,
    release — the shot fires at exactly the bar's value."""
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
        return read_aim(page)
    finally:
        page.keyboard.up("Enter")


def drive_aim(page, angle, power):
    """Drive the aim widget: the angle by pointer, the power by charging
    (B115 — hold the shot key to `power`; the release fires)."""
    cur = read_aim(page)
    if cur is None:
        raise AssertionError("aim widget is not mounted")
    if not (cur["min"] <= angle <= cur["max"]):
        raise AssertionError(f"target angle {angle} outside clamp {cur['min']}..{cur['max']}")
    point(page, "clamp-track", cur["angle"], angle, 180)
    return charge_to(page, power)


def player_hp(page):
    return page.evaluate(
        """() => window.__mjolnir.shell.getState().players.map((p) => ({
             slot: p.slot, typeId: p.typeId, hp: p.hp ?? null,
             maxHp: p.maxHp ?? null, alive: p.alive ?? null,
             x: p.x ?? null, y: p.y ?? null }))"""
    )


def run_scenario(browser, url):
    events = {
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
                " !!document.querySelector('[data-family=\"aimWidget\"]');",
                timeout=15000,
            )

        steps = []
        for n, spec in enumerate(SHOTS, start=1):
            active_slot = page1.evaluate(
                "() => window.__mjolnir.shell.getState().activeSlot"
            )
            if active_slot != spec["slot"]:
                raise AssertionError(
                    f"shot {n}: active slot was {active_slot}, expected {spec['slot']}"
                )
            firing = pages[active_slot]
            after_aim = drive_aim(firing, spec["angle"], spec["power"])
            if after_aim["angle"] != spec["angle"] or after_aim["power"] < spec["power"]:
                raise AssertionError(
                    f"shot {n}: the charge aimed {after_aim}, wanted at least "
                    f"{spec['angle']}/{spec['power']}"
                )
            for page in (page1, page2):
                page.wait_for_function(
                    f"() => {{ const s = window.__mjolnir.shell.getState();"
                    f" return s.turn >= {n} && s.shotResults.length >= {n}; }}",
                    timeout=15000,
                )
            page1.wait_for_timeout(120)
            events_payload = page1.evaluate(
                """() => {
                  const ms = window.__mjolnir.messages.filter(
                    (m) => m.type === 'battle:damage');
                  return ms.length ? ms[ms.length - 1].events : [];
                }"""
            )
            shot_ev = next((e for e in events_payload if e.get("type") == "shot"), None)
            damage_ev = next((e for e in events_payload if e.get("type") == "damage"), None)
            steps.append(
                {
                    "shot": n,
                    "kind": spec["kind"],
                    "slot": active_slot,
                    "angle": spec["angle"],
                    "power": spec["power"],
                    "read": {"angle": after_aim["angle"], "power": after_aim["power"]},
                    "event_types": [e.get("type") for e in events_payload],
                    "landing": shot_ev["landing"] if shot_ev else None,
                    "hit_slots": [h["slot"] for h in (damage_ev or {}).get("hits", [])],
                    "hits": (damage_ev or {}).get("hits", []),
                    "hp_page1": player_hp(page1),
                    "hp_page2": player_hp(page2),
                }
            )

        unhandled = []
        for page in (page1, page2):
            unhandled.extend(page.evaluate("() => window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "steps": steps,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b62_probe.py <url>", file=sys.stderr)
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
