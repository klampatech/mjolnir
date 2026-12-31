#!/usr/bin/env python3
"""B80 — the shot-type buttons select S1/S2/SS, in a real headless browser.

Usage: python3 tests/browser/b80_probe.py <page-url>

Opens two clients (Bastion typeId 0 in slot 0, Sweep typeId 5 in slot 1),
starts a live match and exercises the battle HUD's shot-type buttons with
real mouse clicks and the real pointer/Fire controls:

  1. slot 1 passes with a harmless off-map shot whenever it is its turn;
  2. on slot 0's turns, each of the three shot buttons (S1, S2, SS) is
     clicked and the aim widget's `data-shot`, clamp, true-angle band and
     false-angle penalty are read back, then Fire resolves a shot the
     server records with that shot type;
  3. clicking S2 while S1 is aimed at S1's maximum (55) clamps the aim into
     S2's narrower clamp (10..50);
  4. the buttons are native buttons with tabindex 0, show their table
     delay cost, and Enter/Space on a focused button selects that shot.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # Bastion: S1 clamp 10..55 band 25..40; SS band 10..50
SLOT1_TANK = 5  # Sweep: S1/S2/SS clamp 10..90, band 35..65
VIEWPORT = {"width": 1280, "height": 720}
PASS_SHOT = {"angle": 45, "power": 60}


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


READ_STATE_JS = """
() => {
  const w = document.querySelector('[data-family="aimWidget"]');
  const hud = document.querySelector('[data-family="hud"]');
  const bandState = hud ? hud.querySelector('[data-role="band-state"]') : null;
  const buttons = [...document.querySelectorAll('[data-role="shot-type"]')].map((b) => ({
    shot: b.getAttribute('data-shot'),
    active: b.getAttribute('data-active'),
    pressed: b.getAttribute('aria-pressed'),
    cost: b.getAttribute('data-cost'),
    text: (b.textContent || '').trim(),
    tag: b.tagName,
    tabindex: b.getAttribute('tabindex'),
    label: b.getAttribute('aria-label'),
  }));
  const s = window.__mjolnir.shell.getState();
  const shots = s.shotResults || [];
  const players = Array.isArray(s.players) ? s.players : [];
  const active = players.find((p) => p.slot === s.activeSlot) || players[0] || null;
  return {
    typeId: active && Number.isInteger(active.typeId) ? active.typeId : null,
    shot: w ? w.getAttribute('data-shot') : null,
    clampMin: w ? Number(w.getAttribute('data-clamp-min')) : null,
    clampMax: w ? Number(w.getAttribute('data-clamp-max')) : null,
    bandMin: w ? Number(w.getAttribute('data-band-min')) : null,
    bandMax: w ? Number(w.getAttribute('data-band-max')) : null,
    angle: w ? Number(w.getAttribute('data-angle')) : null,
    power: w ? Number(w.getAttribute('data-power')) : null,
    penalty: w ? w.getAttribute('data-penalty') : null,
    inBand: w ? w.getAttribute('data-in-band') : null,
    state: w ? w.getAttribute('data-state') : null,
    bandStateText: bandState ? bandState.textContent.trim() : null,
    buttons,
    activeSlot: s.activeSlot,
    turn: s.turn,
    shotCount: shots.length,
    lastServerShot: shots.length
      ? {
          shot: shots[shots.length - 1].shot,
          typeId: shots[shots.length - 1].typeId,
          angle: shots[shots.length - 1].angle,
          power: shots[shots.length - 1].power,
          outOfBounds: shots[shots.length - 1].outOfBounds ?? null,
        }
      : null,
  };
}
"""


def read_state(page):
    return page.evaluate(READ_STATE_JS)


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
    let the bar reach `power`. The hold stays engaged — fire() releases to
    fire at the bar's value. (b80 holds continuously across its aims; the
    charge restarts from 0 on the anchor, so wait for it to reach `power`
    — the bar may carry on past it while the hold stays engaged.)"""
    page.evaluate(
        """() => {
          if (!window.__advance) {
            window.__t = Date.now();
            Date.now = () => window.__t;
            window.__advance = (ms) => { window.__t += ms; };
          }
        }"""
    )
    page.keyboard.down("Enter")
    page.evaluate("(ms) => window.__advance(ms)", power * 20)
    page.wait_for_function(
        "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
        " return !!el && Number(el.getAttribute('data-power')) >= p; }",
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


def click_shot(page, shot):
    page.locator(f'[data-role="shot-type"][data-shot="{shot}"]').first.click(timeout=8000)
    page.wait_for_function(
        "s => { const w = document.querySelector('[data-family=\"aimWidget\"]');"
        " return !!w && w.getAttribute('data-shot') === s; }",
        arg=shot,
        timeout=8000,
    )
    page.wait_for_timeout(60)


def wait_shot_progress(pages, expected_count):
    for page in pages:
        page.wait_for_function(
            "n => { const s = window.__mjolnir.shell.getState();"
            " return s.shotResults.length >= n; }",
            arg=expected_count,
            timeout=15000,
        )
    pages[0].wait_for_timeout(100)


def fire(page, all_pages):
    before = page.evaluate("() => window.__mjolnir.shell.getState().shotResults.length")
    # B115: the release fires at the bar's value.
    page.keyboard.up("Enter")
    wait_shot_progress(all_pages, before + 1)
    return read_state(page)["lastServerShot"]


def ensure_slot0_turn(page1, page2, all_pages):
    for _ in range(8):
        st = page1.evaluate("() => { const s = window.__mjolnir.shell.getState(); return {turn: s.turn, active: s.activeSlot, order: s.order, delays: s.delays}; }")
        if st["active"] == 0:
            return st["active"]
        pass_page = page2
        drive_aim(pass_page, PASS_SHOT["angle"], PASS_SHOT["power"])
        fire(pass_page, all_pages)
    raise AssertionError("slot 0 never became active")


def run_scenario(browser, url):
    events = {
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    ctx1 = browser.new_context(viewport=VIEWPORT)
    ctx2 = browser.new_context(viewport=VIEWPORT)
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
        page1.wait_for_timeout(150)
        all_pages = (page1, page2)


        steps = []

        # ── 1. S1: aim inside S1's false-angle region (12°), switch SS to
        #       see the band widen and the penalty vanish, switch S2 to see
        #       the narrower band return, prove S2 clamps S1's max 55 to 50,
        #       then fire S1 at 12 / 50% ──
        ensure_slot0_turn(page1, page2, all_pages)
        step = {"selected": "S1", "before": read_state(page1)}
        aimed = drive_aim(page1, 12, 50)
        if aimed["angle"] != 12 or aimed["power"] < 50:
            raise AssertionError(f"aimed {aimed}, wanted 12/>= 50")
        step["aimed_s1_out"] = read_state(page1)
        click_shot(page1, "SS")
        step["ss_widens_band"] = read_state(page1)
        click_shot(page1, "S2")
        step["s2_band"] = read_state(page1)
        click_shot(page1, "S1")
        step["after_s1"] = read_state(page1)
        aimed = drive_aim(page1, 55, 50)
        if aimed["angle"] != 55:
            raise AssertionError(f"could not aim S1 at 55: {aimed}")
        step["aimed_s1_max"] = read_state(page1)
        click_shot(page1, "S2")
        step["s2_clamps_angle"] = read_state(page1)
        click_shot(page1, "S1")
        aimed = drive_aim(page1, 12, 50)
        if aimed["angle"] != 12 or aimed["power"] < 50:
            raise AssertionError(f"aimed {aimed}, wanted 12/>= 50")
        step["fired_aim"] = read_state(page1)
        step["server_shot"] = fire(page1, all_pages)
        steps.append(step)

        # ── 2. S2: click S2, aim at 12° (outside S2's band), fire ──
        ensure_slot0_turn(page1, page2, all_pages)
        step = {"selected": "S2", "before": read_state(page1)}
        click_shot(page1, "S2")
        step["after_click"] = read_state(page1)
        aimed = drive_aim(page1, 12, 50)
        if aimed["angle"] != 12 or aimed["power"] < 50:
            raise AssertionError(f"aimed {aimed}, wanted 12/>= 50")
        step["fired_aim"] = read_state(page1)
        step["server_shot"] = fire(page1, all_pages)
        steps.append(step)

        # ── 3. SS: click SS, aim at 12° (inside SS's widened band), fire ──
        ensure_slot0_turn(page1, page2, all_pages)
        step = {"selected": "SS", "before": read_state(page1)}
        click_shot(page1, "SS")
        step["after_click"] = read_state(page1)
        aimed = drive_aim(page1, 12, 50)
        if aimed["angle"] != 12 or aimed["power"] < 50:
            raise AssertionError(f"aimed {aimed}, wanted 12/>= 50")
        step["fired_aim"] = read_state(page1)
        step["server_shot"] = fire(page1, all_pages)
        steps.append(step)

        # ── 4. keyboard: focus a shot button and press Enter / Space ──
        # The battle HUD re-renders on the turn timer's 1 s tick, replacing
        # the button DOM; re-focus and press until the widget reflects the
        # key (the focus snapshot is taken on the focused attempt).
        keyboard = {}

        def focus_and_press(shot_name, key):
            focus_snapshot = None
            for _ in range(12):
                btn = page1.locator(
                    f'[data-role="shot-type"][data-shot="{shot_name}"]'
                ).first
                try:
                    btn.focus(timeout=5000)
                except Exception:
                    page1.wait_for_timeout(80)
                    continue
                snap = page1.evaluate(
                    "() => ({ tag: document.activeElement?.tagName,"
                    " shot: document.activeElement?.getAttribute?.('data-shot') ?? null })"
                )
                if snap["tag"] == "BUTTON" and snap["shot"] == shot_name:
                    focus_snapshot = snap
                page1.keyboard.press(key)
                page1.wait_for_timeout(120)
                ok = page1.evaluate(
                    """(s) => { const w = document.querySelector('[data-family="aimWidget"]');
                    return !!w && w.getAttribute('data-shot') === s; }""",
                    shot_name,
                )
                if ok:
                    return focus_snapshot or snap
            raise AssertionError(f"keyboard {key} did not select {shot_name}")

        keyboard["focus_s2"] = focus_and_press("S2", "Enter")
        keyboard["after_enter_s2"] = read_state(page1)
        focus_and_press("SS", "Space")
        keyboard["after_space_ss"] = read_state(page1)

        unhandled = []
        for page in all_pages:
            unhandled.extend(page.evaluate("() => window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "steps": steps,
            "keyboard": keyboard,
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b80_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()  # headless by default
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b80 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
