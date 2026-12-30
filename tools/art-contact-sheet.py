#!/usr/bin/env python3
"""Render the art contact sheet, the item icons and one real game frame.

Usage: python3 tools/art-contact-sheet.py <url> <out-dir>

Driven by tools/art-contact-sheet.mjs, which starts the repo's own static
server and passes its ephemeral URL. Uses the house's Python Playwright
(the repo has no node dependencies); the page imports the repo's own
modules over HTTP — art/src/mobiles/index.js, art/src/icons/index.js,
art/src/palette.js and client/render/canvas2d.js — and draws everything
onto canvases in headless Chromium. The PNGs are encoded with
canvas.toDataURL and written here.

Outputs:
  mobiles.png — the sixteen mobiles on a muted backdrop, each large and
                at a 40 px read, with the accent in one seat colour so the
                FORM is judged, not the hue.
  icons.png   — the twelve item icons, large and at 24 px.
  frame.png   — one 1280x720 frame from client/render/canvas2d.js.
"""

import base64
import json
import os
import sys

from playwright.sync_api import sync_playwright


DRAW = r"""
async () => {
  const { MOBILES } = await import('/art/src/mobiles/index.js');
  const { renderMobileRig } = await import('/art/src/mobiles/rig.js');
  const { ICONS } = await import('/art/src/icons/index.js');
  const { resolve } = await import('/art/src/palette.js');
  const renderer = await import('/render/canvas2d.js');

  const BACKDROP = '#6D6675';
  const CARD = '#7A7284';
  const TEXT = '#F3EEF8';
  const KEYLINE = '#0B0810';

  const parsePoints = (path) => {
    const tokens = path.match(/[MLZ]|-?\d+(?:\.\d+)?/g) || [];
    const pts = [];
    let i = 0;
    while (i < tokens.length) {
      const cmd = tokens[i++];
      if (cmd === 'M' || cmd === 'L') {
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
      } else if (cmd === 'Z') {
        break;
      }
    }
    return pts;
  };

  const bbox = (shapes) => {
    const pts = shapes.flatMap((s) => parsePoints(s.path));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  };

  const drawPath = (ctx, path, fill, rule = 'nonzero') => {
    ctx.fillStyle = fill;
    const p = new Path2D(path);
    if (rule === 'evenodd') ctx.fill(p, 'evenodd');
    else ctx.fill(p);
  };

  // B89: the sheet renders the production rig at rest — the drop shadow
  // copy, the mobility parts, the barrel at its rest angle, the hull,
  // the seam clipped to the hull and the accents in the character's own
  // colour — through renderMobileRig, serialized to an SVG image.
  const svgImage = async (svg) => {
    const text = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = url;
    });
    return img;
  };
  const drawRig = (ctx, img, cx, cy, targetHeight) => {
    const k = targetHeight / 156;
    ctx.drawImage(img, cx - 105 * k, cy - 78 * k, 210 * k, 156 * k);
  };

  const canvasToPng = (canvas) => {
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    // Count pixels that differ from the top-left background pixel: a blank
    // sheet is a failure, not a picture.
    const r0 = data[0], g0 = data[1], b0 = data[2];
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (
        Math.abs(data[i] - r0) + Math.abs(data[i + 1] - g0) + Math.abs(data[i + 2] - b0) > 24
      ) {
        ink += 1;
      }
    }
    return {
      png: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
      inkPixels: ink,
    };
  };

  // ── 1. the sixteen mobiles on a muted backdrop ────────────────────────
  const mobileCanvas = document.createElement('canvas');
  mobileCanvas.width = 1280;
  mobileCanvas.height = 1020;
 const mctx = mobileCanvas.getContext('2d');
  mctx.fillStyle = BACKDROP;
  mctx.fillRect(0, 0, mobileCanvas.width, mobileCanvas.height);
  mctx.fillStyle = TEXT;
  mctx.font = '600 24px sans-serif';
  mctx.textBaseline = 'middle';
  mctx.fillText('MJOLNIR — the sixteen mobiles (muted field, own signature colours)', 24, 30);

  const CELL_W = 320;
  const CELL_H = 240;
  const GRID_TOP = 60;
  const sorted = MOBILES.slice().sort((a, b) => a.typeId - b.typeId);
  for (let i = 0; i < sorted.length; i += 1) {
    const mobile = sorted[i];
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = col * CELL_W;
    const y = GRID_TOP + row * CELL_H;
    mctx.fillStyle = CARD;
    mctx.fillRect(x + 6, y + 6, CELL_W - 12, CELL_H - 12);
    mctx.strokeStyle = 'rgba(11,8,16,0.35)';
    mctx.lineWidth = 1;
    mctx.strokeRect(x + 6.5, y + 6.5, CELL_W - 13, CELL_H - 13);

    const img = await svgImage(renderMobileRig(document, mobile, { facing: 'forward' }));
    drawRig(mctx, img, x + 132, y + 112, 118);
    // The 40 px read: the whole rig, accents included, 40 px tall.
    drawRig(mctx, img, x + 252, y + 172, 40);

    mctx.fillStyle = TEXT;
    mctx.font = '600 15px sans-serif';
    mctx.textAlign = 'left';
    mctx.fillText(`${mobile.typeId} · ${mobile.name}`, x + 18, y + 216);
    mctx.font = '500 11px sans-serif';
    mctx.fillStyle = 'rgba(243,238,248,0.75)';
    mctx.fillText('40 px', x + 236, y + 216);
  }
  const mobiles = canvasToPng(mobileCanvas);

  // ── 2. the twelve item icons ──────────────────────────────────────────
  const iconCanvas = document.createElement('canvas');
  iconCanvas.width = 960;
  iconCanvas.height = 600;
  const ictx = iconCanvas.getContext('2d');
  ictx.fillStyle = BACKDROP;
  ictx.fillRect(0, 0, iconCanvas.width, iconCanvas.height);
  ictx.fillStyle = TEXT;
  ictx.font = '600 22px sans-serif';
  ictx.textBaseline = 'middle';
  ictx.fillText('MJOLNIR — the twelve item icons', 24, 28);

  const ICON_W = 240;
  const ICON_H = 184;
  const ICON_TOP = 48;
  ICONS.slice().sort((a, b) => a.itemIndex - b.itemIndex).forEach((icon, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = col * ICON_W;
    const y = ICON_TOP + row * ICON_H;
    ictx.fillStyle = CARD;
    ictx.fillRect(x + 6, y + 6, ICON_W - 12, ICON_H - 12);

    const drawIcon = (cx, cy, size) => {
      const b = bbox(icon.shapes);
      const scale = size / Math.max(b.width, b.height);
      ictx.save();
      ictx.translate(
        cx - ((b.minX + b.maxX) / 2) * scale,
        cy - ((b.minY + b.maxY) / 2) * scale,
      );
      ictx.scale(scale, scale);
      for (const shape of icon.shapes) {
        drawPath(ictx, shape.path, resolve(shape.fill), shape.fillRule);
      }
      ictx.restore();
    };
    drawIcon(x + 100, y + 78, 70);
    drawIcon(x + 194, y + 134, 24);

    ictx.fillStyle = TEXT;
    ictx.font = '600 14px sans-serif';
    ictx.fillStyle = TEXT;
    ictx.fillText(`${icon.itemIndex} · ${icon.name}`, x + 18, y + 164);
    ictx.font = '500 11px sans-serif';
    ictx.fillStyle = 'rgba(243,238,248,0.75)';
    ictx.fillText('24 px', x + 176, y + 164);
  });
  const icons = canvasToPng(iconCanvas);

  // ── 3. one frame from the game's own renderer ─────────────────────────
  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = 1280;
  frameCanvas.height = 720;
  const heights = Array.from({ length: 128 }, (_, col) => {
    const h = 46 + 7 * Math.sin(col / 9) + 3 * Math.sin(col / 3.7);
    return Math.max(24, Math.min(58, Math.round(h)));
  });
  const state = {
    camera: { x: 0, y: 0 },
    progress: 0.35,
    weather: 0,
    terrain: { heights },
    mobiles: [
      { id: 'p1', typeId: 0, x: 250, y: 190, seatColor: resolve('accent.playerA') },
      { id: 'p2', typeId: 8, x: 700, y: 150, seatColor: resolve('accent.playerB') },
    ],
    projectiles: [{ x: 470, y: 190 }],
  };
  renderer.init(frameCanvas).render(state);
  const frame = canvasToPng(frameCanvas);

  return { mobiles, icons, frame };
}
"""


def main():
    if len(sys.argv) != 3:
        print("usage: art-contact-sheet.py <url> <out-dir>", file=sys.stderr)
        return 2
    url, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.route_web_socket("**/ws", lambda route: None)
        page.goto(url, wait_until="load")
        rendered = page.evaluate(DRAW)
        browser.close()

    files = {}
    for key, filename in [
        ("mobiles", "mobiles.png"),
        ("icons", "icons.png"),
        ("frame", "frame.png"),
    ]:
        item = rendered[key]
        prefix = "data:image/png;base64,"
        if not item["png"].startswith(prefix):
            raise RuntimeError(f"{key}: canvas did not encode a PNG")
        raw = base64.b64decode(item["png"][len(prefix):])
        if not raw.startswith(b"\x89PNG\r\n\x1a\n"):
            raise RuntimeError(f"{key}: PNG signature missing")
        if item["inkPixels"] <= 0:
            raise RuntimeError(f"{key}: rendered canvas is blank")
        path = os.path.join(out_dir, filename)
        with open(path, "wb") as fh:
            fh.write(raw)
        files[filename] = {
            "path": path,
            "width": item["width"],
            "height": item["height"],
            "bytes": len(raw),
            "inkPixels": item["inkPixels"],
        }

    print(json.dumps({"ok": True, "outDir": out_dir, "files": files}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
