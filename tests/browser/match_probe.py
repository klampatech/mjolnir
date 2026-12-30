#!/usr/bin/env python3
"""B33 — play a real match in headless Chromium against the real server.

Usage: python3 tests/browser/match_probe.py <page-url-run-1> <page-url-run-2>

Each argument is the served page URL (static server) with `?ws=` naming the
game server's WebSocket endpoint. The probe runs the whole scenario on each
URL independently and prints one JSON object on stdout:

  {"runs": [ { ...run1... }, { ...run2... } ]}

The scenario is:
  1. two headless pages load the served URL and reach the room ("connected")
  2. tank select + ready -> the server's turn:order (delay order)
  3. the active client fires through its own aim path (emitAim -> protocol)
  4. the server lands the shot, carves a crater and updates the terrain
  5. the canvas is non-blank and the renderer is Canvas 2D
  6. the whole scenario is run twice for a determinism comparison

Every HTTP request is real against scripts/serve.mjs, every WebSocket frame
is real against server/server.js. The browser mode is HEADLESS
(`p.chromium.launch()` defaults to headless in Python Playwright).
"""

import json
import sys

from playwright.sync_api import sync_playwright

# Tank choices: slot 0 takes typeId 0 (baseDelay 520), slot 1 takes typeId 5
# (baseDelay 480). They join in slot order [0, 1] but the delay order is
# [1, 0] — so a delay-ordered turn order is visibly different from join order.
SLOT0_TANK = 0
SLOT1_TANK = 5
SHOT_ANGLE = 60
SHOT_POWER = 60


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


def wait_terrain(page):
    page.wait_for_function(
        "() => { const s = window.__mjolnir.shell.getState();"
        " return !!(s.terrain && Array.isArray(s.terrain.heights)); }",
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


def url_with_flag(url, flag):
    return url + ("&" if "?" in url else "?") + flag


def run_scenario(browser, url):
    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    context = browser.new_context()
    try:
        page1 = context.new_page()
        attach_events(page1, events)
        page1.goto(url, wait_until="load")
        wait_connected(page1)
        wait_terrain(page1)

        page2 = context.new_page()
        attach_events(page2, events)
        page2.goto(url, wait_until="load")
        wait_connected(page2)
        wait_terrain(page2)

        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )

        # Tank select (join order [0, 1], delay order will be [1, 0]).
        send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
        send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
        for page in (page1, page2):
            page.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" return ps.some(p => p.slot === 0 && p.typeId === {SLOT0_TANK}) &&"
                f" ps.some(p => p.slot === 1 && p.typeId === {SLOT1_TANK}); }}",
                timeout=15000,
            )

        # Both players ready up; the match starts and the server sends turn:order.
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

        start = page1.evaluate(
            """() => {
              const ms = window.__mjolnir.messages;
              const orderMessage = ms.find((m) => m.type === 'turn:order');
              const states = ms.filter((m) => m.type === 'turn:state' &&
                m.players && m.players.length === 2 &&
                m.players.some((p) => p.delay === 480));
              const state = states[states.length - 1];
              return { orderMessage, state };
            }"""
        )

        # The active player is slot 1 (page 2); fire through the client's own
        # aim path: emitAim -> shared/protocol.createMessage -> NetClient.
        fired = page2.evaluate(
            """async ({ typeId, shot, angleInput, power }) => {
              const aim = await import('/ui/aim.js');
              const protocol = await import('/shared/protocol.js');
              const angle = aim.emitAim({ mobile: typeId, shot, angle: angleInput });
              const message = protocol.createMessage('turn:shot', {
                typeId, shot, angle, power, itemId: null,
              });
              const before = window.__mjolnir.messages.length;
              window.__mjolnir.net.sendIntent(message);
              return {
                before,
                angle,
                type: message.type,
                fields: {
                  typeId: message.typeId,
                  shot: message.shot,
                  angle: message.angle,
                  power: message.power,
                  itemId: message.itemId,
                },
              };
            }""",
            {
                "typeId": SLOT1_TANK,
                "shot": "S1",
                "angleInput": SHOT_ANGLE,
                "power": SHOT_POWER,
            },
        )

        for page in (page1, page2):
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " const ms = window.__mjolnir.messages;"
                " return s.turn === 1 && s.craters.length >= 1 &&"
                " s.shotResults.length >= 1 &&"
                " ms.some(m => m.type === 'turn:state' && m.turn === 1); }",
                timeout=15000,
            )
            # B91: the shot is animated from the server's flight path (and the
            # muzzle flash plays once). Wait for both to finish before hashing
            # the canvas so the captured frame is the settled post-shot frame.
            page.wait_for_function(
                "() => { const r = window.__mjolnir.getLastRendered();"
                " return !!r && r.shotFx === null &&"
                " Array.isArray(r.projectiles) && r.projectiles.length === 0; }",
                timeout=15000,
            )
        page2.wait_for_timeout(80)

        after = page2.evaluate(
            """(before) => {
              const mj = window.__mjolnir;
              const s = mj.shell.getState();
              const ms = mj.messages;
              const rendered = mj.getLastRendered();
              const canvas = document.getElementById('game-canvas');
              const ctx = canvas.getContext('2d');
              const w = canvas.width;
              const h = canvas.height;
              const img = ctx.getImageData(0, 0, w, h);
              const data = img.data;
              let nonBackground = 0;
              let hash = 2166136261 >>> 0;
              for (let i = 0; i < data.length; i += 4) {
                const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
                if (a !== 0 && !(r === 18 && g === 12 && b === 22)) nonBackground++;
                hash ^= r; hash = Math.imul(hash, 16777619) >>> 0;
                hash ^= g; hash = Math.imul(hash, 16777619) >>> 0;
                hash ^= b; hash = Math.imul(hash, 16777619) >>> 0;
                hash ^= a; hash = Math.imul(hash, 16777619) >>> 0;
              }
              const shotMessages = ms.slice(before);
              return {
                connection: s.connection,
                datasetConnection: canvas.dataset.connection,
                renderer: mj.renderer.id,
                datasetRenderer: canvas.dataset.renderer,
                rendererFallback: s.rendererFallback,
                renderError: mj.getLastRenderError(),
                turn: s.turn,
                turnOrder: s.turnOrder,
                activeSlot: s.activeSlot,
                craters: s.craters,
                shotResults: s.shotResults,
                turnOrderMessages: ms.filter((m) => m.type === 'turn:order'),
                turnStateMessages: ms.filter((m) => m.type === 'turn:state'),
                battleDamageMessages: ms.filter((m) => m.type === 'battle:damage'),
                shotMessageTypes: shotMessages.map((m) => m.type),
                shotMessages,
                renderedTerrainHeights: rendered && rendered.terrain
                  ? rendered.terrain.heights
                  : null,
                canvas: {
                  width: w,
                  height: h,
                  non_background: nonBackground,
                  pixel_hash: hash,
                },
              };
            }""",
            fired["before"],
        )

        unhandled = []
        for page in (page1, page2):
            unhandled.extend(page.evaluate("window.__unhandledRejections || []"))

        # Criterion 5's flag half: ?renderer=three must not change the default.
        # Opened after the scenario is captured so the third join cannot alter it.
        page3 = context.new_page()
        page3.goto(url_with_flag(url, "renderer=three"), wait_until="load")
        page3.wait_for_function(
            "() => window.__mjolnir && window.__mjolnir.renderer &&"
            " window.__mjolnir.getLastRendered()",
            timeout=15000,
        )
        three_flag = page3.evaluate(
            """() => {
              const mj = window.__mjolnir;
              const canvas = document.getElementById('game-canvas');
              return {
                renderer: mj.renderer.id,
                datasetRenderer: canvas.dataset.renderer,
                rendererFallback: mj.shell.getState().rendererFallback,
                renderError: mj.getLastRenderError(),
              };
            }"""
        )

        report = {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "connection": after["connection"],
            "datasetConnection": after["datasetConnection"],
            "default_renderer": after["renderer"],
            "default_dataset_renderer": after["datasetRenderer"],
            "default_renderer_fallback": after["rendererFallback"],
            "render_error": after["renderError"],
            "three_flag": three_flag,
            "canvas": after["canvas"],
            "start": start,
            "fired": fired,
            "after": {
                "turn": after["turn"],
                "turnOrder": after["turnOrder"],
                "activeSlot": after["activeSlot"],
                "craters": after["craters"],
                "shotResults": after["shotResults"],
                "shotMessageTypes": after["shotMessageTypes"],
                "shotMessages": after["shotMessages"],
                "turnOrderMessages": after["turnOrderMessages"],
                "turnStateMessages": after["turnStateMessages"],
                "battleDamageMessages": after["battleDamageMessages"],
            },
            "rendered_terrain_heights": after["renderedTerrainHeights"],
        }
        return report
    finally:
        context.close()


def main():
    if len(sys.argv) != 3:
        print("usage: match_probe.py <url1> <url2>", file=sys.stderr)
        return 2
    urls = sys.argv[1:3]
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        try:
            for url in urls:
                results.append(run_scenario(browser, url))
        finally:
            browser.close()
    print(json.dumps({"runs": results}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
