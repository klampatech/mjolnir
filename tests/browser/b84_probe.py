#!/usr/bin/env python3
"""B84 — falling into a crater does not kill: the fall is animated.

Usage: python3 tests/browser/b84_probe.py <page-url>

Opens two clients (Bastion typeId 0 in slot 0, Sweep typeId 5 in slot 1),
starts a live match, and fires the real shot that carves the ground under
slot 1 (slot 1 passes off-map; slot 0 fires (25°, 48%)):

  1. both clients receive the server's `fall` event for slot 1 (fromY = its
     slot's surface row, 460 on Hollow since B87.3 removed the 12 px offset
     to the new surface below it, dead: false);
  2. the frame each player is watching animates the mobile down: sampling
     `window.__mjolnir.getLastRendered().mobiles` every animation frame
     during the fall records at least two distinct intermediate y values
     between fromY and toY;
  3. the rendered mobile settles at the new surface and the shell reports
     the server's final y and alive: true;
  4. zero console errors, page errors, unhandled rejections or failed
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
HIT_SHOT = {"angle": 25, "power": 48}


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
    """B115: the power charges while the shot key is held. Hold the fire
    key; the charge restarts from ~0 on the anchor; wait for the bar to
    reach `power`. The hold stays engaged — fire() releases to fire."""
    page.keyboard.down("Space")
    page.wait_for_function(
        "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
        " return !!el && Number(el.getAttribute('data-power')) <= 1; }",
        timeout=8000,
    )
    page.wait_for_function(
        "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
        " return !!el && Number(el.getAttribute('data-power')) >= p; }",
        arg=power,
        timeout=8000,
    )


def drive_aim(page, angle, power):
    cur = read_aim(page)
    if cur is None:
        raise AssertionError("aim widget is not mounted")
    if not (cur["min"] <= angle <= cur["max"]):
        raise AssertionError(f"target angle {angle} outside clamp {cur['min']}..{cur['max']}")
    point(page, "clamp-track", cur["angle"], angle, 180)
    charge_to(page, power)
    return read_aim(page)


def fire_and_wait(page, all_pages, expected_count):
    # B115: the release fires at the bar's value.
    page.keyboard.up("Space")
    for p in all_pages:
        p.wait_for_function(
            "n => (window.__mjolnir.shell.getState().shotResults || []).length >= n",
            arg=expected_count,
            timeout=15000,
        )
    all_pages[0].wait_for_timeout(80)


def start_fall_sampler(page):
    page.evaluate(
        """() => {
          window.__fallSamples = [];
          window.__sampling = true;
          const loop = () => {
            if (!window.__sampling) return;
            try {
              const r = window.__mjolnir.getLastRendered();
              const s = window.__mjolnir.shell.getState();
              const p1 = (s.players || []).find((p) => p.slot === 1);
              const m = r && Array.isArray(r.mobiles) && p1
                ? r.mobiles.find((mm) => mm.id === p1.id) || r.mobiles[1]
                : null;
              window.__fallSamples.push({ t: performance.now(), y: m ? m.y : null });
            } catch (err) {
              window.__fallSamples.push({ t: performance.now(), y: null });
            }
            requestAnimationFrame(loop);
          };
          requestAnimationFrame(loop);
        }"""
    )


def read_fall_report(page):
    return page.evaluate(
        """() => {
          window.__sampling = false;
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
          let fall = null;
          for (const m of ms) {
            for (const e of m.events || []) {
              if (e.type === 'fall') {
                fall = (e.falls || []).find((f) => f.slot === 1) || null;
              }
            }
          }
          const r = window.__mjolnir.getLastRendered();
          const s = window.__mjolnir.shell.getState();
          const p1 = (s.players || []).find((p) => p.slot === 1);
          const m = r && Array.isArray(r.mobiles) && p1
            ? r.mobiles.find((mm) => mm.id === p1.id) || r.mobiles[1]
            : null;
          return {
            fall,
            samples: window.__fallSamples || [],
            finalY: m ? m.y : null,
            shellY: p1 ? p1.y : null,
            alive: p1 ? p1.alive : null,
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

        # Slot 1 passes off-map; slot 0 aims the blast that carves the ground.
        drive_aim(page2, PASS_SHOT["angle"], PASS_SHOT["power"])
        fire_and_wait(page2, all_pages, 1)
        active = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
        if active != 0:
            raise AssertionError(f"after the pass shot active slot was {active}, expected 0")
        drive_aim(page1, HIT_SHOT["angle"], HIT_SHOT["power"])

        # Sample the rendered mobiles while the fall is shown.
        start_fall_sampler(page1)
        start_fall_sampler(page2)
        fire_and_wait(page1, all_pages, 2)
        # The 20-frame fall animation runs on a 16 ms client interval; under
        # load headless Chromium throttles it, so give it room to settle.
        page1.wait_for_timeout(2500)
        page2.wait_for_timeout(50)
        report1 = read_fall_report(page1)
        report2 = read_fall_report(page2)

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
            "fall_events": {"page1": report1["fall"], "page2": report2["fall"]},
            "fall_samples": {"page1": report1["samples"], "page2": report2["samples"]},
            "final_y": {"page1": report1["finalY"], "page2": report2["finalY"]},
            "shell_y": {"page1": report1["shellY"], "page2": report2["shellY"]},
            "alive": {"page1": report1["alive"], "page2": report2["alive"]},
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b84_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b84 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
