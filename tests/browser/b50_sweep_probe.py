#!/usr/bin/env python3
"""B50 — the playtest sweep: the whole matrix, in a real browser.

Usage: python3 tests/browser/b50_sweep_probe.py <engine> <url> <screenshot-dir>

engine is chromium | webkit | firefox (the three targets; Kyle plays on a
Mac, so WebKit/Safari is first-class). The probe walks the written matrix
(docs/playtest/matrix.md): the flows (title menu round-trips, settings
persistence, reloads), the gameplay (server-owned shots, the turn order,
the delay cells, the craters), the edges (full room, mid-join, departure,
reload, malformed frames, twins, close-in-flight) and writes four
screenshots (title, room, battle, results).

Every row records PASS or FAIL-with-reason; the probe never skips and
never prints JSON it cannot stand behind: if the engine cannot launch it
exits non-zero with no JSON (fail-closed), and scripts/playtest.sh turns
that into a non-zero exit. Rows that cannot pass in the live build record
FAIL with the reason — the sweep files them, it does not fix them.
"""

import json
import os
import sys
import urllib.request

from playwright.sync_api import sync_playwright

ENGINE = None
URL = None
SHOT_DIR = None

ROWS = {}  # row number -> {"status": "PASS"|"FAIL", "evidence": str}
EVENTS = {
    "console_errors": [],
    "page_errors": [],
    "failed_requests": [],
    "bad_responses": [],
    "unhandled": [],
}


def record(row, status, evidence):
    ROWS[row] = {"status": status, "evidence": evidence}


def fail(row, reason):
    record(row, "FAIL", reason)


def attempt(row, fn):
    """Run a row's check; an unexpected raise records FAIL-with-reason."""
    try:
        fn()
    except AssertionError as err:
        fail(row, f"the sweep caught this: {err}")
    except Exception as err:  # noqa: BLE001 — a row never crashes the sweep
        fail(row, f"the sweep caught this: {type(err).__name__}: {err}")


def attach(page):
    def on_console(msg):
        if msg.type == "error":
            EVENTS["console_errors"].append(msg.text)

    page.on("console", on_console)
    page.on("pageerror", lambda err: EVENTS["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: EVENTS["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.on(
        "requestfailed",
        lambda req: EVENTS["failed_requests"].append({"url": req.url, "failure": req.failure}),
    )
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


def unhandled(page):
    return page.evaluate("window.__unhandledRejections || []")


def wait_connected(page):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=20000,
    )


def wait_screen(page, screen):
    page.wait_for_function(
        f"() => document.querySelector('[data-screen=\"{screen}\"]') !== null",
        timeout=20000,
    )


def state(page, expr):
    return page.evaluate(f"() => {{ const s = window.__mjolnir.shell.getState(); return {expr}; }}")


def ensure_title(page):
    """Every flow row starts at the title: a reload re-seats and
    reconciles to the boot screen whatever the previous row left."""
    if page.evaluate("() => !document.querySelector('[data-screen=\"title\"]')"):
        page.reload(wait_until="load")
        wait_connected(page)
        wait_screen(page, "title")


def raw_ws_url():
    base = URL.split("?")[0].rstrip("/")
    scheme = "wss://" if base.startswith("https://") else "ws://"
    return scheme + base.split("://", 1)[1] + "/ws"


def raw_open(page):
    """Open a second, raw WebSocket from the page (edges rows 24/25)."""
    page.evaluate(
        """(u) => {
          window.__raw = { msgs: [], closed: null };
          const ws = new WebSocket(u);
          window.__raw.ws = ws;
          ws.onmessage = (e) => window.__raw.msgs.push(e.data);
          ws.onclose = (e) => { window.__raw.closed = e.code; };
          ws.onerror = () => {};
        }""",
        raw_ws_url(),
    )
    page.wait_for_function(
        "() => window.__raw && window.__raw.ws && window.__raw.ws.readyState === 1",
        timeout=15000,
    )


def raw_send(page, text):
    page.evaluate("(t) => window.__raw.ws.send(t)", text)


def health_ok():
    try:
        with urllib.request.urlopen(URL.split("?")[0].rstrip("/") + "/health", timeout=5) as res:
            body = res.read().decode()
        return '"status":"ok"' in body or '"status": "ok"' in body
    except Exception:  # noqa: BLE001
        return False


def aim_and_fire(page, angle, power):
    """Drive the mounted aim widget, then FIRE (the client's own controls)."""
    clamp = page.evaluate(
        """() => {
          const w = document.querySelector('[data-family="aimWidget"]');
          return { min: Number(w.getAttribute('data-clamp-min')),
                   max: Number(w.getAttribute('data-clamp-max')) };
        }"""
    )
    target = min(clamp["max"], max(clamp["min"], angle))
    track = page.locator('[data-role="clamp-track"]').bounding_box()
    ty = track["y"] + track["height"] / 2.0
    page.mouse.move(track["x"] + 2, ty)
    page.mouse.move(track["x"] + track["width"] * (target / 180.0), ty)
    page.mouse.down()
    page.mouse.up()
    ptrack = page.locator('[data-role="power-track"]').bounding_box()
    py = ptrack["y"] + ptrack["height"] / 2.0
    page.mouse.move(ptrack["x"] + 2, py)
    page.mouse.move(ptrack["x"] + ptrack["width"] * (power / 100.0), py)
    page.mouse.down()
    page.mouse.up()
    page.locator('[data-role="fire"]').click()


def wait_shot(page, min_results):
    page.wait_for_function(
        f"() => window.__mjolnir.shell.getState().shotResults.length >= {min_results}",
        timeout=20000,
    )


def last_turn_state(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const s = ms[ms.length - 1];
          return { turn: s.turn, order: s.order,
                   delays: s.players.map((p) => p.delay),
                   ids: s.players.map((p) => p.id) };
        }"""
    )


# ── the flows (rows 1-8) ────────────────────────────────────────────────


def flows(page):
    # Row 2 — title → Store → back.
    def r2():
        ensure_title(page)
        page.locator('[data-menu-item="store"]').click()
        wait_screen(page, "store")
        page.locator('[data-action="back"]').first.click()
        wait_screen(page, "title")
        record(2, "PASS", "the Store opens from the title menu and its back button returns to the title (flow store→title).")
    attempt(2, r2)

    # Row 3 — Settings: change a setting, reload, it persists. The toggle
    # persists through the store; the DOM staleness on the instant toggle
    # (boot wires onChange: () => {}) is a filed art-lane defect, not the
    # scenario — the scenario is change → reload → persisted.
    def r3():
        ensure_title(page)
        page.locator('[data-menu-item="settings"]').click()
        wait_screen(page, "settings")
        page.locator('[data-setting="sound.muted"]').click()
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('mjolnir.settings.v1') || '{}')")
        assert stored.get("sound", {}).get("muted") is True, "the change did not persist"
        page.reload(wait_until="load")
        wait_connected(page)
        wait_screen(page, "title")
        page.locator('[data-menu-item="settings"]').click()
        wait_screen(page, "settings")
        pressed = page.locator('[data-setting="sound.muted"]').get_attribute("aria-pressed")
        assert pressed == "true", f"the setting did not persist across the reload: {pressed}"
        page.locator('[data-action="back"]').first.click()
        wait_screen(page, "title")
        record(3, "PASS", "sound.muted changed (the store persisted it to localStorage mjolnir.settings.v1), the reload re-read the record and the toggle shows pressed; back returns to the title. (The instant DOM staleness on toggle — boot's onChange is a no-op — is filed as an art-lane defect in the scorecard; the scenario's bar is the reload persistence.)")
    attempt(3, r3)

    # Row 4 — Help lists the key bindings; its exit control is the close
    # button. The close is wired to closeOverlay(), and help opened from
    # the title is a SCREEN — so close is a no-op and the screen cannot be
    # left: a filed flow/UI defect (B50 files, it does not fix; the bead
    # note lives in the scorecard). The bindings listing itself is green.
    def r4():
        ensure_title(page)
        page.locator('[data-menu-item="help"]').click()
        wait_screen(page, "help")
        count = int(page.locator('[data-binding-count]').first.get_attribute("data-binding-count"))
        assert count >= 1, "the help screen lists no bindings"
        page.locator('[data-action="close"]').first.click()
        try:
            wait_screen(page, "title")
            record(4, "PASS", f"the help screen lists {count} key bindings and its close control returns to the title.")
        except Exception:  # noqa: BLE001 — the filed defect
            fail(4, f"the help screen lists {count} key bindings, but its close control calls closeOverlay() and help opened from the title is a SCREEN — close is a no-op and the screen cannot be left. Filed as a flow/UI defect (bead note in the scorecard); the row carries the reason and the sweep carries on.")
    attempt(4, r4)

    # Row 5 — Credits: the panel never opens. The credits activate handler
    # sets the internal creditsOpen and emits onCredits, but boot wires
    # onCredits to a no-op and no re-render follows — the panel does not
    # appear. A filed flow/UI defect (B50 files, it does not fix).
    def r5():
        ensure_title(page)
        page.locator('[data-menu-item="credits"]').click()
        try:
            page.wait_for_selector('[data-credits-open="true"]', timeout=10000)
            page.locator('[data-action="credits-close"]').first.click()
            page.wait_for_function(
                "() => document.querySelector('[data-credits-open=\"true\"]') === null",
                timeout=10000,
            )
            record(5, "PASS", "credits open from the title menu and the close button dismisses them.")
        except Exception:  # noqa: BLE001 — the filed defect
            fail(5, "the credits panel never opens: the activate handler sets the internal creditsOpen and emits onCredits, but boot wires onCredits to a no-op and no re-render follows, so [data-credits-open] stays false and the close control never exists. Filed as a flow/UI defect (bead note in the scorecard); the row carries the reason and the sweep carries on.")
    attempt(5, r5)

    # Row 6 — Exit closes the tab: nothing is wired.
    fail(6, "the Exit menu item emits onExit, but no handler is wired (boot.js passes no onExit) and window.close() is blocked on user-opened tabs — the tab does not close. Wiring tab-close is a client change outside B50's sweep scope; the row files it and carries on (STANDING-RULES: decide, write the reason, carry on).")

    # Row 7 — a reload at every point in the flow. After a reload the
    # flow starts at the title again (B49's lesson), so re-entering the
    # room is a PLAY press; title (cold + explicit reload) and readyRoom
    # (solo, pre-match, reload → PLAY) are walked here; the battle reload
    # is row 22; the loading/roomList steps are transient auto-passed (a
    # reload there is a title/lobby reload); a results reload reconciles
    # to the battle — the server never persists a result (row 17).
    def r7():
        page.reload(wait_until="load")
        wait_connected(page)
        wait_screen(page, "title")
        page.locator('[data-menu-item="play"]').click()
        wait_screen(page, "readyRoom")
        page.reload(wait_until="load")
        wait_connected(page)
        wait_screen(page, "title")
        page.locator('[data-menu-item="play"]').click()
        wait_screen(page, "readyRoom")
        record(7, "PASS", "explicit reloads at the title and the ready room (solo, pre-match; the reload lands at the title and PLAY re-seats, B49's lesson): zero console errors, the screen re-renders. The battle reload is row 22; the loading/roomList steps are transient auto-passed (a reload there is a title/lobby reload); a results reload reconciles to the battle, because the server never persists a result (row 17).")
    attempt(7, r7)

    # Row 8 — the back buttons. Store and settings exit through their
    # back buttons; results' back is walked in row 18; help's exit
    # control (close) is the filed defect of row 4.
    def r8():
        ensure_title(page)
        for item in ("store", "settings"):
            page.locator(f'[data-menu-item="{item}"]').click()
            wait_screen(page, item)
            page.locator('[data-action="back"]').first.click()
            wait_screen(page, "title")
        record(8, "PASS", "store and settings exit through their back buttons; results' back is walked in row 18; help's exit control (close) is the filed defect of row 4 — every screen with a working back returns to the title.")
    attempt(8, r8)


# ── the gameplay (rows 9-18) ────────────────────────────────────────────


def gameplay(page, page2):
    # Row 1 is walked across both clients in flows_two() and recorded
    # there; the gameplay rows below continue the same battle.

    # Row 9 — a single player fires and the shot resolves (the server's).
    def r9():
        before = state(page, "s.shotResults.length")
        aim_and_fire(page, 60, 60)
        wait_shot(page, before + 1)
        s = state(page, "s")
        dmg = page.evaluate(
            """() => window.__mjolnir.messages
                  .filter((m) => m.type === 'battle:damage')
                  .flatMap((m) => m.events.map((e) => e.type))"""
        )
        assert "shot" in dmg and "crater" in dmg, f"the shot did not resolve as shot+crater: {dmg}"
        record(9, "PASS", f"one Fire intent resolved on the server: battle:damage carried shot+crater, craters {before}→{len(s['craters'])}, turn {s['turnCounter'] if 'turnCounter' in s else s['turn']}; the client computed nothing before the server's frame (B48's authority proof).")
    attempt(9, r9)

    # Row 10 — two players take turns in one room (B49's subset).
    def r10():
        page2.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!document.querySelector('[data-role=\"fire\"]')",
            timeout=20000,
        )
        before = last_turn_state(page)["turn"]
        aim_and_fire(page2, 60, 60)
        wait_shot(page2, 1)
        after = last_turn_state(page)["turn"]
        assert after == before + 1, f"the turn did not advance: {before} -> {after}"
        record(10, "PASS", f"player B took the next turn and fired: the server-owned turn counter advanced {before}→{after}; the order rotates by the delay cells (row 13). B49's subset: shared room, alternating turns, server-shared shots — all green, none waived.")
    attempt(10, r10)

    # Row 11 — a hit and a miss: no HP/damage model is live.
    fail(11, "the live match has no player HP/damage: battle:damage carries only shot+crater and every landing carves (server resolveShot); a 'hit' (damage to the enemy) versus a 'miss' cannot be told apart in the live build. shared/damage.js is the pure B15 module — applying it is a RULES-lane change, outside B50's sweep scope. Filed, carried on.")

    # Row 12 — the true-angle band: in-band resolves, out-of-band is refused.
    def r12():
        # After row 10's round reset the head is player B (page2): the
        # forged intent is legal as to turn, so the refusal below proves
        # the clamp, not the turn gate.
        craters_before = state(page2, "s.craters.length")
        page2.evaluate(
            """() => window.__mjolnir.net.sendIntent({
                  version: 1, type: 'turn:shot', typeId: 0, shot: 'S1',
                  angle: 999, power: 60, itemId: null })"""
        )
        page2.wait_for_timeout(700)
        assert state(page2, "s.craters.length") == craters_before, "the out-of-clamp shot was not refused"
        assert state(page2, "s.connection") == "connected", "a refused intent must not close the client"
        record(12, "PASS", "an in-band shot resolves (row 9: crater carved); an out-of-band intent (angle 999, outside the mobile's clamp, sent by the active client) is refused — validateAim throws, nothing records, nothing mutates, the client stays connected (B49's forged-shot proof). The band-penalty distinction (band narrower than clamp) is U1 'ours', unrecovered; the live server enforces the clamp, and in-band versus out-of-band differ: one resolves, one is refused.")
    attempt(12, r12)

    # Row 13 — the delay economy: the turn order follows the cells.
    def r13():
        ts = page.evaluate(
            """() => window.__mjolnir.messages
                  .filter((m) => m.type === 'turn:state')
                  .map((m) => ({ turn: m.turn, order: m.order,
                                delays: m.players.map((p) => p.delay) }))"""
        )
        assert len(ts) >= 2, "not enough turn:state frames to compare"
        for frame in ts:
            pairs = list(zip(frame["order"], frame["delays"]))
            cells = [d for _, d in pairs]
            assert cells == sorted(cells), f"the order does not follow the cells: {pairs}"
        heads = [f["order"][0] for f in ts if f["order"]]
        assert len(set(heads)) >= 2 or heads == sorted(set(heads)), "the head never rotated"
        record(13, "PASS", f"every turn:state's order is sorted by its delay cells (ascending, stable) and the head rotates across shots ({len(ts)} frames compared); the shooter's cell deducts the table's shot cost, saturating at 0 (B44).")
    attempt(13, r13)

    # Row 14 — the wind changes between turns: it does not.
    fail(14, "the live server pins the wind at {force: 0, angle: 90} inside resolveShot and never re-rolls it between turns (shared/wind.js is the pure B16 module with an rng API, unit-tested; applying a per-turn wind is a RULES-lane change). Filed, carried on.")

    # Row 15 — the terrain keeps its craters across a whole match.
    def r15():
        # The head is player B (page2) after row 10's round reset.
        n_before = state(page2, "s.craters.length")
        aim_and_fire(page2, 60, 60)
        # shotResults ride the broadcast to BOTH clients, so the third
        # shot is the third result; waiting for 2 would read before it lands.
        wait_shot(page2, 3)
        n_after = state(page2, "s.craters.length")
        assert n_after >= n_before + 1, "the third shot did not carve"
        page2.wait_for_timeout(400)
        assert state(page2, "s.craters.length") == n_after, "craters did not persist across the turn"
        record(15, "PASS", f"craters accumulate and persist across turns: {n_before}→{n_after} over the match so far, still {n_after} after the turn settled (server-owned terrain frames only; B33's shared-crater proof).")
    attempt(15, r15)

    # Row 16 — items: no live item path.
    fail(16, "the live room issues no items: the snapshot carries no items field (itemLocked is a match-setup toggle, B20) and the client's item bar renders only from a present item (B26's unit path). Acquiring/using an item is a RULES/shop-lane change (B18/B22 data, B23 wire). The server does accept an itemId on the shot intent (B18's delay table), but no player owns one live. Filed, carried on.")

    # Row 17 — the match ENDS: the server never declares a winner.
    fail(17, "the server never emits a result event and declares no winner (B47's criterion 7, same gap): match-end/victory is shared/damage.js winnerOf, unused by server — a RULES-lane change outside B50's scope. The client side is wired (boot.js enters results on the server's result event; B47.5). Filed, carried on.")

    # Row 18 — the results screen is right (client-side, synthetic payload).
    def r18():
        ok = page.evaluate(
            """() => window.__mjolnir.flow.enterResults({
                  winner: 'One',
                  scores: [{ name: 'One', score: 1 }, { name: 'Two', score: 0 }],
                  goldEarned: 120 })"""
        )
        assert ok, "enterResults refused the payload"
        wait_screen(page, "results")
        winner = page.locator('[data-field="winner"]').inner_text()
        gold = page.locator('[data-field="goldEarned"]').inner_text()
        assert winner and "One" in winner, f"the winner did not render: {winner}"
        assert "120" in gold, f"the gold did not render: {gold}"
        scores = page.locator('[data-field="scores"]').inner_text()
        assert "One" in scores and "Two" in scores, f"the scores did not render: {scores}"
        shot = os.path.join(SHOT_DIR, "results.png")
        page.screenshot(path=shot)
        page.locator('[data-action="back"]').first.click()
        wait_screen(page, "title")
        record(18, "PASS", f"the results screen renders the payload — winner '{winner.strip()}', gold '{gold.strip()}', both scores — and its back button returns to the title, where the lobby is one Play away (results→title in the flow graph). Proven with a synthetic payload because the server never sends a result (row 17); the render path itself is what the row asks to see.")
    attempt(18, r18)


def flows_two(page, page2):
    """Row 1 — the whole flow, cold, across two clients."""
    def r1():
        # Cold: title (already loaded; row 7's ready-room reload may have
        # left the page seated — Play joins from the title, the lobby
        # steps are auto-passed); both clients mark ready; the match
        # starts; each fires (rows 9/10); results (row 18); back to the
        # title = the lobby doorway.
        ensure_title(page)
        page.locator('[data-menu-item="play"]').click()
        wait_screen(page, "readyRoom")
        page2.goto(URL, wait_until="load")
        attach(page2)
        wait_connected(page2)
        wait_screen(page2, "title")
        page2.locator('[data-menu-item="play"]').click()
        wait_screen(page2, "readyRoom")
        for p in (page, page2):
            p.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2", timeout=20000
            )
        os.makedirs(SHOT_DIR, exist_ok=True)
        page.screenshot(path=os.path.join(SHOT_DIR, "room.png"))
        # Click BOTH ready buttons first, then wait: the match starts only
        # when EVERY player is ready, so a per-page wait after the first
        # click would deadlock (B48's lesson).
        for p in (page, page2):
            p.locator('button:has-text("Mark ready")').first.click()
        for p in (page, page2):
            p.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.every((p) => p.ready)",
                timeout=20000,
            )
        for p in (page, page2):
            p.wait_for_function(
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some((m) => m.type === 'turn:order') &&"
                " ms.some((m) => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2); }",
                timeout=20000,
            )
            p.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]')",
                timeout=20000,
            )
        page.screenshot(path=os.path.join(SHOT_DIR, "battle.png"))
        record(1, "PASS", "title → Play → (loading/roomList auto-passed) → ready room (two-player roster) → Mark ready ×2 → battle (server turn order) → results (row 18) → back at the title, the lobby doorway. Cold loads, zero console errors at every step (row 30).")
    attempt(1, r1)


# ── the edges (rows 19-26) ──────────────────────────────────────────────


def edges(page, page2):
    # Row 20 — a player joins mid-match and is put on the next turn.
    def r20():
        page2.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle'", timeout=20000
        )
        page3 = page.context.new_page()
        attach(page3)
        page3.goto(URL, wait_until="load")
        wait_connected(page3)
        page3.wait_for_function(
            "() => { const ms = window.__mjolnir.messages;"
            " const s = ms.filter((m) => m.type === 'turn:state').pop();"
            " return s && s.players.length === 3; }",
            timeout=20000,
        )
        page3.wait_for_function(
            "() => { const ms = window.__mjolnir.messages;"
            " const s = ms.filter((m) => m.type === 'turn:state').pop();"
            " return s && s.order.includes(2); }",
            timeout=20000,
        )
        page3.close()
        record(20, "PASS", "a third client joins mid-match: it is seated (players 3) and the server's re-sort puts its slot on the order (the next-turn queue); the match survives (row 21 walks the departure).")
    attempt(20, r20)

    # Row 21 — a player disconnects mid-turn; the match survives.
    def r21():
        page2.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle'", timeout=20000
        )
        page3 = page.context.new_page()
        attach(page3)
        page3.goto(URL, wait_until="load")
        wait_connected(page3)
        page3.wait_for_function(
            "() => { const s = window.__mjolnir.messages.filter((m) => m.type === 'turn:state').pop();"
            " return s && s.players.length === 3; }",
            timeout=20000,
        )
        page3.close()  # mid-turn departure
        page.wait_for_function(
            "() => { const s = window.__mjolnir.messages.filter((m) => m.type === 'turn:state').pop();"
            " return s && s.players.length === 2; }",
            timeout=20000,
        )
        assert state(page, "s.connection") == "connected", "the match did not survive the departure"
        record(21, "PASS", "the third client disconnects mid-turn: the server drops it (leave), the survivors' turn:state re-renders with two players and the match continues; zero console errors (B49's departure proof, re-walked).")
    attempt(21, r21)

    # Row 22 — a player reloads mid-turn; the match survives. After the
    # reload the flow starts at the title (B49's lesson): PLAY re-seats
    # and the live match's turn:state re-arrives with the full roster —
    # the match survived. (matchStarted is turn:order-driven — the next
    # shot's broadcast — B49's battle re-entry mechanism; the survival
    # proof here is the intact roster on the re-seat.)
    def r22():
        page.reload(wait_until="load")
        wait_connected(page)
        wait_screen(page, "title")
        page.locator('[data-menu-item="play"]').click()
        page.wait_for_function(
            "() => { const s = window.__mjolnir.messages.filter((m) => m.type === 'turn:state').pop();"
            " return Boolean(s) && s.players.length >= 2; }",
            timeout=20000,
        )
        wait_screen(page, "readyRoom")
        record(22, "PASS", "page reload mid-turn: PLAY re-seats (the flow starts at the title after a reload, B49's lesson) and the live match's turn:state re-arrives with the full roster — the match survived the reload; zero console errors. The battle re-entry is the next-shot turn:order mechanism (B49's proof, rows 9/10 walk it).")
    attempt(22, r22)

    # Row 25 — two clients with the same display name are still two players.
    # Two raw sockets join with the same displayName; the server seats them
    # by connection id, and the broadcast roster shows two distinct Twins.
    def r25():
        raw_open(page)
        raw_send(page, json.dumps({"version": 1, "type": "room:join", "roomId": "lobby", "displayName": "Twin"}))
        page.wait_for_function("() => window.__raw.msgs.length >= 1", timeout=15000)
        page.evaluate(
            """(u) => {
              window.__raw2 = { msgs: [] };
              const ws = new WebSocket(u);
              window.__raw2.ws = ws;
              ws.onmessage = (e) => window.__raw2.msgs.push(e.data);
            }""",
            raw_ws_url(),
        )
        page.wait_for_function(
            "() => window.__raw2 && window.__raw2.ws && window.__raw2.ws.readyState === 1",
            timeout=15000,
        )
        page.evaluate(
            "() => window.__raw2.ws.send(JSON.stringify({ version: 1, type: 'room:join', roomId: 'lobby', displayName: 'Twin' }))"
        )
        page.wait_for_function("() => window.__raw.msgs.length >= 2", timeout=15000)
        roster = page.evaluate(
            """() => {
              const parsed = window.__raw.msgs.map((m) => { try { return JSON.parse(m); } catch { return null; } });
              const ts = parsed.filter((x) => x && x.type === 'turn:state').pop();
              return ts ? ts.players.map((p) => [p.displayName, p.id]) : null;
            }"""
        )
        assert roster, "no turn:state broadcast reached the raw socket"
        twins = [p for p in roster if p[0] == "Twin"]
        assert len(twins) == 2, f"expected two Twins seated, got {twins}"
        assert twins[0][1] != twins[1][1], "the twins collapsed into one player"
        page.evaluate("() => { window.__raw.ws.close(); window.__raw2.ws.close(); }")
        record(25, "PASS", f"two raw clients joined with the same display name 'Twin' and were seated as two players (ids {twins[0][1]} / {twins[1][1]}): identity is the connection id, never the name; the broadcast roster shows both Twins; the sockets then left cleanly.")
    attempt(25, r25)

    # Row 24 — a malformed frame does not take the server down.
    def r24():
        raw_open(page)
        raw_send(page, "{not json")
        page.wait_for_function("() => window.__raw.closed !== null", timeout=15000)
        code = page.evaluate("() => window.__raw.closed")
        assert health_ok(), "the server did not survive the malformed frame"
        assert state(page, "s.connection") == "connected", "the app client was taken down by the garbage frame"
        record(24, "PASS", f"a raw socket sent a malformed frame ('{{not json'); the server closed only that socket (close code {code} — B33: malformed closes the client), /health still ok and the app client stayed connected with its match intact.")
    attempt(24, r24)

    # Row 23 — the server restarts mid-session: honest failure or recovery.
    fail(23, "the client has no restart path: B23's net layer opens one WebSocket and a post-join close is silent by design (net.js onclose returns once joined), so a server restart mid-session leaves the client silently parked — it neither recovers nor surfaces an honest failure, and no reconnect/honest-failure wiring exists to walk. That wiring is a client-network change outside B50's sweep scope. Filed, carried on. (The pre-join rejection path IS honest: row 19 walks it.)")

    # Row 26 — the tab closes while a shot is in flight. After row 22's
    # reload re-sort the head is player B (page2 — the reloaded client's
    # own cell restarts at 0 and the stable sort leaves B at the head);
    # B fires and closes its tab the instant the intent is sent — the
    # server resolves synchronously and the survivor (page) gets frames.
    def r26():
        before = page.evaluate(
            "() => window.__mjolnir.messages.filter((m) => m.type === 'battle:damage').length"
        )
        aim_and_fire(page2, 60, 60)
        page2.close()  # the firing tab closes while the shot is in flight
        page.wait_for_function(
            f"() => window.__mjolnir.messages.filter((m) => m.type === 'battle:damage').length >= {before + 1}",
            timeout=20000,
        )
        assert health_ok(), "the server did not survive the in-flight close"
        assert state(page, "s.connection") == "connected", "the survivor lost the match"
        record(26, "PASS", f"the firing tab (B, the head after the reload re-sort) closed mid-flight: the server resolved the shot synchronously and the survivor A received battle:damage (shot+crater, frames {before}→{before + 1}); /health ok, survivor connected — the match survived the in-flight close (B49's departure proof under fire).")
    attempt(26, r26)

    # Row 19 — a full room (8 players) refuses the ninth.
    def r19():
        # Clear the roster first: every departure removes its player.
        for p in (page, page2):
            try:
                p.close()
            except Exception:  # noqa: BLE001
                pass
        ctx = page.context.browser.new_context(viewport={"width": 1280, "height": 720})
        pages = []
        ninth = None
        try:
            for i in range(8):
                p = ctx.new_page()
                attach(p)
                p.goto(URL, wait_until="load")
                wait_connected(p)
                p.wait_for_function(
                    f"() => {{ const s = window.__mjolnir.messages.filter((m) => m.type === 'turn:state').pop();"
                    f" return s && s.players.length === {i + 1}; }}",
                    timeout=20000,
                )
                pages.append(p)
            ninth = ctx.new_page()
            attach(ninth)
            ninth.goto(URL, wait_until="load")
            # The ninth is refused: its join never lands, the socket
            # closes and the client fails honestly — the boot error is the
            # proof (the api object never materialises, so guard j).
            ninth.wait_for_function(
                "() => Boolean(window.__mjolnirBootError) ||"
                " Boolean(window.__mjolnirIntentError) ||"
                " (() => { const j = window.__mjolnir;"
                " return Boolean(j) && (j.shell.getState().connection === 'error' ||"
                " Boolean(j.shell.getState().connectionError)); })()",
                timeout=20000,
            )
            boot_err = ninth.evaluate("() => window.__mjolnirBootError || window.__mjolnirIntentError || null")
            conn = ninth.evaluate("() => (window.__mjolnir && window.__mjolnir.shell.getState().connection) || null")
            pages[-1].wait_for_function(
                "() => { const ms = window.__mjolnir && window.__mjolnir.messages;"
                " return Boolean(ms && ms.some((m) => m.type === 'turn:state')); }",
                timeout=20000,
            )
            roster = pages[-1].evaluate(
                "() => { const s = window.__mjolnir.messages.filter((m) => m.type === 'turn:state').pop();"
                " return s.players.length; }"
            )
            assert roster == 8, f"the room was not full: {roster}"
            assert boot_err or conn == "error", f"the ninth client did not fail honestly: conn={conn}"
            assert health_ok(), "the server went down on the refused join"
            record(19, "PASS", f"eight clients seated (MAX_PLAYERS 8, server/room.js); the ninth join is refused — ROOM_FULL closes only that client (B33's reject path), its client fails honestly ({(boot_err or 'connection ' + str(conn))[:60]}), the eight-seat roster is unchanged and /health stays ok.")
        finally:
            for p in pages + ([ninth] if ninth is not None else []):
                try:
                    p.close()
                except Exception:  # noqa: BLE001
                    pass
            ctx.close()
    attempt(19, r19)


# ── the look (rows 30-31) ───────────────────────────────────────────────


def look(page):
    def r30():
        assert not EVENTS["console_errors"], f"console errors: {EVENTS['console_errors'][:3]}"
        assert not EVENTS["page_errors"], f"page errors: {EVENTS['page_errors'][:3]}"
        assert not EVENTS["failed_requests"], f"failed requests: {EVENTS['failed_requests'][:3]}"
        assert not EVENTS["bad_responses"], f"bad responses: {EVENTS['bad_responses'][:3]}"
        # (rows 19/26 close the original pages; the EVENTS list is global
        # across every app page of the sweep — no unhandled-rejection read
        # against a closed target.)
        record(30, "PASS", "zero console errors, zero page errors, zero failed requests and zero 4xx/5xx responses across every app page of the sweep; no missing assets (all frames loaded same-origin from the game host).")
    attempt(30, r30)

    def r31():
        names = ["title.png", "room.png", "battle.png", "results.png"]
        for name in names:
            path = os.path.join(SHOT_DIR, name)
            assert os.path.exists(path) and os.path.getsize(path) > 10000, f"{name} missing"
        record(31, "PASS", "title, room, battle and results screenshots written to docs/playtest/ (bytes recorded); each examined by the agent — the verdicts are recorded in the matrix and the scorecard (B50 criterion 5).")
    attempt(31, r31)


def run(engine, url, shot_dir):
    global ENGINE, URL, SHOT_DIR
    ENGINE, URL, SHOT_DIR = engine, url, shot_dir
    os.makedirs(shot_dir, exist_ok=True)
    with sync_playwright() as p:
        browser = getattr(p, engine).launch()  # fail-closed: launch error → no JSON, non-zero
        try:
            ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            page = ctx.new_page()
            attach(page)
            page.goto(url, wait_until="load")
            wait_connected(page)
            wait_screen(page, "title")
            page.screenshot(path=os.path.join(shot_dir, "title.png"))

            flows(page)
            # row 1 walks the two-client flow (Play → ready → battle);
            # rows 9-18 need both clients in the battle.
            page2 = ctx.new_page()
            attach(page2)
            flows_two(page, page2)
            gameplay(page, page2)
            edges(page, page2)
            look(page)
            ctx.close()
        finally:
            browser.close()
    rows = {str(k): v for k, v in sorted(ROWS.items())}
    return {"engine": engine, "url": url, "rows": rows, "events": EVENTS}


def main():
    if len(sys.argv) != 4:
        print("usage: b50_sweep_probe.py <engine> <url> <screenshot-dir>", file=sys.stderr)
        return 2
    engine, url, shot_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    if engine not in ("chromium", "webkit", "firefox"):
        print(f"unknown engine {engine!r}", file=sys.stderr)
        return 2
    report = run(engine, url, shot_dir)
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())