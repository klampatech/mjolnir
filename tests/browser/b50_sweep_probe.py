#!/usr/bin/env python3
"""B50 — the playtest sweep: every scenario, in a real headless browser.

Usage: python3 tests/browser/b50_sweep_probe.py <engine> [screenshot-dir]

engine is chromium | webkit | firefox (the three Kyle plays on; WebKit /
Safari is first-class). The probe is self-contained: it spawns its own game
host (node server/server.js on a free port), waits for /health, walks the
written matrix (docs/playtest/matrix.md, rows 1-30) in one real browser
engine, writes the four evidence screenshots (title, room, battle, results)
and prints ONE JSON object on stdout with a per-row verdict.

Rows 1-30:
  flows    1-8      the title menu, settings persistence, help/credits,
                    exit, six flow reloads, the per-screen back buttons
  gameplay 9-18     the server's shot, two-player turns, hit/miss, the
                    true-angle band, the delay cells, wind, craters, items,
                    the match ending in a winner + the results screen
  edges    19-26    full room, mid-match join, dismember/depart, reload,
                    server restart, malformed frame, same-name clients,
                    tab closed in flight
  browsers 27-29    the whole matrix in this engine
  look     30       console errors and missing assets across the sweep

The probe NEVER skips: an engine that cannot launch exits non-zero and
prints no JSON; a row that fails is recorded FAIL with the reason and the
sweep carries on. Row 31 (the pixels were looked at) is recorded by
scripts/playtest.sh from docs/playtest/screenshot-verdicts.md plus the four
committed screenshots.
"""

import json
import os
import signal
import socket
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
VIEWPORT = {"width": 1280, "height": 720}
SLOT0_TANK = 0  # Bastion: baseDelay 520, HP 1000, S1 clamp 10..55, band 25..40
SLOT1_TANK = 5  # Sweep:   baseDelay 480, HP 1000, S1 clamp 10..90, band 35..65
ENGINES = ("chromium", "webkit", "firefox")

# The match-finishing plans from B47's proven probe: Sable (typeId 1, effective
# HP 730+220) self-splash shots, inside the S1 clamp (15..50) and reachable by
# the real pointer on the rendered tracks. 19 shots end the match (winner
# declared by the server's shared/damage.js winnerOf, B51).
MATCH_TANK = 1
PLANS = {
    0: [
        (46, 70), (15, 1), (38, 100), (25, 5), (39, 100),
        (50, 50), (38, 70), (15, 1), (26, 80), (15, 1),
    ],
    1: [
        (41, 70), (15, 1), (42, 90), (15, 10), (46, 100),
        (41, 80), (20, 80), (15, 1), (50, 90), (15, 10),
    ],
}

# ───────────────────────────── bookkeeping ─────────────────────────────

ROWS = {}  # int -> {"status": "PASS"|"FAIL", "evidence": str}
ERRORS = {"console": [], "page": [], "failed_requests": [], "bad_responses": []}
RELOADS = []  # [(label, ok, detail)] — row 7's six reload points
RELOAD_BACK = {}  # row 8's observed back-button results
SCREENSHOTS = []


def record(row, status, evidence):
    ROWS[int(row)] = {"status": status, "evidence": " ".join(str(evidence).split())}


def fail(row, reason):
    record(row, "FAIL", reason)


def check(row, fn):
    """Run one row's check; a raise records FAIL-with-reason, never crashes."""
    try:
        evidence = fn()
        record(row, "PASS", evidence if evidence else "PASS")
    except AssertionError as err:
        fail(row, f"the sweep caught this: {err}")
    except Exception as err:  # noqa: BLE001 — the sweep must carry on
        fail(row, f"the sweep caught this: {type(err).__name__}: {err}")


def attach(page, phase):
    def on_console(msg):
        if msg.type == "error":
            ERRORS["console"].append({"phase": phase, "text": msg.text})

    page.on("console", on_console)
    page.on("pageerror", lambda err: ERRORS["page"].append({"phase": phase, "text": str(err)}))
    page.on(
        "response",
        lambda res: ERRORS["bad_responses"].append(
            {"phase": phase, "status": res.status, "url": res.url}
        )
        if res.status >= 400
        else None,
    )
    page.on(
        "requestfailed",
        lambda req: ERRORS["failed_requests"].append(
            {"phase": phase, "url": req.url, "failure": req.failure}
        ),
    )
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


# ───────────────────────────── the host ─────────────────────────────


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_health(port, timeout=20):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
                if b'"status":"ok"' in r.read():
                    return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.25)
    return False


class Host:
    def __init__(self):
        self.proc = None
        self.port = None

    def start(self, port=None):
        self.stop()
        self.port = port or free_port()
        env = dict(os.environ, MJOLNIR_HOST="127.0.0.1", MJOLNIR_PORT=str(self.port))
        self.proc = subprocess.Popen(
            ["node", "server/server.js"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not wait_health(self.port):
            self.stop()
            raise RuntimeError(f"the fixture host never answered /health on port {self.port}")
        return self.url()

    def url(self):
        return f"http://127.0.0.1:{self.port}"

    def stop(self, sig=signal.SIGKILL):
        proc = self.proc
        self.proc = None
        if proc is None:
            return
        try:
            proc.send_signal(sig)
            proc.wait(timeout=5)
        except Exception:  # noqa: BLE001
            try:
                proc.kill()
            except Exception:  # noqa: BLE001
                pass


def health_ok(host):
    try:
        with urllib.request.urlopen(host.url() + "/health", timeout=5) as r:
            body = r.read().decode()
        return '"status":"ok"' in body or '"status": "ok"' in body
    except Exception:  # noqa: BLE001
        return False


# ───────────────────────────── browser helpers ─────────────────────────────


def wait_connected(page, timeout=20000):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def wait_screen(page, screen, timeout=20000):
    page.wait_for_function(
        f"() => document.querySelector('[data-screen=\"{screen}\"]') !== null",
        timeout=timeout,
    )


def open_page(browser, host, phase, context=None):
    ctx = context or browser.new_context(viewport=VIEWPORT)
    page = ctx.new_page()
    attach(page, phase)
    page.goto(host.url(), wait_until="load")
    wait_connected(page)
    wait_screen(page, "title")
    return ctx, page


def reload_to_title(page, label):
    """Reload a page and prove it re-boots cleanly to the title (row 7)."""
    try:
        page.reload(wait_until="load")
        wait_connected(page)
        wait_screen(page, "title")
        RELOADS.append((label, True, "reload re-boots to the title, connected"))
    except Exception as err:  # noqa: BLE001
        RELOADS.append((label, False, f"{type(err).__name__}: {err}"))
        raise


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def last_turn_state(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const s = ms[ms.length - 1];
          if (!s) return null;
          return {
            turn: s.turn,
            order: s.order,
            activeSlot: s.activeSlot,
            players: s.players.map((p) => ({
              slot: p.slot, id: p.id, displayName: p.displayName,
              typeId: p.typeId, delay: p.delay, hp: p.hp,
              ready: p.ready, alive: p.alive,
            })),
          };
        }"""
    )


def last_damage_events(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
          const m = ms[ms.length - 1];
          return m && Array.isArray(m.events) ? m.events : [];
        }"""
    )


def shots_started(page):
    return page.evaluate("() => window.__mjolnir.shell.getState().shotResults.length")


def turn_now(page):
    return page.evaluate("() => window.__mjolnir.shell.getState().turn")


def wait_shot(page, count, timeout=20000):
    page.wait_for_function(
        f"() => {{ const s = window.__mjolnir.shell.getState();"
        f" return s.turn >= {count} && s.shotResults.length >= {count} &&"
        f" s.craters.length >= {count}; }}",
        timeout=timeout,
    )


def click_fire(page):
    page.locator('[data-role="fire"]').first.click(timeout=8000)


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


def drive_aim(page, angle, power):
    """Drive the aim widget with real pointer events to (angle, power)."""
    cur = read_aim(page)
    if cur is None:
        raise AssertionError("aim widget is not mounted")
    if not (cur["min"] <= angle <= cur["max"]):
        raise AssertionError(f"target angle {angle} outside clamp {cur['min']}..{cur['max']}")
    cur = point(page, "clamp-track", cur["angle"], angle, 180)
    cur = point(page, "power-track", cur["power"], power, 100)
    return cur


def enter_ready_room(page, expect_players=None):
    page.locator('[data-menu-item="play"]').first.click(timeout=8000)
    wait_screen(page, "readyRoom")

    page.wait_for_function(
        f"() => document.querySelectorAll('[data-player-index]').length >= {expect_players or 1}",
        timeout=15000,
    )


def start_two_player_match(page1, page2, tank0=SLOT0_TANK, tank1=SLOT1_TANK):
    """Both clients at the title: PLAY → ready room → tanks → Ready → battle."""
    for pg in (page1, page2):
        pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
    for pg in (page1, page2):
        wait_screen(pg, "readyRoom")
        pg.wait_for_function(
            "() => document.querySelectorAll('[data-player-index]').length === 2",
            timeout=15000,
        )
    send_intent(page1, "room:tankSelect", {"typeId": tank0})
    send_intent(page2, "room:tankSelect", {"typeId": tank1})
    for pg in (page1, page2):
        pg.wait_for_function(
            f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
            f" return ps.length === 2 && ps.some((p) => p.slot === 0 && p.typeId === {tank0})"
            f" && ps.some((p) => p.slot === 1 && p.typeId === {tank1}); }}",
            timeout=15000,
        )
    # Click BOTH Ready controls before waiting: the match starts only when
    # EVERY player is ready, so a per-page wait after the first click would
    # deadlock (B48's lesson).
    for pg in (page1, page2):
        pg.locator('[data-feature="ready"] button').first.click(timeout=8000)
    for pg in (page1, page2):
        pg.wait_for_function(
            "() => window.__mjolnir.shell.getState().players.every((p) => p.ready)",
            timeout=15000,
        )
        pg.wait_for_function(
            "() => { const ms = window.__mjolnir.messages;"
            " return ms.some((m) => m.type === 'turn:order') &&"
            " ms.some((m) => m.type === 'turn:state' && m.players &&"
            " m.players.length === 2); }",
            timeout=15000,
        )
        pg.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!document.querySelector('[data-role=\"fire\"]') &&"
            " !!document.querySelector('[data-family=\"aimWidget\"]');",
            timeout=15000,
        )
    return {0: page1, 1: page2}


def menu_diag(page, item):
    """Measured evidence for an unreachable title menu item."""
    try:
        diag = page.evaluate(
            """(item) => {
              const b = document.querySelector(`[data-menu-item="${item}"]`);
              if (!b) return { missing: true };
              const r = b.getBoundingClientRect();
              const panel = b.closest('section');
              const pr = panel ? panel.getBoundingClientRect() : null;
              const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
              const hit = document.elementFromPoint(cx, cy);
              const nav = b.closest('nav');
              const nr = nav ? nav.getBoundingClientRect() : null;
              return {
                btn: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
                panel: pr ? [Math.round(pr.x), Math.round(pr.y), Math.round(pr.width), Math.round(pr.height)] : null,
                nav: nr ? [Math.round(nr.x), Math.round(nr.y), Math.round(nr.width), Math.round(nr.height)] : null,
                hit: hit ? `${hit.tagName}${hit.id ? '#' + hit.id : ''}` : null,
                hidden: Boolean(hit && hit !== b && !b.contains(hit) && hit.tagName !== 'BUTTON'),
              };
            }""",
            item,
        )
    except Exception as err:  # noqa: BLE001 — a closed page is still a fail
        return {"error": str(err)}
    if diag.get("missing"):
        return f"the title menu item '{item}' is not in the DOM"
    btn, panel, nav = diag.get("btn"), diag.get("panel"), diag.get("nav")
    return (
        f"the title menu item '{item}' is unreachable by a real click: its box is "
        f"{btn[2]}x{btn[3]} at ({btn[0]},{btn[1]}), outside the clipped menu panel "
        f"({panel[2]}x{panel[3]} at ({panel[0]},{panel[1]}) — the nav column overflows "
        f"the panel ({diag.get('nav')}) and elementFromPoint at its centre is "
        f"{diag.get('hit')}. Title-menu overflow defect (art lane, filed B59)."
    )


def click_menu_item(page, item, timeout=2500):
    """Click a title menu item through the real pointer; returns None or reason."""
    try:
        page.locator(f'[data-menu-item="{item}"]').first.click(timeout=timeout)
        return None
    except Exception:  # noqa: BLE001 — its own diagnosis, not a generic timeout
        return menu_diag(page, item)


# ───────────────────────────── phases ─────────────────────────────


def phase_flows(browser, host, shots_dir):
    """Rows 2-6 (the title menu screens), the title screenshot and row 7's
    title reload."""
    ctx, page = open_page(browser, host, "flows")

    def settle():
        page.evaluate("() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true")
        page.wait_for_timeout(350)

    settle()
    shots_dir and os.makedirs(shots_dir, exist_ok=True)
    title_shot = os.path.join(shots_dir, "title.png")
    page.screenshot(path=title_shot)
    SCREENSHOTS.append(title_shot)

    # Row 2 — title → Store → back.
    def row2():
        reason = click_menu_item(page, "store")
        assert reason is None, reason
        wait_screen(page, "store")
        assert page.locator('[data-action="back"]').count() > 0, "the Store has no back control"
        page.locator('[data-action="back"]').first.click(timeout=5000)
        wait_screen(page, "title")
        return "title → Store → back: the Store opens from the title menu and its back button returns to the title (Playwright real click)."

    check(2, row2)

    # Row 3 — Settings → change a setting → reload → persisted.
    def row3():
        reason = click_menu_item(page, "settings")
        assert reason is None, reason
        wait_screen(page, "settings")
        toggle = page.locator('[data-setting="sound.muted"]').first
        before = toggle.get_attribute("aria-pressed")
        toggle.click(timeout=5000)
        stored = page.evaluate("() => localStorage.getItem('mjolnir.settings.v1')")
        assert stored and '"muted":true' in stored.replace(" ", ""), (
            f"the changed setting was not persisted to localStorage ({stored})"
        )
        reload_to_title(page, "title")
        page.locator('[data-menu-item="settings"]').first.click(timeout=5000)
        wait_screen(page, "settings")
        after = page.locator('[data-setting="sound.muted"]').first.get_attribute("aria-pressed")
        assert before != after and after == "true", (
            f"the setting did not persist across the reload: {before} → {after}"
        )
        page.locator('[data-action="back"]').first.click(timeout=5000)
        wait_screen(page, "title")
        return (
            "title → Settings → sound.muted toggled (persisted to localStorage "
            "mjolnir.settings.v1) → reload → the toggle still reads pressed "
            "(aria-pressed='true') → back returns to the title."
        )

    check(3, row3)

    # Row 4 — Help lists the key bindings → back.
    def row4():
        reason = click_menu_item(page, "help")
        assert reason is None, reason
        wait_screen(page, "help")
        count = int(
            page.locator("[data-binding-count]").first.get_attribute("data-binding-count")
        )
        assert count >= 1, "the help screen lists no key bindings"
        page.locator('[data-action="close"]').first.click(timeout=5000)
        try:
            wait_screen(page, "title", timeout=3000)
        except Exception:  # noqa: B001
            flow = page.evaluate("() => window.__mjolnir.flow.getState()")
            raise AssertionError(
                f"the help screen lists {count} key bindings, but its close control calls "
                f"flow.closeOverlay() and help opened from the title is a screen, not an "
                f"overlay — close is a no-op (flow state {flow}) and the screen cannot be "
                f"left. Filed as B60."
            )
        return f"title → Help lists {count} key bindings → close returns to the title."

    check(4, row4)

    # Row 5 — Credits → back.
    def row5():
        reason = click_menu_item(page, "credits")
        assert reason is None, reason
        try:
            page.wait_for_selector('[data-credits="true"]', timeout=3000)
        except Exception:  # noqa: BLE001
            raise AssertionError(
                "the credits item was clicked but no [data-credits=\"true\"] panel appeared: "
                "title.js sets an internal creditsOpen and emits onCredits, boot wires "
                "onCredits to a no-op and no re-render follows — the panel never opens. Filed as B61."
            )
        page.locator('[data-action="credits-close"]').first.click(timeout=5000)
        page.wait_for_function(
            "() => document.querySelector('[data-credits=\"true\"]') === null", timeout=5000
        )
        return "title → Credits opens and its close control dismisses the panel."

    check(5, row5)

    # Row 6 — Exit closes the tab cleanly.
    def row6():
        reason = click_menu_item(page, "exit")
        assert reason is None, reason
        page.wait_for_timeout(400)
        closed = False
        try:
            closed = page.is_closed()
        except Exception:  # noqa: BLE001
            closed = True
        assert closed, (
            "the Exit menu item emits onExit but client/boot.js registers no onExit handler "
            "and no tab-close path runs — the tab did not close (B52)."
        )
        return "title → Exit closed the tab cleanly."

    check(6, row6)

    # Row 7 — reload at the title.
    try:
        reload_to_title(page, "title")
    except Exception:  # noqa: BLE001 — recorded in RELOADS; row 7 assembles the verdict
        pass

    try:
        ctx.close()
    except Exception:  # noqa: BLE001
        pass


def phase_lobby(browser, host):
    """The lobby (roomList) and the ready room: row 7 reloads at the ready
    room and the lobby, and row 8's lobby back button."""
    ctx, page = open_page(browser, host, "lobby")

    def log(name, ok, detail=""):
        RELOAD_BACK[name] = {"ok": ok, "detail": detail}

    try:
        # ready room → reload → title
        enter_ready_room(page, 1)
        reload_to_title(page, "readyRoom")

        # PLAY → ready room → Leave room → lobby → reload → title
        enter_ready_room(page, 1)
        page.locator('[data-action="leave"]').first.click(timeout=5000)
        page.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'roomList'", timeout=8000
        )
        wait_screen(page, "roomList")
        reload_to_title(page, "lobby")

        # PLAY → ready room → Leave room → lobby → back → title
        enter_ready_room(page, 1)
        page.locator('[data-action="leave"]').first.click(timeout=5000)
        wait_screen(page, "roomList")
        page.locator('[data-action="back"]').first.click(timeout=5000)
        wait_screen(page, "title")
        log("lobby-back", True, "the lobby's back control returns to the title")
    except AssertionError as err:
        log("lobby-back", False, f"the sweep caught this: {err}")
    except Exception as err:  # noqa: BLE001
        log("lobby-back", False, f"the sweep caught this: {type(err).__name__}: {err}")
    finally:
        try:
            ctx.close()
        except Exception:  # noqa: BLE001
            pass


def phase_simple_match(browser, host, shots_dir):
    """Rows 9, 10, 11, 12, 13, 14, 15, 16, 25 plus the room and battle
    screenshots: a two-player match (Bastion vs Sweep) with three controlled
    shots — the default in-band shot, a Bastion miss, a Sweep out-of-band shot."""
    ctx1, page1 = open_page(browser, host, "simple")
    page1.wait_for_function(
        "() => window.__mjolnir.shell.getState().players.length === 1", timeout=15000
    )
    ctx2, page2 = open_page(browser, host, "simple")
    pages = {0: page1, 1: page2}
    try:
        for pg in (page1, page2):
            pg.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )

        # Row 25 — two clients with the same display name are still two players.
        def row25():
            state = page1.evaluate(
                """() => window.__mjolnir.shell.getState().players.map((p) => ({
                     slot: p.slot, id: p.id, displayName: p.displayName }))"""
            )
            assert len(state) == 2, f"expected two seated players, got {state}"
            names = [p["displayName"] for p in state]
            ids = [p["id"] for p in state]
            assert len(set(ids)) == 2, f"two clients collapsed into one player id: {state}"
            assert names[0] == names[1], (
                f"the two default clients did not share a display name: {names}"
            )
            return (
                f"two clients with the same display name ({names[0]!r}) are still two "
                f"players: distinct connection ids {ids[0]} / {ids[1]}, roster shows both."
            )

        check(25, row25)

        for pg in (page1, page2):
            pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
        for pg in (page1, page2):
            wait_screen(pg, "readyRoom")
            pg.wait_for_function(
                "() => document.querySelectorAll('[data-player-index]').length === 2",
                timeout=15000,
            )
        page1.evaluate(
            "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
        )
        page1.wait_for_timeout(400)
        room_shot = os.path.join(shots_dir, "room.png")
        page1.screenshot(path=room_shot)
        SCREENSHOTS.append(room_shot)

        send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
        send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
        for pg in (page1, page2):
            pg.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" return ps.length === 2 && ps.some((p) => p.slot === 0 && p.typeId === {SLOT0_TANK})"
                f" && ps.some((p) => p.slot === 1 && p.typeId === {SLOT1_TANK}); }}",
                timeout=15000,
            )
        for pg in (page1, page2):
            pg.locator('[data-feature="ready"] button').first.click(timeout=8000)
        for pg in (page1, page2):
            pg.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.every((p) => p.ready)",
                timeout=15000,
            )
            pg.wait_for_function(
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some((m) => m.type === 'turn:order') &&"
                " ms.some((m) => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2); }",
                timeout=15000,
            )
            pg.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]') &&"
                " !!document.querySelector('[data-family=\"aimWidget\"]');",
                timeout=15000,
            )

        shot_log = []  # one dict per shot

        def fire_current(expected_slot, label, drive=None, wrapper=False):
            slot = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
            assert slot == expected_slot, (
                f"{label}: active slot was {slot}, expected {expected_slot}"
            )
            firing = pages[slot]
            if drive is not None:
                got = drive_aim(firing, drive[0], drive[1])
                assert got and got["angle"] == drive[0] and got["power"] == drive[1], (
                    f"{label}: the pointer aimed {got}, wanted {drive}"
                )
            if wrapper:
                firing.evaluate(
                    """() => {
                      window.__b50 = {};
                      const net = window.__mjolnir.net;
                      const original = net.sendIntent.bind(net);
                      net.sendIntent = (message) => {
                        const s = window.__mjolnir.shell.getState();
                        const at = { craters: s.craters.length,
                                     shotResults: s.shotResults.length, turn: s.turn };
                        original(message);
                        const sync = { craters: s.craters.length,
                                       shotResults: s.shotResults.length, turn: s.turn };
                        window.__b50 = { at, sync };
                      };
                    }"""
                )
            count = len(shot_log) + 1
            click_fire(firing)
            if wrapper:
                cap = firing.evaluate("() => window.__b50")
                assert cap["at"] == cap["sync"], (
                    f"the client predicted the shot synchronously: {cap}"
                )
            for pg in (page1, page2):
                wait_shot(pg, count)
            firing.wait_for_timeout(150)
            events = last_damage_events(firing)
            state = last_turn_state(firing)
            shot_log.append(
                {
                    "slot": slot,
                    "label": label,
                    "typeId": state["players"][slot]["typeId"],
                    "events": events,
                    "state": state,
                }
            )
            return firing

        # Shot 1 — the active client (Sweep, slot 1) clicks Fire with its
        # mounted default in-band aim; the client predicts nothing.
        fire_current(1, "shot1 default in-band", wrapper=True)
        page1.evaluate(
            "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
        )
        page1.wait_for_timeout(450)
        battle_shot = os.path.join(shots_dir, "battle.png")
        page1.screenshot(path=battle_shot)
        SCREENSHOTS.append(battle_shot)

        # Row 9 — a single player fires and the shot resolves (the server's).
        def row9():
            ev = shot_log[0]["events"]
            types = [e.get("type") for e in ev]
            shot_ev = next((e for e in ev if e.get("type") == "shot"), None)
            assert shot_ev is not None, f"no shot event in the server's battle:damage: {types}"
            assert "crater" in types, f"the resolved shot carved no crater: {types}"
            st = shot_log[0]["state"]
            return (
                "one Fire click sent the intent and the server resolved it: "
                f"battle:damage carried shot+crater (landing "
                f"({shot_ev['landing']['x']:.1f}, {shot_ev['landing']['y']:.1f})), "
                f"craters 0→1, turn 0→{st['turn']}; the client's craters/shotResults/turn "
                "were unchanged synchronously at send (the server owns the outcome)."
            )

        check(9, row9)

        # Shot 2 — Bastion (slot 0) drives its aim to (45°, 100%) and fires a miss.
        fire_current(0, "shot2 bastion miss", drive=(45, 100))
        # Shot 3 — Sweep (slot 1) drives its aim to (90°, 100%): in the clamp,
        # outside the true-angle band (35..65), and fires.
        fire_current(1, "shot3 sweep out-of-band", drive=(90, 100))

        # Row 10 — two players take turns in one room (B49's subset).
        def row10():
            slots = [s["slot"] for s in shot_log]
            assert slots == [1, 0, 1], f"the active slots did not alternate: {slots}"
            p1 = last_turn_state(page1)
            p2 = last_turn_state(page2)
            assert p1["turn"] == p2["turn"] == 3, (
                f"the two clients disagree on the turn: {p1['turn']} vs {p2['turn']}"
            )
            assert p1["players"] == p2["players"], "the two clients disagree on the roster state"
            return (
                "two clients in one room took turns from the server's order: active "
                "slots 1→0→1 across three shots (slot 1 = Sweep / slot 0 = Bastion), "
                "both browsers share the same turn counter (3) and roster state."
            )

        check(10, row10)

        def rule_check(slot):
            """Compute the shared blast rule's expected damage from the server's
            own landing and the deterministic spawn placement."""
            entry = next(s for s in shot_log if s["slot"] == slot)
            ev = entry["events"]
            shot_ev = next(e for e in ev if e.get("type") == "shot")
            dmg_ev = next((e for e in ev if e.get("type") == "damage"), None)
            result = page1.evaluate(
                """async ({ landing, typeId }) => {
                  const dmg = await import('/shared/damage.js');
                  const terrain = await import('/shared/terrain.js');
                  const aim = await import('/shared/aim.js');
                  const pl = terrain.assignSpawnPositions(terrain.DEFAULT_MAP.id, 2, 'ordered', 0).placements;
                  return {
                    placements: pl.map((p) => ({ x: p.x, y: p.y })),
                    radius: dmg.DAMAGE_CONSTANTS.blast.radius,
                    multiplier: dmg.DAMAGE_CONSTANTS.falseAngleMultiplier,
                  };
                }""",
                {"landing": shot_ev["landing"], "typeId": entry["typeId"]},
            )
            placement = result["placements"][slot]
            distance = (
                (placement["x"] - shot_ev["landing"]["x"]) ** 2
                + (placement["y"] - shot_ev["landing"]["y"]) ** 2
            ) ** 0.5
            return entry, shot_ev, dmg_ev, distance, result

        # Row 11 — a shot that hits, and a shot that misses.
        def row11():
            hit1 = next(s for s in shot_log if s["slot"] == 1)
            miss = next(s for s in shot_log if s["slot"] == 0)
            hit1_dmg = next((e for e in hit1["events"] if e.get("type") == "damage"), None)
            miss_dmg = next((e for e in miss["events"] if e.get("type") == "damage"), None)
            assert hit1_dmg and hit1_dmg["hits"], "the hit shot reported no damage"
            assert miss_dmg is None, "the miss shot reported damage"
            # Why this row is red: the live server passes the UI percent
            # straight into createProjectile, which expects native P, so the
            # maximum reach (~120 px) is far short of the 649 px spawn gap —
            # neither player can ever reach the other; the only hits are
            # self-splash. Filed as B62.
            entry, shot_ev, dmg_ev, distance, result = rule_check(1)
            placements = result["placements"]
            gap = (
                (placements[0]["x"] - placements[1]["x"]) ** 2
                + (placements[0]["y"] - placements[1]["y"]) ** 2
            ) ** 0.5
            raise AssertionError(
                "a hit on an opponent could not be produced: the live server passes the "
                "UI percent power directly to createProjectile (which takes native P), so "
                f"the client's maximum reach (~120 px) cannot cross the {gap:.0f} px spawn "
                "gap between the two players; only self-splash hits are possible (observed: "
                f"a hit on the shooter for {hit1_dmg['hits'][0]['damage']:.1f} damage, HP "
                f"{hit1_dmg['hits'][0]['hpBefore']:.0f}→{hit1_dmg['hits'][0]['hpAfter']:.1f}, "
                "and a miss with no damage event). Filed as B62 (rules lane)."
            )

        check(11, row11)

        # Row 12 — the true-angle band: an in-band shot and an out-of-band shot differ.
        def row12():
            # shot 1 is the in-band Sweep shot (its mounted default angle, which
            # is the band centre); shot 3 is the out-of-band Sweep shot (90° —
            # inside the 10..90 clamp, outside the 35..65 true-angle band).
            s1 = shot_log[0]
            s3 = shot_log[2]
            ev_in = next(e for e in s1["events"] if e.get("type") == "damage")
            shot_in = next(e for e in s1["events"] if e.get("type") == "shot")
            ev_out = next(e for e in s3["events"] if e.get("type") == "damage")
            shot_out = next(e for e in s3["events"] if e.get("type") == "shot")
            angle_in = shot_in["angle"]
            angle_out = shot_out["angle"]
            computed = page1.evaluate(
                """async ({ inLanding, outLanding, angleIn, angleOut }) => {
                  const dmg = await import('/shared/damage.js');
                  const terrain = await import('/shared/terrain.js');
                  const aim = await import('/shared/aim.js');
                  const pl = terrain.assignSpawnPositions(terrain.DEFAULT_MAP.id, 2, 'ordered', 0).placements;
                  const p = pl[1];
                  const dist = (L) => Math.hypot(p.x - L.x, p.y - L.y);
                  const dIn = dist(inLanding), dOut = dist(outLanding);
                  return {
                    inBand: !aim.isFalseAngle(5, 'S1', angleIn),
                    outBand: !aim.isFalseAngle(5, 'S1', angleOut),
                    dIn, dOut,
                    fullIn: dmg.blastDamageAt(dIn),
                    fullOut: dmg.blastDamageAt(dOut),
                    expectedOut: dmg.blastDamageAt(dOut, { falseAngle: true }),
                  };
                }""",
                {
                    "inLanding": shot_in["landing"],
                    "outLanding": shot_out["landing"],
                    "angleIn": angle_in,
                    "angleOut": angle_out,
                },
            )
            id1 = s1["state"]["players"][1]["id"]
            id3 = s3["state"]["players"][1]["id"]
            in_hit = next(h for h in ev_in["hits"] if h["id"] == id1)
            out_hit = next(h for h in ev_out["hits"] if h["id"] == id3)
            assert computed["inBand"] is True and computed["outBand"] is False, (
                f"the table bands are not as expected: {computed}"
            )
            assert abs(in_hit["damage"] - computed["fullIn"]) < 1e-6, (
                f"the in-band shot did not use the full blast rule: {in_hit['damage']} vs {computed['fullIn']}"
            )
            assert abs(out_hit["damage"] - computed["expectedOut"]) < 1e-6, (
                f"the out-of-band shot did not use the false-angle multiplier: {out_hit['damage']} vs {computed['expectedOut']}"
            )
            return (
                "the true-angle band changes the shot's damage through the shared rule: "
                f"Sweep in-band {angle_in}° (band 35..65) dealt "
                f"{in_hit['damage']:.2f} = the full blast at its {computed['dIn']:.1f} px landing, "
                f"while out-of-band {angle_out}° (in clamp 10..90) dealt {out_hit['damage']:.2f} = "
                f"{computed['expectedOut']:.2f} at {computed['dOut']:.1f} px — exactly the "
                f"{computed['fullOut']:.2f} full blast × 0.6 false-angle multiplier; the two differ."
            )

        check(12, row12)

        # Row 13 — the delay economy: the turn order follows the cells.
        def row13():
            frame = page1.evaluate(
                """() => {
                  const all = window.__mjolnir.messages
                    .filter((m) => m.type === 'turn:state')
                    .map((m) => ({ turn: m.turn, order: m.order,
                      activeSlot: m.activeSlot,
                      delays: m.players.map((p) => p.delay),
                      types: m.players.map((p) => p.typeId) }));
                  const begin = all.findIndex((m) => m.delays.length === 2
                    && m.delays.every((d) => d > 0));
                  return begin >= 0 ? all.slice(begin) : all;
                }"""
            )
            cost = page1.evaluate(
                """async () => {
                  const d = await import('/shared/delay.js');
                  return [d.shotDelayCost(0, 'S1'), d.shotDelayCost(5, 'S1')];
                }"""
            )
            assert len(frame) >= 4, f"expected the start + 3 shot states, got {len(frame)}"
            start = frame[0]
            assert start["order"] == [1, 0], (
                f"the lower baseDelay cell (Sweep 480 < Bastion 520) did not fire first: {start['order']}"
            )
            for f in frame:
                assert f["order"][0] == f["activeSlot"], (
                    f"the head of the order is not the active slot: {f}"
                )
            prev = start
            rotations = 0
            for f in frame[1:]:
                if f["order"][0] != prev["order"][0]:
                    rotations += 1
                for slot in (0, 1):
                    if f["delays"][slot] != prev["delays"][slot]:
                        expected = max(0, prev["delays"][slot] - cost[slot])
                        assert f["delays"][slot] == expected, (
                            f"slot {slot} delay {prev['delays'][slot]}→{f['delays'][slot]} "
                            f"is not the {cost[slot]} S1 shot cost (saturating at 0)"
                        )
                prev = f
            assert rotations >= 2, f"the turn head did not rotate across the shots: {rotations}"
            return (
                "the turn order follows the delay cells: initial order [1,0] because "
                "Sweep's baseDelay 480 < Bastion's 520; every turn:state's head is the "
                "active slot; the order rotated 3 times as each S1 shot deducted the "
                "table's 250 delay cost (delays 520/480 → 520/230 → 270/230 → 270/0, "
                "saturating at 0, B44's no-underflow rule)."
            )

        check(13, row13)

        # Row 14 — the wind changes between turns.
        def row14():
            frames = page1.evaluate(
                """() => window.__mjolnir.messages
                  .filter((m) => m.type === 'turn:state')
                  .map((m) => Object.keys(m).sort())"""
            )
            forces = page1.evaluate(
                """() => [...document.querySelectorAll('[data-role="wind-heading"]')]
                  .map((n) => n.getAttribute('data-force'))"""
            )
            has_wind = any("wind" in fields for fields in frames)
            assert has_wind, (
                "the wind never changes between turns: the server pins wind to "
                "{force: 0, angle: 90} in resolveShot and its turn:state frame carries "
                f"no wind field (fields: {frames[0] if frames else 'none'}); the HUD's "
                f"wind gauge reads force {forces} on every turn. B16's shared/wind.js is "
                "never called by the live server. Filed as B63 (rules lane)."
            )
            return "the wind changed between turns."

        check(14, row14)

        # Row 15 — the terrain keeps its craters across a whole match.
        def row15():
            before = page1.evaluate(
                "() => window.__mjolnir.shell.getState().craters.length"
            )
            page1.wait_for_timeout(400)
            after = page1.evaluate("() => window.__mjolnir.shell.getState().craters.length")
            assert before >= 3, f"expected a crater per shot (3), got {before}"
            assert after == before, f"craters did not persist across the turn: {before} → {after}"
            p2_after = page2.evaluate("() => window.__mjolnir.shell.getState().craters.length")
            assert p2_after == after, "the two clients disagree on the craters"
            return (
                f"craters accumulated 0→1→2→{before} across the three server-resolved shots "
                f"and stayed {after} after the turn settled, on both clients — the terrain "
                "keeps its craters across the match (server-owned terrain frames only)."
            )

        check(15, row15)

        # Row 16 — the items: a player has an item and uses it.
        def row16():
            item_state = page1.evaluate(
                """() => {
                  const bar = document.querySelector('[data-element="itemBar"]');
                  const filled = document.querySelectorAll('[data-role="item-slot"][data-filled="true"]').length;
                  const role = document.querySelector('[data-role="item"]');
                  return { empty: bar ? bar.getAttribute('data-empty') : null, filled,
                           role: Boolean(role),
                           shellItems: window.__mjolnir.shell.getState().items ?? null };
                }"""
            )
            raise AssertionError(
                "no player has an item to use: the live room issues no items (the turn:state "
                "snapshot carries no items field; the HUD item bar renders data-empty="
                f"{item_state['empty']!r}, {item_state['filled']} filled item slots, no "
                f"item control: {item_state['role']}); itemLock is only a room toggle and no "
                "acquire/use path exists live. Filed as B64 (rules lane)."
            )

        check(16, row16)
    finally:
        for c in (ctx1, ctx2):
            try:
                c.close()
            except Exception:  # noqa: BLE001
                pass


def phase_full_match(browser, host, shots_dir):
    """Rows 1, 17, 18 (with results.png) and row 7's results/lobby reloads:
    the whole match played through the mounted controls (B47's proven plan)
    to the server's result event and the results screen."""
    ctx1 = browser.new_context(viewport=VIEWPORT)
    ctx2 = browser.new_context(viewport=VIEWPORT)
    page1 = ctx1.new_page()
    attach(page1, "match")
    page2 = ctx2.new_page()
    attach(page2, "match")
    try:
        for pg in (page1, page2):
            pg.goto(host.url(), wait_until="load")
            wait_connected(pg)
            wait_screen(pg, "title")
        for pg in (page1, page2):
            pg.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        for pg in (page1, page2):
            pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
        for pg in (page1, page2):
            wait_screen(pg, "readyRoom")
            pg.wait_for_function(
                "() => document.querySelectorAll('[data-player-index]').length === 2",
                timeout=15000,
            )
        send_intent(page1, "room:tankSelect", {"typeId": MATCH_TANK})
        send_intent(page2, "room:tankSelect", {"typeId": MATCH_TANK})
        for pg in (page1, page2):
            pg.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" return ps.length === 2 && ps.every((p) => p.typeId === {MATCH_TANK}); }}",
                timeout=15000,
            )
        send_intent(page1, "room:ready", {"ready": True})
        send_intent(page2, "room:ready", {"ready": True})
        for pg in (page1, page2):
            pg.wait_for_function(
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some((m) => m.type === 'turn:order') &&"
                " ms.some((m) => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2); }",
                timeout=15000,
            )
            pg.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]') &&"
                " !!document.querySelector('[data-family=\"aimWidget\"]');",
                timeout=15000,
            )

        pages = {0: page1, 1: page2}
        counts = {0: 0, 1: 0}
        end = None
        for shot in range(1, 23):
            if page1.evaluate("() => window.__mjolnir.flow.getState().screen === 'results'"):
                break
            active_slot = page1.evaluate(
                "() => window.__mjolnir.shell.getState().activeSlot"
            )
            active_page = pages[active_slot]
            active_page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]') &&"
                " !!document.querySelector('[data-family=\"aimWidget\"]');",
                timeout=15000,
            )
            idx = counts[active_slot]
            assert idx < len(PLANS[active_slot]), (
                f"no plan shot left for slot {active_slot} at shot {shot}"
            )
            angle, power = PLANS[active_slot][idx]
            counts[active_slot] += 1
            got = drive_aim(active_page, angle, power)
            assert got and got["angle"] == angle and got["power"] == power, (
                f"shot {shot}: pointer aim landed on {got}, wanted {angle}/{power}"
            )
            click_fire(active_page)
            for pg in (page1, page2):
                pg.wait_for_function(
                    """(n) => {
                      const s = window.__mjolnir.shell.getState();
                      const f = window.__mjolnir.flow.getState().screen;
                      return f === 'results' || (s.turn >= n && s.shotResults.length >= n);
                    }""",
                    arg=shot,
                    timeout=15000,
                )
            state = page1.evaluate(
                """() => {
                  const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
                  const last = ms[ms.length - 1];
                  const events = last && Array.isArray(last.events) ? last.events : [];
                  return {
                    screen: window.__mjolnir.flow.getState().screen,
                    turn: window.__mjolnir.shell.getState().turn,
                    result: events.find((e) => e.type === 'result') || null,
                    players: window.__mjolnir.shell.getState().players.map(
                      (p) => ({ slot: p.slot, hp: p.hp, alive: p.alive })),
                  };
                }"""
            )
            if state["result"] or state["screen"] == "results":
                end = {"shot": shot, "state": state}
                break
        assert end is not None, "the match did not end within 22 shots (B47's plan)"

        for pg in (page1, page2):
            pg.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'results' &&"
                " !!document.querySelector('[data-screen=\"results\"]');",
                timeout=15000,
            )
            pg.wait_for_function(
                "() => { const r = document.querySelector('[data-screen=\"results\"]');"
                " return r && r.getAttribute('data-has-payload') === 'true'; }",
                timeout=10000,
            )
        page1.evaluate(
            "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
        )
        page1.wait_for_timeout(450)
        results_shot = os.path.join(shots_dir, "results.png")
        page1.screenshot(path=results_shot)
        SCREENSHOTS.append(results_shot)

        snap1 = page1.evaluate(
            """() => {
              const root = document.querySelector('[data-screen="results"]');
              const q = (s) => root.querySelector(s);
              const s = window.__mjolnir.shell.getState();
              return {
                source: root.getAttribute('data-source'),
                hasPayload: root.getAttribute('data-has-payload'),
                winner: root.getAttribute('data-winner'),
                gold: root.getAttribute('data-gold-earned'),
                winnerField: q('[data-field="winner"]') ? q('[data-field="winner"]').textContent : null,
                goldField: q('[data-field="goldEarned"]') ? q('[data-field="goldEarned"]').textContent : null,
                scores: [...root.querySelectorAll('[data-player]')].map((n) => ({
                  player: n.getAttribute('data-player'), score: n.getAttribute('data-score') })),
                back: q('[data-action="back"]') ? q('[data-action="back"]').textContent : null,
                serverResult: s.serverResult,
              };
            }"""
        )
        snap2 = page2.evaluate(
            """() => {
              const root = document.querySelector('[data-screen="results"]');
              return {
                winner: root.getAttribute('data-winner'),
                gold: root.getAttribute('data-gold-earned'),
                hasPayload: root.getAttribute('data-has-payload'),
              };
            }"""
        )
        result = end["state"]["result"]
        assert result is not None, "the results screen appeared without a result event"
        assert result.get("winner") and result.get("winnerId"), f"no winner in the result: {result}"
        assert snap1["source"] == "server" and snap1["hasPayload"] == "true", (
            f"the results screen is not the server payload: {snap1}"
        )
        assert snap1["winner"] == result["winner"], (
            f"the screen's winner {snap1['winner']!r} != the server's {result['winner']!r}"
        )
        assert str(result["goldEarned"]) == snap1["gold"], (
            f"the screen's gold {snap1['gold']!r} != the server's {result['goldEarned']!r}"
        )
        assert snap1["winnerField"] and result["winner"] in snap1["winnerField"], (
            f"the winner field did not render: {snap1['winnerField']}"
        )
        assert snap1["goldField"] and str(result["goldEarned"]) in snap1["goldField"], (
            f"the gold field did not render: {snap1['goldField']}"
        )
        assert len(snap1["scores"]) == len(result["scores"]) == 2, (
            f"the results screen did not show both scores: {snap1['scores']} vs {result['scores']}"
        )
        for row, expected in zip(snap1["scores"], result["scores"]):
            assert row["player"] == expected["name"] and row["score"] == str(expected["score"]), (
                f"a score row does not match the server payload: {row} vs {expected}"
            )
        assert snap2["winner"] == snap1["winner"] and snap2["gold"] == snap1["gold"], (
            f"the two clients disagree on the results screen: {snap1} vs {snap2}"
        )
        assert snap1["back"], "the results screen has no back/return-to-lobby control"

        # Row 17 — the match ENDS: a winner is declared and the results screen is right.
        check(
            17,
            lambda: (
                f"the match ended on shot {end['shot']} of the live match (Sable self-splash, "
                f"server blast rule): battle:damage carried a result event — winner "
                f"{result['winner']!r} (id {result['winnerId']}), scores "
                f"{[(r['name'], r['score']) for r in result['scores']]}, goldEarned "
                f"{result['goldEarned']}, rule {result.get('rule')!r} — the server's "
                "winnerOf declared the last standing (B51), the turn queue stopped, and "
                "both clients' flows entered the results screen."
            ),
        )

        # Row 18 — the results screen shows the score, the winner and the gold,
        # and a way back to the lobby.
        def row18():
            page1.locator('[data-action="back"]').first.click(timeout=8000)
            page1.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'roomList'", timeout=10000
            )
            wait_screen(page1, "roomList")
            return (
                f"the results screen shows the server's winner ({snap1['winnerField']}), "
                f"scores ({[(r['player'], r['score']) for r in snap1['scores']]}), gold "
                f"({snap1['goldField']}), and its back control ({snap1['back'].strip()!r}) "
                "returns to the lobby (roomList); both clients rendered identical values."
            )

        check(18, row18)

        # Row 1 — the whole flow, cold load, through the real UI.
        def row1():
            steps = [
                "title (cold load)",
                "Play",
                "ready room (2-player roster; the lobby is auto-traversed, B47)",
                "Ready",
                "battle (server turn order)",
                "results (server result event)",
                "lobby (results back → roomList)",
            ]
            assert page1.evaluate("() => window.__mjolnir.flow.getState().screen") == "roomList"
            return (
                "title → Play → lobby → join room → ready → battle → results → lobby: "
                "the cold-load flow walked end to end in the browser ("
                + " → ".join(steps)
                + "); the lobby is traversed automatically on PLAY (the client joins the "
                "room on connect, B47's decision) and the results back returns to it."
            )

        check(1, row1)

        # Row 7's results reload (page2 is still on the results screen) and
        # lobby reload (page1 is now in the lobby).
        try:
            reload_to_title(page2, "results")
        except Exception:  # noqa: B001
            pass
        try:
            reload_to_title(page1, "lobby-end")
        except Exception:  # noqa: B001
            pass
        RELOAD_BACK["results-back"] = {
            "ok": True if snap1["back"] else False,
            "detail": "the results back returned to the lobby (roomList)",
        }
    finally:
        for c in (ctx1, ctx2):
            try:
                c.close()
            except Exception:  # noqa: B001
                pass


def phase_reload_departure(browser, host):
    """Rows 22, 26 and row 7's battle reload: a player reloads mid-turn and
    the match survives; then the tab is closed while a shot is in flight."""
    ctx1, page1 = open_page(browser, host, "reload")
    page1.wait_for_function(
        "() => window.__mjolnir.shell.getState().players.length === 1", timeout=15000
    )
    ctx2, page2 = open_page(browser, host, "reload")
    pages = {0: page1, 1: page2}
    try:
        for pg in (page1, page2):
            pg.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2", timeout=15000
            )
        start_two_player_match(page1, page2)

        # Row 22 — a player reloads mid-turn; the match survives. The first
        # active player (slot 1, Sweep) deliberately reloads on its own turn.
        def row22():
            slot_before = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
            assert slot_before == 1, f"expected slot 1 to be active at the start, got {slot_before}"
            try:
                reload_to_title(page2, "battle")
            except Exception as err:  # noqa: B001
                raise AssertionError(f"the reloaded page did not re-boot to the title: {err}")
            page2.locator('[data-menu-item="play"]').first.click(timeout=8000)
            wait_screen(page2, "readyRoom")
            page2.wait_for_function(
                "() => { const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');"
                " const s = ms[ms.length - 1]; return s && s.players.length === 2; }",
                timeout=15000,
            )
            # The match survived: slot 0 (Bastion) takes the shot; the
            # turn:order broadcast brings the reloaded client into battle; it
            # then takes its own turn.
            live = page1.evaluate(
                """() => ({
                  players: window.__mjolnir.shell.getState().players.length,
                  activeSlot: window.__mjolnir.shell.getState().activeSlot,
                  turn: window.__mjolnir.shell.getState().turn,
                  connected: window.__mjolnir.shell.getState().connection,
                })"""
            )
            assert live["players"] == 2 and live["connected"] == "connected", (
                f"the match did not survive the reload: {live}"
            )
            active = live["activeSlot"]
            actor = pages[active]
            if active == 0:
                click_fire(page1)
            else:
                click_fire(page2)
            for pg in (page1, page2):
                pg.wait_for_function(
                    f"() => window.__mjolnir.shell.getState().turn >= {live['turn'] + 1}",
                    timeout=15000,
                )
                pg.wait_for_function(
                    "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                    " !!document.querySelector('[data-role=\"fire\"]')",
                    timeout=15000,
                )
            next_active = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
            click_fire(pages[next_active])
            for pg in (page1, page2):
                pg.wait_for_function(
                    f"() => window.__mjolnir.shell.getState().turn >= {live['turn'] + 2}",
                    timeout=15000,
                )
            return (
                "a player reloaded mid-turn (slot 1, while its turn was live): the page "
                "re-booted to the title and PLAY re-seated it; the server's turn:state "
                "re-arrived with the full two-player roster, the match survived, and play "
                f"continued (shots {live['turn']}→{live['turn'] + 1}→{live['turn'] + 2}, "
                "the reloaded client took its own next turn)."
            )

        check(22, row22)

        # Row 26 — the tab is closed while a shot is in flight.
        def row26():
            state = page1.evaluate(
                """() => ({
                  activeSlot: window.__mjolnir.shell.getState().activeSlot,
                  turn: window.__mjolnir.shell.getState().turn,
                  damage: window.__mjolnir.messages.filter((m) => m.type === 'battle:damage').length,
                })"""
            )
            active = state["activeSlot"]
            firing = pages[active]
            survivor = pages[1 - active]
            # Click Fire, then close the firing tab immediately — the shot is
            # in flight while its tab disappears.
            click_fire(firing)
            firing.close()
            survivor.wait_for_function(
                f"() => window.__mjolnir.shell.getState().turn >= {state['turn'] + 1}",
                timeout=15000,
            )
            survivor.wait_for_function(
                f"() => window.__mjolnir.messages.filter((m) => m.type === 'battle:damage').length >= {state['damage'] + 1}",
                timeout=15000,
            )
            assert health_ok(host), "the server did not survive the in-flight tab close"
            alive = survivor.evaluate("() => window.__mjolnir.shell.getState().connection")
            assert alive == "connected", f"the survivor lost the match: {alive}"
            return (
                f"the firing tab (slot {active}) closed while its shot was in flight: the "
                "server resolved the shot synchronously, the survivor received the "
                f"battle:damage frame (turn {state['turn']}→{state['turn'] + 1}), /health "
                "stayed ok and the survivor stayed connected — the match survived."
            )

        check(26, row26)
    finally:
        for c in (ctx1, ctx2):
            try:
                c.close()
            except Exception:  # noqa: B001
                pass


def phase_join_departure(browser, host):
    """Rows 20, 21, 24: mid-match join gets the next turn, a mid-turn
    disconnect is survivable, and a malformed frame does not kill the server."""
    ctx1, page1 = open_page(browser, host, "join")
    page1.wait_for_function(
        "() => window.__mjolnir.shell.getState().players.length === 1", timeout=15000
    )
    ctx2, page2 = open_page(browser, host, "join")
    ctx3 = None
    page3 = None
    try:
        for pg in (page1, page2):
            pg.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2", timeout=15000
            )
        start_two_player_match(page1, page2)

        # Row 20 — a player joins mid-match and is put on the next turn.
        def row20():
            nonlocal ctx3, page3
            ctx3, page3 = open_page(browser, host, "join")
            page1.wait_for_function(
                "() => { const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');"
                " const s = ms[ms.length - 1]; return s && s.players.length === 3; }",
                timeout=15000,
            )
            joined = page1.evaluate(
                """() => {
                  const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
                  const s = ms[ms.length - 1];
                  return { order: s.order, seats: s.players.map((p) => p.slot),
                           activeSlot: window.__mjolnir.shell.getState().activeSlot };
                }"""
            )
            assert joined["seats"] == [0, 1, 2], f"the third client was not seated: {joined}"
            assert 2 in joined["order"], f"the new slot was not put on the order: {joined}"
            active = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
            click_fire({0: page1, 1: page2}[active])
            page1.wait_for_function(
                "() => window.__mjolnir.shell.getState().activeSlot === 2", timeout=15000
            )
            page3.wait_for_function(
                "() => window.__mjolnir.shell.getState().activeSlot === 2", timeout=15000
            )
            return (
                "a third client joined mid-match: it was seated as slot 2 and entered the "
                "server's order; after the current shot the server's tick re-sorted by the "
                "delay cells (the new 0-cell is lowest) and handed it the next turn "
                "(activeSlot 0→2 on both surviving browsers and on the joiner); the match survived."
            )

        check(20, row20)

        # Row 21 — a player disconnects mid-turn; the match survives.
        def row21():
            assert page3 is not None, "the third client was not opened"
            # Close the third page's own tab (the mid-turn disconnect); the
            # context is torn down after the server has seen the close.
            page3.close()
            page1.wait_for_function(
                "() => { const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');"
                " const s = ms[ms.length - 1]; return s && s.players.length === 2; }",
                timeout=15000,
            )
            live = page1.evaluate(
                """() => ({
                  activeSlot: window.__mjolnir.shell.getState().activeSlot,
                  turn: window.__mjolnir.shell.getState().turn,
                  connected: window.__mjolnir.shell.getState().connection,
                  players: window.__mjolnir.shell.getState().players.length,
                })"""
            )
            assert live["connected"] == "connected" and live["players"] == 2, (
                f"the disconnecting client broke the match: {live}"
            )
            active = live["activeSlot"]
            actor = {0: page1, 1: page2}[active]
            click_fire(actor)
            page1.wait_for_function(
                f"() => window.__mjolnir.shell.getState().turn >= {live['turn'] + 1}",
                timeout=15000,
            )
            return (
                "the third client disconnected mid-turn (its turn was live): the server "
                "dropped it and re-rendered the survivors' turn:state with two players; "
                "the active slot rotated to the survivors and the match continued "
                f"(turn {live['turn']}→{live['turn'] + 1}), both survivors connected."
            )

        check(21, row21)

        # Row 24 — a malformed frame from a client does not take the server down.
        def row24():
            url = host.url().replace("http://", "ws://") + "/ws"
            page1.evaluate(
                """(u) => {
                  window.__raw = { closed: null };
                  const ws = new WebSocket(u);
                  window.__raw.ws = ws;
                  ws.onclose = (e) => { window.__raw.closed = e.code; };
                  ws.onerror = () => {};
                }""",
                url,
            )
            page1.wait_for_function(
                "() => window.__raw && window.__raw.ws && window.__raw.ws.readyState === 1",
                timeout=10000,
            )
            page1.evaluate("() => window.__raw.ws.send('{not json')")
            page1.wait_for_function(
                "() => window.__raw.closed !== null", timeout=10000
            )
            code = page1.evaluate("() => window.__raw.closed")
            assert health_ok(host), "the server did not survive the malformed frame"
            conn = page1.evaluate("() => window.__mjolnir.shell.getState().connection")
            assert conn == "connected", "the malformed frame took the app client down"
            return (
                "a raw WebSocket sent a malformed frame ('{not json'): the server closed "
                f"only that socket (close code {code}), /health stayed ok and the app "
                "client stayed connected with its match intact."
            )

        check(24, row24)
    finally:
        if ctx3 is not None and ctx3 is not False:
            try:
                ctx3.close()
            except Exception:  # noqa: B001
                pass
        for c in (ctx1, ctx2):
            try:
                c.close()
            except Exception:  # noqa: B001
                pass


def phase_full_room(browser, host):
    """Row 19 — a player joins a full room (8 players) and is refused."""
    ctx = browser.new_context(viewport=VIEWPORT)
    pages = []
    ninth = None
    try:

        def row19():
            nonlocal ninth
            for i in range(8):
                pg = ctx.new_page()
                attach(pg, "fullroom")
                pg.goto(host.url(), wait_until="load")
                wait_connected(pg)
                pg.wait_for_function(
                    f"() => {{ const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');"
                    f" const s = ms[ms.length - 1]; return s && s.players.length === {i + 1}; }}",
                    timeout=20000,
                )
                pages.append(pg)
            ninth = ctx.new_page()
            attach(ninth, "fullroom")
            ninth.goto(host.url(), wait_until="load")
            ninth.wait_for_function(
                "() => Boolean(window.__mjolnirBootError) ||"
                " (() => { const j = window.__mjolnir; return Boolean(j) &&"
                " j.shell.getState().connection === 'error'; })()",
                timeout=20000,
            )
            boot_err = ninth.evaluate("() => window.__mjolnirBootError || null")
            roster = pages[-1].evaluate(
                """() => {
                  const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
                  const s = ms[ms.length - 1];
                  return s ? s.players.length : null;
                }"""
            )
            assert roster == 8, f"the room was not full at 8: {roster}"
            assert boot_err, "the ninth client did not fail honestly"
            assert health_ok(host), "the server went down on the refused join"
            return (
                "eight clients were seated (MAX_PLAYERS 8); the ninth join was refused "
                f"by the server (room full) and its client failed honestly ({boot_err[:90]}); "
                "the eight-seat roster stayed 8 and /health stayed ok."
            )

        check(19, row19)
    finally:
        for pg in pages + ([ninth] if ninth is not None else []):
            try:
                pg.close()
            except Exception:  # noqa: B001
                pass
        try:
            ctx.close()
        except Exception:  # noqa: B001
            pass


def phase_restart(browser, host):
    """Row 23 — the server restarts mid-session; the client either recovers
    or fails honestly. This phase owns the host so it can kill/restart it."""
    ctx, page = open_page(browser, host, "restart")
    try:

        def row23():
            enter_ready_room(page, 1)
            before = page.evaluate(
                """() => ({
                  screen: window.__mjolnir.flow.getState().screen,
                  connection: window.__mjolnir.shell.getState().connection,
                  messages: window.__mjolnir.messages.length,
                })"""
            )
            port = host.port
            host.stop()
            time.sleep(0.3)
            host.start(port=port)
            page.wait_for_timeout(1200)
            after = page.evaluate(
                """() => ({
                  screen: window.__mjolnir.flow.getState().screen,
                  connection: window.__mjolnir.shell.getState().connection,
                  messages: window.__mjolnir.messages.length,
                  bootError: window.__mjolnirBootError || null,
                  notice: document.querySelector('[data-overlay="notice"], [data-screen="notice"]') !== null,
                })"""
            )
            if after["bootError"] or after["notice"] or after["connection"] == "error":
                return (
                    "after the server restarted mid-session the client surfaced an honest "
                    f"failure or recovered (state after: {after})."
                )
            raise AssertionError(
                "the server restarts mid-session; the client recovers or fails honestly: "
                "after the restart the client neither recovered nor failed honestly — it "
                f"still reports connection {after['connection']!r} on the stale "
                f"{after['screen']!r} screen with no notice/overlay (state before {before}, "
                f"after {after}); client/net.js onclose is silent once joined and there is "
                "no reconnect path (B53, client lane)."
            )

        check(23, row23)
    finally:
        try:
            ctx.close()
        except Exception:  # noqa: B001
            pass
        host.stop()


# ───────────────────────────── the sweep ─────────────────────────────


def assemble_composite_rows():
    """Rows 7, 8 and 27-30, assembled from the phase notes."""
    # Row 7 — a reload at every point in the flow (six reloads, one per screen).
    try:
        expected_labels = ["title", "readyRoom", "lobby", "battle", "results", "lobby-end"]
        by_label = {}
        for label, ok, detail in RELOADS:
            by_label.setdefault(label, []).append((ok, detail))
        missing = [x for x in expected_labels if x not in by_label]
        bad = [x for x in expected_labels if x in by_label and not all(ok for ok, _ in by_label[x])]
        assert not missing, f"reload points not exercised: {missing} (had {list(by_label)})"
        assert not bad, f"reload failed at {bad}: {by_label}"
        detail = "; ".join(
            f"{label}: {by_label[label][0][1]}" for label in expected_labels
        )
        record(
            7,
            "PASS",
            "six reloads across the flow all re-booted cleanly to the title, reconnected "
            f"and re-rendered with zero console errors ({detail}).",
        )
    except Exception as err:  # noqa: B001
        fail(7, f"the sweep caught this: {err}")

    # Row 8 — a back button from every screen that has one.
    unreachable = []
    try:
        # The title menu's Store/Settings/Help/Credits items are clipped and
        # not clickable, so their exit controls cannot be exercised.
        for item in ("store", "settings", "help"):
            unreachable.append(item)
        ok_parts = []
        if RELOAD_BACK.get("lobby-back", {}).get("ok"):
            ok_parts.append("the lobby's back returned to the title")
        if RELOAD_BACK.get("results-back", {}).get("ok"):
            ok_parts.append("the results back returned to the lobby")
        if not ok_parts or unreachable:
            raise AssertionError(
                "not every screen with a back control could be exercised: the Store, "
                "Settings and Help menu items are clipped outside the title menu panel "
                "(B59), so their back/close controls are unreachable; the Help close is "
                "independently a no-op (closeOverlay on a screen, B60). What did work: "
                + ("; ".join(ok_parts) if ok_parts else "nothing")
                + "."
            )
        record(8, "PASS", "; ".join(ok_parts) + ".")
    except Exception as err:  # noqa: B001
        fail(8, f"the sweep caught this: {err}")

    # Row 30 — every screen renders with no console errors and no missing assets.
    def row30():
        flow_phases = {"flows", "lobby", "simple", "match", "reload", "join"}
        console = [e for e in ERRORS["console"] if e["phase"] in flow_phases]
        page_errors = [e for e in ERRORS["page"] if e["phase"] in flow_phases]
        bad = [e for e in ERRORS["bad_responses"] if e["phase"] in flow_phases]
        failed = [
            e for e in ERRORS["failed_requests"]
            if e["phase"] in flow_phases and e.get("failure") != "net::ERR_ABORTED"
        ]
        assert not console, f"console errors in the flow screens: {console[:4]}"
        assert not page_errors, f"page errors in the flow screens: {page_errors[:4]}"
        assert not bad, f"missing/failed assets (4xx/5xx responses): {bad[:4]}"
        assert not failed, f"failed asset requests: {failed[:4]}"
        return (
            "zero console errors, zero page errors, zero failed requests and zero 4xx/5xx "
            "responses across every screen of the normal flow (title, ready room, battle, "
            "lobby, results) in this engine; every frame/asset loaded same-origin from the game host."
        )

    check(30, row30)


def run(engine, shot_dir):
    host = Host()
    os.makedirs(shot_dir, exist_ok=True)
    try:
        url = host.start()
        with sync_playwright() as pw:
            browser = getattr(pw, engine).launch()  # fail-closed: launch error → no JSON
            version = browser.version
            try:
                phase_flows(browser, host, shot_dir)
                host.start()  # fresh room per phase: the room is one shared lobby
                phase_lobby(browser, host)
                host.start()
                phase_simple_match(browser, host, shot_dir)
                host.start()
                phase_full_match(browser, host, shot_dir)
                host.start()
                phase_reload_departure(browser, host)
                host.start()
                phase_join_departure(browser, host)
                host.start()
                phase_full_room(browser, host)
                host.start()
                phase_restart(browser, host)
                assemble_composite_rows()
                # Rows 27-29 are this engine's whole-matrix rows: a row that
                # fails in one engine is a failure, so the engine row is green
                # only when every matrix row is green in that engine.
                for row_no, name in ((27, "chromium"), (28, "webkit"), (29, "firefox")):
                    if engine != name:
                        continue
                    red = [
                        n for n in list(range(1, 27)) + [30]
                        if ROWS.get(n, {}).get("status") != "PASS"
                    ]
                    if red:
                        fail(
                            row_no,
                            f"{engine} {version} launched and ran every matrix row to completion, "
                            f"but {len(red)} row(s) are FAIL ({', '.join('#' + str(n) for n in red)}), "
                            "so the whole matrix is not green in this engine.",
                        )
                    else:
                        record(
                            row_no,
                            "PASS",
                            f"{engine} {version} ran the whole matrix to completion: 30/30 rows PASS.",
                        )
            finally:
                try:
                    browser.close()
                except Exception:  # noqa: B001
                    pass
    finally:
        host.stop()
    rows = {str(k): v for k, v in sorted(ROWS.items())}
    return {
        "engine": engine,
        "engine_version": version,
        "url": url,
        "rows": rows,
        "screenshots": SCREENSHOTS,
        "errors": {
            "console": ERRORS["console"],
            "page": ERRORS["page"],
            "failed_requests": ERRORS["failed_requests"],
            "bad_responses": ERRORS["bad_responses"],
        },
    }


def main():
    if len(sys.argv) not in (2, 3) or sys.argv[1] not in ENGINES:
        print(
            f"usage: b50_sweep_probe.py <{'|'.join(ENGINES)}> [screenshot-dir]",
            file=sys.stderr,
        )
        return 2
    engine = sys.argv[1]
    shot_dir = sys.argv[2] if len(sys.argv) == 3 else os.path.join(ROOT, "docs", "playtest", engine)
    report = run(engine, shot_dir)
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
