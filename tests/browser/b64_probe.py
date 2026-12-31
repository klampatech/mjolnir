#!/usr/bin/env python3
"""B64 — a live player has an item, the HUD renders it, and using it works.

Usage: python3 tests/browser/b64_probe.py <page-url>

Opens two clients, starts a Bastion (slot 0) vs Sweep (slot 1) match and
proves the item path with the mounted controls:

  1. the active player (slot 1) is issued an item in the server's turn:state
     and BOTH clients' HUDs render it (item bar non-empty, one filled item
     slot, an item button);
  2. clicking the mounted item button selects it for Fire (the aim widget
     carries the selected item id);
  3. driving the aim tracks and clicking Fire sends the item on the shot;
     the server applies its effect (consumes the item, deducts its delay
     term with the shot cost, boosts the shot power), and both clients
     re-render the server's post-shot state.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # Bastion
SLOT1_TANK = 5  # Sweep
ITEM_ID = "empower"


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
            itemId: w.getAttribute('data-item-id') || "",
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
    """B115: the power charges while the shot key is held. The clock is
    controlled (fake Date.now, installed once): hold the fire key, advance
    `power` * 20 ms (CHARGE_RATE 50 %/s — a full charge in two seconds),
    let the bar settle at `power`. The hold stays engaged — the scenario's
    keyboard.up releases to fire at exactly the bar's value."""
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
    cur = read_aim(page)
    if cur is None:
        raise AssertionError("aim widget is not mounted")
    if not (cur["min"] <= angle <= cur["max"]):
        raise AssertionError(f"target angle {angle} outside clamp {cur['min']}..{cur['max']}")
    point(page, "clamp-track", cur["angle"], angle, 180)
    charge_to(page, power)
    return read_aim(page)


def hud_items(page):
    return page.evaluate(
        """() => {
          const q = (s) => document.querySelector(s);
          const qa = (s) => [...document.querySelectorAll(s)];
          const s = window.__mjolnir.shell.getState();
          const active = s.players.find((p) => p.slot === s.activeSlot);
          const bar = q('[data-element="itemBar"]');
          const filled = qa('[data-role="item-slot"][data-filled="true"]');
          const buttons = qa('[data-role="item-button"]');
          const aim = q('[data-family="aimWidget"]');
          return {
            activeSlot: s.activeSlot,
            activeItems: active && Array.isArray(active.items) ? active.items : null,
            activeItem: active ? (active.item ?? null) : null,
            itemBarEmpty: bar ? bar.getAttribute('data-empty') : null,
            itemBarId: bar ? bar.getAttribute('data-item-id') : null,
            filledCount: filled.length,
            filledText: filled.map((e) => e.textContent.trim()),
            filledIds: filled.map((e) => e.getAttribute('data-item-id')),
            buttonIds: buttons.map((e) => e.getAttribute('data-item-id')),
            buttonLabels: buttons.map((e) => e.textContent.trim()),
            selectedButtons: buttons
              .filter((e) => e.getAttribute('data-selected') === 'true')
              .map((e) => e.getAttribute('data-item-id')),
            aimItemId: aim ? (aim.getAttribute('data-item-id') || "") : null,
          };
        }"""
    )


def last_state(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const st = ms.length ? ms[ms.length - 1] : null;
          if (!st) return null;
          return {
            turn: st.turn,
            activeSlot: st.activeSlot,
            wind: st.wind ?? null,
            players: st.players.map((p) => ({
              slot: p.slot,
              typeId: p.typeId,
              delay: p.delay,
              item: p.item ?? null,
              items: Array.isArray(p.items) ? p.items : null,
            })),
          };
        }"""
    )


def last_battle_events(page):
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
        page1.wait_for_timeout(120)

        before = {
            "page1": hud_items(page1),
            "page2": hud_items(page2),
            "state": last_state(page1),
        }
        active_slot = page1.evaluate(
            "() => window.__mjolnir.shell.getState().activeSlot"
        )
        if active_slot != 1:
            raise AssertionError(f"active slot was {active_slot}, expected 1 (Sweep)")
        firing = pages[active_slot]

        # Select the item through its mounted button.
        firing.locator(
            f'[data-role="item-button"][data-item-id="{ITEM_ID}"]'
        ).first.click(timeout=8000)
        firing.wait_for_function(
            f"() => {{ const w = document.querySelector('[data-family=\"aimWidget\"]');"
            f" const b = document.querySelector('[data-role=\"item-button\"][data-item-id=\"{ITEM_ID}\"]');"
            f" return !!w && w.getAttribute('data-item-id') === '{ITEM_ID}' &&"
            f" !!b && b.getAttribute('data-selected') === 'true'; }}",
            timeout=8000,
        )
        selected = {
            "aim": read_aim(firing),
            "hud": hud_items(firing),
        }

        # Aim with the real pointer and fire.
        after_aim = drive_aim(firing, 45, 60)
        if after_aim["angle"] != 45 or after_aim["power"] < 60:
            raise AssertionError(f"the charge aimed {after_aim}, wanted 45/>= 60")
        if after_aim["itemId"] != ITEM_ID:
            raise AssertionError(
                f"the selected item was lost before Fire: aim itemId {after_aim['itemId']!r}"
            )
        # B115: the release fires at the bar's value.
        firing.keyboard.up("Space")
        for page in (page1, page2):
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " return s.turn >= 1 && s.shotResults.length >= 1; }",
                timeout=15000,
            )
        page1.wait_for_timeout(150)

        events_payload = last_battle_events(page1)
        shot_ev = next((e for e in events_payload if e.get("type") == "shot"), None)
        after = {
            "page1": hud_items(page1),
            "page2": hud_items(page2),
            "state": last_state(page1),
            "shot": shot_ev,
        }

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
            "active_slot": active_slot,
            "before": before,
            "selected": selected,
            "after_aim": after_aim,
            "after": after,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b64_probe.py <url>", file=sys.stderr)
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
