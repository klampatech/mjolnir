#!/usr/bin/env python3
"""B123 — the Neon dusk scene, live in a real browser.

Usage: python3 tests/browser/b123_probe.py <page-url> <screenshot.png> <side-by-side.png>

Opens the served page with ?anim=1, starts a live match on Skyline (a Neon
dusk map, picked through the stage picker before ready) and reads the
rendered frame at two moments to prove the live layer runs (the windows
switch on and off, the monorail moves — not a still picture); then:

  - writes one 1280x720 PNG of the live frame and a 2560x720 side-by-side
    with the designer's mock-up (docs/design/mockups/20-level-scenes/level-6.png);
  - measures the style-bible accent budget on a full 1280x720 frame with a
    full 4v4 roster: the fully-saturated pixels in the scenery and in the
    players' accents (HSV saturation >= threshold, value >= 0.6), rendered
    through the real renderer pipeline at a live moment (time 0.5 s);
  - checks the falling star renders visible light pixels against the sky,
    above the horizon and the far skyline.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
MOCKUP = os.path.join("docs", "design", "mockups", "20-level-scenes", "level-6.png")
MAP_ID = "skyline"


def attach_events(page, events):
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))


READ_FRAME_JS = """
() => {
  const inst = window.__mjolnir && window.__mjolnir.renderer
    ? window.__mjolnir.renderer.instance
    : null;
  const rendered = inst && typeof inst.getLastFrame === "function"
    ? inst.getLastFrame()
    : null;
  if (!rendered) return null;
  const cmds = [];
  for (const pass of rendered.passes || []) {
    for (const cmd of pass.commands || []) {
      cmds.push({
        pass: pass.index,
        sceneRole: cmd.sceneRole,
        part: cmd.part || null,
        live: Boolean(cmd.live),
        path: cmd.path,
        fill: cmd.fill || null,
        stroke: cmd.stroke || null,
        alpha: cmd.alpha === undefined ? null : cmd.alpha,
        translate: cmd.translate || null,
        window: Number.isInteger(cmd.window) ? cmd.window : null,
        car: Number.isInteger(cmd.car) ? cmd.car : null,
        duration: cmd.motion ? cmd.motion.duration : null,
        loop: cmd.motion ? cmd.motion.loop : null,
      });
    }
  }
  return {
    scene: rendered.scene,
    sceneName: rendered.sceneName,
    stage: rendered.stage,
    theme: typeof rendered.theme === "string"
      ? rendered.theme
      : rendered.theme && rendered.theme.id
        ? rendered.theme.id
        : null,
    time: rendered.time,
    commands: cmds,
  };
}
"""

SATURATION_JS = """
async () => {
  const { buildRenderState } = await import('/app.js');
  const { init, buildFrame } = await import('/render/canvas2d.js');
  const W = 1280;
  const H = 720;
  const TIME = 0.5;
  const players = Array.from({ length: 8 }, (_, i) => ({
    id: 'p' + i,
    slot: i,
    typeId: i,
    team: i % 2 ? 'tide' : 'cinder',
    alive: true,
  }));
  const base = buildRenderState({ mapId: 'skyline', players, turn: 0 });
  const fullState = { ...base, time: TIME };
  const sceneryState = { ...base, time: TIME, mobiles: [], projectiles: [], trajectory: null };
  const renderPixels = (state) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const r = init(c, { animate: false });
    r.render(state);
    return c.getContext('2d').getImageData(0, 0, W, H).data;
  };
  const full = renderPixels(fullState);
  const scenery = renderPixels(sceneryState);
  // At time 1.0 the star is outside its 0.7 s fall span: the same sky with
  // no star, used as the background the star's light is measured against.
  const skyOnly = renderPixels({ ...sceneryState, time: 1.0 });
  const luminance = (r, g, b) => {
    const lin = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const contrast = (a, b) => {
    const la = luminance(a[0], a[1], a[2]);
    const lb = luminance(b[0], b[1], b[2]);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const sat = (r, g, b, th) => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max === 0) return false;
    return (max - min) / max >= th && max / 255 >= 0.6;
  };
  const thresholds = [0.5, 0.55, 0.6];
  const counts = {};
  for (const th of thresholds) {
    let sceneryVisible = 0;
    let sceneryTotal = 0;
    let accents = 0;
    let fullSat = 0;
    for (let i = 0; i < W * H * 4; i += 4) {
      const fr = full[i], fg = full[i + 1], fb = full[i + 2];
      const sr = scenery[i], sg = scenery[i + 1], sb = scenery[i + 2];
      const fs = sat(fr, fg, fb, th);
      const ss = sat(sr, sg, sb, th);
      if (fs) fullSat += 1;
      if (ss) sceneryTotal += 1;
      const diff = Math.abs(fr - sr) + Math.abs(fg - sg) + Math.abs(fb - sb) > 12;
      if (fs && diff) accents += 1;
      if (ss && !diff) sceneryVisible += 1;
    }
    counts[th] = { sceneryVisible, sceneryTotal, accents, fullSat };
  }
  // The falling star at time 0.5 (s = 0.5 / 0.7 = 0.714): its mid-curve
  // point is in the clear sky above the far skyline.
  const frame = buildFrame(fullState);
  let star = null;
  for (const pass of frame.passes || []) {
    for (const cmd of pass.commands || []) {
      if (cmd.sceneRole === 'falling-star') star = cmd;
    }
  }
  let starInfo = null;
  if (star) {
    const nums = (star.path.match(/-?\\d+(?:\\.\\d+)?/g) || []).map(Number);
    const cx = Math.round(0.25 * nums[0] + 0.5 * nums[2] + 0.25 * nums[4]);
    const cy = Math.round(0.25 * nums[1] + 0.5 * nums[3] + 0.25 * nums[5]);
    const at = (buf, x, y) => {
      const i = (y * W + x) * 4;
      return [buf[i], buf[i + 1], buf[i + 2]];
    };
    let lit = 0;
    let bestDelta = 0;
    let sample = null;
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const p = at(full, x, y);
        const s = at(skyOnly, x, y);
        const delta = luminance(p[0], p[1], p[2]) - luminance(s[0], s[1], s[2]);
        if (delta > bestDelta) bestDelta = delta;
        if (delta > 0.08) lit += 1;
        if (dx === 0 && dy === 0) sample = { full: p, sky: s };
      }
    }
    starInfo = {
      stroke: star.stroke,
      width: star.width,
      cx,
      cy,
      ys: [nums[1], nums[3], nums[5]],
      xs: [nums[0], nums[2], nums[4]],
      litPixels: lit,
      bestLuminanceDelta: bestDelta,
      contrast: sample ? contrast(sample.full, sample.sky) : 0,
      sample,
    };
  }
  return { time: TIME, thresholds: counts, star: starInfo };
}
"""


def signature(frame, role, part=None):
    for cmd in frame["commands"]:
        if cmd["sceneRole"] == role and (part is None or cmd["part"] == part):
            return cmd
    return None


def windowSignature(frame):
    items = [
        [c["window"], round(float(c["path"].split()[0][1:])), round(float(c["path"].split()[1]))]
        for c in frame["commands"]
        if c["sceneRole"] == "window"
    ]
    items.sort()
    return items


def loopTimings(frame):
    out = {}
    for cmd in frame["commands"]:
        if cmd["loop"]:
            out.setdefault(cmd["loop"], cmd["duration"])
    return out


def run_scenario(browser, url, shot_path, side_path):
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
        page.wait_for_timeout(500)
        frame_a = page.evaluate(READ_FRAME_JS)
        page.wait_for_timeout(900)
        frame_b = page.evaluate(READ_FRAME_JS)

        saturation = page.evaluate(SATURATION_JS)

        page.screenshot(path=shot_path)
        try:
            from PIL import Image

            ours = Image.open(shot_path).convert("RGB")
            if ours.size != (1280, 720):
                ours = ours.resize((1280, 720))
            mock = Image.open(MOCKUP).convert("RGB")
            if mock.size != (1280, 720):
                mock = mock.resize((1280, 720))
            side = Image.new("RGB", (2560, 720))
            side.paste(ours, (0, 0))
            side.paste(mock, (1280, 0))
            side.save(side_path)
        except Exception as err:  # noqa: BLE001 — fail closed: no evidence
            raise AssertionError(f"could not compose the side-by-side: {err}")

        car_a = signature(frame_a, "monorail-car") or {}
        car_b = signature(frame_b, "monorail-car") or {}
        ring = signature(frame_a, "billboard-sign", "ring") or {}
        moved = {
            "window": windowSignature(frame_a) != windowSignature(frame_b),
            "monorail-car": car_a.get("path") != car_b.get("path"),
            "billboard-sign": (signature(frame_a, "billboard-sign", "ring") or {}).get("alpha")
            != (signature(frame_b, "billboard-sign", "ring") or {}).get("alpha"),
        }
        return {
            "errors": events,
            "shot": shot_path,
            "sideBySide": side_path,
            "frameA": {
                "scene": frame_a["scene"],
                "sceneName": frame_a["sceneName"],
                "stage": frame_a["stage"],
                "theme": frame_a["theme"],
                "time": frame_a["time"],
                "liveRoles": sorted(
                    {c["sceneRole"] for c in frame_a["commands"] if c["live"]}
                ),
                "ringAlpha": ring.get("alpha"),
            },
            "moved": moved,
            "timings": loopTimings(frame_a),
            "saturation": saturation,
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) != 4:
        print("usage: b123_probe.py <url> <screenshot.png> <side-by-side.png>", file=sys.stderr)
        return 2
    url, shot_path, side_path = sys.argv[1], sys.argv[2], sys.argv[3]
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b123 probe: chromium could not launch: {err}", file=sys.stderr)
            return 1
        try:
            report = run_scenario(browser, url, shot_path, side_path)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
