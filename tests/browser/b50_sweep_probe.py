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
# declared by the server's shared/damage.js winnerOf, B51). B62: the power
# column is the UI 0..100 percent (the server converts via nativePower), the
# inverse adapter of the old native-P plans; the 19-shot match is unchanged.
MATCH_TANK = 1
PLANS = {
    0: [
        (46, 16), (15, 0), (38, 22), (25, 1), (39, 22),
        (50, 11), (38, 16), (15, 0), (26, 18), (15, 0),
    ],
    1: [
        (41, 16), (15, 0), (42, 20), (15, 2), (46, 22),
        (41, 18), (20, 18), (15, 0), (50, 20), (15, 2),
    ],
}

# ───────────────────────────── bookkeeping ─────────────────────────────

ROWS = {}  # int -> {"status": "PASS"|"FAIL", "evidence": str}
ERRORS = {"console": [], "page": [], "failed_requests": [], "bad_responses": []}
RELOADS = []  # [(label, ok, detail)] — row 7's six reload points
RELOAD_BACK = {}  # row 8's observed back-button results
BACKS = {}  # row 8's per-screen back/close results: store/settings/help/credits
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
            wind: s.wind ? { force: s.wind.force, angle: s.wind.angle } : null,
            players: s.players.map((p) => ({
              slot: p.slot, id: p.id, displayName: p.displayName,
              typeId: p.typeId, delay: p.delay, hp: p.hp,
              ready: p.ready, alive: p.alive,
              item: p.item ?? null,
              items: Array.isArray(p.items) ? p.items : [],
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
            itemId: w.getAttribute('data-item-id') || "",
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

    # Row 2 — title → Store → back (B56: the Store's Back returns to the lobby).
    def row2():
        reason = click_menu_item(page, "store")
        assert reason is None, reason
        wait_screen(page, "store")
        assert page.locator('[data-action="back"]').count() > 0, "the Store has no back control"
        page.locator('[data-action="back"]').first.click(timeout=5000)
        wait_screen(page, "roomList")
        # The lobby has its own back to the title, which row 8 also covers.
        page.locator('[data-action="back"]').first.click(timeout=5000)
        wait_screen(page, "title")
        BACKS["store"] = {"ok": True, "detail": "Store back → lobby (roomList)"}
        return (
            "title → Store → back: the Store opens from the title menu and its back "
            "button returns to the lobby (roomList, B56); the lobby's back returns to "
            "the title (Playwright real click)."
        )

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
        reason = click_menu_item(page, "settings")
        assert reason is None, reason
        wait_screen(page, "settings")
        after = page.locator('[data-setting="sound.muted"]').first.get_attribute("aria-pressed")
        assert before != after and after == "true", (
            f"the setting did not persist across the reload: {before} → {after}"
        )
        page.locator('[data-action="back"]').first.click(timeout=5000)
        wait_screen(page, "title")
        BACKS["settings"] = {"ok": True, "detail": "Settings back → title"}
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
                f"the help screen lists {count} key bindings, but its close control did not "
                f"return to the title (flow state {flow})."
            )
        BACKS["help"] = {"ok": True, "detail": "Help close → title"}
        return f"title → Help lists {count} key bindings → close returns to the title."

    check(4, row4)

    # Row 5 — Credits → back.
    def row5():
        reason = click_menu_item(page, "credits")
        assert reason is None, reason
        try:
            page.wait_for_selector('[data-credits="true"]', timeout=3000)
        except Exception:  # noqa: B001
            raise AssertionError(
                "the credits item was clicked but no [data-credits=\"true\"] panel appeared."
            )
        page.locator('[data-action="credits-close"]').first.click(timeout=5000)
        page.wait_for_function(
            "() => document.querySelector('[data-credits=\"true\"]') === null", timeout=5000
        )
        wait_screen(page, "title")
        BACKS["credits"] = {"ok": True, "detail": "Credits close → title"}
        return "title → Credits opens and its close control dismisses the panel, returning to the title."

    check(5, row5)

    # Row 6 — Exit closes the tab cleanly (or shows B52's documented hosted-tab
    # exit notice and disconnects when the browser refuses a script-close).
    def row6():
        page.evaluate(
            """() => {
              window.__b50closeCalls = 0;
              const original = window.close.bind(window);
              window.close = function () {
                window.__b50closeCalls += 1;
                try { return original(); } catch (err) { return undefined; }
              };
            }"""
        )
        try:
            page.locator('[data-menu-item="exit"]').first.click(timeout=2500)
        except Exception:  # noqa: B001 — the click may close the tab in some engines
            pass
        page.wait_for_timeout(500)
        closed = False
        try:
            closed = page.is_closed()
        except Exception:  # noqa: B001
            closed = True
        if closed:
            return "title → Exit closed the tab cleanly (window.close() closed the page)."
        outcome = page.evaluate(
            """() => {
              const notice = document.querySelector('[data-panel="exit-notice"]');
              const root = document.querySelector('[data-screen="title"]');
              const node = window.__mjolnir;
              return {
                closeCalls: window.__b50closeCalls || 0,
                titleExited: root ? root.getAttribute('data-exited') : null,
                notice: notice ? {
                  text: notice.textContent.trim(),
                  exited: notice.getAttribute('data-exited'),
                  role: notice.getAttribute('role'),
                } : null,
                connection: node && node.shell ? node.shell.getState().connection : null,
                wsGone: !(node && node.net && node.net.ws),
              };
            }"""
        )
        assert outcome["notice"] is not None, (
            "title → Exit did not close the tab and showed no exit notice "
            f"(closeCalls={outcome['closeCalls']}, outcome={outcome}); the documented "
            "hosted-tab exit notice [data-panel=\"exit-notice\"] is missing."
        )
        assert outcome["titleExited"] == "true", (
            f"the title did not render data-exited='true': {outcome}"
        )
        assert outcome["closeCalls"] >= 1, f"window.close() was never called: {outcome}"
        assert outcome["connection"] != "connected" or outcome["wsGone"], (
            f"the client stayed connected after Exit: {outcome}"
        )
        return (
            "title → Exit called window.close() (the browser refused to close the hosted tab) "
            "and the client showed the documented exit notice ([data-panel=\"exit-notice\"], "
            f"data-exited=true, window.close calls {outcome['closeCalls']}) and disconnected "
            "cleanly."
        )

    check(6, row6)

    # Row 7 — reload at the title.
    try:
        reload_to_title(page, "title")
    except Exception:  # noqa: B001 — recorded in RELOADS; row 7 assembles the verdict
        pass

    try:
        ctx.close()
    except Exception:  # noqa: B001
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
    """Rows 9, 10, 11, 12, 13, 14, 15, 25 plus the room and battle
    screenshots: a two-player match (Bastion vs Sweep) with the live rules —
    a default Sweep pass, a Bastion miss, an out-of-band self-splash, a
    Bastion hit on the opponent, and an in-band Sweep self-splash."""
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

        initial_state = last_turn_state(page1)
        placements = page1.evaluate(
            """async () => {
              const terrain = await import('/shared/terrain.js');
              const dmg = await import('/shared/damage.js');
              const pl = terrain.assignSpawnPositions(
                terrain.DEFAULT_MAP.id, 2, 'ordered', 0).placements;
              return {
                placements: pl.map((p) => ({ x: p.x, y: p.y })),
                radius: dmg.DAMAGE_CONSTANTS.blast.radius,
              };
            }"""
        )
        shot_log = []  # one dict per shot

        def client_hp():
            return {
                "page1": page1.evaluate(
                    """() => window.__mjolnir.shell.getState().players.map(
                         (p) => ({ slot: p.slot, hp: p.hp, items: Array.isArray(p.items)
                           ? p.items.map((i) => i.id) : [] }))"""
                ),
                "page2": page2.evaluate(
                    """() => window.__mjolnir.shell.getState().players.map(
                         (p) => ({ slot: p.slot, hp: p.hp, items: Array.isArray(p.items)
                           ? p.items.map((i) => i.id) : [] }))"""
                ),
            }

        def fire_current(expected_slot, label, drive=None, wrapper=False, expect_item=None):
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
                if expect_item is not None:
                    assert got.get("itemId") == expect_item, (
                        f"{label}: the selected item was lost before Fire: {got}"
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
            other = last_turn_state(pages[1 - slot])
            shot_log.append(
                {
                    "slot": slot,
                    "label": label,
                    "typeId": next(p["typeId"] for p in state["players"] if p["slot"] == slot),
                    "events": events,
                    "state": state,
                    "other_state": other,
                    "client_hp": client_hp(),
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

        # Shot 2 — Bastion (slot 0) aims at (10°, 50%) and misses the opponent.
        fire_current(0, "shot2 bastion miss", drive=(10, 50))
        # Shot 3 — Sweep (slot 1) aims at (90°, 100%): in the clamp, outside
        # the true-angle band (35..65), and self-splashes.
        fire_current(1, "shot3 sweep out-of-band", drive=(90, 100))
        # Shot 4 — Bastion (slot 0) aims at (25°, 60%): in-band and lands in
        # Sweep's blast radius (the server converted the UI percent, B62).
        fire_current(0, "shot4 bastion hit", drive=(25, 60))

        # Row 11 — a shot that hits, and a shot that misses.
        def row11():
            miss = next(s for s in shot_log if s["label"].startswith("shot2"))
            hit = next(s for s in shot_log if s["label"].startswith("shot4"))
            miss_dmg = next((e for e in miss["events"] if e.get("type") == "damage"), None)
            assert miss_dmg is None or not miss_dmg.get("hits"), (
                f"the miss shot reported damage: {miss_dmg}"
            )
            hit_dmg = next((e for e in hit["events"] if e.get("type") == "damage"), None)
            assert hit_dmg and hit_dmg.get("hits"), "the hit shot reported no damage"
            hit_opp = next((h for h in hit_dmg["hits"] if h.get("slot") == 1), None)
            assert hit_opp is not None, f"the hit shot did not damage the opponent: {hit_dmg}"
            assert hit_opp["damage"] > 0 and hit_opp["hpAfter"] < hit_opp["hpBefore"], (
                f"the opponent's HP did not drop: {hit_opp}"
            )
            shot_ev = next(e for e in hit["events"] if e.get("type") == "shot")
            target = placements["placements"][1]
            distance = (
                (target["x"] - shot_ev["landing"]["x"]) ** 2
                + (target["y"] - shot_ev["landing"]["y"]) ** 2
            ) ** 0.5
            assert distance <= placements["radius"], (
                f"the hit landed {distance:.1f} px from the opponent, outside the "
                f"{placements['radius']} px blast radius"
            )
            for key in ("page1", "page2"):
                seen = next(p for p in hit["client_hp"][key] if p["slot"] == 1)
                assert abs(seen["hp"] - hit_opp["hpAfter"]) < 1e-6, (
                    f"{key} shows slot 1 HP {seen['hp']}, server says {hit_opp['hpAfter']}"
                )
            miss_shot = next(e for e in miss["events"] if e.get("type") == "shot")
            return (
                "a shot that hits and a shot that misses with the mounted controls: the "
                f"Bastion miss (10°, 50%) landed at "
                f"({miss_shot['landing']['x']:.1f}, {miss_shot['landing']['y']:.1f}) with no "
                "damage event and no HP change; the Bastion hit (25°, 60%) landed "
                f"({shot_ev['landing']['x']:.1f}, {shot_ev['landing']['y']:.1f}), "
                f"{distance:.1f} px from the opponent (inside the {placements['radius']} px "
                f"blast radius), dealt {hit_opp['damage']:.2f} damage to slot 1 (HP "
                f"{hit_opp['hpBefore']:.1f}→{hit_opp['hpAfter']:.1f}), and both clients' "
                "HP readouts show the server's post-hit HP."
            )

        check(11, row11)

        # Row 13 — the delay economy: the turn order follows the cells.
        # Uses the four shots before the item shot, so each delay deduction is
        # the plain S1 shot cost (no item term).
        def row13():
            base = shot_log[:4]
            states = [initial_state] + [s["state"] for s in base]
            assert len(base) == 4, f"expected four base shots, got {len(base)}"
            start = states[0]
            assert start["order"] == [1, 0], (
                f"the lower baseDelay cell (Sweep 480 < Bastion 520) did not fire first: "
                f"{start['order']}"
            )
            assert start["order"][0] == start["activeSlot"], (
                f"the initial order head is not the active slot: {start}"
            )
            type_ids = sorted({p["typeId"] for p in start["players"]})
            costs = page1.evaluate(
                """async (typeIds) => {
                  const d = await import('/shared/delay.js');
                  return Object.fromEntries(typeIds.map((t) => [t, d.shotDelayCost(t, 'S1')]));
                }""",
                type_ids,
            )
            def delays(state):
                return {p["slot"]: p["delay"] for p in state["players"]}
            def order_of(state):
                return list(state["order"])
            rotations = 0
            prev = start
            trail = []
            for entry in base:
                assert entry["slot"] == prev["activeSlot"], (
                    f"shot {entry['label']} fired by slot {entry['slot']} but active was "
                    f"{prev['activeSlot']}"
                )
                cur = entry["state"]
                assert cur["order"][0] == cur["activeSlot"], (
                    f"the head of the order is not the active slot: {cur}"
                )
                shooter = entry["slot"]
                type_id = next(p["typeId"] for p in prev["players"] if p["slot"] == shooter)
                cost = costs[str(type_id)]
                before_d = delays(prev)
                after_d = delays(cur)
                for slot in (0, 1):
                    expected = (
                        max(0, before_d[slot] - cost) if slot == shooter else before_d[slot]
                    )
                    assert after_d[slot] == expected, (
                        f"slot {slot} delay {before_d[slot]}→{after_d[slot]} is not the "
                        f"{cost} S1 shot cost (saturating at 0)"
                    )
                if order_of(cur)[0] != order_of(prev)[0]:
                    rotations += 1
                trail.append(after_d)
                prev = cur
            assert rotations >= 2, (
                f"the turn head did not rotate across the shots: {rotations}"
            )
            trail_text = " → ".join(
                f"[{list(d.values())}]" for d in [delays(start)] + trail
            )
            return (
                "the turn order follows the delay cells: initial order [1,0] because "
                "Sweep's baseDelay 480 < Bastion's 520; every turn:state's head is the "
                f"active slot; the order rotated {rotations} times as each S1 shot deducted "
                f"its table cost (slot delays {trail_text}, saturating at 0, B44's "
                "no-underflow rule)."
            )

        check(13, row13)

        # Shot 5 — Sweep (slot 1) fires an in-band self-splash at (45°, 20%);
        # the server resolves it with the shared rule (no item used here —
        # the item path is row 16 in its own phase below).
        fire_current(1, "shot5 sweep in-band", drive=(45, 20))

        # Row 12 — the true-angle band: an in-band shot and an out-of-band shot differ.
        def row12():
            in_shot = next(s for s in shot_log if s["label"].startswith("shot5"))
            out_shot = next(s for s in shot_log if s["label"].startswith("shot3"))
            ev_in = next(e for e in in_shot["events"] if e.get("type") == "damage")
            shot_in = next(e for e in in_shot["events"] if e.get("type") == "shot")
            ev_out = next(e for e in out_shot["events"] if e.get("type") == "damage")
            shot_out = next(e for e in out_shot["events"] if e.get("type") == "shot")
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
            id_in = next(p["id"] for p in in_shot["state"]["players"] if p["slot"] == 1)
            id_out = next(p["id"] for p in out_shot["state"]["players"] if p["slot"] == 1)
            in_hit = next(h for h in ev_in["hits"] if h["id"] == id_in)
            out_hit = next(h for h in ev_out["hits"] if h["id"] == id_out)
            assert computed["inBand"] is True and computed["outBand"] is False, (
                f"the table bands are not as expected: {computed}"
            )
            assert abs(in_hit["damage"] - computed["fullIn"]) < 1e-6, (
                f"the in-band shot did not use the full blast rule: {in_hit['damage']} vs {computed['fullIn']}"
            )
            assert abs(out_hit["damage"] - computed["expectedOut"]) < 1e-6, (
                f"the out-of-band shot did not use the false-angle multiplier: {out_hit['damage']} vs {computed['expectedOut']}"
            )
            assert in_hit["damage"] != out_hit["damage"], (
                "the in-band and out-of-band shots dealt identical damage"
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

        # Row 14 — the wind changes between turns.
        def row14():
            states = [initial_state] + [s["state"] for s in shot_log]
            winds = [st.get("wind") for st in states]
            assert all(
                w and isinstance(w.get("force"), int) and isinstance(w.get("angle"), int)
                for w in winds
            ), f"the turn:state frames do not all carry a wind: {winds}"
            assert len(winds) >= 5, f"expected the match start plus five turns, got {len(winds)}"
            changes = [
                winds[i] for i in range(1, len(winds)) if winds[i] != winds[i - 1]
            ]
            assert len(changes) == len(winds) - 1, (
                f"the wind did not change on every turn: {winds}"
            )
            hud = page1.evaluate(
                """() => ({
                  shellWind: window.__mjolnir.shell.getState().wind ?? null,
                  headingForce: document.querySelector('[data-role="wind-heading"]')
                    ? document.querySelector('[data-role="wind-heading"]').getAttribute('data-force')
                    : null,
                  headingText: document.querySelector('[data-role="wind-heading"]')
                    ? document.querySelector('[data-role="wind-heading"]').textContent
                    : null,
                  phrase: document.querySelector('[data-role="wind-phrase"]')
                    ? document.querySelector('[data-role="wind-phrase"]').textContent
                    : null,
                })"""
            )
            last = winds[-1]
            assert hud["shellWind"] == last, (
                f"the client shell wind {hud['shellWind']} != the server's last wind {last}"
            )
            assert hud["headingForce"] == str(last["force"]), (
                f"the HUD wind heading reads force {hud['headingForce']}, server says {last['force']}"
            )
            wind_text = ", ".join(f"wind {w['force']}@{w['angle']}°" for w in winds)
            return (
                "the wind changes between turns and the live HUD renders the server's "
                f"wind: the seeded turn:state wind sequence changed every turn ({wind_text}); "
                f"the HUD's wind heading read {hud['headingText']!r} / {hud['phrase']!r}, "
                f"matching the server's final wind force {last['force']}."
            )

        check(14, row14)

        # Row 15 — the terrain keeps its craters across a whole match.
        def row15():
            before = page1.evaluate(
                "() => window.__mjolnir.shell.getState().craters.length"
            )
            page1.wait_for_timeout(400)
            after = page1.evaluate("() => window.__mjolnir.shell.getState().craters.length")
            assert before >= len(shot_log), (
                f"expected a crater per shot ({len(shot_log)}), got {before}"
            )
            assert after == before, f"craters did not persist across the turn: {before} → {after}"
            p2_after = page2.evaluate("() => window.__mjolnir.shell.getState().craters.length")
            assert p2_after == after, "the two clients disagree on the craters"
            return (
                f"craters accumulated across the {len(shot_log)} server-resolved shots "
                f"(0→{before}) and stayed {after} after the turn settled, on both "
                "clients — the terrain keeps its craters across the match "
                "(server-owned terrain frames only)."
            )

        check(15, row15)

        # Row 10 — two players take turns in one room (B49's subset).
        def row10():
            slots = [s["slot"] for s in shot_log]
            assert slots == [1, 0, 1, 0, 1], f"the active slots did not alternate: {slots}"
            p1 = last_turn_state(page1)
            p2 = last_turn_state(page2)
            assert p1["turn"] == p2["turn"] == len(shot_log), (
                f"the two clients disagree on the turn: {p1['turn']} vs {p2['turn']}"
            )
            assert p1["players"] == p2["players"], "the two clients disagree on the roster state"
            return (
                "two clients in one room took turns from the server's order: active "
                f"slots {'→'.join(str(s) for s in slots)} across {len(shot_log)} shots "
                "(slot 1 = Sweep / slot 0 = Bastion), both browsers share the same turn "
                f"counter ({p1['turn']}) and roster state."
            )

        check(10, row10)
    finally:
        for c in (ctx1, ctx2):
            try:
                c.close()
            except Exception:  # noqa: B001
                pass


def phase_item_use(browser, host):
    """Row 16 — a player has an item and uses it: Sweep selects its Empower
    starter item from the mounted HUD and fires it; the server applies the
    item's power bonus and delay term and consumes it (B64)."""
    ctx1, page1 = open_page(browser, host, "item")
    page1.wait_for_function(
        "() => window.__mjolnir.shell.getState().players.length === 1", timeout=15000
    )
    ctx2, page2 = open_page(browser, host, "item")
    pages = {0: page1, 1: page2}
    try:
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

        def row16():
            active = page1.evaluate("() => window.__mjolnir.shell.getState().activeSlot")
            assert active == 1, f"expected Sweep (slot 1) to be active first, got {active}"
            firing = pages[1]
            before = firing.evaluate(
                """() => {
                  const s = window.__mjolnir.shell.getState();
                  const active = s.players.find((p) => p.slot === s.activeSlot) || null;
                  const bar = document.querySelector('[data-element="itemBar"]');
                  const filled = [...document.querySelectorAll(
                    '[data-role="item-slot"][data-filled="true"]')].map(
                      (e) => e.getAttribute('data-item-id'));
                  const buttons = [...document.querySelectorAll(
                    '[data-role="item-button"]')].map((e) => e.getAttribute('data-item-id'));
                  return {
                    activeSlot: s.activeSlot,
                    activeItems: active && Array.isArray(active.items)
                      ? active.items.map((i) => i.id) : [],
                    barEmpty: bar ? bar.getAttribute('data-empty') : null,
                    filled,
                    buttons,
                  };
                }"""
            )
            assert "empower" in before["activeItems"], (
                f"the live room issued no item to the active player: {before}"
            )
            assert before["barEmpty"] == "false", f"the HUD item bar rendered empty: {before}"
            assert "empower" in before["filled"] and "empower" in before["buttons"], (
                f"the HUD did not render the Empower item slot/button: {before}"
            )
            initial_state = last_turn_state(page1)
            firing.locator('[data-role="item-button"][data-item-id="empower"]').first.click(timeout=8000)
            firing.wait_for_function(
                "() => { const w = document.querySelector('[data-family=\"aimWidget\"]');"
                " const b = document.querySelector('[data-role=\"item-button\"][data-item-id=\"empower\"]');"
                " return !!w && w.getAttribute('data-item-id') === 'empower' &&"
                " !!b && b.getAttribute('data-selected') === 'true'; }",
                timeout=8000,
            )
            selected = read_aim(firing)
            assert selected and selected["itemId"] == "empower", (
                f"selecting the item button did not set the aim itemId: {selected}"
            )
            got = drive_aim(firing, 45, 60)
            assert got and got["angle"] == 45 and got["power"] == 60, (
                f"the pointer aimed {got}, wanted 45/60"
            )
            assert got["itemId"] == "empower", (
                f"the selected item was lost before Fire: {got}"
            )
            click_fire(firing)
            for pg in (page1, page2):
                wait_shot(pg, 1)
            firing.wait_for_timeout(150)
            events = last_damage_events(firing)
            shot_ev = next(e for e in events if e.get("type") == "shot")
            expected = firing.evaluate(
                """async ({ typeId, percent, itemId }) => {
                  const b = await import('/shared/ballistics.js');
                  const d = await import('/shared/delay.js');
                  const items = await import('/shared/items.js');
                  const item = items.getItem(itemId);
                  const effect = items.applyItem(item, items.createItemState());
                  const base = b.nativePower(percent, b.forceMaxFor(typeId));
                  return {
                    base,
                    expected: Math.max(1, Math.round(base * (1 + effect.powerBonusFraction))),
                    powerBonus: effect.powerBonusFraction,
                    delayTerm: items.itemDelayTerm(item),
                    shotCost: d.shotDelayCost(typeId, 'S1'),
                  };
                }""",
                {"typeId": 5, "percent": 60, "itemId": "empower"},
            )
            assert shot_ev.get("itemId") == "empower", (
                f"the shot intent carried no itemId to the server: {shot_ev}"
            )
            assert shot_ev["nativePower"] == expected["expected"], (
                f"the item's power bonus did not scale native P: server "
                f"{shot_ev['nativePower']} vs expected {expected['expected']} "
                f"(base {expected['base']}, bonus {expected['powerBonus']})"
            )
            state1 = last_turn_state(page1)
            state2 = last_turn_state(page2)
            assert state1["players"] == state2["players"], (
                "the two clients disagree on the post-item roster state"
            )
            prev_delay = next(p["delay"] for p in initial_state["players"] if p["slot"] == 1)
            cur_delay = next(p["delay"] for p in state1["players"] if p["slot"] == 1)
            expected_delay = max(0, prev_delay - (expected["shotCost"] + expected["delayTerm"]))
            assert cur_delay == expected_delay, (
                f"the item's delay term was not applied: delay {prev_delay}→{cur_delay}, "
                f"expected {expected_delay} (shot {expected['shotCost']} + item "
                f"{expected['delayTerm']})"
            )
            for key, state in (("page1", state1), ("page2", state2)):
                shooter = next(p for p in state["players"] if p["slot"] == 1)
                other = next(p for p in state["players"] if p["slot"] == 0)
                assert shooter["items"] == [], (
                    f"{key}: the used item did not leave the shooter's inventory: "
                    f"{shooter['items']}"
                )
                assert [i["id"] for i in other["items"]] == ["empower"], (
                    f"{key}: the other player's item was disturbed: {other['items']}"
                )
            return (
                "the live room issued Empower (delay 150) to each player; the active "
                "Sweep's HUD rendered the item bar non-empty with one filled slot and an "
                f"Empower item button ({before['filled']}, {before['buttons']}); clicking "
                "the button set the aim widget's itemId to empower and it survived the "
                "pointer aim to 45°/60%; Fire sent itemId='empower' and the server "
                f"scaled native P {expected['base']}→{shot_ev['nativePower']} "
                f"(×{1 + expected['powerBonus']:.2f}), deducted the item's "
                f"{expected['delayTerm']} delay term with the {expected['shotCost']} shot "
                f"cost (delay {prev_delay}→{cur_delay}), consumed the item from slot 1's "
                "inventory and left slot 0's Empower untouched on both clients."
            )

        check(16, row16)
    finally:
        for c in (ctx1, ctx2):
            try:
                c.close()
            except Exception:  # noqa: B001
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
            RELOAD_BACK["results-back"] = {
                "ok": True,
                "detail": "the results back returned to the lobby (roomList)",
            }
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
            try:
                page.wait_for_function(
                    "() => { const j = window.__mjolnir;"
                    " return Boolean(j) && ("
                    "   (j.shell && j.shell.getState().connection !== 'connected') ||"
                    "   Boolean(window.__mjolnirBootError) ||"
                    "   document.querySelector('[data-overlay=\"notice\"]') !== null); }",
                    timeout=8000,
                )
            except Exception:  # noqa: B001 — the stale state below is the failure
                pass
            after = page.evaluate(
                """() => {
                  const j = window.__mjolnir;
                  const notice = document.querySelector('[data-overlay="notice"], [data-screen="notice"]');
                  const textEl = notice ? notice.querySelector('[data-role="notice-text"]') : null;
                  return {
                    screen: j && j.flow ? j.flow.getState().screen : null,
                    connection: j && j.shell ? j.shell.getState().connection : null,
                    canvasConnection: document.getElementById('game-canvas')
                      ? document.getElementById('game-canvas').dataset.connection : null,
                    messages: j && j.messages ? j.messages.length : null,
                    bootError: window.__mjolnirBootError || null,
                    notice: notice !== null,
                    noticeId: notice ? notice.getAttribute('data-notice-id') : null,
                    noticeSeverity: notice ? notice.getAttribute('data-notice-severity') : null,
                    noticeText: textEl ? textEl.textContent.trim() : null,
                    connectionError: j && typeof j.getConnectionError === 'function'
                      ? j.getConnectionError() : null,
                  };
                }"""
            )
            recovered = after["screen"] == "battle" and after["connection"] == "connected"
            failed_honestly = (
                after["connection"] == "disconnected"
                and after["notice"] is True
                and (after["noticeText"] or "").lower().find("connection to the server was lost") >= 0
            )
            if recovered or failed_honestly:
                return (
                    "after the server restarted mid-session the client "
                    + ("recovered into a live match" if recovered else "failed honestly")
                    + f" (state before {before}, after {after})."
                )
            raise AssertionError(
                "the server restarted mid-session; the client recovers or fails honestly: "
                "after the restart the client neither recovered nor surfaced an honest "
                f"failure — it reports connection {after['connection']!r} on screen "
                f"{after['screen']!r} with notice={after['notice']!r} "
                f"(noticeId={after['noticeId']!r}, text={after['noticeText']!r}, "
                f"connectionError={after['connectionError']!r}; state before {before})."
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
    try:
        required = [
            ("store", "the Store back returned to the lobby (roomList)", BACKS.get("store")),
            ("settings", "the Settings back returned to the title", BACKS.get("settings")),
            ("help", "the Help close returned to the title", BACKS.get("help")),
            ("credits", "the Credits close returned to the title", BACKS.get("credits")),
            ("lobby-back", "the lobby's back returned to the title", RELOAD_BACK.get("lobby-back")),
            ("results-back", "the results back returned to the lobby", RELOAD_BACK.get("results-back")),
        ]
        missing = [name for name, _, entry in required if not entry or not entry.get("ok")]
        if missing:
            raise AssertionError(
                "not every screen with a back/close control returned to its target: "
                f"missing/failed {missing}; observed "
                + "; ".join(f"{n}={e}" for n, _, e in required)
            )
        parts = [desc for _, desc, _ in required]
        record(8, "PASS", "; ".join(parts) + ".")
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
                phase_item_use(browser, host)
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
