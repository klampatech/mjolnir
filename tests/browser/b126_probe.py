#!/usr/bin/env python3
"""B126 — the battle HUD's controls do not print on top of the turn timer.

A real-browser geometry probe (headless Chromium, 1280x720, fail closed).
It starts its own world (the game server and the static client server on
free ports), drives two real clients to the battle screen, and MEASURES
the rendered boxes:

  - the turn timer readout (`[data-element="turnTimer"]`) still reads at
    x >= 1100 (the timer panel is at 1100/16 and is NOT moved);
  - each toolbar control (`Help`, `Pause`, `Chat`, `Spectate`) is visible,
    legible (non-zero box, inside the viewport) and does NOT intersect the
    timer readout;
  - the key hints (`H`, `Escape`, `T`) are still rendered;
  - the whole controls row (`[data-role="controls"]`) lies clear of the
    timer panel's box (`[data-panel="timer"]`).

If Playwright/Chromium cannot launch, or the world cannot start, this
exits non-zero and prints no JSON — it never skips. If a measurement
fails, it prints the JSON evidence and exits 1.

Usage: python3 tests/browser/b126_probe.py
"""

import json
import os
import re
import signal
import socket
import subprocess
import sys
import time
import urllib.request

VIEWPORT = {"width": 1280, "height": 720}

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

TIMER_MIN_X = 1100
TIMER_RE = re.compile(r"^\d+:\d{2}$")
LABELS = {"help": "Help", "pause": "Pause", "chat": "Chat", "spectate": "Spectate"}
HINTS = {"help": "H", "pause": "Escape", "chat": "T"}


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
    """The probe's own world: the game server and the static client server.

    Both are started from the repository root and both are killed when the
    probe ends. Nothing outside the probe is touched.
    """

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
        return self.url()

    def url(self):
        return (
            f"http://127.0.0.1:{self.static_port}/"
            f"?ws=ws://127.0.0.1:{self.game_port}/ws"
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


MEASURE_JS = """() => {
  const screen = document.querySelector('[data-screen="battle"]');
  const scope = screen || document.body;
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  const timer = scope.querySelector('[data-element="turnTimer"]');
  const timerPanel = scope.querySelector('[data-panel="timer"]');
  const controls = scope.querySelector('[data-role="controls"]');
  const actions = ["help", "pause", "chat", "spectate"];
  const buttons = actions.map((action) => {
    const el = scope.querySelector(`[data-action="${action}"]`);
    if (!el) return { action, missing: true };
    const b = box(el);
    return { action, text: el.textContent.trim(), ...b };
  });
  const hints = ["help", "pause", "chat"].map((binding) => {
    const el = scope.querySelector(`[data-role="key-hint"][data-binding="${binding}"]`);
    if (!el) return { binding, missing: true };
    const r = el.getBoundingClientRect();
    return { binding, text: el.textContent.trim(), w: r.width, h: r.height };
  });
  const intersects = (a, b) =>
    !!a && !!b && !a.missing && !b.missing &&
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
  const timerBox = timer ? box(timer) : null;
  return {
    timer: timer ? { text: timer.textContent.trim(), ...box(timer) } : { missing: true },
    timerPanel: timerPanel ? box(timerPanel) : { missing: true },
    controls: controls ? box(controls) : { missing: true },
    buttons,
    hints,
    buttonsOverTimer: buttons.filter((b) => intersects(timerBox, b)).map((b) => b.action),
    controlsOverTimerPanel: intersects(controls, timerPanel),
  };
}"""


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def main():
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        fail("playwright is not installed — the probe cannot run (fail closed)")

    world = World()
    try:
        url = world.start()
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001
        world.stop()
        fail(f"the world could not start: {exc}")

    contexts = []
    pages = []
    try:
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch(headless=True)
            except Exception as exc:  # noqa: BLE001
                fail(f"chromium could not launch: {exc}")
            for _ in range(2):
                ctx = browser.new_context(viewport=VIEWPORT)
                contexts.append(ctx)
                pages.append(ctx.new_page())
            page1, page2 = pages

            for page in pages:
                page.goto(url, wait_until="load")
                page.wait_for_function(
                    "() => window.__mjolnir && window.__mjolnir.shell &&"
                    " window.__mjolnir.shell.getState().connection === 'connected'",
                    timeout=25000,
                )
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"title\"]') !== null",
                    timeout=20000,
                )
            # both clients are in the one room before either picks
            for page in pages:
                page.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.length === 2",
                    timeout=20000,
                )
                # title -> ready room (the real click the player makes)
                page.locator('[data-menu-item="play"]').first.click(timeout=8000)
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
                    timeout=20000,
                )

            # pick the mobiles through the client's own intents (the very
            # messages the ready-room buttons emit), then ready up.
            send_intent(page1, "room:tankSelect", {"typeId": 0})
            send_intent(page2, "room:tankSelect", {"typeId": 5})
            for page, type_id in ((page1, 0), (page2, 5)):
                page.wait_for_function(
                    """({ typeId }) => {
                      const ps = window.__mjolnir.shell.getState().players || [];
                      const p = ps.find((x) => x.typeId === typeId);
                      return !!p;
                    }""",
                    arg={"typeId": type_id},
                    timeout=20000,
                )
            for page in pages:
                page.locator('[data-feature="ready"] button').first.click(timeout=8000)
            for page in pages:
                page.wait_for_function(
                    "() => window.__mjolnir.shell.getState().players.every((p) => p.ready)",
                    timeout=20000,
                )
                page.wait_for_function(
                    "() => window.__mjolnir.flow.getState().screen === 'battle'",
                    timeout=20000,
                )
                page.wait_for_function(
                    "() => !!document.querySelector('[data-role=\"fire\"]')",
                    timeout=20000,
                )

            evidence = page1.evaluate(MEASURE_JS)

        failures = []
        timer = evidence["timer"]
        if timer.get("missing"):
            failures.append("the turn timer readout is missing")
        else:
            if not TIMER_RE.match(timer["text"]):
                failures.append(f"the timer readout is not a clock: {timer['text']!r}")
            if timer["x"] < TIMER_MIN_X:
                failures.append(f"the timer readout moved: x {timer['x']} < {TIMER_MIN_X}")
        if evidence["timerPanel"].get("missing"):
            failures.append("the timer panel is missing")
        if evidence["controls"].get("missing"):
            failures.append("the controls row is missing")
        for b in evidence["buttons"]:
            if b.get("missing"):
                failures.append(f"the {b['action']} control is missing")
                continue
            if b["w"] <= 0 or b["h"] <= 0:
                failures.append(f"the {b['action']} control is not rendered")
            # the label reads first; the key-hint badge is appended to the
            # button's text ("Help" + "H"), so the label must be its prefix.
            if not b["text"].startswith(LABELS[b["action"]]):
                failures.append(f"the {b['action']} control reads {b['text']!r}")
            if b["x"] < 0 or b["y"] < 0 or b["x"] + b["w"] > VIEWPORT["width"] or b["y"] + b["h"] > VIEWPORT["height"]:
                failures.append(f"the {b['action']} control is clipped by the viewport")
        for h in evidence["hints"]:
            if h.get("missing"):
                failures.append(f"the {h['binding']} key hint is missing")
                continue
            if h["text"] != HINTS[h["binding"]]:
                failures.append(f"the {h['binding']} key hint reads {h['text']!r}")
            if h["w"] <= 0 or h["h"] <= 0:
                failures.append(f"the {h['binding']} key hint is not rendered")
        if evidence["buttonsOverTimer"]:
            failures.append(f"controls print on the timer: {evidence['buttonsOverTimer']}")
        if evidence["controlsOverTimerPanel"]:
            failures.append("the controls row overlaps the timer panel")

        if failures:
            world.stop()
            fail("B126 FAILED", {"failures": failures, "measured": evidence})
        print(json.dumps({"ok": True, "measured": evidence}, indent=2))
    finally:
        for ctx in contexts:
            try:
                ctx.close()
            except Exception:  # noqa: BLE001
                pass
        world.stop()


if __name__ == "__main__":
    main()