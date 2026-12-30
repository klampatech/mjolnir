#!/usr/bin/env python3
"""B92 — every mobile fires its own animated projectile, in a real browser.

Usage: python3 tests/browser/b92_probe.py [screenshot-dir]

The probe is self-contained: it spawns its own game host (node
server/server.js on a free port), waits for /health, opens two clients,
walks title → play → ready room → (tank select) → ready → battle, and
plays ONE real two-player match in which all sixteen mobiles fire — one
shot per mobile, alternating turns, each resolved by the server from that
mobile's own ballistics and muzzle. For every shot it proves FROM THE
PIXELS:

  - the shell is actually drawn (its own accent colour is on the canvas);
  - the sixteen shells are pairwise distinct (no two crops identical);
  - each shell is animated (its crop changes across the flight);
  - the shell rides the server's flight path (its position is a point on
    the path, and it leaves from the launch point / muzzle).

It writes a contact sheet of the sixteen shells and a screenshot of a
shell in flight over the battlefield, prints ONE JSON report, and exits
non-zero if ANY shot fails. Fail-closed: an engine that cannot launch, or
a host that never answers /health, exits non-zero and prints no JSON; the
probe never skips.
"""

import base64
import json
import os
import signal
import socket
import subprocess
import tempfile
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TABLES = os.path.join(ROOT, "docs", "thors-hammer-1to1", "tables", "mobiles.json")
VIEWPORT = {"width": 1280, "height": 720}
R = 40  # crop half-size: 80×80 around the shell
TOL = 30  # per-channel tolerance when matching the shell's own colour
LAUNCH_TOL = 40  # the shell leaves from the muzzle (launch point)
FLIGHT_SHOT = 7  # the shot whose in-flight frame becomes the screenshot

SAMPLE_JS = """
async ({ i, R, TOL, LAUNCH_TOL }) => {
  const palette = await import('/art/src/palette.js');
  const mobiles = await import('/art/src/mobiles/index.js');
  const rendered = window.__mjolnir.getLastRendered();
  const p = rendered.projectiles && rendered.projectiles[0];
  if (!p) return { error: 'no projectile in flight' };
  const shots = window.__mjolnir.shell.getState().shotResults;
  const last = shots[shots.length - 1];
  const art = mobiles.BY_TYPE_ID[p.typeId];
  const shell = art && art.shell;
  if (!shell) return { error: 'no shell design' };
  const hex = palette.resolve(shell.shape.fill);
  const rgb = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const x0 = Math.max(0, Math.min(W - 2 * R, Math.round(p.x) - R));
  const y0 = Math.max(0, Math.min(H - 2 * R, Math.round(p.y) - R));
  const img = ctx.getImageData(x0, y0, 2 * R, 2 * R);
  const off = document.createElement('canvas');
  off.width = 2 * R; off.height = 2 * R;
  off.getContext('2d').putImageData(img, 0, 0);
  const crop = off.toDataURL('image/png');
  const d = img.data;
  let match = 0;
  for (let k = 0; k < d.length; k += 4) {
    if (Math.abs(d[k] - rgb[0]) <= TOL && Math.abs(d[k + 1] - rgb[1]) <= TOL && Math.abs(d[k + 2] - rgb[2]) <= TOL) match += 1;
  }
  const path = last.path;
  const distToPoly = (x, y) => {
    let best = Infinity;
    for (let s = 0; s + 1 < path.length; s += 1) {
      const ax = path[s].x, ay = path[s].y, bx = path[s + 1].x, by = path[s + 1].y;
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
    }
    return best;
  };
  return {
    i,
    typeId: p.typeId,
    crop,
    match,
    onPath: distToPoly(p.x, p.y) <= 1,
    launchNear: Math.hypot(p.x - path[0].x, p.y - path[0].y) <= LAUNCH_TOL,
    pos: { x: p.x, y: p.y },
    pathLen: path.length,
  };
}
"""


# ───────────────────────────── bookkeeping ─────────────────────────────

SHOTS = []  # per-shot verdicts
ERRORS = {"console": [], "page": [], "failed_requests": [], "bad_responses": []}
CROPS = {}  # i -> {"a": dataURL, "b": dataURL}


def attach(page, phase):
    def on_console(msg):
        if msg.type == "error":
            ERRORS["console"].append({"phase": phase, "text": msg.text})

    page.on("console", on_console)
    page.on("pageerror", lambda err: ERRORS["page"].append({"phase": phase, "text": str(err)}))
    page.on(
        "response",
        lambda res: ERRORS["bad_responses"].append({"phase": phase, "status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.on("requestfailed", lambda req: ERRORS["failed_requests"].append({"phase": phase, "url": req.url, "failure": req.failure}))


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
        self.log = None

    def start(self):
        self.port = free_port()
        self.log = os.path.join(tempfile.gettempdir(), "b92-server.log")
        env = dict(os.environ, MJOLNIR_HOST="127.0.0.1", MJOLNIR_PORT=str(self.port))
        self.proc = subprocess.Popen(
            ["node", "server/server.js"],
            cwd=ROOT,
            env=env,
            stdout=open(self.log, "wb"),
            stderr=subprocess.STDOUT,
        )
        if not wait_health(self.port):
            self.stop()
            raise RuntimeError(f"the game host never answered /health on port {self.port}")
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


# ───────────────────────────── browser helpers ─────────────────────────────


def wait_connected(page):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell && window.__mjolnir.shell.getState().connection === 'connected'",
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


def active_slot(page):
    return page.evaluate("() => window.__mjolnir.shell.getState().activeSlot")


def clamp_min(type_id):
    with open(TABLES, encoding="utf-8") as fh:
        rows = json.load(fh)["mobiles"]
    return rows[type_id]["aim"]["S1"]["min"]


def sample(page, i):
    return page.evaluate(
        SAMPLE_JS, {"i": i, "R": R, "TOL": TOL, "LAUNCH_TOL": LAUNCH_TOL}
    )


def wait_shot_resolved(page, count):
    # 6 s: a resolved shot lands in well under a second; the short window
    # keeps every retry inside the 20 s turn window, on a live turn.
    page.wait_for_function(
        f"() => window.__mjolnir.shell.getState().shotResults.length >= {count}",
        timeout=6000,
    )


def wait_turn(page, i):
    # Fire shot i only once the client has applied the turn:state that
    # makes it the active player's turn — otherwise the intent can land
    # on the wrong (inactive) client and be refused.
    page.wait_for_function(
        f"() => window.__mjolnir.shell.getState().turn === {i}",
        timeout=15000,
    )


def wait_landed(page):
    # The playback ends when the shell lands (or leaves): projectiles is
    # empty again and the shell has stopped — no stuck shell.
    page.wait_for_function(
        "() => { const r = window.__mjolnir.getLastRendered(); return !r || !r.projectiles || r.projectiles.length === 0; }",
        timeout=15000,
    )


def main():
    shot_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "docs", "playtest")
    os.makedirs(shot_dir, exist_ok=True)
    host = Host()
    try:
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch()
            except Exception as err:  # noqa: BLE001 — fail closed, never skip
                print(json.dumps({"error": f"chromium could not launch: {err}"}))
                return 1
            try:
                url = host.start()
            except Exception as err:  # noqa: BLE001 — fail closed
                print(json.dumps({"error": str(err)}))
                return 1
            ctx1 = browser.new_context(viewport=VIEWPORT)
            ctx2 = browser.new_context(viewport=VIEWPORT)
            report = {"engine": "chromium", "viewport": VIEWPORT, "shots": [], "errors": ERRORS}
            try:
                page1 = ctx1.new_page()
                page2 = ctx2.new_page()
                for page in (page1, page2):
                    attach(page, "battle")
                    page.goto(url, wait_until="load")
                    wait_connected(page)
                    page.wait_for_function("() => document.querySelector('[data-screen=\"title\"]') !== null", timeout=15000)
                for page in (page1, page2):
                    page.locator('[data-menu-item="play"]').click()
                for page in (page1, page2):
                    page.wait_for_function(
                        "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null && document.querySelectorAll('[data-player-index]').length === 2",
                        timeout=15000,
                    )
                for page in (page1, page2):
                    send_intent(page, "room:tankSelect", {"typeId": 0})
                for page in (page1, page2):
                    send_intent(page, "room:ready", {"ready": True})
                for page in (page1, page2):
                    page.wait_for_function(
                        "() => window.__mjolnir.flow.getState().screen === 'battle' && !!document.querySelector('[data-screen=\"battle\"]')",
                        timeout=15000,
                    )
                page1.wait_for_function(
                    "() => { const s = window.__mjolnir.shell.getState(); return s.activeSlot !== null && s.activeSlot !== undefined; }",
                    timeout=15000,
                )

                pages = {0: page1, 1: page2}
                for i in range(16):
                    params = {"typeId": i, "shot": "S1", "angle": clamp_min(i), "power": 0, "itemId": None}
                    page = None
                    resolved = False
                    # The turn is ours; fire from the active client. A dropped
                    # intent is retried from a freshly-read active page.
                    for attempt in range(3):
                        wait_turn(page1, i)
                        slot = active_slot(page1)
                        page = pages.get(slot, page1)
                        send_intent(page, "turn:shot", params)
                        try:
                            wait_shot_resolved(page, i + 1)
                            resolved = True
                            break
                        except Exception:  # noqa: BLE001 — dropped intent; retry
                            continue
                    if not resolved:
                        raise RuntimeError(f"shot {i} never resolved")
                    page.wait_for_timeout(150)
                    a = sample(page, i)
                    if i == FLIGHT_SHOT:
                        # A shell in flight over the battlefield.
                        page.locator("#game-canvas").screenshot(
                            path=os.path.join(shot_dir, "b92-flight.png")
                        )
                    page.wait_for_timeout(150)
                    b = sample(page, i)
                    wait_landed(page)
                    CROPS[i] = {"a": a.get("crop"), "b": b.get("crop")}
                    SHOTS.append({"i": i, "typeId": i, "a": a, "b": b})
            except Exception as err:  # noqa: BLE001 — a crash is a failed run
                import traceback

                traceback.print_exc()
                report["fatal"] = f"{type(err).__name__}: {err}"
                try:
                    with open(host.log, encoding="utf-8", errors="replace") as fh:
                        report["serverLog"] = fh.read()[-1200:]
                except Exception:
                    pass
                try:
                    report["state"] = page1.evaluate(
                        "() => { const s = window.__mjolnir.shell.getState();"
                        " return { turn: s.turn, activeSlot: s.activeSlot,"
                        " shots: s.shotResults.length,"
                        " lastTypeId: s.shotResults.length ? s.shotResults[s.shotResults.length - 1].typeId : null,"
                        " players: s.players.map((p) => ({ slot: p.slot, typeId: p.typeId, ready: p.ready, hp: p.hp }))"
                        " }; }"
                    )
                    report["lastMessages"] = page1.evaluate(
                        "() => window.__mjolnir.messages.slice(-8).map((m) => m.type)"
                    )
                except Exception:  # noqa: BLE001
                    pass
            finally:
                ctx1.close()
                ctx2.close()
                browser.close()
                host.stop()
    except Exception as err:  # noqa: BLE001 — fail closed
        print(json.dumps({"error": str(err)}))
        return 1

    # ── verdicts ──
    failures = []
    if report.get("fatal"):
        failures.append(report["fatal"])
    if ERRORS["page"]:
        failures.append(f"{len(ERRORS['page'])} uncaught page error(s): {ERRORS['page'][0]['text']}")
    if len(SHOTS) != 16:
        failures.append(f"only {len(SHOTS)} of 16 mobiles fired")
    else:
        crops_a = [s["a"].get("crop") for s in SHOTS]
        for s in SHOTS:
            i = s["i"]
            a, b = s["a"], s["b"]
            if a.get("error") or b.get("error"):
                failures.append(f"shot {i}: {a.get('error') or b.get('error')}")
                continue
            if a["match"] < 20:
                failures.append(f"shot {i}: shell not drawn (match {a['match']})")
            if a["crop"] == b["crop"]:
                failures.append(f"shot {i}: shell not animated (crop unchanged)")
            if not a["onPath"]:
                failures.append(f"shot {i}: shell off the server's path")
            if not a["launchNear"]:
                failures.append(f"shot {i}: shell did not leave from the muzzle")
        # pairwise distinct — no two shells (crops) identical.
        for x in range(16):
            for y in range(x + 1, 16):
                if crops_a[x] == crops_a[y]:
                    failures.append(f"shells {x} and {y} are identical")
    # ── evidence ──
    sheet_path = os.path.join(shot_dir, "b92-shells.png")
    if len(CROPS) == 16 and all(CROPS[i]["a"] for i in range(16)):
        from io import BytesIO

        cell = 2 * R
        sheet = Image.new("RGB", (cell * 4, cell * 4), (12, 8, 10))
        for i in range(16):
            img = Image.open(BytesIO(base64.b64decode(CROPS[i]["a"].split(",", 1)[1]))).convert("RGB")
            sheet.paste(img, ((i % 4) * cell, (i // 4) * cell))
        sheet.save(sheet_path)
    report["shots"] = [
        {"i": s["i"], "typeId": s["typeId"], "match": s["a"].get("match"), "animated": s["a"].get("crop") != s["b"].get("crop"), "onPath": s["a"].get("onPath"), "launchNear": s["a"].get("launchNear")}
        for s in SHOTS
        if not s["a"].get("error")
    ]
    report["distinct"] = len({s["a"].get("crop") for s in SHOTS if not s["a"].get("error")}) == 16
    report["contactSheet"] = sheet_path if os.path.exists(sheet_path) else None
    report["flightScreenshot"] = os.path.join(shot_dir, "b92-flight.png") if os.path.exists(os.path.join(shot_dir, "b92-flight.png")) else None
    report["failures"] = failures
    report["verdict"] = "PASS" if not failures else "FAIL"
    print(json.dumps(report))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())