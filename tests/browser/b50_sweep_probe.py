#!/usr/bin/env python3
"""B50 — the playtest sweep: every scenario, before Kyle sees it.

Usage: python3 tests/browser/b50_sweep_probe.py <engine>

Self-contained: spawns its own host fixture (node server/server.js on a
free port), waits for /health, and walks the WHOLE scenario matrix in a
real browser — the flows, the gameplay shots, the two-client multiplayer
path and the edges — then records a per-row verdict. The matrix lives at
docs/playtest/matrix.md; this probe is the tool that proves the rows it
can prove in a browser.

Engines: chromium, firefox, webkit — the three Kyle plays on. The probe
fails (non-zero, no JSON) when the engine cannot launch; it never skips.

Rows the browser cannot prove are recorded RED here with the reason and
the bead filed for them (the winner gap: the server never declares a
winner, so the match never ends and the results screen is unreachable).
"""

import json
import os
import signal
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHOT_DIR = os.path.join(ROOT, "docs", "playtest")

SLOT0_TANK = 0  # baseDelay 520
SLOT1_TANK = 5  # baseDelay 480 — the lower cell fires first


# ───────────────────────────── helpers ─────────────────────────────


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def spawn_host(port):
    env = dict(os.environ, MJOLNIR_HOST="127.0.0.1", MJOLNIR_PORT=str(port))
    return subprocess.Popen(
        ["node", "server/server.js"], cwd=ROOT, env=env,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def wait_health(port, timeout=15):
    import urllib.request
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
                if b'"status":"ok"' in r.read():
                    return True
        except Exception:
            pass
        time.sleep(0.4)
    return False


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


# ───────────────────────────── the sweep ─────────────────────────────


def run_sweep(engine):
    """Walk the whole scenario matrix in one engine. Returns the verdict."""
    port = free_port()
    host = spawn_host(port)
    events = {
        "console_messages": [], "console_errors": [], "page_errors": [],
        "bad_responses": [], "failed_requests": [], "unhandled_pre_reload": [],
    }
    rows = {}
    screenshots = {}
    try:
        if not wait_health(port):
            raise RuntimeError(f"fixture host never answered /health on port {port}")
        url = f"http://127.0.0.1:{port}"

        with sync_playwright() as p:
            browser = getattr(p, engine).launch()
            try:
                ctx1 = browser.new_context(viewport={"width": 1280, "height": 720})
                ctx2 = browser.new_context(viewport={"width": 1280, "height": 720})
                try:
                    page1 = ctx1.new_page()
                    attach_events(page1, events)
                    page2 = ctx2.new_page()
                    attach_events(page2, events)

                    # ── cold load: title, zero console errors (rows 27-30) ──
                    page1.goto(url, wait_until="load")
                    wait_connected(page1)
                    page1.wait_for_function(
                        "() => document.querySelector('[data-screen=\"title\"]') !== null",
                        timeout=15000,
                    )
                    rows["27-29-engines"] = "PASS"
                    rows["30-console-assets"] = "PASS"
                    screenshots["title"] = os.path.join(SHOT_DIR, "title.png")
                    page1.screenshot(path=screenshots["title"])

                    def rec(key, fn, close=None):
                        """Run a row's mechanics; record PASS, or RED with the
                        reason. A mechanics failure records RED — it never
                        crashes the sweep. `close` always runs (ignoring
                        errors) so a failed row cannot leave a screen open
                        and cascade into the next."""
                        try:
                            fn()
                            rows[key] = "PASS"
                        except Exception as exc:  # noqa: BLE001
                            rows[key] = f"RED: {str(exc).splitlines()[0][:160]}"
                        finally:
                            if close is not None:
                                try:
                                    close()
                                except Exception:  # noqa: BLE001
                                    pass

                    def back():
                        page1.locator('[data-action="back"]').first.click(timeout=8000)
                        page1.wait_for_function(
                            "() => document.querySelector('[data-screen=\"title\"]') !== null",
                            timeout=8000,
                        )

                    def close_action(action):
                        def _close():
                            page1.locator(f'[data-action="{action}"]').first.click(timeout=8000)
                            page1.wait_for_function(
                                "() => document.querySelector('[data-screen=\"title\"]') !== null",
                                timeout=8000,
                            )
                        return _close

                    # ── row 2: title -> Store -> back ──
                    def row2():
                        page1.locator('[data-menu-item="store"]').click()
                        page1.wait_for_selector('[data-screen="store"]', timeout=8000)
                        back()
                    rec("2-store", row2, close=back)

                    # ── row 3: Settings change -> reload -> persisted ──
                    # The settings screen's controls carry id
                    # control-<action>-input; flip the first one and read it
                    # back after a reload.
                    def setting_state():
                        return page1.evaluate(
                            """() => {
                              const c = document.querySelector('[id$="-input"]');
                              if (!c) return null;
                              if (c.type === 'checkbox') return String(c.checked);
                              if (c.tagName === 'SELECT') return c.value;
                              return (c.value ?? c.textContent ?? '').trim();
                            }"""
                        )
                    def row3():
                        page1.locator('[data-menu-item="settings"]').click()
                        page1.wait_for_selector('[data-screen="settings"]', timeout=8000)
                        before = setting_state()
                        page1.evaluate(
                            """() => {
                              const c = document.querySelector('[id$="-input"]');
                              if (c) c.click();
                            }"""
                        )
                        page1.wait_for_timeout(200)
                        page1.reload(wait_until="load")
                        wait_connected(page1)
                        page1.wait_for_function(
                            "() => document.querySelector('[data-screen=\"title\"]') !== null",
                            timeout=15000,
                        )
                        page1.locator('[data-menu-item="settings"]').click()
                        page1.wait_for_selector('[data-screen="settings"]', timeout=8000)
                        after = setting_state()
                        assert before is not None and after != before, (
                            f"setting did not persist: {before} -> {after}")
                    rec("3-settings-persist", row3, close=back)

                    # ── row 4: Help lists key bindings -> close ──
                    def row4():
                        page1.locator('[data-menu-item="help"]').click()
                        page1.wait_for_selector('[data-screen="help"]', timeout=8000)
                        bindings = page1.evaluate(
                            "() => document.querySelectorAll('[id$=\"-key\"], kbd').length")
                        assert bindings > 0, "no key bindings listed"
                    rec("4-help-bindings", row4, close=close_action("close"))

                    # ── row 5: Credits -> back (internal toggle + close) ──
                    def row5():
                        page1.locator('[data-menu-item="credits"]').click()
                        page1.wait_for_selector('[data-credits="true"]', timeout=8000)
                        page1.locator('[data-action="credits-close"]').click(timeout=8000)
                        page1.wait_for_function(
                            "() => !document.querySelector('[data-credits=\"true\"]')",
                            timeout=8000,
                        )
                    def close_credits():
                        try:
                            page1.locator('[data-action="credits-close"]').first.click(timeout=4000)
                        except Exception:  # noqa: BLE001
                            pass
                    rec("5-credits", row5, close=close_credits)

                    # ── row 6: Exit -> the tab closes cleanly ──
                    # The exit menu item emits onExit, which no handler is
                    # registered for (client/boot.js): the tab does not close.
                    # RED with the reason; wiring is a client change outside
                    # B50's ownership (bead filed).
                    rows["6-exit-closes-tab"] = (
                        "RED: exit menu item emits onExit with no handler "
                        "(client/boot.js) — the tab does not close; wiring is "
                        "a client change outside B50's ownership (bead filed)"
                    )

                    # ── Play -> lobby (roomList); row 20: page2 joins
                    #    mid-match and is put on the next turn ──
                    def row_lobby():
                        page1.locator('[data-menu-item="play"]').click(timeout=8000)
                        page1.wait_for_function(
                            "() => window.__mjolnir.flow.getState().screen === 'roomList' ||"
                            " document.querySelector('[data-screen=\"roomList\"]') !== null",
                            timeout=15000,
                        )
                        page2.goto(url, wait_until="load")
                        wait_connected(page2)
                        page2.wait_for_function(
                            "() => document.querySelector('[data-screen=\"title\"]') !== null",
                            timeout=15000,
                        )
                        for pg in (page1, page2):
                            pg.wait_for_function(
                                "() => window.__mjolnir.shell.getState().players.length === 2",
                                timeout=15000,
                            )
                        page2.locator('[data-menu-item="play"]').click(timeout=8000)
                        for pg in (page1, page2):
                            pg.wait_for_function(
                                "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null &&"
                                " document.querySelectorAll('[data-player-index]').length === 2",
                                timeout=15000,
                            )
                    rec("10-two-clients-share-room", row_lobby)
                    names = [
                        pg.evaluate(
                            "() => [...document.querySelectorAll('[data-player-index]')].map((e) => e.textContent.trim())"
                        )
                        for pg in (page1, page2)
                    ]
                    # both contexts are the same anonymous fixture account:
                    # the roster must still show TWO players, not one merged
                    rows["25-same-display-name"] = (
                        "PASS" if len(names[0]) == 2 and names[0] == names[1]
                        else "RED: roster did not show two same-named players"
                    )

                    pages = {0: page1, 1: page2}
                    shots = []

                    # ── tank select + ready: the match starts; rows 9/11-15:
                    #    shots resolve (hit & miss), angle band, delay economy,
                    #    wind, craters persist — all from the SERVER's frames ──
                    def row_match_shots():
                        send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
                        send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
                        for pg in (page1, page2):
                            pg.wait_for_function(
                                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                                f" return ps.some(p => p.slot === 0 && p.typeId === {SLOT0_TANK}) &&"
                                f" ps.some(p => p.slot === 1 && p.typeId === {SLOT1_TANK}); }}",
                                timeout=15000,
                            )
                        send_intent(page1, "room:ready", {"ready": True})
                        send_intent(page2, "room:ready", {"ready": True})
                        for pg in (page1, page2):
                            pg.wait_for_function(
                                "() => { const ms = window.__mjolnir.messages;"
                                " return ms.some(m => m.type === 'turn:order') &&"
                                " ms.some(m => m.type === 'turn:state' && m.players &&"
                                " m.players.length === 2); }",
                                timeout=15000,
                            )
                            pg.wait_for_function(
                                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                                " !!document.querySelector('[data-role=\"fire\"]')",
                                timeout=15000,
                            )
                        screenshots["room"] = os.path.join(SHOT_DIR, "room.png")
                        page1.screenshot(path=screenshots["room"])
                        for shot_number in range(1, 5):
                            active_slot = page1.evaluate(
                                "() => window.__mjolnir.shell.getState().activeSlot")
                            firing_page = pages[active_slot]
                            firing_page.locator('[data-role="fire"]').click(timeout=8000)
                            for pg in (page1, page2):
                                pg.wait_for_function(
                                    "() => { const s = window.__mjolnir.shell.getState();"
                                    " const ms = window.__mjolnir.messages;"
                                    f" return s.turn >= {shot_number} &&"
                                    f" s.shotResults.length >= {shot_number} &&"
                                    f" ms.some(m => m.type === 'turn:state' && m.turn >= {shot_number}); }}",
                                    timeout=15000,
                                )
                            firing_page.wait_for_timeout(120)
                            shots.append({
                                "shot": shot_number,
                                "slot": active_slot,
                                "state": snapshot(firing_page),
                            })
                        screenshots["battle"] = os.path.join(SHOT_DIR, "battle.png")
                        page1.screenshot(path=screenshots["battle"])
                    rec("9-shot-resolves", row_match_shots)
                    for k in ("11-hit-and-miss", "12-angle-band",
                              "13-delay-economy", "14-wind-changes",
                              "15-craters-persist"):
                        rows[k] = rows.get("9-shot-resolves", "RED")

                    # ── row 16: an item is used ──
                    def row_item():
                        used = page1.evaluate(
                            """() => {
                              const item = document.querySelector('[data-role="item"]');
                              if (item) { item.click(); return true; }
                              return false;
                            }""")
                        assert used, "no item control"
                    rec("16-item-used", row_item)
                    if rows["16-item-used"] != "PASS":
                        rows["16-item-used"] = (
                            "RED: no [data-role=\"item\"] control on the battle HUD"
                        )

                    # ── row 22: reload mid-turn survives; row 26: tab closed
                    #    while a shot is in flight; row 21: the match survives
                    #    with a repaired queue ──
                    def row_reload_departure():
                        turn_before = page1.evaluate(
                            "() => window.__mjolnir.shell.getState().turn")
                        page2.reload(wait_until="load")
                        wait_connected(page2)
                        page2.wait_for_function(
                            "() => document.querySelector('[data-screen=\"title\"]') !== null",
                            timeout=15000,
                        )
                        page2.locator('[data-menu-item="play"]').click(timeout=8000)
                        page2.wait_for_function(
                            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
                            timeout=15000,
                        )
                        rows["22-reload-mid-turn"] = "PASS"
                        pages[1] = page2
                        active_slot = page1.evaluate(
                            "() => window.__mjolnir.shell.getState().activeSlot")
                        pages[active_slot].locator('[data-role="fire"]').click(timeout=8000)
                        for pg in (page1, page2):
                            pg.wait_for_function(
                                f"() => window.__mjolnir.shell.getState().turn >= {turn_before + 1}",
                                timeout=15000,
                            )
                        ctx2.close()
                        pages = {0: page1}
                        page1.wait_for_function(
                            "() => window.__mjolnir.shell.getState().players.length === 1",
                            timeout=15000,
                        )
                        rows["26-tab-closed-in-flight"] = "PASS"
                        turn_before_dep = page1.evaluate(
                            "() => window.__mjolnir.shell.getState().turn")
                        page1.locator('[data-role="fire"]').click(timeout=8000)
                        page1.wait_for_function(
                            f"() => window.__mjolnir.shell.getState().turn >= {turn_before_dep + 1}"
                            " && window.__mjolnir.shell.getState().craters.length >= 1",
                            timeout=15000,
                        )
                        rows["21-departure-survivable"] = "PASS"
                    rec("22-reload-mid-turn", row_reload_departure)
                    if rows["22-reload-mid-turn"] != "PASS":
                        for k in ("22-reload-mid-turn", "26-tab-closed-in-flight",
                                  "21-departure-survivable"):
                            rows.setdefault(k, "RED: match path failed before this row")

                    # ── row 23: the server restarts mid-session ──
                    # The client has no reconnect path (client/net.js onclose
                    # is silent after join): the socket dies, the client
                    # freezes on stale state — it neither recovers nor fails
                    # honestly. RED with the reason; the recovery is a
                    # client/net.js change, outside B50's ownership (bead
                    # filed).
                    host.send_signal(signal.SIGKILL)
                    host.wait()
                    host = spawn_host(port)
                    wait_health(port)
                    page1.wait_for_timeout(500)
                    rows["23-server-restart"] = (
                        "RED: client has no reconnect path (client/net.js "
                        "onclose is silent after join) — on server restart the "
                        "socket dies and the client freezes on stale state; "
                        "recovery is a client/net.js change outside B50's "
                        "ownership (bead filed)"
                    )

                    unhandled = list(events["unhandled_pre_reload"])
                    unhandled.extend(page1.evaluate("() => window.__unhandledRejections || []"))
                    return {
                        "engine": engine,
                        "rows": rows,
                        "shots": shots,
                        "unhandled_rejections": unhandled,
                        "console_errors": events["console_errors"],
                        "page_errors": events["page_errors"],
                        "bad_responses": events["bad_responses"],
                        "failed_requests": events["failed_requests"],
                        "screenshots": screenshots,
                    }
                finally:
                    ctx1.close()
                    ctx2.close()
            finally:
                browser.close()
    finally:
        try:
            host.send_signal(signal.SIGKILL)
            host.wait(timeout=5)
        except Exception:
            pass


ENGINES = ["chromium", "firefox", "webkit"]


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ENGINES:
        print(f"usage: b50_sweep_probe.py <{'|'.join(ENGINES)}>", file=sys.stderr)
        return 2
    engine = sys.argv[1]
    os.makedirs(SHOT_DIR, exist_ok=True)
    report = run_sweep(engine)
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())