#!/usr/bin/env python3
"""B124 — the Warden, live in a real browser (headless Chromium, fail closed).

Usage: python3 tests/browser/b124_probe.py <page-url> <strike.png> <dressings.png>

Opens the served page with ?anim=1, starts a live match on Harbour Town
(Sunset dock after B148), then drives the Warden's strike through the renderer's playback
contract (the server event: target, hitPoint, duration) and:

  - renders the beam at elapsed 1.0 s on the real game canvas, verifies the
    frame carries the Warden's beam commands, the front frame is faded to
    25 % while firing and the beam painted pixels on the canvas, and writes
    one 1280x720 PNG of the strike (docs/playtest/b124-warden-strike.png);
  - reads the turn frame (elapsed 0.45 s): dotted sight line + 8 charge dots
    + front-frame fade;
  - renders all six theme dressings through the real renderer with the same
    strike event into a 3x2 1920x720 contact sheet (docs/playtest/
    b124-warden-dressings.png) and reports each theme's dressing parts.

Prints one JSON object on stdout. If Playwright/Chromium cannot launch this
exits non-zero and prints no JSON — it never skips.
"""

import base64
import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
MAP_ID = "harbour-town"


def attach_events(page, events):
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))


TURN_JS = """
async () => {
  const { buildFrame } = await import('/render/canvas2d.js');
  const base = window.__mjolnir.getLastRendered();
  const event = {
    type: 'warden',
    target: { x: 900, y: 520 },
    hitPoint: { x: 848, y: 443 },
    duration: 0.45,
  };
  const frame = buildFrame({ ...base, time: 2, warden: { event, elapsed: 0.45 } });
  const cmds = [];
  for (const pass of frame.passes || []) {
    for (const cmd of pass.commands || []) cmds.push(cmd);
  }
  return {
    sightLine: cmds.some((c) => c.sceneRole === 'warden-sight-line'),
    chargeDots: cmds.filter((c) => c.sceneRole === 'warden-charge').length,
    frontFrameAlpha: frame.frontFrame.alpha,
    wardenFiring: frame.frontFrame.wardenFiring,
  };
}
"""

STRIKE_JS = """
async () => {
  const base = window.__mjolnir.getLastRendered();
  const event = {
    type: 'warden',
    target: { x: 900, y: 520 },
    hitPoint: { x: 848, y: 443 },
    duration: 0.45,
  };
  window.__mjolnir.renderer.instance.render({
    ...base,
    time: 2,
    warden: { event, elapsed: 1.0 },
  });
  const frame = window.__mjolnir.renderer.instance.getLastFrame();
  const cmds = [];
  for (const pass of frame.passes || []) {
    for (const cmd of pass.commands || []) cmds.push(cmd);
  }
  const wardenCmds = cmds.filter((c) => String(c.sceneRole).startsWith('warden'));
  const outer = wardenCmds.find(
    (c) => c.sceneRole === 'warden-beam' && c.part === 'outer',
  );
  let beamPixels = 0;
  let beamColor = null;
  if (outer) {
    beamColor = outer.stroke;
    const n = parseInt(beamColor.slice(1), 16);
    const target = [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
    const nums = (outer.path.match(/-?\\d+(?:\\.\\d+)?/g) || []).map(Number);
    const [x0, y0, cx, cy, x1, y1] = nums;
    const mx = 0.25 * x0 + 0.5 * cx + 0.25 * x1;
    const my = 0.25 * y0 + 0.5 * cy + 0.25 * y1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const canvas = document.getElementById('game-canvas');
    const ctx = canvas.getContext('2d');
    const sx = canvas.width / 1280;
    const sy = canvas.height / 720;
    for (let off = -9; off <= 9; off += 1) {
      for (let along = -6; along <= 6; along += 1) {
        const x = Math.round((mx + px * off + (dx / len) * along) * sx);
        const y = Math.round((my + py * off + (dy / len) * along) * sy);
        if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
        const p = ctx.getImageData(x, y, 1, 1).data;
        const dist = Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2]);
        if (dist <= 120 && Math.max(p[0], p[1], p[2]) >= 110) beamPixels += 1;
      }
    }
  }
  return {
    wardenCommands: wardenCmds.length,
    beamParts: wardenCmds
      .filter((c) => c.sceneRole === 'warden-beam')
      .map((c) => c.part)
      .sort(),
    beamColor,
    beamPixels,
    frontFrameAlpha: frame.frontFrame.alpha,
    wardenFiring: frame.frontFrame.wardenFiring,
    themeId: typeof base.theme === 'string' ? base.theme : base.theme && base.theme.id,
  };
}
"""

SHEET_JS = """
async () => {
  const { buildRenderState } = await import('/app.js');
  const { init } = await import('/render/canvas2d.js');
  const { buildWarden } = await import('/art/src/scenes/warden.js');
  const mapByTheme = {
    'sunset-dock': 'harbour-town',
    'moonlit-jungle': 'hollow',
    glacier: 'serenity',
    'lava-cavern': 'wyrmspire',
    'toxic-swamp': 'deeproot',
    'neon-dusk': 'skyline',
  };
  const themes = [
    'sunset-dock',
    'moonlit-jungle',
    'glacier',
    'lava-cavern',
    'toxic-swamp',
    'neon-dusk',
  ];
  const event = {
    type: 'warden',
    target: { x: 900, y: 520 },
    hitPoint: { x: 848, y: 443 },
    duration: 0.45,
  };
  const sheet = document.createElement('canvas');
  sheet.width = 1920;
  sheet.height = 720;
  const sctx = sheet.getContext('2d');
  const dressings = [];
  for (let i = 0; i < themes.length; i += 1) {
    const tid = themes[i];
    const state = buildRenderState({
      mapId: mapByTheme[tid],
      players: [{ id: 'a', slot: 0, typeId: 0, team: 'cinder' }],
      turn: 0,
    });
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 720;
    const r = init(c, { animate: false });
    r.render({ ...state, time: 2, warden: { event, elapsed: 1.0 } });
    const col = i % 3;
    const row = Math.floor(i / 3);
    sctx.drawImage(c, col * 640, row * 360, 640, 360);
    const cmds = buildWarden({
      theme: state.theme,
      time: 2,
      event,
      elapsed: 1.0,
    });
    const parts = [
      ...new Set(
        cmds
          .filter(
            (c) => c.sceneRole === 'warden-dressing' && c.dressing === tid,
          )
          .map((c) => c.part),
      ),
    ].sort();
    dressings.push({ themeId: state.theme.id, parts });
  }
  return { dataUrl: sheet.toDataURL('image/png'), dressings };
}
"""


def run_scenario(browser, url, strike_path, sheet_path):
    events = {"console_errors": [], "page_errors": []}
    ctx = browser.new_context(viewport=VIEWPORT)
    try:
        page = ctx.new_page()
        attach_events(page, events)
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"title\"]') &&"
            " window.__mjolnir && window.__mjolnir.shell &&"
            " window.__mjolnir.shell.getState().connection === 'connected'",
            timeout=20000,
        )
        page.wait_for_function(
            "() => window.__mjolnir.shell.getState().players.length >= 1",
            timeout=15000,
        )
        page.locator('[data-menu-item="play"]').first.click()
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
            timeout=15000,
        )
        page.wait_for_function(
            "() => !!document.querySelector('[data-panel=\"stage\"]')",
            timeout=15000,
        )
        page.locator(
            f'[data-panel="stage"] [data-map-id="{MAP_ID}"] [data-family="button"]'
        ).first.click(timeout=8000)
        page.wait_for_function(
            f"() => window.__mjolnir.shell.getState().mapId === '{MAP_ID}'",
            timeout=15000,
        )
        page.wait_for_timeout(150)
        page.locator('[data-feature="ready"] button').first.click()
        page.wait_for_function(
            "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!window.__mjolnir.getLastRendered &&"
            " !!window.__mjolnir.getLastRendered()",
            timeout=20000,
        )
        page.wait_for_timeout(400)

        turn = page.evaluate(TURN_JS)
        strike = page.evaluate(STRIKE_JS)
        page.wait_for_timeout(120)
        page.screenshot(path=strike_path)

        sheet = page.evaluate(SHEET_JS)
        data = sheet["dataUrl"].split(",", 1)[1]
        with open(sheet_path, "wb") as handle:
            handle.write(base64.b64decode(data))

        return {
            "errors": events,
            "shot": strike_path,
            "sheet": sheet_path,
            "turn": turn,
            "strike": strike,
            "dressings": sheet["dressings"],
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) != 4:
        print(
            "usage: b124_probe.py <url> <strike.png> <dressings.png>",
            file=sys.stderr,
        )
        return 2
    url, strike_path, sheet_path = sys.argv[1], sys.argv[2], sys.argv[3]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b124 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url, strike_path, sheet_path)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
