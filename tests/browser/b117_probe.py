#!/usr/bin/env python3
"""B117 — the shooting mode is a setting, and you change it mid-battle.

Usage: python3 tests/browser/b117_probe.py <page-url>

Opens the served page, starts a live single-player match and drives the
client's option menu and the three shooting modes in headless Chromium:

  1. the battle shows the selected mode (Slice) and a top-left Options
     button; clicking it (and Esc) opens the option menu mid-battle with the
     shooting mode, mouse aim speed, two volumes, background toggle and a
     gated quit (disabled before turn 3, naming the turn and the gold cost);
  2. selecting Sniper persists to the settings store and applies at once;
  3. Sniper: dragging the grey slider mark centres the aim (the mark never
     changes the power); holding Space still charges the bar and the release
     sends the aimed angle/power, which the server resolves;
  4. Dragshot: Space does not charge; pressing and dragging right moves the
     power; releasing fires at the displayed power; a full drag fires by
     itself at 100 % and the later mouseup does not fire again;
  5. the mouse's aim speed setting changes how far the angle moves toward
     the pointer, at once; the volumes and background toggle persist;
  6. changing the mode while a charge is in progress ends the charge (no
     fire, no stuck hold);
  7. after a page reload (a client restart) the mode persists into the next
     battle.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys
import time

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}


def attach_events(page, events):
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


def wait_connected_title(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]') &&"
        " !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def wait_for_box(page, role, timeout=8000, poll_ms=25):
    """Wait until the element has been laid out with a real box and read it
    in the SAME operation, retried inside one timeout.

    A one-shot bounding_box() read that asserts on a missing box is a race,
    and so is a wait followed by a separate read: the battle HUD re-renders
    whenever the shell state changes (the power fill's `data-power` updates
    every frame), so the node the wait saw can be REPLACED before the read
    runs — the locator then resolves to a detached node and `bounding_box()`
    returns None, raising `<role> has no box` even though the element had a
    real box a moment earlier. Doing the check and the read as ONE polled
    evaluate keeps them the same operation: the element the wait saw is the
    element the read sees, and a re-render between two polls simply means
    the next poll reads the new node. The timeout is still fail-closed —
    after it expires with no box the probe raises, it never skips."""
    deadline = time.monotonic() + timeout / 1000.0
    while True:
        box = page.evaluate(
            """(role) => {
              const el = document.querySelector('[data-role="' + role + '"]');
              if (!el) return null;
              const r = el.getBoundingClientRect();
              if (!(r.width > 0 && r.height > 0)) return null;
              return { x: r.x, y: r.y, width: r.width, height: r.height };
            }""",
            role,
        )
        if box:
            return box
        if time.monotonic() >= deadline:
            raise AssertionError(f"{role} has no box")
        page.wait_for_timeout(poll_ms)


def start_battle(page):
    page.wait_for_function(
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().players.length >= 1",
        timeout=15000,
    )
    page.locator('[data-menu-item="play"]').first.click()
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
        timeout=15000,
    )
    page.wait_for_timeout(150)
    page.locator('[data-feature="ready"] button').first.click()
    page.wait_for_function(
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.flow.getState().screen === 'battle' &&"
        " !!document.querySelector('[data-family=\"aimWidget\"]') &&"
        " !!document.querySelector('[data-role=\"fire\"]')",
        timeout=20000,
    )
    page.wait_for_timeout(250)


def install_clock(page):
    page.evaluate(
        """() => {
          if (!window.__advance) {
            window.__t = Date.now();
            Date.now = () => window.__t;
            window.__advance = (ms) => { window.__t += ms; };
          }
        }"""
    )


def arm_capture(page):
    page.evaluate(
        """() => {
          window.__b117Sent = [];
          if (window.__b117Wrapped) return;
          window.__b117Wrapped = true;
          const orig = window.__mjolnir.net.sendIntent.bind(window.__mjolnir.net);
          window.__mjolnir.net.sendIntent = (message) => {
            window.__b117Sent.push(message);
            return orig(message);
          };
        }"""
    )


def sent_shots(page):
    return page.evaluate(
        "() => (window.__b117Sent || []).filter((m) => m && m.type === 'turn:shot')"
    )


def read_aim(page):
    return page.evaluate(
        """() => {
          const w = document.querySelector('[data-family="aimWidget"]');
          if (!w) return null;
          const fill = document.querySelector('[data-role="power-fill"]');
          const ro = document.querySelector('[data-role="power-readout"]');
          const mode = document.querySelector('[data-role="shooting-mode"]');
          const mark = document.querySelector('[data-role="sniper-mark"]');
          const ms = mark ? getComputedStyle(mark) : null;
          return {
            angle: Number(w.getAttribute('data-angle')),
            power: Number(w.getAttribute('data-power')),
            mode: w.getAttribute('data-shooting-mode'),
            mouseSpeed: w.getAttribute('data-mouse-speed'),
            modeText: mode ? (mode.textContent || '').trim() : null,
            modeData: mode ? mode.getAttribute('data-mode') : null,
            markVisible:
              !!mark &&
              mark.getAttribute('data-visible') === 'true' &&
              ms.display !== 'none' &&
              (() => {
                const r = mark.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
              })(),
            fillPower: fill ? fill.getAttribute('data-power') : null,
            fillWidth: fill ? fill.style.width : null,
            readout: ro ? (ro.textContent || '').trim() : null,
            clampMin: Number(w.getAttribute('data-clamp-min')),
            clampMax: Number(w.getAttribute('data-clamp-max')),
            holdStartMs: window.__mjolnir && window.__mjolnir.aim
              ? window.__mjolnir.aim.holdStartMs
              : null,
          };
        }"""
    )


def read_menu(page):
    return page.evaluate(
        """() => {
          const root = document.querySelector('[data-screen="pause"]');
          if (!root) return null;
          const modes = [...root.querySelectorAll('[data-role="option-mode"]')].map((b) => ({
            mode: b.getAttribute('data-mode'),
            pressed: b.getAttribute('aria-pressed'),
            text: (b.textContent || '').trim(),
          }));
          const speed = root.querySelector('[data-role="option-mouse-speed"]');
          const music = root.querySelector('[data-role="option-music-volume"]');
          const effects = root.querySelector('[data-role="option-effects-volume"]');
          const bg = root.querySelector('[data-role="option-background"]');
          const quit = root.querySelector('[data-role="option-quit"]');
          return {
            overlay: window.__mjolnir.flow.getState().overlay,
            role: root.getAttribute('data-role'),
            modeAttr: root.getAttribute('data-shooting-mode'),
            modes,
            mouseSpeed: speed
              ? { min: speed.getAttribute('min'), max: speed.getAttribute('max'), value: speed.value }
              : null,
            musicVolume: music ? { value: music.value } : null,
            effectsVolume: effects ? { value: effects.value } : null,
            background: bg
              ? { pressed: bg.getAttribute('aria-pressed'), value: bg.getAttribute('data-value'), text: (bg.textContent || '').trim() }
              : null,
            quit: quit
              ? {
                  gated: quit.getAttribute('data-gated'),
                  disabled: quit.disabled === true || quit.hasAttribute('disabled'),
                  minTurn: quit.getAttribute('data-min-turn'),
                  cost: quit.getAttribute('data-gold-cost'),
                  text: (quit.textContent || '').trim(),
                }
              : null,
          };
        }"""
    )


def read_settings(page):
    return page.evaluate(
        """() => {
          try {
            const raw = localStorage.getItem('mjolnir.settings.v1');
            return raw ? JSON.parse(raw) : null;
          } catch (e) {
            return null;
          }
        }"""
    )


def open_options_esc(page):
    page.keyboard.press("Escape")
    page.wait_for_function(
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.flow.getState().overlay === 'pause' &&"
        " !!document.querySelector('[data-screen=\"pause\"]')",
        timeout=10000,
    )
    page.wait_for_timeout(80)


def close_options_esc(page):
    page.keyboard.press("Escape")
    page.wait_for_function(
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.flow.getState().overlay === null &&"
        " !document.querySelector('[data-screen=\"pause\"]') &&"
        " !!document.querySelector('[data-family=\"aimWidget\"]')",
        timeout=10000,
    )
    page.wait_for_timeout(150)


def select_mode(page, mode):
    page.locator(f'[data-role="option-mode"][data-mode="{mode}"]').first.click(timeout=8000)
    page.wait_for_function(
        f"() => {{ const root = document.querySelector('[data-screen=\"pause\"]');"
        f" return !!root && root.getAttribute('data-shooting-mode') === '{mode}'; }}",
        timeout=8000,
    )
    page.wait_for_timeout(80)


def set_range(page, role, value):
    page.evaluate(
        """({ role, value }) => {
          const el = document.querySelector(`[data-role="${role}"]`);
          if (!el) throw new Error('no element for role ' + role);
          el.value = String(value);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }""",
        {"role": role, "value": value},
    )
    page.wait_for_timeout(80)


def read_server_shot(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
          const shots = ms.flatMap((m) => (m.events || []).filter((e) => e.type === 'shot'));
          const last = shots[shots.length - 1];
          return last
            ? {
                typeId: last.typeId,
                shot: last.shot,
                angle: last.angle,
                power: last.power,
                nativePower: last.nativePower,
              }
            : null;
        }"""
    )


def shell_turn(page):
    return page.evaluate(
        """() => {
          const s = window.__mjolnir.shell.getState();
          return {
            turn: s.turn,
            shotResults: (s.shotResults || []).length,
          };
        }"""
    )


def run_scenario(browser, url):
    events = {
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    ctx = browser.new_context(viewport=VIEWPORT)
    try:
        page = ctx.new_page()
        page.on(
            "requestfailed",
            lambda req: events["failed_requests"].append(
                {"url": req.url, "failure": req.failure}
            ),
        )
        attach_events(page, events)
        page.goto(url, wait_until="load")
        wait_connected_title(page)
        page.wait_for_timeout(200)
        start_battle(page)
        install_clock(page)
        arm_capture(page)

        # ── 1+7. the initial battle: Slice + top-left Options button ──────
        initial_aim = read_aim(page)
        options_rect = page.evaluate(
            """() => {
              const el = document.querySelector('[data-role="open-options"]');
              if (!el) return null;
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return {
                x: r.x, y: r.y, w: r.width, h: r.height,
                visible: r.width > 0 && r.height > 0 && cs.display !== 'none' &&
                  cs.visibility !== 'hidden',
                text: (el.textContent || '').trim(),
              };
            }"""
        )
        report = {
            "errors": events,
            "initial": {
                "mode": initial_aim["mode"],
                "modeText": initial_aim["modeText"],
                "optionsButton": options_rect,
            },
        }

        # Open via the top-left button.
        page.locator('[data-role="open-options"]').first.click(timeout=8000)
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.flow.getState().overlay === 'pause' &&"
            " !!document.querySelector('[data-screen=\"pause\"]')",
            timeout=10000,
        )
        page.wait_for_timeout(100)
        report["menuFromButton"] = read_menu(page)
        page.locator('[data-screen="pause"] [data-action="resume"]').first.click(timeout=8000)
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.flow.getState().overlay === null",
            timeout=8000,
        )
        page.wait_for_timeout(120)

        # ── 2. Esc opens the option menu; select Sniper; it persists ──────
        open_options_esc(page)
        report["menuFromEsc"] = {"overlay": read_menu(page)["overlay"]}
        select_mode(page, "sniper")
        selected_mode = page.evaluate(
            """() => {
              const b = document.querySelector('[data-role="option-mode"][data-mode="sniper"]');
              return b && b.getAttribute('aria-pressed') === 'true' ? 'sniper' : null;
            }"""
        )
        settings = read_settings(page)
        report["sniperSelected"] = {
            "selectedMode": selected_mode,
            "persisted": settings.get("shootingMode") if settings else None,
        }
        close_options_esc(page)
        after_sniper = read_aim(page)
        report["afterSniper"] = {
            "mode": after_sniper["mode"],
            "modeText": after_sniper["modeText"],
            "markVisible": after_sniper["markVisible"],
        }

        # ── 4. Sniper: drag the grey mark; the power still charges ────────
        aim_before = read_aim(page)
        track_box = wait_for_box(page, "clamp-track")
        mark_box = wait_for_box(page, "sniper-mark")
        target_angle = 50
        target_x = track_box["x"] + track_box["width"] * (target_angle / 180.0)
        mid_y = track_box["y"] + track_box["height"] / 2.0
        page.mouse.move(mark_box["x"] + mark_box["width"] / 2.0, mark_box["y"] + mark_box["height"] / 2.0)
        page.mouse.down()
        page.mouse.move(target_x, mid_y, steps=4)
        page.mouse.up()
        page.wait_for_timeout(120)
        aim_after_mark = read_aim(page)
        report["sniperAim"] = {
            "angleBefore": aim_before["angle"],
            "angleAfterMarkDrag": aim_after_mark["angle"],
            "powerBefore": aim_before["power"],
            "powerAfterMarkDrag": aim_after_mark["power"],
        }
        page.evaluate("() => { window.__b117Sent = []; }")
        turn_before = shell_turn(page)
        page.keyboard.down("Space")
        page.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 0; }",
            timeout=8000,
        )
        page.evaluate("() => window.__advance(800)")
        page.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 40; }",
            timeout=8000,
        )
        sniper_aimed = read_aim(page)
        page.keyboard.up("Space")
        page.wait_for_function(
            f"() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            f" window.__mjolnir.shell.getState().turn >= {turn_before['turn'] + 1}",
            timeout=15000,
        )
        page.wait_for_timeout(150)
        sniper_sent = sent_shots(page)
        report["sniperShot"] = {
            "aimed": {"angle": sniper_aimed["angle"], "power": sniper_aimed["power"]},
            "sent": sniper_sent[-1] if sniper_sent else None,
            "serverShot": read_server_shot(page),
            "turnBefore": turn_before["turn"],
            "turnAfter": shell_turn(page)["turn"],
        }

        # ── 5. Dragshot ────────────────────────────────────────────────────
        open_options_esc(page)
        select_mode(page, "dragshot")
        close_options_esc(page)
        after_dragshot = read_aim(page)
        report["afterDragshot"] = {
            "mode": after_dragshot["mode"],
            "modeText": after_dragshot["modeText"],
        }
        # Space does not charge in Dragshot.
        page.evaluate("() => { window.__b117Sent = []; }")
        page.keyboard.down("Space")
        page.wait_for_timeout(100)
        page.evaluate("() => window.__advance(1000)")
        page.wait_for_timeout(150)
        no_hold = page.evaluate("() => window.__mjolnir.aim.holdStartMs === null")
        page.keyboard.up("Space")
        page.wait_for_timeout(120)
        report["dragshotSpace"] = {
            "noHold": no_hold,
            "sent": sent_shots(page),
        }

        # Partial drag: press, drag right to ~50%, release fires at the bar's value.
        page.evaluate("() => { window.__b117Sent = []; }")
        turn_before = shell_turn(page)
        pbox = wait_for_box(page, "power-track")
        start_x = pbox["x"] + 2.0
        py = pbox["y"] + pbox["height"] / 2.0
        page.mouse.move(start_x, py)
        page.mouse.down()
        # Hold the button down across one turn-timer tick (1 s): the HUD
        # re-renders on that tick, and the Dragshot drag must survive it —
        # the widget that received pointerdown keeps the drag state.
        page.wait_for_timeout(1100)
        page.mouse.move(start_x + pbox["width"] * 0.5, py, steps=5)
        page.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) >= 40 &&"
            " Number(el.getAttribute('data-power')) <= 60; }",
            timeout=8000,
        )
        drag_aim = read_aim(page)
        power_at_release = drag_aim["power"]
        page.mouse.up()
        page.wait_for_function(
            f"() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            f" window.__mjolnir.shell.getState().turn >= {turn_before['turn'] + 1}",
            timeout=15000,
        )
        page.wait_for_timeout(150)
        drag_sent = sent_shots(page)
        report["dragshotDrag"] = {
            "powerAtRelease": power_at_release,
            "sent": drag_sent[-1] if drag_sent else None,
            "serverShot": read_server_shot(page),
            "turnBefore": turn_before["turn"],
            "turnAfter": shell_turn(page)["turn"],
        }

        # Full drag: fires by itself at 100% and the later mouseup is a no-op.
        page.evaluate("() => { window.__b117Sent = []; }")
        turn_before = shell_turn(page)
        pbox = wait_for_box(page, "power-track")
        start_x = pbox["x"] + 2.0
        py = pbox["y"] + pbox["height"] / 2.0
        page.mouse.move(start_x, py)
        page.mouse.down()
        page.mouse.move(start_x + pbox["width"] + 10, py, steps=8)
        page.wait_for_function(
            f"() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            f" window.__mjolnir.shell.getState().turn >= {turn_before['turn'] + 1}",
            timeout=15000,
        )
        page.wait_for_timeout(120)
        auto_sent_before_up = sent_shots(page)
        page.mouse.up()
        page.wait_for_timeout(250)
        auto_sent_after_up = sent_shots(page)
        report["dragshotAuto"] = {
            "firedBeforeRelease": len(auto_sent_before_up) == 1,
            "sent": auto_sent_before_up[-1] if auto_sent_before_up else None,
            "serverShot": read_server_shot(page),
            "doubleFired": len(auto_sent_after_up) != 1,
        }

        # ── 6. Mouse aim speed: 1 follows slowly, 10 is 1:1 ───────────────
        open_options_esc(page)
        set_range(page, "option-mouse-speed", 1)
        page.wait_for_function(
            "() => { try { return JSON.parse(localStorage.getItem('mjolnir.settings.v1')).mouseSpeed === 1; } catch (e) { return false; } }",
            timeout=8000,
        )
        close_options_esc(page)
        track_box = wait_for_box(page, "clamp-track")
        target_x = track_box["x"] + track_box["width"] * (10 / 180.0)
        mid_y = track_box["y"] + track_box["height"] / 2.0
        page.mouse.move(track_box["x"] + track_box["width"] * (50 / 180.0), mid_y)
        page.wait_for_timeout(60)
        angle_before_slow = read_aim(page)["angle"]
        page.mouse.move(target_x, mid_y)
        page.wait_for_timeout(120)
        slow_angle = read_aim(page)["angle"]
        slow_persisted = (read_settings(page) or {}).get("mouseSpeed")

        open_options_esc(page)
        set_range(page, "option-mouse-speed", 10)
        page.wait_for_function(
            "() => { try { return JSON.parse(localStorage.getItem('mjolnir.settings.v1')).mouseSpeed === 10; } catch (e) { return false; } }",
            timeout=8000,
        )
        close_options_esc(page)
        track_box = wait_for_box(page, "clamp-track")
        target_x = track_box["x"] + track_box["width"] * (10 / 180.0)
        mid_y = track_box["y"] + track_box["height"] / 2.0
        page.mouse.move(track_box["x"] + track_box["width"] * (40 / 180.0), mid_y)
        page.wait_for_timeout(60)
        page.mouse.move(target_x, mid_y)
        page.wait_for_timeout(120)
        fast_aim = read_aim(page)
        report["mouseSpeed"] = {
            "slowStart": angle_before_slow,
            "slowAngle": slow_angle,
            "slowPersisted": slow_persisted,
            "targetAngle": 10,
            "fastAngle": fast_aim["angle"],
            "fastPersisted": (read_settings(page) or {}).get("mouseSpeed"),
        }

        # ── 1. Volumes and background toggle persist ──────────────────────
        open_options_esc(page)
        set_range(page, "option-music-volume", 31)
        page.wait_for_timeout(180)
        # The change re-renders the option menu in place; set the rest.
        set_range(page, "option-effects-volume", 23)
        page.wait_for_timeout(180)
        page.locator('[data-role="option-background"]').first.click(timeout=8000)
        page.wait_for_timeout(120)
        vols = read_settings(page) or {}
        report["volumes"] = {
            "music": 31,
            "effects": 23,
            "background": False,
            "musicPersisted": (vols.get("sound") or {}).get("masterVolume"),
            "effectsPersisted": (vols.get("sound") or {}).get("effectsVolume"),
            "backgroundPersisted": (vols.get("video") or {}).get("parallax"),
        }
        close_options_esc(page)

        # ── 8. A charge in progress ends when the mode changes ────────────
        open_options_esc(page)
        select_mode(page, "slice")
        close_options_esc(page)
        page.evaluate("() => { window.__b117Sent = []; }")
        page.keyboard.down("Space")
        page.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 0; }",
            timeout=8000,
        )
        page.evaluate("() => window.__advance(400)")
        page.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 20; }",
            timeout=8000,
        )
        # Open the option menu while the key is still down; change the mode.
        open_options_esc(page)
        select_mode(page, "sniper")
        close_options_esc(page)
        after_cancel = read_aim(page)
        page.evaluate("() => window.__advance(1000)")
        page.wait_for_timeout(150)
        later = read_aim(page)
        page.keyboard.up("Space")
        page.wait_for_timeout(150)
        report["chargeCancelled"] = {
            "holdStartMs": later["holdStartMs"],
            "powerBefore": after_cancel["power"],
            "powerAfter": later["power"],
            "sentAfter": len(sent_shots(page)),
        }

        # ── 2. Mode persists across reload (client restart) into a battle ─
        page.reload(wait_until="load")
        wait_connected_title(page)
        page.wait_for_timeout(200)
        after_reload = (read_settings(page) or {}).get("shootingMode")
        start_battle(page)
        new_aim = read_aim(page)
        report["persistence"] = {
            "afterReload": after_reload,
            "newBattleMode": new_aim["mode"],
            "newBattleModeText": new_aim["modeText"],
            "newBattleMarkVisible": new_aim["markVisible"],
        }

        unhandled = page.evaluate("() => window.__unhandledRejections || []")
        report["errors"] = {
            "console_errors": list(events["console_errors"]),
            "page_errors": list(events["page_errors"]),
            "unhandled_rejections": unhandled,
            "bad_responses": list(events["bad_responses"]),
            "failed_requests": list(events["failed_requests"]),
        }
        return report
    finally:
        ctx.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b117_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b117 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
