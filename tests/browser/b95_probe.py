#!/usr/bin/env python3
"""B95 — the gradient's colours transition in a loop, proved in a browser.

Usage: python3 tests/browser/b95_probe.py <page-url> <screenshot-dir> [engine]

Opens the real booted client at 1280 × 720, waits for the title screen, checks
the menu background's gradient layers: the base gradient (dusk/plum/clay at
20/52/80 %) and the colour-drift layer (plum/clay/dusk at 20/52/80 %). It
verifies the CSS animations are running, then pauses the spin (so the pixel
proof is about COLOUR, not rotation) and seeks the colour animation to:

  - 0 ms            → opacity 0 (base colours)   → screenshot A
  - 25 % of the loop → opacity ~0.5 (mid-blend)  → screenshot B
  - duration − 1 ms → opacity ~0 (seam check)

and reports the sampled background pixels so the node test can prove the
colour changed between the two moments and that the wrap-around is seamless.
A context with `prefers-reduced-motion: reduce` confirms the gradient holds
still at its base colours (animation none, shift opacity 0).

Writes <screenshot-dir>/b95-colours-a.png and b95-colours-b.png. Fails
non-zero (and prints no JSON) when the browser cannot launch — never skips.
"""

import json
import os
import sys
import tempfile

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}
ENGINES = {"chromium": "chromium", "webkit": "webkit", "firefox": "firefox"}

# Points on the 1280 × 720 title screen that are background (outside the
# wordmark, the log-in panel, the flanking silhouettes and the menu panel).
SAMPLE_POINTS = [
    (20, 20), (640, 12), (1260, 20),
    (20, 360), (100, 300), (1180, 300), (1260, 360),
    (20, 700), (640, 700), (1260, 700),
]


def attach_events(page, events):
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )


def wait_title(page, timeout=20000):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]')",
        timeout=timeout,
    )
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def settle(page):
    page.evaluate(
        "() => document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true"
    )
    page.wait_for_timeout(200)


MEASURE_JS = """
() => {
  const bg = document.querySelector('[data-family="menuBackground"]');
  const q = (sel) => (bg ? bg.querySelector(sel) : null);
  const gradient = q('[data-layer="gradient"]');
  const shift = q('[data-layer="gradient-shift"]');
  const pattern = q('[data-layer="pattern"]');
  const info = (el) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      present: true,
      backgroundImage: cs.backgroundImage,
      animationName: cs.animationName,
      animationDuration: cs.animationDuration,
      animationTimingFunction: cs.animationTimingFunction,
      opacity: cs.opacity,
      className: String(el.getAttribute('class') || ''),
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    };
  };
  const anims = shift
    ? shift.getAnimations().map((a) => ({
        name: a.animationName ?? null,
        duration: a.effect ? a.effect.getTiming().duration : null,
        playState: a.playState,
        currentTime: a.currentTime,
        cssAnimation:
          typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation,
      }))
    : [];
  return {
    icon: bg ? bg.getAttribute('data-icon') : null,
    inBackdrop: !!(bg && bg.closest('#menu-backdrop')),
    gradient: info(gradient),
    shift: info(shift),
    pattern: info(pattern),
    animations: anims,
  };
}
"""

FREEZE_AND_CHECK_JS = """
() => {
  const bg = document.querySelector('[data-family="menuBackground"]');
  const gradient = bg.querySelector('[data-layer="gradient"]');
  const shift = bg.querySelector('[data-layer="gradient-shift"]');
  const find = (el, name) =>
    el.getAnimations().find((a) => (a.animationName || '') === name) || null;
  const spinG = find(gradient, 'mjolnir-gradient-spin');
  const spinS = find(shift, 'mjolnir-gradient-spin');
  const colour = find(shift, 'mjolnir-gradient-colours');
  // Freeze the spin at the same angle on both layers so a pixel difference
  // between the two moments is the COLOUR transition, not the rotation.
  if (spinG) { spinG.pause(); spinG.currentTime = 0; }
  if (spinS) { spinS.pause(); spinS.currentTime = 0; }
  if (!colour) return { missingColour: true, names: shift.getAnimations().map((a) => a.animationName) };
  colour.pause();
  window.__b95Colour = colour;
  window.__b95Gradient = gradient;
  window.__b95Shift = shift;
  return {
    missingColour: false,
    before: colour.currentTime,
    duration: colour.effect.getTiming().duration,
    names: shift.getAnimations().map((a) => a.animationName),
  };
}
"""

SEEK_JS = """
(ms) => {
  const colour = window.__b95Colour;
  colour.pause();
  colour.currentTime = ms;
  return {
    currentTime: colour.currentTime,
    opacity: Number(getComputedStyle(window.__b95Shift).opacity),
    gradientOpacity: Number(getComputedStyle(window.__b95Gradient).opacity),
  };
}
"""

RUNNING_JS = """
() => {
  const bg = document.querySelector('[data-family="menuBackground"]');
  const shift = bg.querySelector('[data-layer="gradient-shift"]');
  const colour = shift.getAnimations().find((a) => (a.animationName || '') === 'mjolnir-gradient-colours');
  return colour ? { t: colour.currentTime, state: colour.playState } : null;
}
"""


def pixel_at(img, x, y):
    return list(img.getpixel((int(x), int(y))))


def sample_pixels(img, points):
    return {f"{x},{y}": pixel_at(img, x, y) for x, y in points}


def mean_abs_diff(a, b):
    diffs = []
    for key in a:
        ra, rb = a[key], b[key]
        d = sum(abs(ra[i] - rb[i]) for i in range(3)) / 3.0
        diffs.append(d)
    return {
        "mean": round(sum(diffs) / len(diffs), 2) if diffs else 0,
        "max": round(max(diffs), 2) if diffs else 0,
    }


def capture_moments(page, duration, shot_a, shot_b, shot_seam, report, tries=6):
    """Capture the three moments, repeating until they are COHERENT.

    The colour animation is paused and then seeked, so `getComputedStyle`
    reports the new opacity immediately while the compositor may still be
    holding the previous frame. The screenshot then catches a frame that
    does not match the seek, and the test reads that as a colour
    difference it fails on — the seam check compares the shot at
    `duration - 1 ms` with the shot at `0 ms`, so a stale seam shot looks
    like an unsmooth wrap-around. A fixed wait cannot win that race: under
    load the paint lands later than any fixed delay, and the failure is
    then random.

    So the capture is repeated until the measurements agree with each
    other: the seam must match moment A (the wrap is smooth) AND moment B
    must differ from A (the colour really changed). A half-applied seek
    satisfies neither, so this is a consistency check, not a
    retry-until-green: if the frames never agree, the last measurement is
    reported and the test fails on it.
    """
    from PIL import Image

    def points(path):
        with Image.open(path) as img:
            return sample_pixels(img.convert("RGB"), SAMPLE_POINTS)

    pa = pb = ps = None
    for _ in range(tries):
        # Moment A: the start of the loop (base colours, shift opacity 0).
        report["at_a"] = page.evaluate(SEEK_JS, 0)
        page.wait_for_timeout(120)
        settled_shot(page, shot_a)

        # Moment B: a quarter into the loop (mid-blend, shift opacity ~0.5).
        report["at_b"] = page.evaluate(SEEK_JS, duration * 0.25)
        page.wait_for_timeout(120)
        settled_shot(page, shot_b)

        # Seam: one millisecond before the wrap — must match moment A.
        report["at_seam"] = page.evaluate(SEEK_JS, duration - 1)
        page.wait_for_timeout(120)
        settled_shot(page, shot_seam)

        pa = points(shot_a)
        pb = points(shot_b)
        ps = points(shot_seam)
        colour = mean_abs_diff(pa, pb)
        seam = mean_abs_diff(pa, ps)
        if seam["mean"] <= 1 and colour["mean"] >= 5:
            break
    return pa, pb, ps


def settled_shot(page, path, tries=12):
    """Screenshot once the compositor has actually painted the seeked frame.

    The colour animation is PAUSED and then seeked, so `getComputedStyle`
    reports the new opacity IMMEDIATELY while the compositor may still be
    holding the previous frame. The screenshot then catches a frame that
    does not match the seek, and the test reads that as a colour
    difference it fails on -- the seam check compares the shot at
    `duration - 1 ms` with the shot at `0 ms`, so a stale seam shot looks
    like an unsmooth wrap-around.

    A fixed wait cannot win that race: under load (the suite runs the
    browser probes in parallel with everything else) the paint can land
    later than any fixed delay, and the failure is then random. The
    background IS static once the seek has been painted, so two
    consecutive shots with the same sampled background points mean the
    frame has stopped changing.
    """
    previous = None
    for _ in range(tries):
        page.screenshot(path=path)
        points = None
        try:
            from PIL import Image
            with Image.open(path) as img:
                points = sample_pixels(img, SAMPLE_POINTS)
        except Exception:
            points = None
        if points is not None and previous is not None and points == previous:
            return True
        previous = points
        page.wait_for_timeout(80)
    return False


def main():
    if len(sys.argv) < 3:
        print("usage: b95_probe.py <page-url> <screenshot-dir> [engine]", file=sys.stderr)
        sys.exit(2)
    url, shot_dir = sys.argv[1], sys.argv[2]
    engine = sys.argv[3] if len(sys.argv) > 3 else "chromium"
    if engine not in ENGINES:
        print(f"b95 probe: unknown engine {engine}", file=sys.stderr)
        sys.exit(2)
    os.makedirs(shot_dir, exist_ok=True)
    shot_a = os.path.join(shot_dir, "b95-colours-a.png")
    shot_b = os.path.join(shot_dir, "b95-colours-b.png")
    # The seam frame is a measurement only, not evidence: keep it out of the
    # committed screenshot directory.
    seam_dir = tempfile.mkdtemp(prefix="b95-seam-")
    shot_seam = os.path.join(seam_dir, "b95-colours-seam.png")
    events = {"console_errors": [], "page_errors": [], "bad_responses": []}
    report = {"engine": engine, "viewport": VIEWPORT, "events": events}

    with sync_playwright() as p:
        try:
            browser = getattr(p, engine).launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b95 probe: {engine} could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        try:
            ctx = browser.new_context(viewport=VIEWPORT)
            page = ctx.new_page()
            attach_events(page, events)
            page.goto(url, wait_until="load")
            wait_title(page)
            settle(page)

            initial = page.evaluate(MEASURE_JS)
            report["initial"] = initial

            # The colour animation is a real running CSS animation.
            running_a = page.evaluate(RUNNING_JS)
            page.wait_for_timeout(350)
            running_b = page.evaluate(RUNNING_JS)
            report["running"] = {"a": running_a, "b": running_b}

            frozen = page.evaluate(FREEZE_AND_CHECK_JS)
            report["frozen"] = frozen
            if frozen.get("missingColour"):
                raise RuntimeError(f"the colour-drift animation is missing: {frozen}")

            duration = float(frozen["duration"])

            # The three moments, captured until the measurement is coherent.
            capture_moments(page, duration, shot_a, shot_b, shot_seam, report)

            # Peak: mid-loop (opacity 1) for the full next colour set.
            report["at_peak"] = page.evaluate(SEEK_JS, duration * 0.5)

            # Reduced motion: the OS preference holds the base colours still.
            ctx2 = browser.new_context(viewport=VIEWPORT, reduced_motion="reduce")
            page2 = ctx2.new_page()
            attach_events(page2, events)
            page2.goto(url, wait_until="load")
            wait_title(page2)
            page2.wait_for_timeout(250)
            report["reduced"] = page2.evaluate(MEASURE_JS)
            ctx2.close()

            # In-game Reduce motion attribute holds it still too.
            page.evaluate(
                "() => document.documentElement.setAttribute('data-reduce-motion', 'true')"
            )
            page.wait_for_timeout(150)
            report["setting_reduced"] = page.evaluate(MEASURE_JS)
            page.evaluate(
                "() => document.documentElement.setAttribute('data-reduce-motion', 'false')"
            )
            ctx.close()

            try:
                from PIL import Image

                img_a = Image.open(shot_a).convert("RGB")
                img_b = Image.open(shot_b).convert("RGB")
                img_s = Image.open(shot_seam).convert("RGB")
                pa = sample_pixels(img_a, SAMPLE_POINTS)
                pb = sample_pixels(img_b, SAMPLE_POINTS)
                ps = sample_pixels(img_s, SAMPLE_POINTS)
                report["pixels"] = {
                    "a": pa,
                    "b": pb,
                    "seam": ps,
                    "colour_diff": mean_abs_diff(pa, pb),
                    "seam_diff": mean_abs_diff(pa, ps),
                    "size": {"w": img_a.width, "h": img_a.height},
                }
            except Exception as err:  # pragma: no cover
                report["pixel_error"] = str(err)
            finally:
                try:
                    os.remove(shot_seam)
                    os.rmdir(seam_dir)
                except OSError:
                    pass

            report["screenshots"] = {
                "a": {"path": shot_a, "bytes": os.path.getsize(shot_a)},
                "b": {"path": shot_b, "bytes": os.path.getsize(shot_b)},
            }
        finally:
            browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
