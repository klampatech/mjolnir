#!/usr/bin/env python3
"""B44 — the delay does not underflow, proved in headless Chromium.

Usage: python3 tests/browser/b44_probe.py <page-url>

Opens the served page (with `?ws=` naming the game server), joins two
clients, starts a match, and plays three real shots through the mounted
aim widget's Fire control — one from each player in turn order. After every
turn it captures the server's `turn:state` and the HUD's delay readout and
roster delays, so the node test can assert the HUD renders the server's
value verbatim and that no delay is 4294967295 (the wrapped negative cell).

Prints one JSON object on stdout. If Playwright or Chromium cannot launch,
this exits non-zero — it never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0
SLOT1_TANK = 5
SHOTS = 3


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


def snapshot_hud(page):
    return page.evaluate(
        """() => {
          const q = (s) => document.querySelector(s);
          const qa = (s) => [...document.querySelectorAll(s)];
          return {
            screen: q('[data-screen]')?.getAttribute('data-screen') || null,
            delay: q('[data-element="delayReadout"]')?.textContent ?? null,
            delayAttr: q('[data-element="delayReadout"]')?.getAttribute('data-delay') ?? null,
            turnAttr: q('[data-role="turn"]')?.getAttribute('data-turn') ?? null,
            roster: qa('[data-role="roster-player"]').map((e) => ({
              slot: e.getAttribute('data-player-slot'),
              delay: e.getAttribute('data-delay'),
              active: e.getAttribute('data-active'),
              text: e.textContent,
            })),
          };
        }"""
    )


def latest_state(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const state = ms[ms.length - 1] || null;
          const s = window.__mjolnir.shell.getState();
          return {
            state,
            shell: {
              turn: s.turn,
              activeSlot: s.activeSlot,
              craters: s.craters.length,
              shotResults: s.shotResults.length,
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
    context = browser.new_context(viewport={"width": 1280, "height": 720})
    try:
        page1 = context.new_page()
        attach_events(page1, events)
        page1.goto(url, wait_until="load")
        wait_connected(page1)
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') !== null",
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
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') !== null",
            timeout=15000,
        )
        page2.locator('[data-menu-item="play"]').click()
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )

        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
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

        pages_by_slot = {0: page1, 1: page2}
        steps = []
        for shot_number in range(1, SHOTS + 1):
            before = latest_state(page1)
            active_slot = before["state"]["activeSlot"]
            firing_page = pages_by_slot.get(active_slot)
            if firing_page is None:
                raise AssertionError(f"active slot {active_slot} has no page")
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
            # The HUD re-mounts asynchronously when the shell's state
            # changes, so the DOM lags the state by a mount cycle. Wait for
            # each page's HUD to carry the server's turn before reading it -
            # a fixed pause is a race with the mount, and it was page2's
            # turn that still read 0.
            for page in (page1, page2):
                page.wait_for_function(
                    """() => {
                      const s = window.__mjolnir.shell.getState();
                      const t = document.querySelector('[data-role="turn"]');
                      if (!t) return false;
                      return t.getAttribute('data-turn') === String(s.turn);
                    }""",
                    timeout=15000,
                )
            after = latest_state(page1)
            steps.append(
                {
                    "shot": shot_number,
                    "fired_from_slot": active_slot,
                    "state_before": before["state"],
                    "state_after": after["state"],
                    "shell_after": after["shell"],
                    "hud_after_page1": snapshot_hud(page1),
                    "hud_after_page2": snapshot_hud(page2),
                }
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
            "steps": steps,
        }
    finally:
        context.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b44_probe.py <url>", file=sys.stderr)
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
