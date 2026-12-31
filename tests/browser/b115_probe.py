#!/usr/bin/env python3
"""B115 — the power charges while you hold, and the release fires.

Usage: python3 tests/browser/b115_probe.py <page-url>

Opens two clients (Bastion typeId 0 in slot 0, Sweep typeId 5 in slot 1),
starts a live match and exercises the charged shot in headless Chromium:

  1. the bar is the original's: section marks at 25 %, 50 % and 75 % and a
     yellow slit at the previous shot's power; clicking the power track
     changes nothing (no click-a-spot gesture);
  2. holding the fire key charges the bar from 0 at CHARGE_RATE (50 %/s —
     20 ms per percent, on a controlled clock), one frame at a time, the
     readout and fill follow every frame, the turn timer keeps counting,
     and a long hold never passes 100 %;
  3. the release fires at the power the bar showed that frame — the
     turn:shot intent carries it and the server resolves it;
  4. the same shot key gives a known power (33 %) on a later turn, and the
     slit moves to the power just fired;
  5. the mouse still works: the pointer sets the angle, pressing the Fire
     button charges, and releasing it fires at the bar's value.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import sys

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0  # Bastion: S1 clamp 10..55, forceMax 46
SLOT1_TANK = 5  # Sweep:   S1 clamp 10..90, forceMax 35
VIEWPORT = {"width": 1280, "height": 720}

READ_WIDGET_JS = """
() => {
  const w = document.querySelector('[data-family="aimWidget"]');
  if (!w) return null;
  // The HUD moves the aim widget's children out of its root into its own
  // panels (chrome-less root carries the data attributes), so the bar's
  // parts are queried inside the mounted HUD.
  const hud = document.querySelector('[data-family="hud"]') || document;
  const track = hud.querySelector('[data-role="power-track"]');
  const tr = track ? track.getBoundingClientRect() : null;
  const sections = [...hud.querySelectorAll('[data-role="power-section"]')].map((s) => {
    const r = s.getBoundingClientRect();
    return {
      mark: s.getAttribute('data-mark'),
      left: s.getAttribute('data-left'),
      ratio: tr && tr.width > 0 ? (r.left + r.width / 2 - tr.left) / tr.width : null,
    };
  });
  const slit = hud.querySelector('[data-role="power-slit"]');
  const fill = hud.querySelector('[data-role="power-fill"]');
  return {
    typeId: Number(w.getAttribute('data-type-id')),
    angle: Number(w.getAttribute('data-angle')),
    power: Number(w.getAttribute('data-power')),
    min: Number(w.getAttribute('data-clamp-min')),
    max: Number(w.getAttribute('data-clamp-max')),
    readout: hud.querySelector('[data-role="power-readout"]')?.textContent ?? null,
    fillPower: fill ? fill.getAttribute('data-power') : null,
    fillWidth: fill ? fill.style.width : null,
    markerLeft: hud.querySelector('[data-role="power-marker"]')?.style.left ?? null,
    sections,
    slit: slit
      ? {
          power: slit.getAttribute('data-power'),
          left: slit.getAttribute('data-left'),
          styleLeft: slit.style.left,
          color: getComputedStyle(slit).backgroundColor,
        }
      : null,
  };
}
"""

READ_TIMER_JS = """
() => {
  const el = document.querySelector('[data-element="turnTimer"]');
  if (!el) return null;
  return {
    remainingTicks: Number(el.getAttribute('data-remaining-ticks')),
    remainingSeconds: Number(el.getAttribute('data-remaining-seconds')),
    turn: Number(el.getAttribute('data-turn')),
  };
}
"""



READ_SERVER_SHOT_JS = """
() => {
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
}
"""


def read_server_shot(page):
    return page.evaluate(READ_SERVER_SHOT_JS)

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


def read_widget(page):
    return page.evaluate(READ_WIDGET_JS)


def read_timer(page):
    return page.evaluate(READ_TIMER_JS)


def install_clock(page):
    """B115: a controlled clock so power = CHARGE_RATE * elapsed is exact
    (20 ms per percent). Installed once per page."""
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
    """Record every turn:shot intent the client sends from now on."""
    page.evaluate(
        """() => {
          window.__b115 = { sent: [] };
          if (window.__b115Wrapped) return;
          window.__b115Wrapped = true;
          const orig = window.__mjolnir.net.sendIntent.bind(window.__mjolnir.net);
          window.__mjolnir.net.sendIntent = (message) => {
            window.__b115.sent.push(message);
            return orig(message);
          };
        }"""
    )


def captured(page):
    return page.evaluate("() => (window.__b115 && window.__b115.sent) || []")


def wait_active(page, slot):
    page.wait_for_function(
        f"() => window.__mjolnir.shell.getState().activeSlot === {slot} &&"
        " window.__mjolnir.flow.getState().screen === 'battle' &&"
        " !!document.querySelector('[data-family=\"aimWidget\"]');",
        timeout=15000,
    )


def wait_turn(page, turn, shots):
    for p in (page,):
        p.wait_for_function(
            """({ turn, shots }) => {
              const s = window.__mjolnir.shell.getState();
              return s.turn >= turn && (s.shotResults || []).length >= shots;
            }""",
            arg={"turn": turn, "shots": shots},
            timeout=15000,
        )


def sample_charge(page, steps, advance_ms, wait_ms):
    """Hold Enter (already pressed) and advance the controlled clock one
    small step per displayed animation frame, recording the bar's DOM every
    frame. Returns the samples after stopping."""
    page.evaluate(
        """() => {
          window.__b115Samples = [];
          window.__b115Sampling = true;
          const step = () => {
            const w = document.querySelector('[data-family="aimWidget"]');
            const fill = document.querySelector('[data-role="power-fill"]');
            const ro = document.querySelector('[data-role="power-readout"]');
            const marker = document.querySelector('[data-role="power-marker"]');
            if (w && fill) {
              window.__b115Samples.push({
                power: Number(w.getAttribute('data-power')),
                fill: fill.getAttribute('data-power'),
                width: fill.style.width,
                readout: ro ? ro.textContent : null,
                markerLeft: marker ? marker.style.left : null,
              });
            }
            if (!window.__b115Sampling) return;
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }"""
    )
    for _ in range(steps):
        page.evaluate("(ms) => window.__advance(ms)", advance_ms)
        page.wait_for_timeout(wait_ms)
    return page.evaluate(
        """() => {
          window.__b115Sampling = false;
          return window.__b115Samples;
        }"""
    )


def point_clamp(page, angle):
    """Set the angle through the real pointer on the clamp track."""
    box = page.locator('[data-role="clamp-track"]').bounding_box()
    if not box or not (box["width"] > 0):
        raise AssertionError("clamp-track: no bounding box")
    step = box["width"] / 180.0
    x = box["x"] + step * angle
    y = box["y"] + box["height"] / 2.0
    value = None
    for _ in range(8):
        page.mouse.move(box["x"] + 2.0, y)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(25)
        w = read_widget(page)
        value = w["angle"]
        if value == angle:
            return w
        x += (angle - value) * step
    return read_widget(page)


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
        wait_active(page2, 1)

        # ── 1. the bar: marks, yellow slit, no click-a-spot gesture ─────
        initial = read_widget(page2)

        track = page2.locator('[data-role="power-track"]').bounding_box()
        if not track or not (track["width"] > 0):
            raise AssertionError("power-track: no bounding box")
        page2.mouse.click(
            track["x"] + track["width"] * 0.8,
            track["y"] + track["height"] / 2.0,
        )
        page2.wait_for_timeout(120)
        after_track_click = read_widget(page2)

        # ── 2+3. charge while held: 0 -> 100, smooth, timer runs ────────
        install_clock(page2)
        arm_capture(page2)
        timer_before = read_timer(page2)
        page2.keyboard.down("Enter")
        page2.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 0; }",
            timeout=8000,
        )
        charge_start = read_widget(page2)
        samples = sample_charge(page2, steps=110, advance_ms=20, wait_ms=17)
        # The clock is now at +2200 ms: the bar must sit at its maximum and
        # stay there on further advancing.
        at_max = read_widget(page2)
        page2.evaluate("() => window.__advance(2000)")
        page2.wait_for_timeout(80)
        over_max = read_widget(page2)
        timer_during = read_timer(page2)
        page2.keyboard.up("Enter")
        wait_turn(page2, 1, 1)
        page2.wait_for_timeout(120)
        shot1_sent = captured(page2)[-1] if captured(page2) else None
        shot1_server = read_server_shot(page2)
        shot1_after = read_widget(page2)
        turn1 = page2.evaluate("() => window.__mjolnir.shell.getState().turn")

        # ── 4. the mouse still works: pointer angle + Fire hold/release ──
        wait_active(page1, 0)
        install_clock(page1)
        arm_capture(page1)
        aimed = point_clamp(page1, 30)
        fire_box = page1.locator('[data-role="fire"]').bounding_box()
        if not fire_box or not (fire_box["width"] > 0):
            raise AssertionError("fire button: no bounding box")
        page1.mouse.move(
            fire_box["x"] + fire_box["width"] / 2.0,
            fire_box["y"] + fire_box["height"] / 2.0,
        )
        page1.mouse.down()
        page1.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 0; }",
            timeout=8000,
        )
        page1.evaluate("() => window.__advance(1000)")
        page1.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 50; }",
            timeout=8000,
        )
        mouse_aim = read_widget(page1)
        page1.mouse.up()
        wait_turn(page1, 2, 2)
        page1.wait_for_timeout(120)
        mouse_sent = captured(page1)[-1] if captured(page1) else None
        mouse_server = read_server_shot(page1)
        turn2 = page1.evaluate("() => window.__mjolnir.shell.getState().turn")

        # ── 5. known power 33 % on the next turn; the slit moves to it ───
        wait_active(page2, 1)
        before_third = len(captured(page2))
        page2.keyboard.down("Enter")
        page2.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 0; }",
            timeout=8000,
        )
        page2.evaluate("() => window.__advance(660)")
        page2.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === 33; }",
            timeout=8000,
        )
        third_aim = read_widget(page2)
        page2.keyboard.up("Enter")
        wait_turn(page2, 3, 3)
        page2.wait_for_timeout(120)
        sent2 = captured(page2)
        third_sent = sent2[-1] if len(sent2) > before_third else None
        third_server = read_server_shot(page2)
        shot3_after = read_widget(page2)
        turn3 = page2.evaluate("() => window.__mjolnir.shell.getState().turn")

        unhandled = []
        for page in (page1, page2):
            unhandled.extend(page.evaluate("() => window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "initial": initial,
            "after_track_click": after_track_click,
            "timer_before": timer_before,
            "timer_during": timer_during,
            "charge_start": charge_start,
            "samples": samples,
            "at_max": at_max,
            "over_max": over_max,
            "shot1": {"sent": shot1_sent, "server": shot1_server, "after": shot1_after, "turn": turn1},
            "mouse": {
                "aimed": aimed,
                "at_fire": mouse_aim,
                "sent": mouse_sent,
                "server": mouse_server,
                "turn": turn2,
            },
            "shot3": {
                "aim": third_aim,
                "sent": third_sent,
                "server": third_server,
                "after": shot3_after,
                "turn": turn3,
            },
        }
    finally:
        ctx1.close()
        ctx2.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b115_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b115 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
