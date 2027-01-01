#!/usr/bin/env python3
"""B97/B116 — the keyboard plays the game, proved in a headless browser.

Usage: python3 tests/browser/b97_probe.py <page-url>

Sends NO pointer events at all (no pointer moves, no click calls): every
screen is driven with keyboard events only. It proves:

  - Help is reachable by its own binding ("h") from the title screen (and
    Escape goes back) and lists the fourteen bindings from settings (B116:
    Space, ↑/↓, ←/→, F1–F6, Esc, plus chat/help/pause), and labels F11 as
    the browser's screenshot key;
  - the Settings screen's Controls panel renders the same fourteen bindings
    and is reachable/leavable by keyboard (Tab/Enter, Escape);
  - a title text field turns typed letters (and Space) into text, not
    commands;
  - title → Play → ready room → Ready → battle is walked with Tab/Enter/Space
    alone;
  - the battle controls show their key hints for the bindings;
  - ↑/↓ move the angle by 1° (clamped by the mobile), ←/→ face and move the
    mobile (not an aim nudge), and F1 selects the first item slot;
  - Space (the fire binding) charges and releases the turn:shot intent with
    the aimed angle/power/item, and the server resolves it;
  - Ctrl/⌘/Alt combinations do nothing;
  - "t" (chat) opens the chat overlay focused in its input, typing "f", "h"
    and Space there is text and does not fire/move, and Escape closes it;
  - "h" opens Help over the battle without leaving it; Escape closes the
    overlay; Escape again in battle opens the pause/option menu and Escape
    closes it;
  - rebinding fire/angleUp in the stored settings takes effect at once
    ("f" fires, "j" raises the angle) and the Help list shows the rebound keys.

Fails non-zero (no JSON) when Chromium cannot launch — never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

DEFAULT_BINDINGS = [
    ("fire", "Space"),
    ("angleUp", "ArrowUp"),
    ("angleDown", "ArrowDown"),
    ("moveLeft", "ArrowLeft"),
    ("moveRight", "ArrowRight"),
    ("item1", "F1"),
    ("item2", "F2"),
    ("item3", "F3"),
    ("item4", "F4"),
    ("item5", "F5"),
    ("item6", "F6"),
    ("chat", "T"),
    ("help", "H"),
    ("pause", "Escape"),
]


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


def wait_title(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]')",
        timeout=timeout,
    )
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def active_info(page):
    return page.evaluate(
        """() => {
          const el = document.activeElement;
          if (!el) return null;
          return {
            tag: el.tagName,
            id: el.id || null,
            text: (el.textContent || '').trim().slice(0, 60),
            menuItem: el.getAttribute ? el.getAttribute('data-menu-item') : null,
            role: el.getAttribute ? el.getAttribute('role') : null,
            value: 'value' in el ? String(el.value) : null,
          };
        }"""
    )


def tab_until(page, js_condition, max_tabs=200):
    for count in range(1, max_tabs + 1):
        page.keyboard.press("Tab")
        ok = page.evaluate(
            "() => { const el = document.activeElement; return !!(el && ("
            + js_condition
            + ")); }"
        )
        if ok:
            return count, active_info(page)
    return None, active_info(page)


def flow_state(page):
    return page.evaluate("() => window.__mjolnir.flow.getState()")


def help_bindings(page):
    return page.evaluate(
        """() => {
          const root = document.querySelector('[data-screen="help"]');
          if (!root) return null;
          return {
            count: Number(root.getAttribute('data-binding-count') || 0),
            bindings: [...root.querySelectorAll('[data-keybinding]')].map((row) => ({
              action: row.getAttribute('data-keybinding'),
              key: row.getAttribute('data-key'),
              text: (row.textContent || '').trim(),
            })),
          };
        }"""
    )


def aim_state(page):
    return page.evaluate(
        """() => {
          const w = document.querySelector('[data-family="aimWidget"]');
          if (!w) return null;
          const a = w.getAttribute('data-angle');
          const p = w.getAttribute('data-power');
          return {
            angle: a === null ? null : Number(a),
            power: p === null ? null : Number(p),
            shot: w.getAttribute('data-shot'),
            clampMin: Number(w.getAttribute('data-clamp-min') || 0),
            clampMax: Number(w.getAttribute('data-clamp-max') || 180),
            bandMin: Number(w.getAttribute('data-band-min') || 0),
            bandMax: Number(w.getAttribute('data-band-max') || 180),
            local: window.__mjolnir && window.__mjolnir.aim
              ? { ...window.__mjolnir.aim }
              : null,
          };
        }"""
    )


def player_info(page):
    return page.evaluate(
        """() => {
          const s = window.__mjolnir.shell.getState();
          const p = (s.players || []).find((x) => x.slot === s.activeSlot) || null;
          const r = window.__mjolnir.getLastRendered ? window.__mjolnir.getLastRendered() : null;
          const mobiles = r && Array.isArray(r.mobiles) ? r.mobiles : [];
          const m = p
            ? mobiles.find((x) => x.id === p.id) ||
              mobiles.find((x) => x.id === String(p.slot)) ||
              null
            : null;
          return {
            slot: s.activeSlot,
            id: p ? p.id : null,
            x: p && Number.isFinite(p.x) ? p.x : null,
            facing: p ? p.facing ?? null : null,
            renderedFacing: m ? m.facing ?? null : null,
            stamina: p && Number.isFinite(p.stamina) ? p.stamina : null,
            items: p && Array.isArray(p.items) ? p.items.map((i) => i.id ?? i.itemId) : [],
            turn: s.turn,
            activeSlot: s.activeSlot,
          };
        }"""
    )


def help_screenshot_note(page):
    return page.evaluate(
        """() => {
          const el = document.querySelector('[data-role="screenshot-note"]');
          return el ? (el.textContent || '').trim() : null;
        }"""
    )


def wait_aim(page, expected_angle=None, expected_power=None, timeout=5000):
    page.wait_for_function(
        """({ angle, power }) => {
          const w = document.querySelector('[data-family="aimWidget"]');
          if (!w) return false;
          if (angle !== null && angle !== undefined &&
              Number(w.getAttribute('data-angle')) !== angle) return false;
          if (power !== null && power !== undefined &&
              Number(w.getAttribute('data-power')) !== power) return false;
          return true;
        }""",
        arg={"angle": expected_angle, "power": expected_power},
        timeout=timeout,
    )


def arm_send_capture(page):
    page.evaluate(
        """() => {
          window.__b97Sent = [];
          const net = window.__mjolnir.net;
          if (!net.__b97Wrapped) {
            const orig = net.sendIntent.bind(net);
            net.sendIntent = (message) => {
              window.__b97Sent.push(message);
              return orig(message);
            };
            net.__b97Wrapped = true;
          }
        }"""
    )


def sent_messages(page):
    return page.evaluate("() => (window.__b97Sent || []).slice()")


def reset_sent(page):
    page.evaluate("() => { window.__b97Sent = []; }")


def shell_turn(page):
    return page.evaluate(
        """() => {
          const s = window.__mjolnir.shell.getState();
          return {
            turn: s.turn,
            activeSlot: s.activeSlot,
            shotResults: s.shotResults.length,
            craters: s.craters.length,
          };
        }"""
    )


def main():
    if len(sys.argv) < 2:
        print("usage: b97_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]
    events = {"console_errors": [], "page_errors": [], "bad_responses": []}
    report = {"engine": "chromium", "viewport": VIEWPORT, "events": events}

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b97 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        try:
            ctx = browser.new_context(viewport=VIEWPORT)
            page = ctx.new_page()
            attach_events(page, events)
            page.goto(url, wait_until="load")
            wait_title(page)
            page.evaluate(
                "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
            )
            page.wait_for_timeout(250)

            report["initial_focus"] = active_info(page)

            # ── Help by its own binding from the title; Escape goes back ────
            page.keyboard.press("h")
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"help\"]')",
                timeout=10000,
            )
            report["help_from_title"] = {
                "flow": flow_state(page),
                "help": help_bindings(page),
                "screenshot_note": help_screenshot_note(page),
            }
            page.keyboard.press("Escape")
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"title\"]') &&"
                " !document.querySelector('[data-screen=\"help\"]')",
                timeout=10000,
            )
            report["escape_from_help"] = flow_state(page)

            # ── Settings reached by Tab/Enter: the Controls panel reads the
            # same eight bindings, and Escape goes back ─────────────────────
            settings_tabs, settings_focus = tab_until(
                page, "el.getAttribute('data-menu-item') === 'settings'"
            )
            page.keyboard.press("Enter")
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"settings\"]')",
                timeout=10000,
            )
            page.wait_for_timeout(200)
            settings_controls = page.evaluate(
                """() => {
                  const panel = document.querySelector('[data-panel="controls"]');
                  if (!panel) return null;
                  return [...panel.querySelectorAll('[data-control-action]')].map((row) => ({
                    action: row.getAttribute('data-control-action'),
                    key: row.getAttribute('data-key'),
                    label: (row.querySelector('span')?.textContent || '').trim(),
                    input: row.querySelector('input')?.value ?? null,
                  }));
                }"""
            )
            report["settings_from_title"] = {
                "tabs": settings_tabs,
                "focus": settings_focus,
                "controls": settings_controls,
            }
            page.keyboard.press("Escape")
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"title\"]')",
                timeout=10000,
            )
            report["escape_from_settings"] = flow_state(page)

            # ── Typing in the title name field is a letter, not a command ─
            name_tabs, name_focus = tab_until(
                page, "el.tagName === 'INPUT' && el.type === 'text'"
            )
            page.keyboard.type("f")
            report["title_name_field"] = {
                "tabs": name_tabs,
                "focus": name_focus,
                "value": active_info(page)["value"],
                "flow": flow_state(page),
            }
            page.evaluate(
                "() => { const el = document.activeElement; if (el && el.blur) el.blur(); }"
            )

            # ── Title → Play with keyboard only ─────────────────────────────
            play_tabs, play_focus = tab_until(
                page, "el.getAttribute('data-menu-item') === 'play'"
            )
            page.keyboard.press("Enter")
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                timeout=15000,
            )
            report["title_to_ready_room"] = {"tabs": play_tabs, "focus": play_focus}

            # ── Ready room → Ready with keyboard only (Space activates) ─────
            page.wait_for_timeout(250)
            ready_tabs, ready_focus = tab_until(
                page,
                "el.tagName === 'BUTTON' && el.textContent.trim() === 'Ready'",
                max_tabs=200,
            )
            page.keyboard.press("Space")
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-screen=\"battle\"]') &&"
                " !!document.querySelector('[data-role=\"fire\"]') &&"
                " !!document.querySelector('[data-family=\"aimWidget\"]')",
                timeout=20000,
            )
            page.wait_for_timeout(300)
            report["ready_room_to_battle"] = {"tabs": ready_tabs, "focus": ready_focus}

            # ── Battle controls (B136: icons; bindings ride in the
            # aria-keyshortcuts / accessible names, not printed keycaps) ──
            report["battle_hints"] = page.evaluate(
                """() => {
                  const kbd = [...document.querySelectorAll('[data-role="key-hint"]')].map((el) => ({
                    binding: el.getAttribute('data-binding'),
                    key: (el.textContent || '').trim(),
                  }));
                  const strip = document.querySelector('[data-role="battle-key-hints"]');
                  const controls = {};
                  for (const el of document.querySelectorAll('[data-action]')) {
                    controls[el.getAttribute('data-action')] =
                      el.getAttribute('aria-keyshortcuts') ?? null;
                  }
                  const fire = document.querySelector('[data-role="fire"]');
                  const track = document.querySelector('[data-role="clamp-track"]');
                  return {
                    kbd,
                    stripText: strip ? strip.textContent.trim() : null,
                    controls,
                    fireLabel: fire ? fire.getAttribute('aria-label') : null,
                    trackLabel: track ? track.getAttribute('aria-label') : null,
                  };
                }"""
            )
            page.wait_for_timeout(300)
            report["ready_room_to_battle"] = {"tabs": ready_tabs, "focus": ready_focus}

            # Make sure focus is not in a text field and no button is focused:
            # the bindings must work with nothing focused in particular.
            page.evaluate(
                "() => { const el = document.activeElement; if (el && el.blur) el.blur(); }"
            )
            page.wait_for_timeout(80)
            report["battle_focus"] = active_info(page)

            # ── B116: ↑/↓ move the angle by 1° and clamp; ←/→ face and move ─
            before = aim_state(page)
            report["aim_before"] = before
            page.keyboard.press("ArrowUp")
            wait_aim(page, expected_angle=before["angle"] + 1)
            report["angle_after_up"] = aim_state(page)
            page.keyboard.press("ArrowDown")
            wait_aim(page, expected_angle=before["angle"])
            report["angle_after_down"] = aim_state(page)

            # Clamp: pressing ↑ past the clamp maximum stays at the clamp
            # maximum; pressing ↓ the same count returns to the start angle.
            steps_to_max = (before["clampMax"] - before["angle"]) + 4
            for _ in range(steps_to_max):
                page.keyboard.press("ArrowUp")
            wait_aim(page, expected_angle=before["clampMax"])
            angle_at_clamp = aim_state(page)
            for _ in range(steps_to_max - 4):
                page.keyboard.press("ArrowDown")
            wait_aim(page, expected_angle=before["angle"])
            report["angle_clamp"] = {
                "clampMax": before["clampMax"],
                "at": angle_at_clamp["angle"],
                "back": aim_state(page)["angle"],
            }

            # Movement / facing: ←/→ send turn:move (server-owned) and do not
            # change the aim angle.
            move_before = player_info(page)
            page.keyboard.press("ArrowRight")
            page.wait_for_function(
                """(x) => {
                  const s = window.__mjolnir.shell.getState();
                  const p = (s.players || []).find((x) => x.slot === s.activeSlot);
                  return !!p && Number(p.x) === x;
                }""",
                arg=move_before["x"] + 20,
                timeout=8000,
            )
            page.wait_for_timeout(120)
            move_right = player_info(page)
            page.keyboard.press("ArrowLeft")
            page.wait_for_function(
                """(x) => {
                  const s = window.__mjolnir.shell.getState();
                  const p = (s.players || []).find((x) => x.slot === s.activeSlot);
                  return !!p && Number(p.x) === x;
                }""",
                arg=move_before["x"],
                timeout=8000,
            )
            page.wait_for_timeout(120)
            move_left = player_info(page)
            report["move"] = {
                "before": move_before,
                "after_right": move_right,
                "after_left": move_left,
                "angle_after": aim_state(page)["angle"],
            }

            # ── Items: F1 selects the first item slot ──────────────────────
            item_before = aim_state(page)
            page.keyboard.press("F1")
            page.wait_for_function(
                "() => { const w = document.querySelector('[data-family=\"aimWidget\"]');"
                " return !!w && w.getAttribute('data-item-id') === 'empower'; }",
                timeout=8000,
            )
            page.wait_for_timeout(80)
            report["item"] = {
                "before": item_before["local"]["itemId"] if item_before and item_before.get("local") else null,
                "after_f1": aim_state(page)["local"]["itemId"],
                "widget_item_id": page.evaluate(
                    "() => document.querySelector('[data-family=\"aimWidget\"]')?.getAttribute('data-item-id')"
                ),
                "active_items": player_info(page)["items"],
                "selected_buttons": page.evaluate(
                    """() => [...document.querySelectorAll('[data-role="item-button"]')]
                         .map((b) => ({
                           id: b.getAttribute('data-item-id'),
                           selected: b.getAttribute('data-selected'),
                         }))"""
                ),
            }

            # ── Fire (Space) through the binding; the server resolves it ───
            arm_send_capture(page)
            reset_sent(page)
            turn_before = shell_turn(page)
            # B115: hold the fire key; the bar charges from 0 at CHARGE_RATE
            # (50 %/s — 20 ms per percent, controlled clock); the release
            # fires at the bar's value.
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
            page.evaluate("() => window.__advance(1200)")
            page.wait_for_function(
                "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
                " return !!el && Number(el.getAttribute('data-power')) === 60; }",
                timeout=8000,
            )
            aimed = aim_state(page)
            page.keyboard.up("Space")
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " const ms = window.__mjolnir.messages;"
                " return s.turn >= 1 && s.shotResults.length >= 1 &&"
                " ms.some(m => m.type === 'battle:damage' && Array.isArray(m.events) &&"
                " m.events.some(e => e.type === 'shot')); }",
                timeout=15000,
            )
            page.wait_for_timeout(200)
            sent = sent_messages(page)
            shot_event = page.evaluate(
                """() => {
                  const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
                  for (const m of ms) {
                    for (const e of m.events || []) {
                      if (e.type === 'shot') {
                        return {
                          typeId: e.typeId,
                          shot: e.shot,
                          angle: e.angle,
                          power: e.power,
                          itemId: e.itemId ?? null,
                        };
                      }
                    }
                  }
                  return null;
                }"""
            )
            report["fire"] = {
                "aimed": aimed,
                "sent": [m for m in sent if m.get("type") == "turn:shot"],
                "all_sent": [m.get("type") for m in sent],
                "server_shot": shot_event,
                "turn_before": turn_before,
                "turn_after": shell_turn(page),
            }

            # ── Modified keys are never commands ───────────────────────────
            reset_sent(page)
            turn_frozen = shell_turn(page)
            for chord in ("Control+Space", "Meta+Space", "Alt+Space", "Control+h", "Alt+t"):
                page.keyboard.press(chord)
            page.wait_for_timeout(400)
            report["modified"] = {
                "sent": sent_messages(page),
                "flow": flow_state(page),
                "turn_before": turn_frozen,
                "turn_after": shell_turn(page),
            }

            # ── Typing in the chat box is a letter, not a command ──────────
            reset_sent(page)
            turn_chat = shell_turn(page)
            page.keyboard.press("t")
            page.wait_for_function(
                "() => !!document.querySelector('[data-screen=\"chat\"]')",
                timeout=10000,
            )
            page.wait_for_timeout(200)
            chat_focus = active_info(page)
            page.keyboard.type("f")
            page.keyboard.type("h")
            page.keyboard.press("Space")
            page.wait_for_timeout(300)
            report["chat_typing"] = {
                "focus": chat_focus,
                "value": active_info(page)["value"],
                "sent": sent_messages(page),
                "flow": flow_state(page),
                "turn_before": turn_chat,
                "turn_after": shell_turn(page),
            }
            page.keyboard.press("Escape")
            page.wait_for_function(
                "() => !document.querySelector('[data-screen=\"chat\"]') &&"
                " window.__mjolnir.flow.getState().overlay === null",
                timeout=10000,
            )
            report["chat_closed"] = flow_state(page)

            # ── Help binding over the battle; Escape closes it (not pause) ─
            page.keyboard.press("h")
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().overlay === 'help' &&"
                " !!document.querySelector('[data-screen=\"help\"]')",
                timeout=10000,
            )
            report["help_in_battle"] = {
                "flow": flow_state(page),
                "help": help_bindings(page),
                "screenshot_note": help_screenshot_note(page),
            }
            page.keyboard.press("Escape")
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().overlay === null &&"
                " !document.querySelector('[data-screen=\"help\"]')",
                timeout=10000,
            )
            report["help_closed_in_battle"] = flow_state(page)

            # ── Pause binding: Escape opens pause, Escape closes it ────────
            page.keyboard.press("Escape")
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().overlay === 'pause' &&"
                " !!document.querySelector('[data-screen=\"pause\"]')",
                timeout=10000,
            )
            report["pause_opened"] = flow_state(page)
            page.keyboard.press("Escape")
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().overlay === null &&"
                " window.__mjolnir.flow.getState().screen === 'battle'",
                timeout=10000,
            )
            report["pause_closed"] = flow_state(page)

            # ── A rebind in the stored settings takes effect at once ───────
            page.evaluate(
                """() => {
                  const KEY = 'mjolnir.settings.v1';
                  const current = JSON.parse(localStorage.getItem(KEY) || 'null') || {};
                  const controls = Object.assign(
                    { fire: 'Space', angleUp: 'ArrowUp', angleDown: 'ArrowDown',
                      moveLeft: 'ArrowLeft', moveRight: 'ArrowRight',
                      item1: 'F1', item2: 'F2', item3: 'F3', item4: 'F4', item5: 'F5', item6: 'F6',
                      chat: 'T', help: 'H', pause: 'Escape' },
                    current.controls || {},
                    { fire: 'F', angleUp: 'J' },
                  );
                  const next = Object.assign({}, current, { controls });
                  localStorage.setItem(KEY, JSON.stringify(next));
                }"""
            )
            reset_sent(page)
            turn_rebind = shell_turn(page)
            angle_before_rebind = aim_state(page)["angle"]
            page.keyboard.press("j")
            wait_aim(page, expected_angle=angle_before_rebind + 1)
            report["rebind_angle"] = {
                "before": angle_before_rebind,
                "after": aim_state(page)["angle"],
            }
            # B115: hold the rebound fire key; charge (controlled clock to
            # 60 %); release fires at the bar's value.
            page.evaluate(
                """() => {
                  if (!window.__advance) {
                    window.__t = Date.now();
                    Date.now = () => window.__t;
                    window.__advance = (ms) => { window.__t += ms; };
                  }
                }"""
            )
            page.keyboard.down("f")
            page.evaluate("() => window.__advance(1200)")
            page.wait_for_function(
                "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
                " return !!el && Number(el.getAttribute('data-power')) === 60; }",
                timeout=8000,
            )
            aimed_rebind = aim_state(page)
            page.keyboard.up("f")
            page.wait_for_function(
                f"() => window.__mjolnir.shell.getState().turn >= {turn_rebind['turn'] + 1}",
                timeout=15000,
            )
            page.wait_for_timeout(200)
            rebind_sent = [
                m for m in sent_messages(page) if m.get("type") == "turn:shot"
            ]
            report["rebind_fire"] = {
                "aimed": aimed_rebind,
                "sent": rebind_sent,
                "turn_before": turn_rebind,
                "turn_after": shell_turn(page),
            }
            # And the Help list now shows the rebound keys.
            page.keyboard.press("h")
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().overlay === 'help'",
                timeout=10000,
            )
            report["help_after_rebind"] = help_bindings(page)
            page.keyboard.press("Escape")
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().overlay === null",
                timeout=10000,
            )

            report["final_flow"] = flow_state(page)
            ctx.close()
        finally:
            browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
