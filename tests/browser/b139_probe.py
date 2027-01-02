#!/usr/bin/env python3
"""B139 — the camera pans with the mouse, as the mockup does.

Usage: python3 tests/browser/b139_probe.py <page-url>

Opens the served page with ?anim=1 (the B46/B135 frame loop), starts a live
match, and measures the pointer-driven camera in real headless Chromium:

  - with the pointer at the left and at the right of the canvas, the frame's
    per-layer draw offsets match the mockup's p(f) = -cam * 90 * f (cam = ±1,
    factors 0 / 0.15 / 0.40 / 1.00 / 1.45) after removing the time crawl;
  - the canvas PIXELS prove the layers were drawn there: the far crane mast
    (factor 0.15) and the middle piling mast (factor 0.40) are found at the
    shifted screen positions in a row scan of the canvas, and the front mast
    (factor 1.45) enters the right edge at the right pointer; the full canvas
    pixels differ between left and right;
  - with no pointer over the canvas, the mockup's slow idle drift moves the
    camera between two moments — it does not freeze dead;
  - under Reduce motion (toggled from the title settings) the camera drift
    is stopped: two moments are pixel-identical and the scene stays legible.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
FACTORS = [0.0, 0.15, 0.4, 1.0, 1.45]
CRAWL = [0.0, 0.5, 1.0, 0.0, 2.0]


def attach_events(page, events):
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))


def enter_battle(page, url):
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
    # B148: Harbour Town is the Sunset dock map after the Hollow swap.
    page.wait_for_function(
        "() => !!document.querySelector('[data-panel=\"stage\"]')",
        timeout=15000,
    )
    page.locator(
        '[data-panel="stage"] [data-map-id="harbour-town"] [data-family="button"]'
    ).first.click(timeout=8000)
    page.wait_for_function(
        "() => window.__mjolnir.shell.getState().mapId === 'harbour-town'",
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
    page.wait_for_timeout(300)


FIND_POINTER_JS = """
(y) => {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const isBare = (x) => document.elementFromPoint(x, y) === canvas;
  let left = null, right = null;
  for (let x = 0; x < 200; x += 2) { if (isBare(x)) { left = x; break; } }
  for (let x = Math.floor(rect.right) - 1; x > rect.right - 200; x -= 2) {
    if (isBare(x)) { right = x; break; }
  }
  return {
    left, right, y,
    rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
  };
}
"""

# Read the live frame's layer offsets and measure the baked feature pixels
# from the canvas itself. Everything is read from the same synchronous turn,
# so the frame and the pixels describe the same render.
MEASURE_JS = r"""
(args) => {
  const { store } = args || {};
  const inst = window.__mjolnir && window.__mjolnir.renderer
    ? window.__mjolnir.renderer.instance
    : null;
  const frame = inst && typeof inst.getLastFrame === "function"
    ? inst.getLastFrame()
    : null;
  if (!frame) return null;
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const sx = W / 1280;
  const sy = H / 720;

  const layers = frame.passes.map((pass, index) => {
    const raw = pass.offset[0];
    return {
      index,
      factor: pass.scroll,
      raw,
      offset: raw - (args.crawl[index] * frame.time),
    };
  });
  // The playfield (factor 1.0, crawl 0) is the camera's own offset in px:
  // camera.x = -cam * 90.
  const cam = -frame.passes[3].offset[0] / 90;

  const rectOf = (path) => {
    const m = /^M(-?[\d.]+) (-?[\d.]+) H(-?[\d.]+) V(-?[\d.]+) H(-?[\d.]+) Z$/.exec(path || "");
    if (!m) return null;
    const x = Number(m[1]), y = Number(m[2]);
    const x2 = Number(m[3]), y2 = Number(m[4]);
    return { x, y, w: x2 - x, h: y2 - y };
  };
  const findCmd = (layerIndex, role, key, value) => {
    const pass = frame.passes[layerIndex];
    const cmd = pass.commands.find(
      (c) => c.sceneRole === role && (key === null || c[key] === value)
    );
    if (!cmd) return null;
    const rect = rectOf(cmd.path);
    if (!rect) return null;
    return { cmd, rect, pass };
  };

  // Find a dark run in a row (design coordinates) within [x0, x1].
  // Dark = all channels below 150 (the level's silhouettes, even washed by a
  // lantern glow; the sunset sky at these rows is ~180-230).
  const darkAt = (x, y) => {
    const bx = Math.round(x * sx);
    const by = Math.round(y * sy);
    const d = ctx.getImageData(bx, by, 1, 1).data;
    return Math.max(d[0], d[1], d[2]) < 150;
  };
  const rowDarkRuns = (y, x0, x1) => {
    const bx0 = Math.max(0, Math.round(x0 * sx));
    const bx1 = Math.min(W - 1, Math.round(x1 * sx));
    const by = Math.max(0, Math.min(H - 1, Math.round(y * sy)));
    if (bx1 < bx0) return [];
    const width = bx1 - bx0 + 1;
    const data = ctx.getImageData(bx0, by, width, 1).data;
    const runs = [];
    let start = -1;
    for (let i = 0; i < width; i += 1) {
      const off = i * 4;
      const dark = Math.max(data[off], data[off + 1], data[off + 2]) < 150;
      if (dark && start < 0) start = i;
      if ((!dark || i === width - 1) && start >= 0) {
        const end = dark && i === width - 1 ? i : i - 1;
        runs.push({
          start: (bx0 + start) / sx,
          end: (bx0 + end) / sx,
          width: (end - start + 1) / sx,
          center: (bx0 + (start + end) / 2) / sx,
        });
        start = -1;
      }
    }
    return runs;
  };

  const measureMast = (layerIndex, role, key, value, rowY) => {
    const found = findCmd(layerIndex, role, key, value);
    if (!found) return { error: null, missing: true };
    const translateX = Array.isArray(found.cmd.translate) ? found.cmd.translate[0] : 0;
    const designCenterX = found.rect.x + found.rect.w / 2;
    const expectedCx = designCenterX + translateX + found.pass.offset[0];
    const runs = rowDarkRuns(rowY, expectedCx - 20, expectedCx + 20)
      .filter((r) => r.width >= 3);
    if (runs.length === 0) {
      return { error: null, noDarkRun: true, expectedCx };
    }
    runs.sort((a, b) => b.width - a.width);
    const centre = runs[0].center;
    return {
      expectedCx,
      measuredCx: centre,
      error: centre - expectedCx,
      runWidth: runs[0].width,
    };
  };

  // B151: the revised dock's far crane masts stand at y 330..570 and the
  // cargo crane mast at x 560..576, y 85..485. Sample the far crane at
  // row 335 (above the y=340 haze clip, dark theme.hills) and the mid mast
  // at row 140 (dark ink against the bright sky).
  const far = measureMast(1, "far-crane", "crane", "mast", 335);
  const mid = measureMast(2, "piling-frame", "frame", "mast", 140);

  // Front frame (factor 1.45): the live lantern's body — a full-resolution
  // 20×28 near-black rect swaying on the front cables. Its design x comes
  // from the frame's own command path, so the measured dark run's centre
  // pins the front layer's 1.45× offset.
  const front = (() => {
    const pass = frame.passes[4];
    const cmd = pass.commands.find(
      (c) => c.sceneRole === "lantern" && c.lantern === 0 && c.part === "body"
    );
    if (!cmd) return { error: null, missing: true };
    const rect = rectOf(cmd.path);
    if (!rect) return { error: null, missing: true };
    const translateX = Array.isArray(cmd.translate) ? cmd.translate[0] : 0;
    const designCx = rect.x + rect.w / 2 + translateX;
    const expectedCx = designCx + pass.offset[0];
    // The lantern's inner light rect covers the body's middle (y 216..232),
    // so sample the bottom strip of the body, where the full 20 px is dark.
    const rowY = rect.y + rect.h - 3;
    const runs = rowDarkRuns(rowY, expectedCx - 22, expectedCx + 22)
      .filter((r) => r.width >= 5);
    if (runs.length === 0) return { error: null, noDarkRun: true, expectedCx };
    runs.sort((a, b) => b.width - a.width);
    const centre = runs[0].center;
    return {
      expectedCx,
      measuredCx: centre,
      error: centre - expectedCx,
      runWidth: runs[0].width,
    };
  })();

  // The full-canvas pixel difference across the left/right captures.
  let panPixelDiff = null;
  const img = ctx.getImageData(0, 0, W, H).data;
  if (store === "left") {
    window.__b139Left = new Uint8ClampedArray(img);
  } else if (store === "right" && window.__b139Left) {
    const prev = window.__b139Left;
    let diff = 0;
    for (let i = 0; i < img.length; i += 4) {
      if (
        img[i] !== prev[i] ||
        img[i + 1] !== prev[i + 1] ||
        img[i + 2] !== prev[i + 2]
      ) {
        diff += 1;
      }
    }
    panPixelDiff = diff;
  }

  return {
    time: frame.time,
    cam,
    layers,
    pixels: {
      farCraneError: far.error,
      farCraneRun: far.runWidth ?? null,
      midMastError: mid.error,
      midMastRun: mid.runWidth ?? null,
      frontLanternError: front.error,
      frontLanternRun: front.runWidth ?? null,
      frontLanternExpectedCx: front.expectedCx ?? null,
      frontLanternMeasuredCx: front.measuredCx ?? null,
    },
    panPixelDiff,
  };
}
"""

OFFSET_JS = """
() => {
  const inst = window.__mjolnir && window.__mjolnir.renderer
    ? window.__mjolnir.renderer.instance
    : null;
  const frame = inst && typeof inst.getLastFrame === "function"
    ? inst.getLastFrame()
    : null;
  if (!frame) return null;
  return {
    playfield: frame.passes[3].offset[0],
    offsets: frame.passes.map((p) => p.offset[0]),
    time: frame.time,
  };
}
"""

REDUCE_JS = """
async () => {
  const inst = window.__mjolnir && window.__mjolnir.renderer
    ? window.__mjolnir.renderer.instance
    : null;
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const grab = () => ctx.getImageData(0, 0, W, H).data;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const offsetsOf = () => {
    const frame = inst && inst.getLastFrame ? inst.getLastFrame() : null;
    return frame ? frame.passes.map((p) => p.offset[0]) : null;
  };
  const a = grab();
  const offsetsA = offsetsOf();
  await wait(900);
  const b = grab();
  const offsetsB = offsetsOf();
  let diff = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff += 1;
  }
  const colours = new Set();
  for (let gy = 0; gy < 5; gy += 1) {
    for (let gx = 0; gx < 8; gx += 1) {
      const x = Math.round((80 + gx * 160) * (W / 1280));
      const y = Math.round((60 + gy * 150) * (H / 720));
      const d = ctx.getImageData(x, y, 1, 1).data;
      colours.add(`${d[0]},${d[1]},${d[2]}`);
    }
  }
  return {
    pixelDiff: diff,
    offsetsA,
    offsetsB,
    distinctColours: colours.size,
  };
}
"""


def run_pan(browser, url, events):
    ctx = browser.new_context(viewport=VIEWPORT)
    try:
        page = ctx.new_page()
        attach_events(page, events)
        enter_battle(page, url)
        page.wait_for_timeout(300)

        # Idle drift first: the pointer is not on the canvas (the page was
        # driven by DOM clicks while the canvas was hidden), so the mockup's
        # slow sine drift moves the camera. Poll until it moves.
        idle_a = page.evaluate(OFFSET_JS)
        idle_b = idle_a
        for _ in range(20):
            page.wait_for_timeout(200)
            cur = page.evaluate(OFFSET_JS)
            if abs(cur["playfield"] - idle_a["playfield"]) >= 1.5:
                idle_b = cur
                break
            idle_b = cur
        drift_moved = abs(idle_b["playfield"] - idle_a["playfield"])

        # Pick bare-canvas pointer points near the left and right edges.
        spots = page.evaluate(FIND_POINTER_JS, 300)
        assert spots and spots["left"] is not None and spots["right"] is not None, \
            "no bare-canvas pointer points found at y=300"
        rect = spots["rect"]

        def aim_for(client_x):
            design_x = ((client_x - rect["x"]) / rect["w"]) * 1280
            aim = design_x / 640 - 1
            return aim if aim else 0.01

        result = {"idle": {
            "offsetA": idle_a["playfield"],
            "offsetB": idle_b["playfield"],
            "driftPixelsMoved": drift_moved,
            "timeA": idle_a["time"],
            "timeB": idle_b["time"],
        }, "pan": {}, "pixels": {}}

        for side, client_x in (("left", spots["left"]), ("right", spots["right"])):
            aim = aim_for(client_x)
            result["pan"][side + "_aim"] = aim
            page.mouse.move(client_x, spots["y"])
            target_px = -aim * 90
            page.wait_for_function(
                "(target) => {"
                " const inst = window.__mjolnir.renderer.instance;"
                " const f = inst.getLastFrame();"
                " return !!f && Math.abs(f.passes[3].offset[0] - target) < 0.5;"
                "}",
                arg=target_px,
                timeout=10000,
            )
            # One more frame after the wait so the pixel capture matches.
            page.wait_for_timeout(60)
            measured = page.evaluate(MEASURE_JS, {"store": side, "crawl": CRAWL})
            assert measured is not None, f"{side}: no rendered frame"
            result["pan"][side] = {
                "pointerX": client_x,
                "aim": aim,
                "cam": measured["cam"],
                "time": measured["time"],
                "layers": [
                    {
                        "index": l["index"],
                        "factor": l["factor"],
                        "offset": l["offset"],
                        "raw": l["raw"],
                    }
                    for l in measured["layers"]
                ],
            }
            result["pixels"][side] = measured["pixels"]
            result["pixels"][f"{side}PanDiff"] = measured["panPixelDiff"]
            if side == "left":
                result["pixels"]["leftCanvasDiff"] = measured["panPixelDiff"]
            if side == "right":
                result["pixels"]["panPixelDiff"] = measured["panPixelDiff"]

        assert result["pan"]["left_aim"] <= -0.9, \
            f"left pointer not near the left edge: aim {result['pan']['left_aim']}"
        assert result["pan"]["right_aim"] >= 0.9, \
            f"right pointer not near the right edge: aim {result['pan']['right_aim']}"

        # Per-layer offsets: p(f) = -cam * 90 * f, frame-reported and
        # measured against the factor table after removing the crawl.
        for side in ("left", "right"):
            capture = result["pan"][side]
            cam = capture["cam"]
            for layer in capture["layers"]:
                expected = -cam * 90 * layer["factor"]
                layer["expected"] = expected
                assert abs(layer["offset"] - expected) <= 1.5, \
                    f"{side} layer {layer['index']}: offset {layer['offset']:.3f} != p({layer['factor']}) {expected:.3f}"
            # The pan offset itself deviates from ±90×factor only by the
            # camera's convergence tolerance (the wait is within 0.5 px at 1×).
            sign = 1 if side == "left" else -1
            for layer in capture["layers"]:
                ideal = sign * 90 * layer["factor"]
                assert abs(layer["offset"] - ideal) <= 2.5, \
                    f"{side} layer {layer['index']}: pan {layer['offset']:.2f} ≈ {ideal:.2f}"

        # The layer factors are the mockup's (middle 0.40, front 1.45,
        # terrain/mobiles 1.00).
        factors = [l["factor"] for l in result["pan"]["left"]["layers"]]
        assert factors == FACTORS, f"scroll factors {factors} != {FACTORS}"

        # Pixel proof: far crane and mid piling mast found at the shifted
        # positions; front mast enters the right edge at the right pointer.
        lp = result["pixels"]["left"]
        rp = result["pixels"]["right"]
        assert lp["farCraneError"] is not None and abs(lp["farCraneError"]) <= 2.5, \
            f"left far crane pixel offset error {lp}"
        assert rp["farCraneError"] is not None and abs(rp["farCraneError"]) <= 2.5, \
            f"right far crane pixel offset error {rp}"
        assert lp["midMastError"] is not None and abs(lp["midMastError"]) <= 2.5, \
            f"left mid mast pixel offset error {lp}"
        assert rp["midMastError"] is not None and abs(rp["midMastError"]) <= 2.5, \
            f"right mid mast pixel offset error {rp}"
        assert lp["frontLanternError"] is not None and abs(lp["frontLanternError"]) <= 2.5, \
            f"left front lantern pixel offset error {lp}"
        assert rp["frontLanternError"] is not None and abs(rp["frontLanternError"]) <= 2.5, \
            f"right front lantern pixel offset error {rp}"
        assert result["pixels"]["panPixelDiff"] > 1000, \
            f"left/right canvas pixels barely differ: {result['pixels']['panPixelDiff']}"

        # Idle drift: the camera moved between the two moments with no
        # pointer on the canvas (it does not freeze dead).
        assert drift_moved >= 1.5, \
            f"idle drift did not move the camera: {drift_moved:.3f} px " \
            f"(offsets {idle_a['playfield']} -> {idle_b['playfield']}, times {idle_a['time']} -> {idle_b['time']})"
        assert idle_b["time"] > idle_a["time"], "the frame clock advanced"
        return result
    finally:
        ctx.close()


def run_reduce_motion(browser, url, events):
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
        page.locator('[data-menu-item="settings"]').first.click()
        page.wait_for_selector('[data-setting="video.reduceMotion"]', timeout=10000)
        page.locator('[data-setting="video.reduceMotion"]').first.click()
        page.wait_for_timeout(150)
        page.locator('[data-action="back"]').first.click()
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"title\"]')",
            timeout=10000,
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
        # B148: Harbour Town is the Sunset dock map after the Hollow swap.
        page.wait_for_function(
            "() => !!document.querySelector('[data-panel=\"stage\"]')",
            timeout=15000,
        )
        page.locator(
            '[data-panel="stage"] [data-map-id="harbour-town"] [data-family="button"]'
        ).first.click(timeout=8000)
        page.wait_for_function(
            "() => window.__mjolnir.shell.getState().mapId === 'harbour-town'",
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
        locked = page.evaluate(
            "() => document.documentElement.getAttribute('data-reduce-motion')"
        )
        assert locked == "true", f"Reduce motion is not on: {locked!r}"
        measured = page.evaluate(REDUCE_JS)
        assert measured["pixelDiff"] == 0, \
            f"Reduce motion did not freeze the pixels: {measured['pixelDiff']}"
        assert measured["offsetsA"] == measured["offsetsB"], \
            f"Reduce motion did not stop the camera drift: {measured['offsetsA']} -> {measured['offsetsB']}"
        assert all(abs(v) < 1e-9 for v in measured["offsetsA"]), \
            f"Reduce motion left a camera offset: {measured['offsetsA']}"
        assert measured["distinctColours"] >= 8, \
            f"the reduced scene is not legible: {measured['distinctColours']} colours"
        return {
            "frozen": True,
            "pixelDiff": measured["pixelDiff"],
            "offsets": measured["offsetsA"],
            "distinctColours": measured["distinctColours"],
        }
    finally:
        ctx.close()


def main():
    if len(sys.argv) < 2:
        print("usage: b139_probe.py <page-url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    events = {"console_errors": [], "page_errors": []}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        try:
            pan = run_pan(browser, url, events)
            reduce_motion = run_reduce_motion(browser, url, events)
        finally:
            browser.close()
    report = {
        "ok": True,
        "pan": pan["pan"],
        "pixels": pan["pixels"],
        "idle": pan["idle"],
        "reduceMotion": reduce_motion,
        "errors": events,
    }
    import json
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
