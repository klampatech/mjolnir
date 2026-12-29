#!/usr/bin/env python3
"""B72 — the client SHOWS the active weather and the forecast.

Usage: python3 tests/browser/b72_probe.py <page-url>

Opens two clients, starts a match on the live host and proves on the mounted
DOM (headless Chromium):

  1. both clients' HUDs show the four forecast-strip entries, each carrying
     the server's effect id and our name, with entry 0 marked active;
  2. the weather mask the client received is the server's real mask (the
     active effect's protocol bit), not a constant zero;
  3. after a full weather round (2 turns) the mask changes and the new
     active entry is the effect the previous forecast named second — it was
     named before it arrived.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # Bastion
SLOT1_TANK = 5  # Sweep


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


def read_weather(page):
    return page.evaluate(
        """() => {
          const s = window.__mjolnir.shell.getState();
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const st = ms.length ? ms[ms.length - 1] : null;
          const strip = document.querySelector('[data-element="forecastStrip"]');
          const nodes = [...document.querySelectorAll('[data-forecast-entry]')]
            .sort((a, b) => Number(a.getAttribute('data-forecast-entry')) -
              Number(b.getAttribute('data-forecast-entry')));
          return {
            entries: nodes.map((n) => ({
              index: Number(n.getAttribute('data-forecast-entry')),
              id: n.getAttribute('data-effect-id'),
              active: n.getAttribute('data-active'),
              text: (n.textContent || '').trim(),
            })),
            stripLength: strip ? strip.getAttribute('data-length') : null,
            stripEmpty: strip ? strip.getAttribute('data-empty') : null,
            mask: st ? st.weatherMask : null,
            forecast: st && st.players && st.players[0] ? (st.players[0].forecast ?? null) : null,
            shellMask: s.weatherMask,
            shellForecast: (() => {
              const active = s.players.find((p) => p.slot === s.activeSlot);
              return active ? (active.forecast ?? null) : null;
            })(),
            activeSlot: s.activeSlot,
            turn: s.turn,
          };
        }"""
    )


def active_player(page):
    return page.evaluate(
        """() => {
          const s = window.__mjolnir.shell.getState();
          const p = s.players.find((x) => x.slot === s.activeSlot);
          return p ? { slot: p.slot, typeId: p.typeId } : null;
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
                " document.querySelectorAll('[data-forecast-entry]').length === 4;",
                timeout=15000,
            )
        page1.wait_for_timeout(120)

        before = {
            "page1": read_weather(page1),
            "page2": read_weather(page2),
            "state": {
                "mask": read_weather(page1)["mask"],
                "forecast": read_weather(page1)["forecast"],
                "turn": read_weather(page1)["turn"],
            },
        }
        start_turn = before["state"]["turn"]

        # Fire two harmless pass shots (one full weather round = 2 turns).
        for step in range(2):
            active = active_player(page1)
            if active is None:
                raise AssertionError("no active player")
            page = pages[active["slot"]]
            angle, power = (45, 60) if active["slot"] == 1 else (10, 50)
            send_intent(
                page,
                "turn:shot",
                {
                    "typeId": active["typeId"],
                    "shot": "S1",
                    "angle": angle,
                    "power": power,
                    "itemId": None,
                },
            )
            target_turn = start_turn + step + 1
            for p in (page1, page2):
                p.wait_for_function(
                    f"() => window.__mjolnir.shell.getState().turn >= {target_turn}",
                    timeout=15000,
                )
        for page in (page1, page2):
            page.wait_for_function(
                "() => document.querySelectorAll('[data-forecast-entry]').length === 4;",
                timeout=15000,
            )
        page1.wait_for_timeout(150)

        after = {
            "page1": read_weather(page1),
            "page2": read_weather(page2),
            "state": {
                "mask": read_weather(page1)["mask"],
                "forecast": read_weather(page1)["forecast"],
                "turn": read_weather(page1)["turn"],
            },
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
            "before": before,
            "after": after,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b72_probe.py <url>", file=sys.stderr)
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
