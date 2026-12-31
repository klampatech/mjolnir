#!/usr/bin/env python3
"""B85 — the super shot has a lock: visible to the shooter and the other player.

Usage: python3 tests/browser/b85_probe.py <page-url>

Opens two clients (Bastion typeId 0 in slot 0, Sweep typeId 5 in slot 1),
starts a live match and fires a real SS through the mounted controls:

  1. slot 1 passes off-map; slot 0 selects SS and fires it;
  2. both clients' shell state and HUD roster rows show the shooter's
     super-shot lock = 4 (the roster attribute is stamped by boot from the
     server's turn:state player rows);
  3. once slot 0 is active again (locked), both clients show the SS button
     locked and its accessible label names the remaining own turns;
  4. slot 0 fires one normal S1 own turn; both clients' roster rows drop to
     lock = 3 (the lock counted down by an own turn);
  5. zero console errors, page errors, unhandled rejections or failed
     requests.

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
SS_SHOT = {"angle": 45, "power": 60}
S1_SHOT = {"angle": 45, "power": 60}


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
            shot: w.getAttribute('data-shot'),
          };
        }"""
    )


def point(page, role, current, target, span):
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


def charge_to(page, power, release=False):
    """B115: the power charges while the shot key is held (CHARGE_RATE
    50 %/s — 20 ms per percent). Hold Enter, advance the controlled clock
    to `power`, wait for the bar to show it, and return the aim while the
    hold is engaged; `release` releases the key to fire at the bar's value."""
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
    aim = read_aim(page)
    if release:
        page.keyboard.up("Space")
    return aim


def release_fire(page):
    """B115: let the held shot key go — the release fires at the bar's value."""
    page.keyboard.up("Space")

def drive_aim(page, angle, power):
    cur = read_aim(page)
    if cur is None:
        raise AssertionError("aim widget is not mounted")
    if not (cur["min"] <= angle <= cur["max"]):
        raise AssertionError(f"target angle {angle} outside clamp {cur['min']}..{cur['max']}")
    point(page, "clamp-track", cur["angle"], angle, 180)
    return charge_to(page, power, release=False)


def click_shot(page, shot):
    page.locator(f'[data-role="shot-type"][data-shot="{shot}"]').first.click(timeout=8000)
    page.wait_for_function(
        "s => { const w = document.querySelector('[data-family=\"aimWidget\"]');"
        " return !!w && w.getAttribute('data-shot') === s; }",
        arg=shot,
        timeout=8000,
    )
    page.wait_for_timeout(60)


def fire_and_wait(page, all_pages, expected_count):
    # B115: the release of the held shot key fires at the bar's value.
    release_fire(page)
    for p in all_pages:
        p.wait_for_function(
            "n => (window.__mjolnir.shell.getState().shotResults || []).length >= n",
            arg=expected_count,
            timeout=15000,
        )
    all_pages[0].wait_for_timeout(120)


def read_lock_state(page):
    return page.evaluate(
        """() => {
          const s = window.__mjolnir.shell.getState();
          const p0 = (s.players || []).find((p) => p.slot === 0);
          const row = document.querySelector(
            '[data-role="roster-player"][data-player-slot="0"]'
          );
          const btn = document.querySelector(
            '[data-role="shot-type"][data-shot="SS"]'
          );
          return {
            activeSlot: s.activeSlot,
            shellSSLock: p0 ? p0.ssLock : null,
            rosterLock: row ? row.getAttribute('data-ss-lock') : null,
            ssButtonLocked: btn ? btn.getAttribute('data-locked') : null,
            ssButtonRemaining: btn ? btn.getAttribute('data-lock-remaining') : null,
            ssButtonLabel: btn ? btn.getAttribute('aria-label') : null,
          };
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
        all_pages = (page1, page2)

        active = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
        if active != 1:
            raise AssertionError(f"active slot was {active}, expected 1 (Sweep)")
        drive_aim(page2, PASS_SHOT["angle"], PASS_SHOT["power"])
        fire_and_wait(page2, all_pages, 1)
        active = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
        if active != 0:
            raise AssertionError(f"after the pass active slot was {active}, expected 0")

        # Slot 0 selects SS and fires it through the mounted controls.
        click_shot(page1, "SS")
        aimed = drive_aim(page1, SS_SHOT["angle"], SS_SHOT["power"])
        if aimed["shot"] != "SS" or aimed["angle"] != SS_SHOT["angle"]:
            raise AssertionError(f"SS aim landed on {aimed}")
        fire_and_wait(page1, all_pages, 2)
        page1.wait_for_timeout(120)
        after_ss = {"page1": read_lock_state(page1), "page2": read_lock_state(page2)}

        # Advance the opponent's off-map passes until slot 0 is active again.
        for _ in range(8):
            if page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot") == 0:
                break
            drive_aim(page2, PASS_SHOT["angle"], PASS_SHOT["power"])
            before = page1.evaluate("() => window.__mjolnir.shell.getState().shotResults.length")
            fire_and_wait(page2, all_pages, before + 1)
        if page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot") != 0:
            raise AssertionError("slot 0 never became active again")
        page1.wait_for_timeout(120)
        active_locked = {"page1": read_lock_state(page1), "page2": read_lock_state(page2)}

        # One normal S1 own turn counts the lock down to 3.
        click_shot(page1, "S1")
        drive_aim(page1, S1_SHOT["angle"], S1_SHOT["power"])
        fire_and_wait(page1, all_pages, 3)
        page1.wait_for_timeout(120)
        after_own_turn = {"page1": read_lock_state(page1), "page2": read_lock_state(page2)}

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
            "afterSS": after_ss,
            "activeLocked": active_locked,
            "afterOwnTurn": after_own_turn,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b85_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b85 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
