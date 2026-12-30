#!/usr/bin/env python3
"""B99 — the mobile's feet land on the surface.

Usage: python3 tests/browser/b99_probe.py [screenshot-dir]

Self-contained: spawns its own game host (node server/server.js on a free
port), waits for /health, boots two clients, walks title -> play -> ready
room -> ready -> battle, and measures ONE live battle frame:

  1. every rendered mobile's geometry: placement y, the pack's ground
     anchor (105, 128), the draw base = placement - groundAnchor, the foot
     line = base.y + groundAnchor.y, and the terrain's surface row at the
     mobile's column (heights[col] * 10). The foot line must equal the
     surface row — not sit 12 px above it;
  2. the PIXELS: at the surface row just above the terrain (surfaceY-1 and
     surfaceY-2) the mobile's near-black hull/treads are present (the
     treads touch the surface line). A 12 px floating mobile would leave
     sky pixels there — this check fails if the gap returns;
  3. the level's drop shadow is behind the mobile (shadow-colour pixels in
     the cell), and the terrain below the surface row is solid near-black.

It writes a 3x zoomed crop of the live frame around the first mobile
(`b99-feet.png`) showing the treads on the terrain surface with the drop
shadow behind, prints ONE JSON report, and exits non-zero if any mobile
fails. Fail-closed: an engine that cannot launch, or a host that never
answers /health, exits non-zero and prints no successful report; the probe
never skips.
"""

import base64
import io
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
VIEWPORT = {"width": 1280, "height": 720}
TOL = 30

NEAR = "#140806"
CELL = 10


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

    def start(self):
        self.port = free_port()
        env = dict(os.environ, MJOLNIR_HOST="127.0.0.1", MJOLNIR_PORT=str(self.port))
        self.proc = subprocess.Popen(
            ["node", "server/server.js"],
            cwd=ROOT,
            env=env,
            stdout=open(os.path.join(tempfile.gettempdir(), "b99-server.log"), "wb"),
            stderr=subprocess.STDOUT,
        )
        if not wait_health(self.port):
            self.stop()
            raise RuntimeError(f"the game host never answered /health on port {self.port}")
        return f"http://127.0.0.1:{self.port}"

    def stop(self, sig=signal.SIGKILL):
        proc, self.proc = self.proc, None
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


MEASURE_JS = """
async ({ NEAR, TOL, CELL }) => {
  const palette = await import('/art/src/palette.js');
  const mobiles = await import('/art/src/mobiles/index.js');
  const rendered = window.__mjolnir.getLastRendered();
  const list = rendered && rendered.mobiles ? rendered.mobiles : [];
  const heights = rendered && rendered.terrain && rendered.terrain.heights ? rendered.terrain.heights : [];
  const theme = rendered && rendered.theme ? rendered.theme : {};
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const hexToRgb = (h) => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
  const near = hexToRgb(NEAR);
  const isNear = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const d = ctx.getImageData(x, y, 1, 1).data;
    return Math.abs(d[0]-near[0]) <= TOL && Math.abs(d[1]-near[1]) <= TOL && Math.abs(d[2]-near[2]) <= TOL;
  };
  const countIn = (x0, y0, x1, y1, rgb) => {
    const ax = Math.max(0, Math.round(x0)), ay = Math.max(0, Math.round(y0));
    const bx = Math.min(W, Math.round(x1)), by = Math.min(H, Math.round(y1));
    const w = bx - ax, h = by - ay;
    if (w <= 0 || h <= 0) return -1;
    const data = ctx.getImageData(ax, ay, w, h).data;
    let n = 0;
    for (let k = 0; k < data.length; k += 4) {
      if (Math.abs(data[k]-rgb[0]) <= TOL && Math.abs(data[k+1]-rgb[1]) <= TOL && Math.abs(data[k+2]-rgb[2]) <= TOL) n += 1;
    }
    return n;
  };
  const out = [];
  for (const m of list) {
    const art = mobiles.BY_TYPE_ID[m.typeId];
    if (!art) continue;
    const [ax, ay] = art.groundAnchor;
    const bx = Math.round(m.x - ax), by = Math.round(m.y - ay);
    const col = Math.max(0, Math.min(heights.length - 1, Math.floor(m.x / CELL)));
    const surfaceY = heights[col] * CELL;
    const footY = by + ay;
    const shadowHex = theme.shadow || '#ffd978';
    // The pixels AT the surface line: just above the terrain surface row
    // (surfaceY-1 and surfaceY-2) the mobile's treads/hull must be present
    // at its footprint. A floating mobile leaves sky pixels there.
    const footLeft = bx + 20, footRight = bx + 190;
    let touching1 = 0, touching2 = 0;
    for (let x = footLeft; x <= footRight; x += 1) {
      if (isNear(x, surfaceY - 1)) touching1 += 1;
      if (isNear(x, surfaceY - 2)) touching2 += 1;
    }
    // The terrain just below the surface row is solid near-black.
    let solidBelow = 0;
    for (let x = footLeft; x <= footRight; x += 1) {
      if (isNear(x, surfaceY + 2)) solidBelow += 1;
    }
    // The stack of near-black rows directly above the surface at the
    // mobile's centre column: 0 if the mobile floats above the line.
    let columns = bx + 40, stack = 0;
    while (columns <= bx + 170 && !isNear(columns, surfaceY - 1)) columns += 1;
    for (let y = surfaceY - 1; y >= Math.max(0, by - 5); y -= 1) {
      if (!isNear(columns, y)) break;
      stack += 1;
    }
    // The crop: the mobile's cell plus the terrain below it, clamped.
    const cropX = Math.max(0, Math.min(W - 270, bx - 30));
    const cropY = Math.max(0, Math.min(H - 185, by + 10));
    const cw = Math.min(270, W - cropX), ch = Math.min(185, H - cropY);
    const img = ctx.getImageData(cropX, cropY, cw, ch);
    const off = document.createElement('canvas');
    off.width = cw; off.height = ch;
    off.getContext('2d').putImageData(img, 0, 0);
    out.push({
      typeId: m.typeId,
      id: art.id,
      x: m.x, y: m.y,
      groundAnchor: [ax, ay],
      base: [bx, by],
      footY,
      col,
      surfaceY,
      gap: surfaceY - footY,
      touching1,
      touching2,
      solidBelow,
      stack,
      shadowPixels: countIn(bx, by, bx + 210, by + 156, hexToRgb(shadowHex)),
      crop: [cropX, cropY, cw, ch],
      png: off.toDataURL('image/png'),
    });
  }
  return { canvas: { w: W, h: H }, stage: rendered.stage, out };
}
"""


def main():
    shot_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "docs", "playtest")
    os.makedirs(shot_dir, exist_ok=True)
    host = Host()
    report = {"engine": "chromium", "viewport": VIEWPORT, "mobiles": [], "failures": []}
    crop_png = None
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
            try:
                ctx1 = browser.new_context(viewport=VIEWPORT)
                ctx2 = browser.new_context(viewport=VIEWPORT)
                page1, page2 = ctx1.new_page(), ctx2.new_page()
                events = {"console_errors": [], "page_errors": []}
                for pg in (page1, page2):
                    pg.on(
                        "console",
                        lambda msg: events["console_errors"].append(msg.text)
                        if msg.type == "error"
                        else None,
                    )
                    pg.on("pageerror", lambda err: events["page_errors"].append(str(err)))
                    pg.goto(url, wait_until="load")
                    wait_connected(pg)
                    pg.wait_for_function(
                        "() => document.querySelector('[data-screen=\"title\"]') !== null", timeout=15000
                    )
                for pg in (page1, page2):
                    pg.locator('[data-menu-item="play"]').click()
                for pg in (page1, page2):
                    pg.wait_for_function(
                        "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null && document.querySelectorAll('[data-player-index]').length === 2",
                        timeout=15000,
                    )
                for pg, type_id in ((page1, 0), (page2, 5)):
                    send_intent(pg, "room:tankSelect", {"typeId": type_id})
                for pg in (page1, page2):
                    send_intent(pg, "room:ready", {"ready": True})
                for pg in (page1, page2):
                    pg.wait_for_function(
                        "() => window.__mjolnir.flow.getState().screen === 'battle' && !!document.querySelector('[data-screen=\"battle\"]')",
                        timeout=20000,
                    )
                page1.wait_for_timeout(900)
                measured = page1.evaluate(
                    MEASURE_JS,
                    {"NEAR": NEAR, "TOL": TOL, "CELL": CELL},
                )
                report["events"] = events
                report["canvas"] = measured["canvas"]
                report["stage"] = measured["stage"]
                for index, entry in enumerate(measured["out"]):
                    png = entry.pop("png", None)
                    if png and index == 0:
                        crop_png = png
                    report["mobiles"].append(entry)
                    label = f"{entry['id']} (typeId {entry['typeId']})"
                    if entry["gap"] != 0:
                        report["failures"].append(
                            f"{label}: the feet are {entry['gap']} px above the surface row (footY={entry['footY']}, surfaceY={entry['surfaceY']})"
                        )
                    if entry["footY"] != entry["y"]:
                        report["failures"].append(
                            f"{label}: the draw base + ground anchor ({entry['footY']}) is not the placement y ({entry['y']})"
                        )
                    if entry["touching1"] < 8 or entry["touching2"] < 8:
                        report["failures"].append(
                            f"{label}: the treads do not touch the surface line (near-black pixels at surfaceY-1: {entry['touching1']}, surfaceY-2: {entry['touching2']})"
                        )
                    if entry["stack"] < 1:
                        report["failures"].append(
                            f"{label}: no mobile body rises from the surface line at the tread column (stack={entry['stack']})"
                        )
                    if entry["solidBelow"] < 20:
                        report["failures"].append(
                            f"{label}: the terrain below the surface row is not solid near-black ({entry['solidBelow']} px)"
                        )
                    if entry["shadowPixels"] < 30:
                        report["failures"].append(
                            f"{label}: the level's drop shadow is not behind the mobile ({entry['shadowPixels']} px)"
                        )
                if events["console_errors"] or events["page_errors"]:
                    report["failures"].append(
                        f"page errors: console={events['console_errors']} page={events['page_errors']}"
                    )
                # The zoomed crop of the live frame: the mobile's cell with
                # the terrain below it, at 3x.
                if crop_png:
                    data = base64.b64decode(crop_png.split(",", 1)[1])
                    crop = Image.open(io.BytesIO(data)).convert("RGB")
                    crop = crop.resize((crop.width * 3, crop.height * 3), Image.LANCZOS)
                    out_path = os.path.join(shot_dir, "b99-feet.png")
                    crop.save(out_path)
                    report["screenshot"] = out_path
                report["ok"] = not report["failures"]
                ctx1.close()
                ctx2.close()
            finally:
                host.stop()
    except Exception as err:  # noqa: BLE001 — fail closed
        print(json.dumps({"error": str(err)}))
        return 1
    print(json.dumps(report))
    return 1 if report["failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
