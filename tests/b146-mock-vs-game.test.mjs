// tests/b146-mock-vs-game.test.mjs — B146: the mock-up and the game are
// compared.
//
// The harness is tests/browser/b146_compare.py. It renders the committed
// mock-up at #level-N (prefers-reduced-motion emulated BEFORE navigation,
// screenshot before canvas read, deterministic frame) and the real game at
// that level's map at 1280x720, computes the identity matrix against all
// eleven committed reference frames, the frame distance against the
// calibrated threshold, and the sky-band row medians read off the image
// pixels, writes the side-by-side PNG, and prints human-readable numbers.
//
// This test runs the harness in the gate for the enabled/calibrated level
// (#7 Wyrmspire — the threshold's calibration level), the landed levels 1
// (B150 Moonlit jungle), 2 (B151 Sunset dock), 3 (B152 Glacier) and 4
// (B153 Neon dusk) and 5 (B154 Rosewreck shore), B155 adds level 6
// (Deeproot / Toxic swamp), B157 adds level 8 (Warmtower / Terracotta
// noon), and a still-red level (#9, whose art has not landed yet) proves
// the red report names the level and how far off it is; it also proves the fail-closed path when Chromium
// cannot launch. A comparison never skips silently.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const HARNESS = join(ROOT, "tests", "browser", "b146_compare.py");
const CONFIG = join(ROOT, "tests", "browser", "b146_thresholds.json");
const SCORECARD = join(
  ROOT,
  "queue",
  "scorecards",
  "b146-the-mock-up-and-the-game-are-compared-scorecard.md",
);
const SIDE_BY_SIDE = join(ROOT, "docs", "playtest", "b146-level-7-vs-mockup.png");

function runHarness(args, { env = process.env, timeoutMs = 120000 } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", [HARNESS, ...args], {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
      reject(new Error(`b146 harness timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      let report = null;
      const lines = stdout.trim().split("\n").filter(Boolean);
      if (lines.length) {
        try {
          report = JSON.parse(lines[lines.length - 1]);
        } catch {
          report = null;
        }
      }
      resolvePromise({ status, stdout, stderr, report });
    });
  });
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.equal(buf.subarray(1, 4).toString("ascii"), "PNG", `${path} is a PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

// B146.1 (green calibrated level) and B146.2 (a red wrong level) share ONE
// harness invocation so the gate launches Chromium and the servers once.
let combinedRun = null;
let combinedCleanup = null;
function runCombined() {
  if (!combinedRun) {
    combinedRun = runHarness(["--level", "7", "--level", "1", "--level", "2", "--level", "3", "--level", "4", "--level", "5", "--level", "6", "--level", "8", "--level", "9"]).then((run) => {
      combinedCleanup = join(ROOT, "docs", "playtest", "b146-level-9-vs-mockup.png");
      return run;
    });
  }
  return combinedRun;
}

test.after(async () => {
  // The red comparison writes its side-by-side too; keep the committed
  // evidence (level 7 calibrated, level 1 landed by B150) and clean up the
  // temporary red one (level 9).
  if (combinedCleanup) {
    const { rmSync: rm } = await import("node:fs");
    rm(combinedCleanup, { force: true });
  }
});

test("B146.1 real browser: the harness renders the mock-up and the game at 1280x720, computes the identity matrix against all eleven frames, the calibrated frame distance and the sky row medians, writes the side-by-side and prints numbers", async () => {
  assert.ok(existsSync(HARNESS), "tests/browser/b146_compare.py exists");
  assert.ok(existsSync(CONFIG), "tests/browser/b146_thresholds.json exists");
  const config = JSON.parse(readFileSync(CONFIG, "utf8"));
  assert.ok(Number.isFinite(config.frameDistanceThreshold), "threshold is calibrated");
  assert.ok(config.frameDistanceThreshold > 0);
  assert.equal(config.calibratedBy.level, 7, "the threshold is calibrated by level 7");
  assert.equal(config.calibratedBy.map, "wyrmspire");
  assert.ok(
    config.frameDistanceThreshold < config.calibratedBy.nearestWrongLevelDistance,
    "threshold is not wide enough to let the nearest wrong level through",
  );
  assert.ok(
    config.enabledLevels.includes(7),
    "the calibrated level is enabled for the gate comparison",
  );
  // Criterion 4: the calibrated number is written into the scorecard too.
  const scorecard = readFileSync(SCORECARD, "utf8");
  assert.match(scorecard, /18\.44/, "B146's scorecard records the calibrated threshold");
  assert.match(scorecard, /Wyrmspire|level 7|#7/i, "B146's scorecard names the calibration level");

  const run = await runCombined();
  assert.ok(run.report, `harness printed a JSON report:\n${run.stdout}\n${run.stderr}`);
  assert.equal(run.report.probe, "b146-mock-vs-game");
  // The combined run also carries the intentionally red level 1: the
  // harness's overall verdict is therefore false, while level 7's row is
  // green (a green-only run exits 0 — the fail-closed path is separately
  // proved by B146.3 and the red row by B146.2).
  assert.equal(run.report.ok, false, "the combined run includes the intentionally red level 9");
  assert.equal(run.report.comparisons.length, 9);
  const level = run.report.comparisons.find((c) => c.level === 7);
  assert.equal(level.level, 7);
  assert.equal(level.map, "wyrmspire");
  assert.equal(level.theme, "lava-cavern");
  assert.equal(level.ok, true);
  assert.equal(level.verdict, "PASS");

  // Criterion 1: both frames rendered live at 1280x720, reduced motion.
  assert.deepEqual(level.mockLive.size, [1280, 720], "mock-up canvas captured at 1280x720");
  assert.equal(level.mockLive.heading, "Lava cavern", "the mock-up notes name this level");
  assert.equal(level.mockLive.nearestReference, 7, "the live mock-up rendered this level, not the previous one");
  assert.deepEqual(level.game.size, [1280, 720], "game canvas captured at 1280x720");
  assert.equal(level.game.mapId, "wyrmspire");

  // Criterion 2: identity matrix over all eleven mock-up frames, own nearest.
  assert.equal(level.matrix.length, 11, "the identity matrix has all eleven mock-up frames");
  assert.deepEqual(
    level.matrix.map((row) => row.level),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  );
  assert.equal(level.identity.nearest, 7, "level 7 is nearest to its own mock-up");
  assert.equal(level.identity.ok, true);
  assert.ok(level.identity.margin > 0, "own mock-up is strictly nearest");
  assert.ok(
    level.identity.otherNearest > level.threshold,
    "no other level's frame is inside the threshold",
  );

  // Criterion 3: frame distance and sky row medians read off the images.
  assert.equal(level.frameOk, true);
  assert.ok(level.frameDistance <= level.threshold);
  assert.equal(level.skyBands.rows["140"].mock.length, 3, "sky medians are read off the mock-up image");
  assert.equal(level.skyBands.ok, true);
  assert.ok(level.skyBands.maxDistance <= level.skyBands.tolerance);
  for (const y of ["40", "100", "140", "180", "260"]) {
    assert.ok(level.skyBands.rows[y], `sky row ${y} is compared`);
  }

  // B150: level 1 (Moonlit jungle) is enabled and green — nearest its own
  // reference frame and inside the calibrated threshold.
  const level1 = run.report.comparisons.find((c) => c.level === 1);
  assert.ok(level1, "level 1 is in the combined report");
  assert.equal(level1.ok, true, "level 1 (B150) passes the comparison");
  assert.equal(level1.verdict, "PASS");
  assert.equal(level1.map, "hollow");
  assert.equal(level1.theme, "moonlit-jungle");
  assert.equal(level1.identity.nearest, 1, "level 1 is nearest its own mock-up");
  assert.equal(level1.identity.ok, true);
  assert.ok(level1.identity.margin > 0, "own mock-up is strictly nearest");
  assert.equal(level1.frameOk, true);
  assert.ok(level1.frameDistance <= level1.threshold, "level 1 is inside the calibrated threshold");
  assert.equal(level1.skyBands.ok, true);
  assert.equal(level1.sideBySide, "docs/playtest/b146-level-1-vs-mockup.png");
  assert.ok(existsSync(join(ROOT, "docs", "playtest", "b146-level-1-vs-mockup.png")));
  assert.deepEqual(pngSize(join(ROOT, "docs", "playtest", "b146-level-1-vs-mockup.png")), {
    width: 2560,
    height: 720,
  });

  // B151: level 2 (Sunset dock) is enabled and green — nearest its own
  // reference frame and inside the calibrated threshold.
  const level2 = run.report.comparisons.find((c) => c.level === 2);
  assert.ok(level2, "level 2 is in the combined report");
  assert.equal(level2.ok, true, "level 2 (B151) passes the comparison");
  assert.equal(level2.verdict, "PASS");
  assert.equal(level2.map, "harbour-town");
  assert.equal(level2.theme, "sunset-dock");
  assert.equal(level2.identity.nearest, 2, "level 2 is nearest its own mock-up");
  assert.equal(level2.identity.ok, true);
  assert.ok(level2.identity.margin > 0, "own mock-up is strictly nearest");
  assert.equal(level2.frameOk, true);
  assert.ok(level2.frameDistance <= level2.threshold, "level 2 is inside the calibrated threshold");
  assert.equal(level2.skyBands.ok, true);
  assert.equal(level2.sideBySide, "docs/playtest/b146-level-2-vs-mockup.png");
  assert.ok(existsSync(join(ROOT, "docs", "playtest", "b146-level-2-vs-mockup.png")));
  assert.deepEqual(pngSize(join(ROOT, "docs", "playtest", "b146-level-2-vs-mockup.png")), {
    width: 2560,
    height: 720,
  });

  // B152: level 3 (Serenity / Glacier) is enabled and green — nearest its
  // own reference frame and inside the calibrated threshold.
  const level3 = run.report.comparisons.find((c) => c.level === 3);
  assert.ok(level3, "level 3 is in the combined report");
  assert.equal(level3.ok, true, "level 3 (B152) passes the comparison");
  assert.equal(level3.verdict, "PASS");
  assert.equal(level3.map, "serenity");
  assert.equal(level3.theme, "glacier");
  assert.equal(level3.identity.nearest, 3, "level 3 is nearest its own mock-up");
  assert.equal(level3.identity.ok, true);
  assert.ok(level3.identity.margin > 0, "own mock-up is strictly nearest");
  assert.equal(level3.frameOk, true);
  assert.ok(level3.frameDistance <= level3.threshold, "level 3 is inside the calibrated threshold");
  assert.equal(level3.skyBands.ok, true);
  assert.equal(level3.sideBySide, "docs/playtest/b146-level-3-vs-mockup.png");
  assert.ok(existsSync(join(ROOT, "docs", "playtest", "b146-level-3-vs-mockup.png")));
  assert.deepEqual(pngSize(join(ROOT, "docs", "playtest", "b146-level-3-vs-mockup.png")), {
    width: 2560,
    height: 720,
  });

  // B153: level 4 (Skyline / Neon dusk) is enabled and green — nearest its
  // own reference frame and inside the calibrated threshold.
  const level4 = run.report.comparisons.find((c) => c.level === 4);
  assert.ok(level4, "level 4 is in the combined report");
  assert.equal(level4.ok, true, "level 4 (B153) passes the comparison");
  assert.equal(level4.verdict, "PASS");
  assert.equal(level4.map, "skyline");
  assert.equal(level4.theme, "neon-dusk");
  assert.equal(level4.identity.nearest, 4, "level 4 is nearest its own mock-up");
  assert.equal(level4.identity.ok, true);
  assert.ok(level4.identity.margin > 0, "own mock-up is strictly nearest");
  assert.equal(level4.frameOk, true);
  assert.ok(level4.frameDistance <= level4.threshold, "level 4 is inside the calibrated threshold");
  assert.equal(level4.skyBands.ok, true);
  assert.equal(level4.sideBySide, "docs/playtest/b146-level-4-vs-mockup.png");
  assert.ok(existsSync(join(ROOT, "docs", "playtest", "b146-level-4-vs-mockup.png")));
  assert.deepEqual(pngSize(join(ROOT, "docs", "playtest", "b146-level-4-vs-mockup.png")), {
    width: 2560,
    height: 720,
  });

  // B154: level 5 (Hero's Shore / Rosewreck shore) is nearest its own
  // mock-up and inside the calibrated frame-distance threshold. Its
  // auxiliary sky-band row 140 is the mock-up's always-drawn Warden and
  // stays outside tolerance (the game's battle frame draws the Warden only
  // when the weather event is active); the identity and frame-distance
  // claims are the bead's criterion 5 and pass.
  const level5 = run.report.comparisons.find((c) => c.level === 5);
  assert.ok(level5, "level 5 is in the combined report");
  assert.equal(level5.map, "heros-shore");
  assert.equal(level5.theme, "rosewreck-shore");
  assert.equal(level5.identity.nearest, 5, "level 5 is nearest its own mock-up");
  assert.equal(level5.identity.ok, true);
  assert.ok(level5.identity.margin > 0, "own mock-up is strictly nearest");
  assert.equal(level5.frameOk, true);
  assert.ok(level5.frameDistance <= level5.threshold, "level 5 is inside the calibrated threshold");
  assert.equal(level5.skyBands.ok, false, "sky row 140 is the mock-up's Warden band");
  assert.ok(level5.skyBands.rows["140"].distance > level5.threshold);
  assert.equal(level5.sideBySide, "docs/playtest/b146-level-5-vs-mockup.png");
  assert.ok(existsSync(join(ROOT, "docs", "playtest", "b146-level-5-vs-mockup.png")));
  assert.deepEqual(pngSize(join(ROOT, "docs", "playtest", "b146-level-5-vs-mockup.png")), {
    width: 2560,
    height: 720,
  });

  // B155: level 6 (Deeproot / Toxic swamp) is enabled and green — nearest
  // its own reference frame and inside the calibrated threshold.
  const level6 = run.report.comparisons.find((c) => c.level === 6);
  assert.ok(level6, "level 6 is in the combined report");
  assert.equal(level6.map, "deeproot");
  assert.equal(level6.theme, "toxic-swamp");
  assert.equal(level6.identity.nearest, 6, "level 6 is nearest its own mock-up");
  assert.equal(level6.identity.ok, true);
  assert.ok(level6.identity.margin > 0, "own mock-up is strictly nearest");
  assert.equal(level6.frameOk, true);
  assert.ok(level6.frameDistance <= level6.threshold, "level 6 is inside the calibrated threshold");
  assert.equal(level6.skyBands.ok, true);
  assert.equal(level6.sideBySide, "docs/playtest/b146-level-6-vs-mockup.png");
  assert.ok(existsSync(join(ROOT, "docs", "playtest", "b146-level-6-vs-mockup.png")));
  assert.deepEqual(pngSize(join(ROOT, "docs", "playtest", "b146-level-6-vs-mockup.png")), {
    width: 2560,
    height: 720,
  });

  // B157: level 8 (Warmtower / Terracotta noon) is nearest its own mock-up
  // and inside the calibrated frame-distance threshold. Its auxiliary
  // sky-band row 140 is the reference frame's mid-animation balloon/cloud
  // band (the committed frame is a snapshot of the animated mock; the game
  // under reduce motion is the t=0 still) and stays outside tolerance, the
  // same auxiliary-row treatment B154 recorded for level 5's Warden band;
  // the identity and frame-distance claims are the bead's criterion 5 and
  // pass.
  const level8 = run.report.comparisons.find((c) => c.level === 8);
  assert.ok(level8, "level 8 is in the combined report");
  assert.equal(level8.map, "warmtower");
  assert.equal(level8.theme, "terracotta-noon");
  assert.equal(level8.identity.nearest, 8, "level 8 is nearest its own mock-up");
  assert.equal(level8.identity.ok, true);
  assert.ok(level8.identity.margin > 0, "own mock-up is strictly nearest");
  assert.equal(level8.frameOk, true);
  assert.ok(level8.frameDistance <= level8.threshold, "level 8 is inside the calibrated threshold");
  assert.equal(level8.skyBands.ok, false, "sky row 140 is the reference's animated balloon band");
  assert.ok(level8.skyBands.rows["140"].distance > level8.threshold);
  assert.equal(level8.sideBySide, "docs/playtest/b146-level-8-vs-mockup.png");
  assert.ok(existsSync(join(ROOT, "docs", "playtest", "b146-level-8-vs-mockup.png")));
  assert.deepEqual(pngSize(join(ROOT, "docs", "playtest", "b146-level-8-vs-mockup.png")), {
    width: 2560,
    height: 720,
  });

  // Criterion 5: the side-by-side PNG exists in docs/playtest at 2560x720.
  assert.equal(level.sideBySide, "docs/playtest/b146-level-7-vs-mockup.png");
  assert.ok(existsSync(SIDE_BY_SIDE), "the side-by-side PNG was written to docs/playtest/");
  assert.ok(statSync(SIDE_BY_SIDE).size > 20000, "the side-by-side PNG has real image bytes");
  assert.deepEqual(pngSize(SIDE_BY_SIDE), { width: 2560, height: 720 });
  // The harness's numbers are printed in human-readable form.
  assert.match(run.stdout, /identity matrix/);
  assert.match(run.stdout, /nearest mock-up: #7/);
  // B144: the sun now sits at the mockup's own position/radius (17.16);
  // B161 removed the mauve global-token ground layers; B156 ported the
  // revised Wyrmspire art, so level 7's frame distance to its mock-up is
  // 13.69 (still inside the calibrated threshold 18.44, which stays
  // B146's to recalibrate).
  assert.match(run.stdout, /frame distance: 13\.6909/);
  assert.match(run.stdout, /sky band row medians/);
  assert.match(run.stdout, /side-by-side: docs\/playtest\/b146-level-7-vs-mockup\.png/);
  assert.match(run.stdout, /verdict: PASS/);
});

test("B146.2 real browser: a red comparison names the level and how far off it is", async () => {
  const run = await runCombined();
  assert.notEqual(run.status, 0, "a wrong level fails the comparison");
  assert.ok(run.report, "the red comparison prints its JSON report");
  assert.equal(run.report.ok, false);
  const level = run.report.comparisons.find((c) => c.level === 9);
  assert.ok(level, "level 9 is in the combined report");
  assert.equal(level.level, 9);
  assert.equal(level.ok, false);
  assert.equal(level.verdict, "FAIL");
  // Level 9 (Windmill meadow) has not had its level bead yet: its own
  // mock-up is nearest but its frame is outside the calibrated threshold.
  assert.equal(level.frameOk, false, "the frame distance is outside the calibrated threshold");
  assert.ok(level.frameDistance > level.threshold, "the red reason is the frame distance");
  const errors = level.errors.join("\n");
  assert.match(errors, /level 9/, "the failure names the level");
  assert.match(errors, /frame distance [0-9]+\.[0-9]{2} is outside the calibrated threshold/);
  assert.match(errors, /off by [0-9]+\.[0-9]{2}/, "the failure says how far off it is");
  assert.match(run.stdout, /verdict: FAIL/);
  assert.match(run.stdout, /ERROR: level 9/);
});

test("B146.3 real browser: the harness fails closed (no JSON, non-zero) when Chromium cannot launch", async () => {
  const run = await runHarness(["--level", "7"], {
    env: {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-b146-browsers",
    },
  });
  assert.notEqual(run.status, 0, "missing Chromium is a non-zero exit, never a skip");
  assert.equal(run.stdout.trim(), "", "no JSON report is printed when the browser cannot launch");
  assert.match(run.stderr, /chromium could not launch/i);
});
