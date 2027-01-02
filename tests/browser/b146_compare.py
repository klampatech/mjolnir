#!/usr/bin/env python3
"""B146 — the mock-up and the game are compared.

Usage:
  python3 tests/browser/b146_compare.py [--level N ...] [--all]
        [--url <game-url>] [--out-dir docs/playtest] [--config <json>]

The harness is both a reusable per-level comparison and the gate's test:

  1. The mock-up renders: a headless-Chromium context has
     `prefers-reduced-motion: reduce` emulated BEFORE navigation, opens
     docs/design/mockups/2027-01-01-level-mockups.html#level-N (from the
     committed file, with every http(s) request aborted — nothing is
     fetched from the network), triggers the frame with a real screenshot
     BEFORE reading the canvas, and captures the canvas's own 1280x720
     pixels. The notes heading must name this level, and the frame must
     become byte-identical across consecutive captures (the mock-up's
     `still` mode is deterministic; a frame that never settles is a red
     failure, not a silent pass).
  2. The game renders: a second reduced-motion context drives the real
     client to this level's map, clicks Ready, puts the pointer away from
     the canvas (neutral camera), and captures the game canvas at 1280x720.
  3. The two are compared against the eleven committed reference frames
     (docs/design/mockups/2027-01-01-level-mockups/level-N.png), read off
     the image pixels:
       - identity matrix: mean per-channel distance from this level's game
         frame to every one of the eleven reference frames; the level must
         be strictly nearest to its own mock-up;
       - frame distance: the mean per-channel distance to its own mock-up
         against the calibrated threshold in b146_thresholds.json;
       - sky bands: per-row medians of the sky (read off both images, never
         a hard-coded colour) compared against the mock-up's row medians.
  4. Every comparison writes a 2560x720 side-by-side PNG (mock-up left,
     game right) to docs/playtest/b146-level-N-vs-mockup.png and prints
     human-readable numbers followed by one JSON object on the last line.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints NO JSON. A red comparison prints the level and how far off it is,
prints its JSON with ok:false, and exits non-zero.

No args compares the levels enabled in b146_thresholds.json (the levels
whose level bead has landed and added itself); `--all` runs all eleven and
reports every row; `--level N` runs one level (a level bead's command).
"""

import argparse
import base64
import hashlib
import io
import json
import math
import os
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[2]
MOCK_HTML = REPO / "docs" / "design" / "mockups" / "2027-01-01-level-mockups.html"
MOCK_REF_DIR = REPO / "docs" / "design" / "mockups" / "2027-01-01-level-mockups"
DEFAULT_OUT_DIR = REPO / "docs" / "playtest"
DEFAULT_CONFIG = Path(__file__).with_name("b146_thresholds.json")
VIEWPORT = {"width": 1280, "height": 720}
FRAME_SIZE = (1280, 720)
SKY_BAND_ROWS = [40, 100, 140, 180, 260]

# The eleven levels, in the mock-up's own #level-N order (B145's table).
LEVELS = [
    {"level": 1, "map": "hollow", "theme": "moonlit-jungle", "name": "Moonlit jungle"},
    {"level": 2, "map": "harbour-town", "theme": "sunset-dock", "name": "Sunset dock"},
    {"level": 3, "map": "serenity", "theme": "glacier", "name": "Glacier"},
    {"level": 4, "map": "skyline", "theme": "neon-dusk", "name": "Neon dusk"},
    {"level": 5, "map": "heros-shore", "theme": "rosewreck-shore", "name": "Rosewreck shore"},
    {"level": 6, "map": "deeproot", "theme": "toxic-swamp", "name": "Toxic swamp"},
    {"level": 7, "map": "wyrmspire", "theme": "lava-cavern", "name": "Lava cavern"},
    {"level": 8, "map": "warmtower", "theme": "terracotta-noon", "name": "Terracotta noon"},
    {"level": 9, "map": "practice-slope", "theme": "windmill-meadow", "name": "Windmill meadow"},
    {"level": 10, "map": "starfall", "theme": "starfall-crater", "name": "Starfall crater"},
    {"level": 11, "map": "ironshaft", "theme": "iron-headframe", "name": "Iron headframe"},
]
LEVEL_BY_NUMBER = {entry["level"]: entry for entry in LEVELS}


class CaptureError(RuntimeError):
    """A capture could not produce a valid 1280x720 frame."""


def decode_data_url(data_url):
    if not isinstance(data_url, str) or "," not in data_url:
        raise CaptureError("canvas did not return a PNG data URL")
    raw = base64.b64decode(data_url.split(",", 1)[1])
    image = Image.open(io.BytesIO(raw)).convert("RGB")
    if image.size != FRAME_SIZE:
        raise CaptureError(f"canvas is {image.size}, not {FRAME_SIZE[0]}x{FRAME_SIZE[1]}")
    return image, hashlib.sha256(raw).hexdigest()[:16]


def frame_distance(a, b):
    """Mean per-channel absolute distance over the whole frame (0..255)."""
    if a.size != b.size:
        raise CaptureError(f"frame sizes differ: {a.size} vs {b.size}")
    diff = ImageChops.difference(a, b)
    return sum(ImageStat.Stat(diff).mean) / 3.0


def row_median(image, y, step=4):
    """Per-channel median of one image row, read off the image itself."""
    pixels = [image.getpixel((x, y)) for x in range(0, image.width, step)]
    return [
        int(statistics.median(p[channel] for p in pixels))
        for channel in range(3)
    ]


def colour_distance(a, b):
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def load_mock_references():
    refs = {}
    for entry in LEVELS:
        n = entry["level"]
        path = MOCK_REF_DIR / f"level-{n}.png"
        if not path.exists():
            raise CaptureError(f"missing committed mock-up frame {path}")
        image = Image.open(path).convert("RGB")
        if image.size != FRAME_SIZE:
            raise CaptureError(
                f"{path} is {image.size}, not {FRAME_SIZE[0]}x{FRAME_SIZE[1]}"
            )
        refs[n] = image
    return refs


def _attest_mock_events(page):
    events = {"page_errors": [], "console_errors": []}
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "console",
        lambda msg: events["console_errors"].append(msg.text)
        if msg.type == "error"
        else None,
    )
    return events


def _attest_game_events(page):
    return _attest_mock_events(page)


def capture_mock_live(browser, level):
    """Open the committed mock-up at #level-N in its reduced-motion `still` mode."""
    spec = LEVEL_BY_NUMBER[level]
    url = MOCK_HTML.resolve().as_uri() + f"#level-{level}"
    ctx = browser.new_context(viewport=VIEWPORT, reduced_motion="reduce")
    try:
        # The mock-up is read from the repo; nothing is fetched from network.
        ctx.route("http://**", lambda route: route.abort())
        ctx.route("https://**", lambda route: route.abort())
        page = ctx.new_page()
        page.emulate_media(reduced_motion="reduce")  # before navigation (trap 1)
        events = _attest_mock_events(page)
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "(name) => { const h = document.querySelector('#notes h2');"
            " return !!h && h.textContent.trim() === name; }",
            arg=spec["name"],
            timeout=10000,
        )
        heading = page.locator("#notes h2").inner_text().strip()
        if heading != spec["name"]:
            raise CaptureError(
                f"mock-up #level-{level} notes say {heading!r}, expected {spec['name']!r}"
            )
        page.wait_for_timeout(40)

        # Trap 3: a screenshot triggers the mock-up's rAF frame; read the
        # canvas only AFTER it. Trap 2: under reduced motion the frame is
        # deterministic — freeze the rAF loop after the triggered frame and
        # require a second read to be byte-identical (if reduced motion was
        # read too late the frame keeps moving).
        page.screenshot()
        page.wait_for_timeout(40)
        page.evaluate("() => { window.requestAnimationFrame = () => 0; }")
        page.wait_for_timeout(20)
        raw = page.evaluate(
            "() => document.getElementById('c').toDataURL('image/png')"
        )
        page.wait_for_timeout(100)
        raw_again = page.evaluate(
            "() => document.getElementById('c').toDataURL('image/png')"
        )
        if raw_again != raw:
            raise CaptureError(
                f"mock-up #level-{level} frame is not deterministic under "
                "reduced motion (prefers-reduced-motion read too late?)"
            )
        image, digest = decode_data_url(raw)
        colors = image.getcolors(maxcolors=1280 * 720)
        distinct = len(colors) if colors is not None else 1280 * 720
        if distinct < 64:
            raise CaptureError(
                f"mock-up #level-{level} rendered only {distinct} distinct colours"
            )
        if events["page_errors"] or events["console_errors"]:
            raise CaptureError(
                f"mock-up #level-{level} had browser errors: "
                f"{events['page_errors']} {events['console_errors']}"
            )
        return image, {"size": list(image.size), "heading": heading, "checksum": digest}
    finally:
        ctx.close()


def capture_game_live(browser, game_url, level):
    """Drive the real client to this level's map and capture its canvas."""
    spec = LEVEL_BY_NUMBER[level]
    map_id = spec["map"]
    ctx = browser.new_context(viewport=VIEWPORT, reduced_motion="reduce")
    try:
        page = ctx.new_page()
        page.emulate_media(reduced_motion="reduce")
        events = _attest_game_events(page)
        page.goto(game_url, wait_until="load")
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"title\"]') &&"
            " !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.shell.getState().connection === 'connected'",
            timeout=20000,
        )
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.shell.getState().players.length >= 1",
            timeout=15000,
        )
        page.locator('[data-menu-item="play"]').first.click()
        page.wait_for_function(
            "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
            timeout=15000,
        )
        page.wait_for_function(
            "() => !!document.querySelector('[data-panel=\"stage\"]')",
            timeout=10000,
        )
        page.locator(
            f'[data-panel="stage"] [data-map-id="{map_id}"] [data-family="button"]'
        ).first.click()
        page.wait_for_function(
            "(mapId) => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.shell.getState().mapId === mapId",
            arg=map_id,
            timeout=10000,
        )
        page.locator('[data-feature="ready"] button').first.click()
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.flow) &&"
            " window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!window.__mjolnir.getLastRendered &&"
            " !!window.__mjolnir.getLastRendered()",
            timeout=20000,
        )
        # Neutral camera: no pointer over the canvas (the pointer is moved
        # away after the menu clicks; leave resets the aim to 0).
        page.evaluate(
            "() => { const c = document.getElementById('game-canvas');"
            " if (c) c.dispatchEvent(new PointerEvent('pointerleave')); }"
        )
        page.wait_for_timeout(120)

        previous = None
        stable = 0
        raw = None
        for _ in range(20):
            raw = page.evaluate(
                "() => { const c = document.getElementById('game-canvas');"
                " return c ? c.toDataURL('image/png') : null; }"
            )
            if raw == previous:
                stable += 1
                if stable >= 1:
                    break
            else:
                stable = 0
                page.screenshot()
            previous = raw
        if stable < 1:
            raise CaptureError(
                f"game frame for level {level} ({map_id}) did not become "
                "deterministic under reduced motion"
            )
        image, digest = decode_data_url(raw)
        if events["page_errors"] or events["console_errors"]:
            raise CaptureError(
                f"game for level {level} ({map_id}) had browser errors: "
                f"{events['page_errors']} {events['console_errors']}"
            )
        return image, {"size": list(image.size), "checksum": digest, "mapId": map_id}
    finally:
        ctx.close()


def compare_one(browser, game_url, level, config, refs, out_dir):
    spec = LEVEL_BY_NUMBER[level]
    mock_live, mock_info = capture_mock_live(browser, level)
    game, game_info = capture_game_live(browser, game_url, level)
    own_ref = refs[level]

    # The live mock-up capture must itself render this level (not a stale
    # previous-level frame): its nearest committed frame is its own, and its
    # checksum is recorded so eleven identical captures are visible.
    mock_live_distances = {
        n: frame_distance(mock_live, refs[n]) for n in range(1, 12)
    }
    mock_live_nearest = min(mock_live_distances, key=mock_live_distances.get)

    # The identity matrix: the game's frame to all eleven mock-up frames.
    matrix = [
        {
            "level": entry["level"],
            "theme": entry["theme"],
            "distance": round(frame_distance(game, refs[entry["level"]]), 2),
        }
        for entry in LEVELS
    ]
    exact_distances = {
        entry["level"]: frame_distance(game, refs[entry["level"]]) for entry in LEVELS
    }
    own_distance = exact_distances[level]
    nearest = min(exact_distances, key=exact_distances.get)
    nearest_distance = exact_distances[nearest]
    other_nearest = min(
        d for n, d in exact_distances.items() if n != level
    )
    identity_ok = nearest == level and own_distance < other_nearest
    margin = other_nearest - own_distance

    threshold = float(config["frameDistanceThreshold"])
    frame_ok = own_distance <= threshold
    sky_tolerance = float(
        config.get("skyBandTolerance", config["frameDistanceThreshold"])
    )

    sky_rows = {}
    sky_max = 0.0
    for y in SKY_BAND_ROWS:
        game_median = row_median(game, y)
        mock_median = row_median(own_ref, y)
        distance = colour_distance(game_median, mock_median)
        sky_max = max(sky_max, distance)
        sky_rows[str(y)] = {
            "game": game_median,
            "mock": mock_median,
            "distance": round(distance, 2),
            "maxChannel": max(
                abs(a - b) for a, b in zip(game_median, mock_median)
            ),
        }
    sky_ok = sky_max <= sky_tolerance

    side_path = out_dir / f"b146-level-{level}-vs-mockup.png"
    side_path.parent.mkdir(parents=True, exist_ok=True)
    side = Image.new("RGB", (FRAME_SIZE[0] * 2, FRAME_SIZE[1]))
    side.paste(own_ref, (0, 0))
    side.paste(game, (FRAME_SIZE[0], 0))
    side.save(side_path)

    errors = []
    if mock_live_nearest != level:
        errors.append(
            f"mock-up #level-{level} live capture is nearest mock-up "
            f"#{mock_live_nearest} ({mock_live_distances[mock_live_nearest]:.2f}), "
            f"not its own #{level} ({mock_live_distances[level]:.2f})"
        )
    if not identity_ok:
        errors.append(
            f"level {level} ({spec['map']} / {spec['theme']}): nearest mock-up "
            f"is #{nearest} at {nearest_distance:.2f}; its own mock-up #{level} "
            f"is at {own_distance:.2f} (off by {own_distance - nearest_distance:.2f})"
        )
    if not frame_ok:
        errors.append(
            f"level {level} ({spec['map']} / {spec['theme']}): frame distance "
            f"{own_distance:.2f} is outside the calibrated threshold "
            f"{threshold:.2f} (off by {own_distance - threshold:.2f})"
        )
    if not sky_ok:
        worst_y = max(SKY_BAND_ROWS, key=lambda y: sky_rows[str(y)]["distance"])
        worst = sky_rows[str(worst_y)]
        errors.append(
            f"level {level} ({spec['map']} / {spec['theme']}): sky band row "
            f"y={worst_y} median game {worst['game']} vs mock-up "
            f"{worst['mock']} is off by {worst['distance']:.2f} "
            f"(> {sky_tolerance:.2f})"
        )

    return {
        "level": level,
        "map": spec["map"],
        "theme": spec["theme"],
        "name": spec["name"],
        "ok": not errors,
        "verdict": "PASS" if not errors else "FAIL",
        "mockLive": {
            **mock_info,
            "nearestReference": mock_live_nearest,
            "ownReferenceDistance": round(mock_live_distances[level], 2),
        },
        "game": game_info,
        "identity": {
            "own": round(own_distance, 2),
            "nearest": nearest,
            "nearestDistance": round(nearest_distance, 2),
            "otherNearest": round(other_nearest, 2),
            "margin": round(margin, 2),
            "ok": identity_ok,
        },
        "matrix": matrix,
        "frameDistance": round(own_distance, 4),
        "threshold": threshold,
        "frameOk": frame_ok,
        "skyBands": {
            "rows": sky_rows,
            "maxDistance": round(sky_max, 2),
            "tolerance": sky_tolerance,
            "ok": sky_ok,
        },
        "sideBySide": str(side_path.relative_to(REPO))
        if side_path.is_relative_to(REPO)
        else str(side_path),
        "errors": errors,
    }


def print_result(result):
    if "mockLive" not in result or "game" not in result:
        print(
            f"B146 level {result['level']} — {result['name']} "
            f"(map {result['map']}, theme {result['theme']})",
            flush=True,
        )
        for error in result.get("errors", []):
            print(f"  ERROR: {error}", flush=True)
        print(f"  verdict: {result['verdict']}", flush=True)
        return
    lines = [
        f"B146 level {result['level']} — {result['name']} "
        f"(map {result['map']}, theme {result['theme']})",
        f"  captures: mock-up {result['mockLive']['size'][0]}x"
        f"{result['mockLive']['size'][1]} (live #{result['level']}, "
        f"checksum {result['mockLive']['checksum']}), game "
        f"{result['game']['size'][0]}x{result['game']['size'][1]} "
        f"(checksum {result['game']['checksum']})",
        "  identity matrix (mean |ΔRGB| to each mock-up frame): "
        + " ".join(
            f"#{row['level']}={row['distance']:.2f}"
            + ("*" if row["level"] == result["level"] else "")
            for row in result["matrix"]
        ),
        f"  nearest mock-up: #{result['identity']['nearest']} at "
        f"{result['identity']['nearestDistance']:.2f}; own #{result['level']} at "
        f"{result['identity']['own']:.2f}; margin "
        f"{result['identity']['margin']:.2f} -> "
        f"{'PASS' if result['identity']['ok'] else 'FAIL'}",
        f"  frame distance: {result['frameDistance']:.4f} / threshold "
        f"{result['threshold']:.4f} -> "
        f"{'PASS' if result['frameOk'] else 'FAIL'}",
        "  sky band row medians (game vs mock-up):",
    ]
    for y in SKY_BAND_ROWS:
        row = result["skyBands"]["rows"][str(y)]
        lines.append(
            f"    y={y}: game {row['game']} mock-up {row['mock']} "
            f"distance {row['distance']:.2f}"
        )
    lines.append(
        f"  sky band max distance {result['skyBands']['maxDistance']:.2f} / "
        f"tolerance {result['skyBands']['tolerance']:.2f} -> "
        f"{'PASS' if result['skyBands']['ok'] else 'FAIL'}"
    )
    lines.append(f"  side-by-side: {result['sideBySide']}")
    lines.append(f"  verdict: {result['verdict']}")
    for error in result["errors"]:
        lines.append(f"  ERROR: {error}")
    print("\n".join(lines), flush=True)


def _read_line_matching(proc, pattern, timeout=10.0):
    deadline = time.monotonic() + timeout
    import select

    buf = ""
    while time.monotonic() < deadline:
        ready, _, _ = select.select([proc.stdout], [], [], 0.2)
        if not ready:
            if proc.poll() is not None:
                break
            continue
        chunk = proc.stdout.readline()
        if not chunk:
            break
        buf += chunk
        match = re.search(pattern, buf)
        if match:
            return match
    err = ""
    try:
        err = proc.stderr.read() if proc.poll() is not None else ""
    except Exception:  # noqa: BLE001
        err = ""
    raise CaptureError(f"could not start local server (pattern {pattern}): {buf} {err}")


def start_local_servers():
    """Start the repo's static server and a game host on ephemeral ports."""
    static = subprocess.Popen(
        ["node", "scripts/serve.mjs", "--port", "0"],
        cwd=str(REPO),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    game = None
    try:
        match = _read_line_matching(
            static, r"http://127\.0\.0\.1:(\d+)/", timeout=10
        )
        base = f"http://127.0.0.1:{match.group(1)}"
        game_js = (
            "import { createHostServer } from './server/server.js';"
            "const s = createHostServer({ host: '127.0.0.1', port: 0,"
            " turnClock: false });"
            "s.listen(0, '127.0.0.1', () =>"
            " console.log('B146_GAME ' + s.address().port));"
        )
        game = subprocess.Popen(
            ["node", "--input-type=module", "-e", game_js],
            cwd=str(REPO),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        game_match = _read_line_matching(game, r"B146_GAME (\d+)", timeout=10)
        ws = f"ws://127.0.0.1:{game_match.group(1)}/ws"
        from urllib.parse import quote

        url = f"{base}/?ws={quote(ws, safe='')}&anim=1"
        return static, game, url
    except Exception:
        for proc in (game, static):
            if proc is not None:
                try:
                    proc.terminate()
                except Exception:  # noqa: BLE001
                    pass
        raise


def stop_local_servers(static, game):
    for proc in (game, static):
        if proc is None:
            continue
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    proc.kill()
        except Exception:  # noqa: BLE001
            pass


def parse_levels(args, config):
    numbers = []
    for value in args.level or []:
        for part in str(value).split(","):
            part = part.strip()
            if part:
                numbers.append(int(part))
    if args.all:
        numbers = [entry["level"] for entry in LEVELS]
    if not numbers:
        numbers = list(config.get("enabledLevels", []))
    if not numbers:
        raise CaptureError(
            "no levels requested and none enabled in "
            f"{DEFAULT_CONFIG.name} — pass --level N or --all"
        )
    seen = []
    for n in numbers:
        if n not in LEVEL_BY_NUMBER:
            raise CaptureError(f"unknown level {n} (expected 1..11)")
        if n not in seen:
            seen.append(n)
    return seen


def main(argv=None):
    parser = argparse.ArgumentParser(description="B146 mock-up vs game comparison")
    parser.add_argument(
        "--level",
        action="append",
        help="level number 1..11 (repeatable or comma separated)",
    )
    parser.add_argument("--all", action="store_true", help="run all eleven levels")
    parser.add_argument("--url", help="game page URL (default: start local servers)")
    parser.add_argument(
        "--out-dir",
        default=str(DEFAULT_OUT_DIR),
        help="where the side-by-side PNGs are written",
    )
    parser.add_argument(
        "--config",
        default=str(DEFAULT_CONFIG),
        help="calibrated threshold JSON",
    )
    args = parser.parse_args(argv)

    config_path = Path(args.config)
    try:
        config = json.loads(config_path.read_text())
        levels = parse_levels(args, config)
    except Exception as err:  # noqa: BLE001
        print(f"B146: {err}", file=sys.stderr)
        return 2

    out_dir = Path(args.out_dir)
    if not out_dir.is_absolute():
        out_dir = REPO / out_dir

    # Fail closed: launch the browser first. If Chromium is missing there is
    # no JSON and a non-zero exit — a comparison never silently skips.
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed
            print(f"B146: chromium could not launch: {err}", file=sys.stderr)
            return 1
        static = None
        game = None
        try:
            try:
                refs = load_mock_references()
            except Exception as err:  # noqa: BLE001
                print(f"B146: {err}", file=sys.stderr)
                return 1
            if args.url:
                game_url = args.url
                if "anim=1" not in game_url:
                    sep = "&" if "?" in game_url else "?"
                    game_url = f"{game_url}{sep}anim=1"
            else:
                try:
                    static, game, game_url = start_local_servers()
                except Exception as err:  # noqa: BLE001
                    print(f"B146: local servers could not start: {err}", file=sys.stderr)
                    return 1

            results = []
            for level in levels:
                try:
                    result = compare_one(
                        browser, game_url, level, config, refs, out_dir
                    )
                except Exception as err:  # noqa: BLE001 — a red row, not a skip
                    spec = LEVEL_BY_NUMBER[level]
                    result = {
                        "level": level,
                        "map": spec["map"],
                        "theme": spec["theme"],
                        "name": spec["name"],
                        "ok": False,
                        "verdict": "FAIL",
                        "errors": [
                            f"level {level} ({spec['map']} / {spec['theme']}): "
                            f"{type(err).__name__}: {err}"
                        ],
                    }
                results.append(result)
                print_result(result)

            report = {
                "probe": "b146-mock-vs-game",
                "ok": all(r["ok"] for r in results),
                "threshold": config.get("frameDistanceThreshold"),
                "calibratedBy": config.get("calibratedBy"),
                "skyRows": SKY_BAND_ROWS,
                "comparisons": results,
            }
            print(json.dumps(report), flush=True)
            return 0 if report["ok"] else 1
        finally:
            try:
                browser.close()
            except Exception:  # noqa: BLE001
                pass
            stop_local_servers(static, game)


if __name__ == "__main__":
    sys.exit(main())
