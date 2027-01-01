#!/usr/bin/env python3
"""B129 — the client knows which player it is, and the controls are live only
on your turn.

A real two-browser probe (headless Chromium, 1280x720, fail closed). It starts
its own world (the game server and the static client server on free ports),
drives TWO independent browser contexts into ONE room, picks different mobiles
and ready-ups both:

  1. the server tells each client its own player id (`you` on its addressed
     turn:state, from the room/join state) — each page knows its own id and
     its own player row, and the two ids differ;
  2. the turn-order roster marks the local player — the page's own row carries
     `data-self="true"` and a visible "you" tag (exactly one per page), and the
     other page's marker is on the other row;
  3. the client whose turn it is NOT cannot move its aim or fire: the aim
     widget and Fire button are disabled and carry the not-your-turn mark;
     a real mouse drag on the aim track, the ↑/↓ aim keys and ←/→ move keys,
     a Space
     hold and a click on Fire change neither its local aim nor its power, and
     send no turn:shot intent — the server's turn, shot count and messages do
     not move;
  4. the client whose turn it IS has live controls: the aim widget and Fire
     are enabled, a real mouse move on the aim track moves the aim, holding
     Space charges the bar and releasing fires at the shown power, the server
     resolves the shot, and the turn advances;
  5. after the turn passes, the roles swap: the previously non-active client's
     controls become live and the other's become inert.

If Playwright/Chromium cannot launch, or the world cannot start, this exits
non-zero and prints no JSON — it never skips. It prints one JSON object of
measured evidence on stdout; the node test asserts it.

Usage: python3 tests/browser/b129_probe.py
"""

import json
import os
import signal
import socket
import subprocess
import sys
import time
import urllib.request

VIEWPORT = {"width": 1280, "height": 720}
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

SLOT0_TANK = 0  # baseDelay 520
SLOT1_TANK = 5  # baseDelay 480 — the lower cell is active first


def fail(message, evidence=None):
    print(message, file=sys.stderr)
    if evidence is not None:
        print(json.dumps(evidence, indent=2))
    sys.exit(1)


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_health(port, timeout=25):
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


def wait_static(port, timeout=25):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=2) as r:
                if r.status == 200:
                    return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.25)
    return False


class World:
    """The probe's own world: the game server and the static client server."""

    def __init__(self):
        self.game_port = None
        self.static_port = None
        self.game = None
        self.static = None

    def start(self):
        self.game_port = free_port()
        env = dict(os.environ, MJOLNIR_HOST="127.0.0.1", MJOLNIR_PORT=str(self.game_port))
        self.game = subprocess.Popen(
            ["node", "server/server.js"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not wait_health(self.game_port):
            self.stop()
            fail(f"the game server never answered /health on port {self.game_port}")
        self.static_port = free_port()
        self.static = subprocess.Popen(
            ["node", "scripts/serve.mjs", "--port", str(self.static_port)],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not wait_static(self.static_port):
            self.stop()
            fail(f"the static client server never answered on port {self.static_port}")
        return self.url("Alpha")

    def url(self, name):
        return (
            f"http://127.0.0.1:{self.static_port}/"
            f"?ws=ws://127.0.0.1:{self.game_port}/ws&name={name}"
        )

    def stop(self):
        for proc in (self.game, self.static):
            if proc is None:
                continue
            try:
                proc.send_signal(signal.SIGKILL)
                proc.wait(timeout=5)
            except Exception:  # noqa: BLE001
                try:
                    proc.kill()
                except Exception:  # noqa: BLE001
                    pass
        self.game = None
        self.static = None


IDENTITY_JS = """() => {
  const s = window.__mjolnir.shell.getState();
  const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
  const last = ms.length ? ms[ms.length - 1] : null;
  const me = s.players.find((p) => p.id === s.selfPlayerId) || null;
  const root = document.querySelector('[data-screen="battle"]') || document;
  const rows = [...root.querySelectorAll('[data-role="roster-player"]')];
  const tags = [...root.querySelectorAll('[data-role="self-tag"]')];
  return {
    selfPlayerId: s.selfPlayerId ?? null,
    selfSlot: me ? me.slot : null,
    selfDisplayName: me ? (me.displayName ?? null) : null,
    activeSlot: s.activeSlot ?? null,
    slots: s.players.map((p) => ({ id: p.id, slot: p.slot, name: p.displayName })),
    lastStateYou: last ? (last.you ?? null) : null,
    yous: [...new Set(ms.map((m) => m.you).filter((v) => typeof v === 'string'))],
    selfRows: rows
      .filter((r) => r.getAttribute('data-self') === 'true')
      .map((r) => r.getAttribute('data-player-slot')),
    selfTags: tags.map((t) => ({
      slot: t.getAttribute('data-player-slot'),
      text: (t.textContent || '').trim(),
    })),
    rows: rows.map((r) => ({
      slot: r.getAttribute('data-player-slot'),
      self: r.getAttribute('data-self'),
      text: (r.textContent || '').trim(),
    })),
  };
}"""

CONTROLS_JS = """() => {
  const w = document.querySelector('[data-family="aimWidget"]');
  const fire = document.querySelector('[data-role="fire"]');
  const turnOwner = document.querySelector('[data-role="turn-owner"]');
  const fill = document.querySelector('[data-role="power-fill"]');
  const s = window.__mjolnir.shell.getState();
  const ms = window.__mjolnir.messages;
  const damage = ms.filter((m) => m.type === 'battle:damage');
  const shots = damage.flatMap((m) => (m.events || []).filter((e) => e.type === 'shot'));
  const lastShot = shots.length ? shots[shots.length - 1] : null;
  return {
    widgetFound: !!w,
    widgetMyTurn: w ? w.getAttribute('data-is-my-turn') : null,
    widgetEnabled: w ? w.getAttribute('data-enabled') : null,
    widgetAngle: w ? Number(w.getAttribute('data-angle')) : null,
    widgetPower: w ? Number(w.getAttribute('data-power')) : null,
    widgetClampMin: w ? Number(w.getAttribute('data-clamp-min')) : null,
    widgetClampMax: w ? Number(w.getAttribute('data-clamp-max')) : null,
    fireFound: !!fire,
    fireDisabled: fire ? fire.hasAttribute('disabled') : null,
    fireAriaDisabled: fire ? fire.getAttribute('aria-disabled') : null,
    fireEnabled: fire ? fire.getAttribute('data-enabled') : null,
    fireState: fire ? fire.getAttribute('data-state') : null,
    fireLabel: fire ? (fire.getAttribute('aria-label') || '') : null,
    turnOwnerText: turnOwner ? (turnOwner.textContent || '').trim() : null,
    turnOwner: turnOwner ? turnOwner.getAttribute('data-owner') : null,
    fillPower: fill ? Number(fill.getAttribute('data-power')) : null,
    turn: s.turn,
    activeSlot: s.activeSlot,
    shotResults: (s.shotResults || []).length,
    messages: ms.length,
    holdStartMs: window.__mjolnir.aim.holdStartMs,
    localAngle: window.__mjolnir.aim.angle,
    localPower: window.__mjolnir.aim.power,
    sent: window.__b129Sent || [],
    lastShot: lastShot
      ? { typeId: lastShot.typeId, shot: lastShot.shot, angle: lastShot.angle, power: lastShot.power }
      : null,
  };
}"""


def install_intent_log(page):
    page.evaluate(
        """() => {
          if (window.__b129Sent) return;
          const net = window.__mjolnir.net;
          const original = net.sendIntent.bind(net);
          window.__b129Sent = [];
          net.sendIntent = (message) => {
            window.__b129Sent.push({
              type: message.type,
              typeId: message.typeId ?? null,
              shot: message.shot ?? null,
              angle: message.angle ?? null,
              power: message.power ?? null,
            });
            return original(message);
          };
        }"""
    )


def reset_sent(page):
    page.evaluate("() => { window.__b129Sent = []; }")


def controls(page):
    return page.evaluate(CONTROLS_JS)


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


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def wait_active(page, slot):
    page.wait_for_function(
        """(slot) => {
          const s = window.__mjolnir.shell.getState();
          const w = document.querySelector('[data-family="aimWidget"]');
          return s.activeSlot === slot &&
            window.__mjolnir.flow.getState().screen === 'battle' && !!w;
        }""",
        arg=slot,
        timeout=20000,
    )


def wait_controls(page, mine):
    """Wait until the mounted HUD shows the expect turn-ownership state."""
    page.wait_for_function(
        """(mine) => {
          const w = document.querySelector('[data-family="aimWidget"]');
          const f = document.querySelector('[data-role="fire"]');
          return !!w && !!f &&
            w.getAttribute('data-is-my-turn') === String(mine) &&
            f.getAttribute('data-enabled') === String(mine);
        }""",
        arg=mine,
        timeout=20000,
    )


def wait_turn(page, turn):
    page.wait_for_function(
        """(turn) => {
          const s = window.__mjolnir.shell.getState();
          return s.turn >= turn;
        }""",
        arg=turn,
        timeout=20000,
    )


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


def drag_aim(page, target_angle):
    box = page.locator('[data-role="clamp-track"]').bounding_box()
    if not box or box["width"] <= 0:
        raise AssertionError("clamp-track has no bounding box")
    x = box["x"] + box["width"] * (target_angle / 180.0)
    y = box["y"] + box["height"] / 2.0
    page.mouse.move(box["x"] + 2, y)
    page.mouse.down()
    page.mouse.move(x, y, steps=5)
    page.mouse.up()


def main():
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        fail("playwright is not installed — the probe cannot run (fail closed)")

    world = World()
    try:
        url1 = world.start()
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001
        world.stop()
        fail(f"the world could not start: {exc}")
    url2 = world.url("Beta")

    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    contexts = []
    try:
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch(headless=True)
            except Exception as exc:  # noqa: BLE001
                fail(f"chromium could not launch: {exc}")
            for _ in range(2):
                ctx = browser.new_context(viewport=VIEWPORT)
                contexts.append(ctx)
            page1 = contexts[0].new_page()
            page2 = contexts[1].new_page()
            attach_events(page1, events)
            attach_events(page2, events)
            page1.goto(url1, wait_until="load")
            page2.goto(url2, wait_until="load")
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir && window.__mjolnir.shell &&"
                    " window.__mjolnir.shell.getState().connection === 'connected'",
                    timeout=30000,
                )
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"title\"]') !== null",
                    timeout=20000,
                )
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.length === 2",
                    timeout=20000,
                )
                page.locator('[data-menu-item="play"]').first.click(timeout=8000)
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
                    timeout=20000,
                )
            send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
            send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
            for page, type_id in ((page1, SLOT0_TANK), (page2, SLOT1_TANK)):
                page.wait_for_function(
                    """(typeId) => {
                      const ps = window.__mjolnir.shell.getState().players || [];
                      return ps.some((p) => p.typeId === typeId);
                    }""",
                    arg=type_id,
                    timeout=20000,
                )
            for page in (page1, page2):
                page.locator('[data-feature="ready"] button').first.click(timeout=8000)
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                    " !!document.querySelector('[data-role=\"fire\"]') &&"
                    " !!document.querySelector('[data-family=\"aimWidget\"]');",
                    timeout=20000,
                )
            for page in (page1, page2):
                install_intent_log(page)
                install_clock(page)

            # Slot 1 (tank 5, 480 cells) is active first.
            wait_active(page1, 1)
            wait_active(page2, 1)
            wait_controls(page2, True)
            wait_controls(page1, False)

            pages = {0: page1, 1: page2}
            active_slot = 1
            other_slot = 0
            active_page = pages[active_slot]
            other_page = pages[other_slot]

            report = {"identity": {}, "roster": {}, "phases": {}}

            # ── 1+2. identity and the roster's "you" marker ─────────────────
            id1 = page1.evaluate(IDENTITY_JS)
            id2 = page2.evaluate(IDENTITY_JS)
            report["identity"] = {"page1": id1, "page2": id2}
            mine1 = page1.evaluate(CONTROLS_JS)
            mine2 = page2.evaluate(CONTROLS_JS)
            report["controls_start"] = {"page1": mine1, "page2": mine2}

            # ── 3. the client whose turn it is NOT is inert ─────────────────
            reset_sent(other_page)
            before_off = controls(other_page)
            # Real pointer drag across the whole aim track.
            box = other_page.locator('[data-role="clamp-track"]').bounding_box()
            if not box or box["width"] <= 0:
                raise AssertionError("non-active client: clamp-track has no bounding box")
            target = before_off["widgetClampMax"] if before_off["widgetAngle"] < before_off["widgetClampMax"] else before_off["widgetClampMin"]
            drag_aim(other_page, target)
            other_page.wait_for_timeout(120)
            # Aim keys (↑/↓) and movement keys (←/→) are all inert off-turn.
            other_page.keyboard.press("ArrowUp")
            other_page.keyboard.press("ArrowDown")
            other_page.keyboard.press("ArrowLeft")
            other_page.keyboard.press("ArrowRight")
            other_page.wait_for_timeout(80)
            # Real Space hold: the bar must not start charging and no shot is sent.
            other_page.keyboard.down("Space")
            other_page.wait_for_timeout(180)
            other_page.evaluate("() => window.__advance(660)")
            other_page.wait_for_timeout(80)
            mid_off = controls(other_page)
            other_page.keyboard.up("Space")
            other_page.wait_for_timeout(120)
            # Real click on the disabled Fire button.
            other_page.wait_for_function(
                "() => { const f = document.querySelector('[data-role=\"fire\"]');"
                " if (!f) return false; const r = f.getBoundingClientRect();"
                " return r.width > 0 && r.height > 0; }",
                timeout=10000,
            )
            fire_box = other_page.locator('[data-role="fire"]').bounding_box()
            if not fire_box or fire_box["width"] <= 0:
                raise AssertionError("non-active client: Fire button has no bounding box")
            other_page.mouse.move(
                fire_box["x"] + fire_box["width"] / 2.0,
                fire_box["y"] + fire_box["height"] / 2.0,
            )
            other_page.mouse.down()
            other_page.wait_for_timeout(120)
            other_page.evaluate("() => window.__advance(660)")
            other_page.mouse.up()
            other_page.wait_for_timeout(200)
            after_off = controls(other_page)
            report["phases"]["not_my_turn"] = {
                "slot": other_slot,
                "before": before_off,
                "during_hold": mid_off,
                "after": after_off,
            }

            # ── 4. the client whose turn it IS has live controls ────────────
            reset_sent(active_page)
            before_on = controls(active_page)
            lo = before_on["widgetClampMin"]
            hi = before_on["widgetClampMax"]
            before_angle = before_on["widgetAngle"]
            target = (
                45
                if lo <= 45 <= hi and before_angle != 45
                else (hi if before_angle != hi else lo)
            )
            drag_aim(active_page, target)
            active_page.wait_for_function(
                """(before) => {
                  const w = document.querySelector('[data-family="aimWidget"]');
                  return !!w && Number(w.getAttribute('data-angle')) !== before;
                }""",
                arg=before_on["widgetAngle"],
                timeout=8000,
            )
            active_page.wait_for_timeout(100)
            after_aim = controls(active_page)
            # Hold Space, advance the clock to a known power (33 %), release.
            turn_before = after_aim["turn"]
            shots_before = after_aim["shotResults"]
            active_page.keyboard.down("Space")
            active_page.wait_for_function(
                "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
                " return !!el && Number(el.getAttribute('data-power')) === 0; }",
                timeout=8000,
            )
            active_page.evaluate("() => window.__advance(660)")
            active_page.wait_for_function(
                "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
                " return !!el && Number(el.getAttribute('data-power')) === 33; }",
                timeout=8000,
            )
            during_hold = controls(active_page)
            active_page.keyboard.up("Space")
            wait_turn(active_page, turn_before + 1)
            active_page.wait_for_function(
                """(shots) => {
                  const s = window.__mjolnir.shell.getState();
                  return (s.shotResults || []).length > shots;
                }""",
                arg=shots_before,
                timeout=15000,
            )
            active_page.wait_for_timeout(150)
            after_on = controls(active_page)
            report["phases"]["my_turn"] = {
                "slot": active_slot,
                "before": before_on,
                "after_aim": after_aim,
                "during_hold": during_hold,
                "after_fire": after_on,
            }

            # ── 5. the turn passes: the roles swap ──────────────────────────
            wait_turn(other_page, turn_before + 1)
            wait_active(page1, other_slot)
            wait_active(page2, other_slot)
            wait_controls(other_page, True)
            wait_controls(active_page, False)
            reset_sent(active_page)
            swapped_before = controls(active_page)
            drag_aim(active_page, target)
            active_page.keyboard.down("Space")
            active_page.wait_for_timeout(150)
            active_page.keyboard.up("Space")
            active_page.wait_for_timeout(150)
            swapped_after = controls(active_page)
            report["phases"]["swapped"] = {
                "new_active_slot": other_slot,
                "old_active_before": swapped_before,
                "old_active_after": swapped_after,
                "new_active_now": controls(other_page),
            }

            report["errors"] = {
                **events,
                "unhandled_rejections": list(
                    page1.evaluate("() => window.__unhandledRejections || []")
                )
                + list(page2.evaluate("() => window.__unhandledRejections || []")),
            }
            report["ok"] = True
            print(json.dumps(report, indent=2))
    finally:
        for ctx in contexts:
            try:
                ctx.close()
            except Exception:  # noqa: BLE001
                pass
        world.stop()


if __name__ == "__main__":
    main()
