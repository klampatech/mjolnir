#!/usr/bin/env python3
"""film_match.py — play ONE real match and film every step of it.

This is NOT a test. It is a camera. It drives the real client through a
real two-player match with real pointer input and saves a screenshot at
every interesting moment, plus a JSON trace of what the server said.

    python3 tests/browser/film_match.py <url> <outdir> [--shots N]
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

ROLE = "[data-role=\"fire\"]"
AIM = "[data-family=\"aimWidget\"]"


def wait_health(port, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        try:
            import urllib.request
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
                if b'"status":"ok"' in r.read():
                    return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.3)
    return False


def open_page(browser, host, label):
    ctx = browser.new_context(viewport={"width": 1280, "height": 720})
    page = ctx.new_page()
    page.on("console", lambda m: print(f"    [{label} console:{m.type}] {m.text}"[:220]))
    page.on("pageerror", lambda e: print(f"    [{label} PAGEERROR] {e}"[:220]))
    page.goto(host, wait_until="domcontentloaded")
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=20000,
    )
    return ctx, page


def send_intent(page, t, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": t, "payload": payload},
    )


def shot(page, outdir, name):
    os.makedirs(outdir, exist_ok=True)
    p = os.path.join(outdir, f"{name}.png")
    page.screenshot(path=p)
    print(f"  shot {name}")
    return p


def state(page):
    return page.evaluate("() => window.__mjolnir.shell.getState()")


def turn_state(page):
    return page.evaluate(
        "() => { const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');"
        " return ms.length ? ms[ms.length-1] : null; }"
    )


def read_aim(page):
    return page.evaluate(
        "() => { const w = document.querySelector('[data-family=\"aimWidget\"]');"
        " if (!w) return null;"
        " return { angle: Number(w.getAttribute('data-angle')),"
        " power: Number(w.getAttribute('data-power')),"
        " min: Number(w.getAttribute('data-min')), max: Number(w.getAttribute('data-max')),"
        " html: w.outerHTML.slice(0, 600) }; }"
    )


def aim_widget_dom(page):
    """Everything the aim widget tells the DOM about itself."""
    return page.evaluate(
        "() => { const w = document.querySelector('[data-family=\"aimWidget\"]');"
        " if (!w) return null;"
        " const out = { attrs: {}, texts: [], rects: {} };"
        " for (const a of w.attributes) out.attrs[a.name] = a.value;"
        " w.querySelectorAll('*').forEach((e) => {"
        "   const t = (e.textContent||'').trim();"
        "   if (t && t.length < 40) out.texts.push({tag:e.tagName, role:e.getAttribute('data-role')||'', text:t});"
        "   const r = e.getBoundingClientRect();"
        "   if (r.width>0 && r.height>0) out.rects[e.tagName+'.'+(e.getAttribute('data-role')||e.className||'')] ="
        "     [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];"
        " });"
        " return out; }"
    )


def main():
    url = sys.argv[1]
    outdir = sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    trace = {}

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx1, p1 = open_page(browser, url, "p1")
        ctx2, p2 = open_page(browser, url, "p2")

        # ── into the room ────────────────────────────────────────────────
        for pg in (p1, p2):
            pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
        for pg in (p1, p2):
            pg.wait_for_function("() => window.__mjolnir.flow.getState().screen === 'readyRoom'", timeout=15000)
            pg.wait_for_function("() => document.querySelectorAll('[data-player-index]').length === 2", timeout=15000)
        print("both in the ready room")
        shot(p1, outdir, "01-ready-room-p1")

        # Sable (typeId 1) and Tide (typeId 2) — two DIFFERENT stat roles.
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
                " && !!document.querySelector('[data-role=\"fire\"]')"
                " && !!document.querySelector('[data-family=\"aimWidget\"]');", timeout=15000)
        print("match started")
        time.sleep(1.2)
        shot(p1, outdir, "02-battle-start-p1")
        shot(p2, outdir, "03-battle-start-p2")

        # ── what the HUD says at the start of the turn ──────────────────
        for pg, tag in ((p1, "p1"), (p2, "p2")):
            ts = turn_state(pg)
            trace[f"turn_state_{tag}"] = ts
            trace[f"state_{tag}"] = {k: v for k, v in state(pg).items() if k in
                                     ("turn", "players", "shotResults", "wind", "connection")}
            print(f"  {tag} turn: {json.dumps(ts)[:600]}")

        # ── the aim widget: what does it actually offer? ─────────────────
        trace["aim_widget"] = aim_widget_dom(p1)
        trace["aim_read_p1"] = read_aim(p1)
        print("  aim widget attrs:", json.dumps(trace["aim_widget"]["attrs"])[:400])
        print("  aim widget texts:", json.dumps(trace["aim_widget"]["texts"])[:600])
        shot(p1, outdir, "04-aim-widget")

        # ── take the shot with a real pointer drag ──────────────────────
        cur = read_aim(p1)
        target_angle = min(45, cur["max"]) if cur else 45
        target_power = 60

        def point(pg, role, current, target, span):
            box = pg.locator(f'[data-role="{role}"]').first
            bb = box.bounding_box()
            now = read_aim(pg)
            value = now["angle"] if role == "clamp-track" else now["power"]
            lo = now["min"] if role == "clamp-track" else 0
            hi = now["max"] if role == "clamp-track" else 100
            frac = (target - lo) / (hi - lo) if hi > lo else 0
            x = bb["x"] + bb["width"] * frac
            y = bb["y"] + bb["height"] * (0.5 if role == "clamp-track" else 0.5)
            pg.mouse.move(x, y)
            pg.mouse.down()
            pg.mouse.move(x, y, steps=3)
            pg.mouse.up()
            return read_aim(pg)

        before = read_aim(p1)
        after = point(p1, "clamp-track", before, target_angle, 180)
        trace["aim_after_angle"] = after
        print(f"  aim: {before} -> after angle drag {after}")
        # B115: the power charges while the shot key is held (CHARGE_RATE
        # 50 %/s — 20 ms per percent); the release fires at the bar's value.
        p1.evaluate(
            """() => {
              window.__t = Date.now();
              Date.now = () => window.__t;
              window.__advance = (ms) => { window.__t += ms; };
            }"""
        )
        p1.keyboard.down("Enter")
        p1.evaluate("(ms) => window.__advance(ms)", target_power * 20)
        p1.wait_for_function(
            "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === p; }",
            arg=target_power,
            timeout=8000,
        )
        after = read_aim(p1)
        trace["aim_after_power"] = after
        print(f"  aim: after charge to {target_power}% {after}")
        shot(p1, outdir, "05-aim-set")

        p1.keyboard.up("Enter")
        print("  FIRED")
        time.sleep(0.6)
        shot(p1, outdir, "06-in-flight")
        time.sleep(2.5)
        shot(p1, outdir, "07-after-impact")
        shot(p2, outdir, "08-after-impact-p2")

        trace["turn_state_after_p1"] = turn_state(p1)
        trace["turn_state_after_p2"] = turn_state(p2)
        trace["state_after_p1"] = state(p1)
        trace["state_after_p2"] = state(p2)
        print("  turn after (p1):", json.dumps(trace["turn_state_after_p1"])[:800])
        print("  turn after (p2):", json.dumps(trace["turn_state_after_p2"])[:800])

        # what does the OTHER client think happened?
        msgs = p2.evaluate("() => window.__mjolnir.messages.map((m) => m.type)")
        trace["p2_message_types"] = msgs
        print("  p2 message types:", msgs[:40])

        with open(os.path.join(outdir, "trace.json"), "w") as fh:
            json.dump(trace, fh, indent=1, default=str)
        browser.close()
    print("wrote", outdir)


if __name__ == "__main__":
    main()
