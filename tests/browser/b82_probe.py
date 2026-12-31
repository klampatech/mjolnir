#!/usr/bin/env python3
"""B82 — the turn timer counts down and resets on the new turn, live.

Usage: python3 tests/browser/b82_probe.py <page-url>

Opens two clients (Bastion typeId 0 in slot 0, Sweep typeId 5 in slot 1),
starts a live match and watches the battle HUD's turn timer in headless
Chromium:

  1. the timer mounts at the full window (0:20, 400 remaining ticks);
  2. it counts down once per second in the rendered text and attributes
     (0:20 -> 0:19 -> 0:18, remaining ticks fall by 20 per step);
  3. the active player fires a harmless off-map shot; the server's new
     turn:state resets the timer on BOTH clients to the full window and the
     timer's data-turn follows the server's turn counter and active slot.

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


READ_TIMER_JS = """
() => {
  const el = document.querySelector('[data-element="turnTimer"]');
  if (!el) return null;
  const s = window.__mjolnir.shell.getState();
  const style = getComputedStyle(el);
  return {
    text: (el.textContent || '').trim(),
    tick: Number(el.getAttribute('data-tick')),
    remainingTicks: Number(el.getAttribute('data-remaining-ticks')),
    remainingSeconds: Number(el.getAttribute('data-remaining-seconds')),
    wholeSeconds: Number(el.getAttribute('data-remaining-whole-seconds')),
    turn: Number(el.getAttribute('data-turn')),
    warning: el.getAttribute('data-warning'),
    timeWarning: el.getAttribute('data-time-warning'),
    warningState: el.getAttribute('data-warning-state'),
    color: style.color,
    shellTurn: s.turn,
    activeSlot: s.activeSlot,
    shotCount: (s.shotResults || []).length,
  };
}
"""


def read_timer(page):
    return page.evaluate(READ_TIMER_JS)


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
                " !!document.querySelector('[data-element=\"turnTimer\"]') &&"
                " !!document.querySelector('[data-role=\"fire\"]');",
                timeout=15000,
            )
        all_pages = (page1, page2)
        pages = {0: page1, 1: page2}

        before = {"page1": read_timer(page1), "page2": read_timer(page2)}
        if not before["page1"] or not before["page2"]:
            raise AssertionError("the turn timer is not mounted")

        start_remaining = before["page1"]["remainingTicks"]

        # Wait for the first whole-second drop, then a second drop.
        for page in all_pages:
            page.wait_for_function(
                "n => { const el = document.querySelector('[data-element=\"turnTimer\"]');"
                " return !!el && Number(el.getAttribute('data-remaining-ticks')) <= n; }",
                arg=start_remaining - 20,
                timeout=5000,
            )
        decreased = {"page1": read_timer(page1), "page2": read_timer(page2)}
        for page in all_pages:
            page.wait_for_function(
                "n => { const el = document.querySelector('[data-element=\"turnTimer\"]');"
                " return !!el && Number(el.getAttribute('data-remaining-ticks')) <= n; }",
                arg=start_remaining - 40,
                timeout=5000,
            )
        mid = {"page1": read_timer(page1), "page2": read_timer(page2)}

        # The active player fires a harmless off-map shot: the server
        # advances the turn and broadcasts turn:state with a new turn.
        active = mid["page1"]["activeSlot"]
        firing = pages.get(active)
        if firing is None:
            raise AssertionError(f"active slot {active} has no page")
        drive_aim(firing, PASS_SHOT["angle"], PASS_SHOT["power"])
        release_fire(firing)
        previous_turn = mid["page1"]["shellTurn"]
        for page in all_pages:
            page.wait_for_function(
                "n => { const s = window.__mjolnir.shell.getState();"
                " const el = document.querySelector('[data-element=\"turnTimer\"]');"
                " return (s.shotResults || []).length >= 1 && s.turn > n && !!el &&"
                " Number(el.getAttribute('data-turn')) === s.turn; }",
                arg=previous_turn,
                timeout=15000,
            )
        reset = {"page1": read_timer(page1), "page2": read_timer(page2)}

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
            "decreased": decreased,
            "mid": mid,
            "reset": reset,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b82_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b82 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
