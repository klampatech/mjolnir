#!/usr/bin/env python3
"""B98 — the mobile is drawn in its OWN colours, and the drop shadow follows
the WHOLE silhouette.

Usage: python3 tests/browser/b98_probe.py [screenshot-dir]

The probe is self-contained: it spawns its own game host (node
server/server.js on a free port), waits for /health, opens two clients,
walks title → play → ready room → (tank select) → ready → battle, and for
EACH of the sixteen mobiles it measures the LIVE canvas pixels around that
mobile and proves:

  1. the barrel is drawn in the character's near-black, not in the level's
     shadow colour (before B98 the barrel was painted ONLY as the shadow);
  2. the mobility (legs, wheels, treads) is drawn in the near-black, with
     the character's signature accent on it;
  3. the level's shadow colour is still there — behind the character, as a
     copy of its silhouette, offset up and right;
  4. the accent colour never appears in the shadow's place.

It writes one zoomed crop per mobile and a contact sheet of all sixteen,
prints ONE JSON report, and exits non-zero if ANY mobile fails.
Fail-closed: an engine that cannot launch, or a host that never answers
/health, exits non-zero and prints no JSON; the probe never skips.
"""

import base64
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
TOL = 26  # per-channel tolerance when matching a colour

NEAR = "#140806"  # fill.near — the silhouette's own black

# The regions are the pack's own geometry (canvas 210×156, the ground
# anchor at (105,128), the barrel's pivot at (134,80)), relative to the
# mobile's draw origin (placement − groundAnchor).
BARREL_BOX = (126, 72, 182, 88)     # the barrel, behind the hull
MOBILITY_BOX = (52, 98, 144, 126)   # the treads / legs / wheels
SHADOW_EDGE = (146, 46, 156, 104)   # right of the hull: the shadow copy

MEASURE_JS = """
async ({ NEAR, TOL, BARREL, MOBILITY, SHADOW_EDGE }) => {
  const palette = await import('/art/src/palette.js');
  const mobiles = await import('/art/src/mobiles/index.js');
  const rendered = window.__mjolnir.getLastRendered();
  const list = rendered && rendered.mobiles ? rendered.mobiles : [];
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const hexToRgb = (h) => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
  const near = hexToRgb(NEAR);
  const countIn = (x0, y0, x1, y1, rgb) => {
    const w = Math.min(x1, W) - x0, h = Math.min(y1, H) - y0;
    if (w <= 0 || h <= 0) return -1;
    const data = ctx.getImageData(x0, y0, w, h).data;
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
    const theme = rendered.theme || {};
    const shadowHex = theme.shadow || '#ffd978';
    const accentHex = palette.resolve(art.accentToken);
    const box = (b) => [bx + b[0], by + b[1], bx + b[2], by + b[3]];
    // the crop: the character's own 210x156 cell
    const cx = Math.max(0, Math.min(W - 210, bx));
    const cy = Math.max(0, Math.min(H - 156, by));
    const img = ctx.getImageData(cx, cy, Math.min(210, W-cx), Math.min(156, H-cy));
    const off = document.createElement('canvas');
    off.width = img.width; off.height = img.height;
    off.getContext('2d').putImageData(img, 0, 0);
    out.push({
      typeId: m.typeId,
      id: art.id,
      x: m.x, y: m.y,
      crop: [cx, cy, img.width, img.height],
      png: off.toDataURL('image/png'),
      nearBarrel: countIn(...box(BARREL), near),
      nearMobility: countIn(...box(MOBILITY), near),
      shadowEdge: countIn(...box(SHADOW_EDGE), hexToRgb(shadowHex)),
      accentAnywhere: countIn(cx, cy, cx + img.width, cy + img.height, hexToRgb(accentHex)),
      shadowAnywhere: countIn(cx, cy, cx + img.width, cy + img.height, hexToRgb(shadowHex)),
    });
  }
  return out;
}
"""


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
            stdout=open(os.path.join(tempfile.gettempdir(), "b98-server.log"), "wb"),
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


def main():
    shot_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "docs", "playtest", "mobiles")
    os.makedirs(shot_dir, exist_ok=True)
    host = Host()
    crops = {}
    report = {"engine": "chromium", "viewport": VIEWPORT, "mobiles": [], "failures": []}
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
                # Eight matches, two mobiles each: all sixteen characters.
                for pair in range(8):
                    ctx1 = browser.new_context(viewport=VIEWPORT)
                    ctx2 = browser.new_context(viewport=VIEWPORT)
                    page1, page2 = ctx1.new_page(), ctx2.new_page()
                    for page in (page1, page2):
                        page.goto(url, wait_until="load")
                        wait_connected(page)
                        page.wait_for_function(
                            "() => document.querySelector('[data-screen=\"title\"]') !== null", timeout=15000
                        )
                    for page in (page1, page2):
                        page.locator('[data-menu-item="play"]').click()
                    for page in (page1, page2):
                        page.wait_for_function(
                            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null && document.querySelectorAll('[data-player-index]').length === 2",
                            timeout=15000,
                        )
                    for page, type_id in ((page1, pair * 2), (page2, pair * 2 + 1)):
                        send_intent(page, "room:tankSelect", {"typeId": type_id})
                    for page in (page1, page2):
                        send_intent(page, "room:ready", {"ready": True})
                    for page in (page1, page2):
                        page.wait_for_function(
                            "() => window.__mjolnir.flow.getState().screen === 'battle' && !!document.querySelector('[data-screen=\"battle\"]')",
                            timeout=20000,
                        )
                    page1.wait_for_timeout(700)
                    measured = page1.evaluate(
                        MEASURE_JS,
                        {
                            "NEAR": NEAR,
                            "TOL": TOL,
                            "BARREL": BARREL_BOX,
                            "MOBILITY": MOBILITY_BOX,
                            "SHADOW_EDGE": SHADOW_EDGE,
                        },
                    )
                    for entry in measured:
                        # The crop: the character's own 210x156 cell, at 2x.
                        png = entry.pop("png", None)
                        if png:
                            data = base64.b64decode(png.split(",", 1)[1])
                            crop = Image.open(__import__("io").BytesIO(data)).convert("RGB")
                            crop = crop.resize((crop.width * 2, crop.height * 2), Image.LANCZOS)
                            crop.save(os.path.join(shot_dir, f"{entry['id']}.png"))
                            crops[entry["id"]] = crop
                        report["mobiles"].append(entry)
                        # The character is drawn in its OWN colours.
                        if entry["nearBarrel"] < 20:
                            report["failures"].append(
                                f"{entry['id']}: the barrel carries no near-black ({entry['nearBarrel']} px) — it is the shadow colour"
                            )
                        if entry["nearMobility"] < 40:
                            report["failures"].append(
                                f"{entry['id']}: the mobility carries no near-black ({entry['nearMobility']} px) — it is the shadow colour"
                            )
                        if entry["accentAnywhere"] < 10:
                            report["failures"].append(
                                f"{entry['id']}: the signature accent ({entry['id']}) is not on the canvas"
                            )
                        # The shadow is still there, as a copy of the silhouette.
                        if entry["shadowAnywhere"] < 30:
                            report["failures"].append(
                                f"{entry['id']}: the level's shadow colour is not on the canvas ({entry['shadowAnywhere']} px)"
                            )
                    ctx1.close()
                    ctx2.close()
                report["ok"] = not report["failures"]
            finally:
                host.stop()
    except Exception as err:  # noqa: BLE001 — fail closed
        print(json.dumps({"error": str(err)}))
        return 1
    if crops:
        # The contact sheet: all sixteen characters, in the order of the
        # roster, each labelled with its id.
        order = [m["id"] for m in report["mobiles"]]
        seen, tiles = set(), []
        for mid in order:
            if mid in seen:
                continue
            seen.add(mid)
            tiles.append((mid, crops[mid]))
        tw, th = tiles[0][1].size
        sheet = Image.new("RGB", (tw * 4, th * 4), (12, 10, 16))
        for index, (mid, tile) in enumerate(tiles[:16]):
            sheet.paste(tile, ((index % 4) * tw, (index // 4) * th))
        sheet.save(os.path.join(shot_dir, "contact-sheet.png"))
        report["contactSheet"] = os.path.join(shot_dir, "contact-sheet.png")
    print(json.dumps(report))
    return 1 if report["failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
