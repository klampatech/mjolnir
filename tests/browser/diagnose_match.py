#!/usr/bin/env python3
"""diagnose_match.py — drive ONE real match and report what is TRUE or FALSE
about it. Not a scorecard: a diagnosis.

    python3 tests/browser/diagnose_match.py <url> <outdir>
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright


def open_page(browser, host, label):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    page = ctx.new_page()
    page.on("console", lambda m: print(f"    [{label} {m.type}] {m.text}"[:200]))
    page.on("pageerror", lambda e: print(f"    [{label} PAGEERROR] {e}"[:200]))
    page.goto(host, wait_until="domcontentloaded")
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'", timeout=20000)
    return ctx, page


def send_intent(page, t, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": t, "payload": payload})


def aim_attrs(page):
    return page.evaluate(
        """() => { const w = document.querySelector('[data-family="aimWidget"]');
          if (!w) return null;
          const a = {};
          for (const x of w.attributes) a[x.name] = x.value;
          return a; }""")


def set_aim(page, angle, power):
    """Drive the real angle track and power track with real pointer events."""
    def drag(role, target, lo, hi):
        track = page.locator(f'[data-role="{role}"]').first
        bb = track.bounding_box()
        if bb is None:
            return None
        frac = 0.0 if hi <= lo else max(0.0, min(1.0, (target - lo) / (hi - lo)))
        x = bb["x"] + bb["width"] * frac
        y = bb["y"] + bb["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y, steps=4)
        page.mouse.up()
        time.sleep(0.15)
        return aim_attrs(page)

    a = aim_attrs(page)
    if a is None:
        return None
    clamp_min = int(a.get("data-clamp-min", 0))
    clamp_max = int(a.get("data-clamp-max", 180))
    after_a = drag("clamp-track", angle, clamp_min, clamp_max)
    # B115: the power charges while the shot key is held (CHARGE_RATE
    # 50 %/s — 20 ms per percent); the key stays held so the caller's
    # release fires at the bar's value.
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
    return aim_attrs(page) or after_a


def hud_text(page):
    """Every piece of text in the HUD, by panel."""
    return page.evaluate(
        """() => {
          const out = {};
          const panels = document.querySelectorAll('[data-family], [data-role]');
          const seen = new Set();
          panels.forEach((p) => {
            const key = p.getAttribute('data-family') || p.getAttribute('data-role');
            if (!key || seen.has(key)) return;
            seen.add(key);
            const t = (p.innerText || '').trim().replace(/\\s+/g, ' ');
            if (t) out[key] = t.slice(0, 220);
          });
          return out;
        }""")


def player_list(page):
    """The turn-order / player-list rows as they are RENDERED."""
    return page.evaluate(
        """() => {
          const rows = document.querySelectorAll('[data-player-row], [data-turn-row], [data-role="turn-order"] li, [data-role="turn-order"] *');
          const out = [];
          rows.forEach((r) => {
            const t = (r.innerText || '').trim().replace(/\\s+/g, ' ');
            if (t && t.length < 200) out.push({ tag: r.tagName, role: r.getAttribute('data-role') || '', text: t });
          });
          return out;
        }""")


def turn(page):
    return page.evaluate(
        """() => { const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          return ms.length ? ms[ms.length-1] : null; }""")


def main():
    url, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    report = {}

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx1, p1 = open_page(browser, url, "p1")
        ctx2, p2 = open_page(browser, url, "p2")

        for pg in (p1, p2):
            pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
        for pg in (p1, p2):
            pg.wait_for_function("() => window.__mjolnir.flow.getState().screen === 'readyRoom'", timeout=15000)
            pg.wait_for_function("() => document.querySelectorAll('[data-player-index]').length === 2", timeout=15000)

        # ── TEAMS ────────────────────────────────────────────────────────
        report["teams_at_start"] = [
            p for p in (p1, p2)
        ]
        teams = p1.evaluate("() => window.__mjolnir.shell.getState().players.map((p)=>({slot:p.slot,team:p.team,typeId:p.typeId,name:p.displayName}))")
        report["teams_before_select"] = teams
        print("TEAMS before any choice:", teams)

        # p1 picks red, p2 picks violet — the way the original's room does.
        for pg, team in ((p1, "red"), (p2, "violet")):
            try:
                pg.locator(f'[data-team="{team}"]').first.click(timeout=3000)
                print(f"  clicked team {team}")
            except Exception as e:  # noqa: BLE001
                print(f"  NO team control for {team}: {str(e)[:90]}")
        report["team_controls_present"] = p1.evaluate(
            "() => Array.from(document.querySelectorAll('[data-team],[data-feature*=\"team\"]')).map(e=>e.getAttribute('data-team')||e.getAttribute('data-feature'))")

        send_intent(p1, "room:tankSelect", {"typeId": 1})
        send_intent(p2, "room:tankSelect", {"typeId": 2})
        for pg in (p1, p2):
            pg.wait_for_function(
                "() => { const ps = window.__mjolnir.shell.getState().players;"
                " return ps.length === 2 && ps.some((p)=>p.slot===0 && p.typeId===1)"
                " && ps.some((p)=>p.slot===1 && p.typeId===2); }", timeout=15000)
        for pg in (p1, p2):
            pg.locator('[data-feature="ready"] button').first.click(timeout=8000)
        for pg in (p1, p2):
            pg.wait_for_function("() => window.__mjolnir.shell.getState().players.every((p)=>p.ready)", timeout=15000)
            pg.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle'"
                " && !!document.querySelector('[data-role=\"fire\"]')", timeout=15000)
        time.sleep(1.0)

        report["teams_at_battle"] = p1.evaluate(
            "() => window.__mjolnir.shell.getState().players.map((p)=>({slot:p.slot,team:p.team,typeId:p.typeId}))")
        print("TEAMS at battle:", report["teams_at_battle"])
        t0 = turn(p1)
        report["turn0"] = t0
        report["hud0"] = hud_text(p1)
        report["player_list0"] = player_list(p1)
        print("HUD:", json.dumps(report["hud0"], indent=1)[:1400])
        print("PLAYER LIST:", json.dumps(report["player_list0"], indent=1)[:900])
        p1.screenshot(path=os.path.join(outdir, "battle.png"))

        # ── the aim widget's real controls ───────────────────────────────
        report["aim_attrs_before"] = aim_attrs(p1)
        report["aim_tracks"] = p1.evaluate(
            """() => ['clamp-track','power-track','angle','power'].map((r) => {
                 const e = document.querySelector('[data-role="'+r+'"]');
                 if (!e) return { role: r, missing: true };
                 const b = e.getBoundingClientRect();
                 return { role: r, box: [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)],
                          tag: e.tagName, text: (e.innerText||'').trim().slice(0,40) };
               })""")
        print("AIM TRACKS:", json.dumps(report["aim_tracks"], indent=1))

        # ── fire with a real angle and power ─────────────────────────────
        a = set_aim(p1, 45, 70)
        report["aim_after_set"] = a
        print("AIM after setting 45/70:", json.dumps(a)[:400] if a else None)
        p1.screenshot(path=os.path.join(outdir, "battle-aimed.png"))

        before = turn(p1)
        # B115: release the held shot key to fire at the bar's value.
        p1.keyboard.up("Space")
        time.sleep(3.0)
        after = turn(p1)
        report["turn_before_fire"] = before
        report["turn_after_fire"] = after
        report["damage_events"] = p1.evaluate(
            "() => window.__mjolnir.messages.filter((m)=>m.type==='battle:damage').map((m)=>m.events)")
        report["shot_results"] = p1.evaluate("() => window.__mjolnir.shell.getState().shotResults")
        report["craters"] = p1.evaluate("() => (window.__mjolnir.shell.getState().craters||[]).length")
        report["hud_after"] = hud_text(p1)
        report["player_list_after"] = player_list(p1)
        print("SHOT RESULTS:", json.dumps(report["shot_results"])[:700])
        print("DAMAGE:", json.dumps(report["damage_events"])[:700])
        p1.screenshot(path=os.path.join(outdir, "battle-after.png"))

        # ── can the SECOND player fire? ──────────────────────────────────
        second_can = p2.evaluate(
            "() => { const s = window.__mjolnir.shell.getState();"
            " const fire = document.querySelector('[data-role=\"fire\"]');"
            " const r = fire ? fire.getBoundingClientRect() : null;"
            " return { turn: s.turn, hasFire: !!fire, disabled: fire ? fire.disabled : null,"
            "  box: r ? [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)] : null }; }")
        report["second_player"] = second_can
        print("SECOND PLAYER:", second_can)

        with open(os.path.join(outdir, "diagnosis.json"), "w") as fh:
            json.dump(report, fh, indent=1, default=str)
        browser.close()
    print("wrote", outdir)


if __name__ == "__main__":
    main()
