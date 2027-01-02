// tests/b78-bar-watch.test.mjs — B78: the definition of done is the playtest.
//
// The bar watcher (ops/watchdog/mjolnir-bar-watch.sh, deployed to
// ~/.hermes/scripts/ by scripts/sync-watchdog.sh) fires ONE notification on
// the transition from "not met" to "met". These tests drive the real script
// against a self-contained fixture git repo, fixture reports and take-down
// server, and assert every acceptance criterion:
//   1  zero VIOLATION cells in the simulation conformance matrix;
//   2  zero FALSE propositions in the browser playtest matrix;
//   3  every gameplay verb measured true end to end;
//   4  the notification carries the deployed SHA + URL, and the drift
//      alarm's own check (scripts/health-check.sh) proves the host serves
//      that build — a stale host cannot trigger it;
//   5  delivered exactly once on the transition, and again after a re-meet;
//   6  the notification says plainly what was played and by what;
//   7  refuses when reports are missing, stale or not regenerated against
//      the deployed sha;
//   8  the gate (shell parse / drift) covers the canonical script.
//
// The fixture host is IN-PROCESS (same as B48), so the watcher is spawned
// asynchronously: spawnSync would block the event loop and health-check.sh
// could not reach the fixture.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const BAR_WATCH = join(REPO, "ops", "watchdog", "mjolnir-bar-watch.sh");
const SCORE_DONE = join(REPO, "ops", "watchdog", "scorecard-done.sh");
const HEALTH_SRC = join(REPO, "scripts", "health-check.sh");

const BEADS = [
  "b68-the-battlefield-is-a-level",
  "b69-the-battlefield-is-drawn-not-a-slab",
  "b70-the-turn-window-expires-and-the-turn-passes",
  "b71-you-can-move",
  "b72-the-weather-happens",
  "b73-the-room-lets-you-pick-a-team",
  "b74-the-player-list-is-the-originals-list",
  "b75-a-shot-that-leaves-the-map-carves-no-crater",
  "b76-the-battle-hud-has-no-empties-and-no-doubled-labels",
  "b77-the-aim-control-is-playable",
  "b78-the-definition-of-done-is-the-playtest",
  "b79-firing-charges-the-shooters-delay",
  "b80-the-shot-type-buttons-do-nothing",
  "b81-the-roster-shows-the-table-hp-not-the-real-hp",
  "b82-the-turn-timer-never-counts-down",
  "b83-the-damage-formula-is-not-the-specs",
  "b84-falling-into-a-crater-does-not-kill",
  "b85-the-super-shot-has-no-lock",
  "b86-the-stage-hazards-are-in-the-table-and-not-in-the-game",
  "b87-the-spawn-slot-tables-y-is-stale",
  "b88-the-mobiles-are-unreadable",
  "b89-the-16-character-designs-land-1to1",
  "b90-the-six-level-themes-paint-the-scene",
  "b91-the-shot-is-the-servers-a-path-to-play-from-the-right-place",
  "b92-every-mobile-fires-its-own-animated-projectile",
  "b93-the-playtest-matrix-covers-the-rosters-projectiles",
  "b94-the-game-is-a-full-screen",
  "b95-the-gradient-colours-transition-in-a-loop",
  "b96-the-character-select-tints-the-background",
  "b97-the-keyboard-plays-the-game",
  "b98-the-legs-wheels-treads-and-barrel-are-drawn-in-the-mobiles-own-colours",
  "b99-the-mobiles-feet-land-on-the-surface",
  "b100-the-gravity-90-count-the-spec-says-two-the-table-says-three",
  "b101-the-shot-leaves-the-way-the-barrel-points",
  "b102-the-ground-tilts-the-shot",
  "b103-the-mobile-tilts-with-the-ground",
  "b104-the-scenes-baked-layers-and-their-depth",
  "b118-the-sunset-dock-scene",
  "b119-the-moonlit-jungle-scene",
  "b120-the-glacier-scene",
  "b121-the-lava-cavern-scene",
  "b122-the-toxic-swamp-scene",
  "b123-the-neon-dusk-scene",
  "b124-the-warden",
  "b112-the-wardens-rules",
  "b113-the-matrices-carry-the-new-design",
  "b114-the-bar-notification-names-what-to-look-at",
  "b115-the-power-charges-while-you-hold",
  "b116-the-in-match-keys-are-the-originals",
  "b117-the-shooting-mode-is-a-setting-you-change-mid-battle",
  "b125-the-playtest-harness-measures-the-game-not-its-assumptions",
  "b126-the-battle-huds-controls-do-not-print-on-top-of-the-turn-timer",
  "b127-the-bars-currency-rule-tolerates-the-bead-bookkeeping",
  "b129-the-client-knows-which-player-it-is",
  "b130-the-in-game-menu-covers-the-game-screen",
  "b131-the-in-game-screen-fills-the-window",
  "b132-the-mobile-animates-while-it-moves",
  "b133-the-angle-readout-is-coloured-by-the-optimal-band",
  "b134-the-character-select-tint-is-the-mobiles-own-accent",
  "b135-the-levels-carry-the-mocks-animation-particles-and-lighting",
  "b136-the-in-game-ui-reads-as-icons",
  "b137-a-real-two-browser-match-proves-the-whole-flow",
  "b138-the-matrices-carry-a-row-for-each-new-bar",
  "b139-the-camera-pans-with-the-mouse",
  "b167-the-levels-are-the-mock-ups-own-code",
];

const ALL_VERBS = {
  aim: true,
  power: true,
  fire: true,
  S1: true,
  S2: true,
  SS: true,
  movement: true,
  "item use": true,
  "turn timeout passes on its own": true,
  "team choice": true,
  weather: true,
};

function git(dir, ...args) {
  return execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Write the two report pairs; options let a test break one claim. */
function writeReports(dir, {
  sha,
  violations = 0,
  falsePropositions = 0,
  verbs = ALL_VERBS,
  mdViolationRow = false,
  mdFalseRow = false,
  mdSummaryViolation = null,
  mdSummaryFalse = null,
  engine = "chromium",
  cells = 100,
  propositions = 1,
  dropDesignRow = null,
  dropConfTerms = [],
} = {}) {
  const cellsPass = cells - violations;
  const confJson = {
    sha,
    cells,
    pass: cellsPass,
    violations,
    notEstablished: 0,
    violationRows: violations > 0 ? ["spec.md §10 row 3"] : [],
  };
  const shownViolation = mdSummaryViolation === null ? violations : mdSummaryViolation;
  const confRows = [
    "| cell | spec row | expected | observed | verdict |",
    "| --- | --- | --- | --- | --- |",
    "| example cell | spec.md §1 row 1 | yes | yes | PASS |",
  ];
  if (mdViolationRow) {
    confRows.push("| a violating cell | spec.md §10 row 3 | 25 | 120 | VIOLATION |");
  }
  // B114: the reports carry the new-design and shooting-control rows.
  confRows.push(
    "| the drawn mobile carries the same ground tilt (ground slope) the shot uses | spec.md §5 row 13 | worldTilt | PASS |",
    "| the Warden fires only on an in-map hit | spec.md §8.5 row 1 | fires | PASS |",
    "| the shooting modes are Slice, Sniper and Dragshot | spec.md §4.1 row 2 | Slice, Sniper, Dragshot | PASS |",
    "| the in-match keys are Space, arrows, F1–F6 and Esc | spec.md §4.1 row 8 | fire=Space, angleUp=ArrowUp, moveLeft=ArrowLeft, item1=F1, item6=F6, pause=Escape | PASS |",
  );
  // B138: the interface families (band colour, tint, frame geometry).
  confRows.push(
    "| ## Interface — the angle readout's band colour (B133) | spec.md §12.1 row 1 | accent.heal / accent.danger | PASS |",
    "| Sweep S1 angle readout colour follows the band | spec.md §12.1 row 1 | accent.heal, accent.danger | PASS |",
    "| ## Interface — the character-select tint (B134) | spec.md §12.1 row 3 | accent at strength 0.75 | PASS |",
    "| Sweep tints the character select with its own accent | spec.md §12.1 row 3 | 0.75 | PASS |",
    "| ## Interface — the battle frame's geometry (B131) | spec.md §12.1 row 6 | contain fit | PASS |",
    "| 1280x720 canvas backing store follows the frame at dpr 1 | spec.md §12.1 row 7 | backing store follows the frame | PASS |",
  );
  const confMd = [
    "# Mjölnir — the conformance matrix",
    "",
    "## Summary",
    "",
    `- cells: **${cells}**`,
    `- PASS: **${cellsPass}**`,
    `- VIOLATION: **${shownViolation}**`,
    "- NOT ESTABLISHED: **0**",
    "",
    "## Example",
    "",
    ...confRows.filter(
      (line) => !dropConfTerms.some((term) => line.includes(term)),
    ),
    "",
  ].join("\n");

  const pTrue = propositions - falsePropositions;
  const shownFalse = mdSummaryFalse === null ? falsePropositions : mdSummaryFalse;
  const playJson = {
    sha,
    propositions,
    true: pTrue,
    false: falsePropositions,
    notEstablished: 0,
    falsePropositions: falsePropositions > 0 ? ["the game does not play"] : [],
    verbs,
  };
  const playRows = [
    "| # | Proposition | Verdict | Measured evidence |",
    "| --- | --- | --- | --- |",
    `| P01 | the game plays | **${falsePropositions > 0 ? "FALSE" : "TRUE"}** | measured in a real browser |`,
  ];
  const designRows = [
    "| P33 | a mobile on a slope is drawn tilted and its shot leaves at the tilted world angle | **TRUE** | drawn worldTilt and the tilted worldAngle |",
    "| P34 | the Warden is in the battle: a hit fires the beam, the beam digs a hole and lands on the shooter's own team | **TRUE** | warden beam, hole and own-team hit |",
    "| P35 | the Sunset dock scene is on the canvas with its own live layers | **TRUE** | sunset-dock |",
    "| P36 | the Moonlit jungle scene is on the canvas with its own live layers | **TRUE** | moonlit-jungle |",
    "| P37 | the Glacier scene is on the canvas with its own live layers | **TRUE** | glacier |",
    "| P38 | the Lava cavern scene is on the canvas with its own live layers | **TRUE** | lava-cavern |",
    "| P39 | the Toxic swamp scene is on the canvas with its own live layers | **TRUE** | toxic-swamp |",
    "| P40 | the Neon dusk scene is on the canvas with its own live layers | **TRUE** | neon-dusk |",
    "| P41 | the power charges while the shot key is held and the release fires at the power the bar showed | **TRUE** | charge and release |",
    "| P42 | a charge held for a known length reaches a known power | **TRUE** | known power |",
    "| P43 | Slice charges while the shot key is held and fires on the release | **TRUE** | Slice |",
    "| P44 | Sniper centres on the grey slider mark and still charges | **TRUE** | Sniper |",
    "| P45 | Dragshot follows the drag and fires on the release | **TRUE** | Dragshot |",
    "| P46 | a real two-browser match plays the whole flow: two clients in one room, each drives its own mobile, both players aim and fire a charged shot, a turn times out on its own, an item is used, the weather and moon panel are read, and the match reaches a result | **TRUE** | two-browser match whole flow |",
    "| P47 | the mobile's walk animation runs while it moves: the rendered leg, tread and wheel pixels differ between two moments while it is in motion and are identical once it has stopped | **TRUE** | walk leg tread wheel identical |",
    "| P48 | the in-game pause and settings menus cover the game screen: opaque over the battle, every HUD element hidden, and the settings panels sit inside the menu without overlap | **TRUE** | pause settings opaque HUD overlap |",
    "| P49 | the in-game screen fills the window at 1024×768, 1280×720, 1440×900, 1550×1150 and 1920×1080: the battle fills the viewport, the HUD frame scales with every outer panel inside, no HUD text overlaps, and the canvas backing store follows the frame | **TRUE** | fills the window 1024×768 1920×1080 HUD frame canvas backing store |",
    "| P50 | the angle readout is coloured by the true-angle band: accent.heal inside the band, accent.danger outside it, legible in both states | **TRUE** | angle readout accent.heal accent.danger legible |",
    "| P51 | the character-select background is tinted with the picked mobile's own accent: all 16 distinct at strength 0.75, re-tinting when the pick changes, and a rendered backdrop pixel carries the accent hue | **TRUE** | character-select accent 16 distinct rendered backdrop pixel |",
    "| P52 | the six level scenes' parallax / animated backgrounds move: the rendered background pixels and the live layers differ between two moments in every scene | **TRUE** | six level scenes parallax backgrounds move pixels |",
    "| P53 | the six level scenes' particles and lighting are the mockup's: the particles move between two moments, the backlight haze carries the theme's sun with the mockup's falloff, the ground rim is the theme's shadow at 2 px / 0.4, and Reduce motion freezes them | **TRUE** | six level scenes particles lighting mockup Reduce motion |",
    "| P54 | the in-game HUD controls are drawn icons with accessible names and tooltips, the printed key-hint block is gone, and the power gauge carries the design's cut-paper shadow, named motion and own-range scale marks | **TRUE** | icons accessible names key-hint power gauge scale marks |",
    "| P55 | each client knows which player it is: the server-assigned id from the join state, the roster's visible you tag, and off-turn controls inert while the active client's controls are live | **TRUE** | join state you tag off-turn inert |",
  ].filter((row) => !dropDesignRow || !row.includes(`| ${dropDesignRow} |`));
  playRows.push(...designRows);
  if (mdFalseRow) {
    playRows.push("| P02 | a second claim | **FALSE** | measured false in a real browser |");
  }
  const playMd = [
    "# The playtest matrix",
    "",
    `- Commit: \`${sha}\``,
    `- Browser: ${engine} (headless, 1280x720)`,
    `- Propositions: ${propositions}`,
    `- TRUE: ${pTrue} | FALSE: ${shownFalse} | NOT ESTABLISHED: 0`,
    "",
    "## The matrix",
    "",
    ...playRows,
    "",
  ].join("\n");

  writeFileSync(join(dir, "docs", "playtest", "conformance.json"), JSON.stringify(confJson, null, 2) + "\n");
  writeFileSync(join(dir, "docs", "playtest", "conformance-matrix.md"), confMd);
  writeFileSync(join(dir, "docs", "playtest", "playtest.json"), JSON.stringify(playJson, null, 2) + "\n");
  writeFileSync(join(dir, "docs", "playtest", "playtest-matrix.md"), playMd);
}

function makeFixture(reportOptions = {}, extraBeads = []) {
  const dir = mkdtempSync(join(tmpdir(), "b78-bar-"));
  const appHome = join(dir, "app");
  const state = join(dir, "state");
  mkdirSync(join(dir, "scripts"), { recursive: true });
  mkdirSync(join(dir, "docs", "playtest"), { recursive: true });
  mkdirSync(join(dir, "queue", "scorecards"), { recursive: true });
  mkdirSync(join(appHome, "current"), { recursive: true });

  copyFileSync(HEALTH_SRC, join(dir, "scripts", "health-check.sh"));
  chmodSync(join(dir, "scripts", "health-check.sh"), 0o755);

  for (const bead of [...BEADS, ...extraBeads]) {
    writeFileSync(
      join(dir, "queue", "scorecards", `${bead}-scorecard.md`),
      `# ${bead} scorecard\nbead: ${bead}\n\n| # | Criterion | Status | Evidence |\n|---|---|---|---|\n| 1 | one | PASS | ok |\n`,
    );
  }
  writeFileSync(join(dir, "client-app.js"), "export const version = 1;\n");

  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "code and closed gameplay scorecards");
  const codeSha = git(dir, "rev-parse", "HEAD");

  // A bare origin so the watcher's `git fetch origin main` is real.
  git(dir, "init", "-q", "--bare", join(dir, "origin.git"));
  git(dir, "remote", "add", "origin", join(dir, "origin.git"));
  git(dir, "push", "-q", "-u", "origin", "main");

  writeReports(dir, { sha: codeSha, ...reportOptions });
  git(dir, "add", "docs/playtest");
  git(dir, "commit", "-q", "-m", "commit the playtest reports");
  git(dir, "push", "-q", "origin", "main");
  const deployed = git(dir, "rev-parse", "HEAD");
  writeFileSync(join(appHome, "current", "BUILD_SHA"), deployed + "\n");

  return { dir, appHome, state, codeSha, deployed, reportOptions };
}

/**
 * Publish a report mutation: the watcher reads the reports from MAIN, so a
 * changed report has to be COMMITTED and PUSHED to be seen at all — exactly
 * like the real reports, which live on main. The deployed build follows the
 * new main head, because the deployed build IS main.
 */
function publishReports(fx, opts) {
  writeReports(fx.dir, opts);
  git(fx.dir, "add", "docs/playtest");
  git(fx.dir, "commit", "-q", "--allow-empty", "-m", "regenerate the playtest reports");
  git(fx.dir, "push", "-q", "origin", "main");
  fx.deployed = git(fx.dir, "rev-parse", "HEAD");
  writeFileSync(join(fx.appHome, "current", "BUILD_SHA"), fx.deployed + "\n");
  return fx.deployed;
}

/** Commit and push the named paths, and make the new main head the deployed build. */
function publishPaths(fx, paths, message) {
  git(fx.dir, "add", ...paths);
  git(fx.dir, "commit", "-q", "--allow-empty", "-m", message);
  git(fx.dir, "push", "-q", "origin", "main");
  fx.deployed = git(fx.dir, "rev-parse", "HEAD");
  writeFileSync(join(fx.appHome, "current", "BUILD_SHA"), fx.deployed + "\n");
  return fx.deployed;
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
}

function close(server) {
  return new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(resolve);
  });
}

function runBar(fx, extraEnv = {}, barScript = BAR_WATCH) {
  return new Promise((resolve, reject) => {
    const child = spawn("bash", [barScript], {
      cwd: REPO,
      env: {
        ...process.env,
        MJOLNIR_REPO: fx.dir,
        MJOLNIR_APP_HOME: fx.appHome,
        MJOLNIR_BAR_STATE: fx.state,
        MJOLNIR_SCORE_DONE: SCORE_DONE,
        MJOLNIR_URL: fx.url,
        ...extraEnv,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill("SIGKILL"); } catch { /* gone */ }
      reject(new Error(`bar-watch timed out\n${stdout}\n${stderr}`));
    }, 20000);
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
      resolve({ status, stdout, stderr });
    });
  });
}

async function withFixture(reportOptions, fn, extraBeads = []) {
  const fx = makeFixture(reportOptions, extraBeads);
  const server = createHostServer();
  await listen(server);
  fx.url = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(fx, server);
  } finally {
    await close(server);
    rmSync(fx.dir, { recursive: true, force: true });
  }
}

function assertSilent(res, why) {
  assert.equal(res.status, 0, `bar-watch must exit 0 when silent (${why}):\n${res.stdout}\n${res.stderr}`);
  assert.equal(res.stdout, "", `bar-watch must print nothing (${why})`);
}

function assertFired(res) {
  assert.equal(res.status, 0, `bar-watch failed:\n${res.stdout}\n${res.stderr}`);
  assert.match(
    res.stdout,
    /Mjölnir plays like the original now/,
    `the bar notification must be printed\n--- stdout ---\n${res.stdout}\n--- stderr ---\n${res.stderr}`,
  );
}

test("B78.1: the bar is met only when the simulation conformance matrix reports zero VIOLATION cells", async () => {
  await withFixture({}, async (fx) => {
    const ok = await runBar(fx);
    assertFired(ok);
  });
  await withFixture({ violations: 1 }, async (fx) => {
    assertSilent(await runBar(fx), "one VIOLATION cell");
  });
  // The matrix itself is the authority: JSON claiming zero while the
  // rendered matrix shows a VIOLATION row must not fire.
  await withFixture({ mdViolationRow: true }, async (fx) => {
    assertSilent(await runBar(fx), "matrix row says VIOLATION");
  });
  await withFixture({ mdSummaryViolation: 1 }, async (fx) => {
    assertSilent(await runBar(fx), "matrix summary says VIOLATION: 1");
  });
});

test("B78.2: the bar is met only when the browser playtest matrix reports zero FALSE propositions", async () => {
  await withFixture({}, async (fx) => {
    assertFired(await runBar(fx));
  });
  await withFixture({ falsePropositions: 1 }, async (fx) => {
    assertSilent(await runBar(fx), "one FALSE proposition");
  });
  await withFixture({ mdFalseRow: true }, async (fx) => {
    assertSilent(await runBar(fx), "matrix row says FALSE");
  });
  await withFixture({ mdSummaryFalse: 1 }, async (fx) => {
    assertSilent(await runBar(fx), "matrix summary says FALSE: 1");
  });
});

test("B78.3: every gameplay verb must be measured true end to end", async () => {
  await withFixture({}, async (fx) => {
    for (const verb of Object.keys(ALL_VERBS)) {
      rmSync(fx.state, { recursive: true, force: true });
      publishReports(fx, { sha: fx.codeSha, verbs: { ...ALL_VERBS, [verb]: false } });
      assertSilent(await runBar(fx), `verb false: ${verb}`);
    }
    rmSync(fx.state, { recursive: true, force: true });
    publishReports(fx, { sha: fx.codeSha, verbs: ALL_VERBS });
    assertFired(await runBar(fx));
  });
});

test("B78.4: notification carries the deployed SHA + URL, proven current by the drift alarm's own check", async () => {
  await withFixture({}, async (fx) => {
    const res = await runBar(fx);
    assertFired(res);
    assert.ok(res.stdout.includes(fx.deployed), "the notification carries the full deployed SHA");
    assert.ok(res.stdout.includes(fx.url), "the notification carries the URL");

    // A stale host (BUILD_SHA != origin/main) must never trigger it.
    writeFileSync(join(fx.appHome, "current", "BUILD_SHA"), fx.codeSha + "\n");
    const stale = await runBar(fx);
    assertSilent(stale, "stale host");
  });

  // The drift alarm's check is actually invoked: when the alarm sees a
  // running build that is NOT the expected SHA (via its own env override),
  // the bar watcher must refuse even though BUILD_SHA == origin/main.
  await withFixture({}, async (fx) => {
    const drifted = await runBar(fx, { MJOLNIR_BUILD_SHA: "b".repeat(40) });
    assertSilent(drifted, "drift alarm mismatch");
  });
});

test("B78.5: the notification is delivered exactly once, on the transition, and again on a re-meet", async () => {
  await withFixture({}, async (fx) => {
    const first = await runBar(fx);
    assertFired(first);
    assert.equal(readFileSync(join(fx.state, "met"), "utf8").trim(), "1");

    const second = await runBar(fx);
    assertSilent(second, "already reported — no tick repeat");

    // Regress the bar (a VIOLATION appears): silent, and the transition resets.
    const confPath = join(fx.dir, "docs", "playtest", "conformance.json");
    const conf = JSON.parse(readFileSync(confPath, "utf8"));
    conf.violations = 1;
    conf.pass = conf.cells - 1;
    writeFileSync(confPath, JSON.stringify(conf, null, 2) + "\n");
    publishPaths(fx, ["docs/playtest/conformance.json"], "a VIOLATION appears in the conformance report");
    const regressed = await runBar(fx);
    assertSilent(regressed, "regressed bar");
    assert.equal(readFileSync(join(fx.state, "met"), "utf8").trim(), "0");

    // Re-meet: news again, exactly once.
    publishReports(fx, { sha: fx.codeSha });
    const reMet = await runBar(fx);
    assertFired(reMet);
    const afterReMeet = await runBar(fx);
    assertSilent(afterReMeet, "already reported the re-meet");
  });
});

test("B78.6: the notification says plainly what was played and by what", async () => {
  await withFixture({}, async (fx) => {
    const res = await runBar(fx);
    assertFired(res);
    const flat = res.stdout.replace(/\s+/g, " ");
    assert.match(flat, /simulation conformance matrix/);
    assert.match(flat, /100 cells, \*\*0 violations\*\*/);
    assert.match(flat, /scripts\/conformance-report\.mjs/);
    assert.match(flat, /browser playtest matrix/);
    assert.match(flat, /1 propositions, \*\*0 false\*\*/);
    assert.match(flat, /headless chromium at 1280x720/);
    assert.match(flat, /tests\/browser\/playtest_matrix\.py/);
    assert.match(flat, /scripts\/health-check\.sh/);
    assert.match(
      flat,
      /aim, power, fire, S1, S2, SS, movement, item use, the turn timeout passing on its own, the team choice and the weather/,
    );
    assert.ok(flat.includes(`**Live:** ${fx.url}/`), "the live URL is stated");
    assert.ok(flat.includes(`\`${fx.deployed}\``), "the deployed sha is stated");
    // B114: the notification names what to look at, and the bead range is derived.
    assert.match(flat, /every gameplay bead is closed \(B68–B139\)/);
    assert.match(flat, /six level scenes\*\* — sunset dock, moonlit jungle, glacier, lava cavern, toxic swamp, neon dusk/);
    assert.match(flat, /ground tilt\*\* — a mobile stands tilted on the slope/);
    assert.match(flat, /Warden\*\* — the satellite is in the battle; a hit fires the beam, the beam digs a hole, and the beam lands on the shooter's own team/);
    assert.match(flat, /shooting controls\*\* — the power charges while the shot key is held and the release fires/);
    assert.match(flat, /Slice \(charge\), Sniper \(centre on the grey slider mark, still charging\) and Dragshot/);
    assert.match(flat, /Space to charge and shoot/);
    assert.match(flat, /F1–F6 use the six items, and Esc opens the option menu/);
    // B138: the notification names the new rows and the interface families.
    assert.match(flat, /\*\*The new interface\*\* — the walk animation \(P47\)/);
    assert.match(flat, /the in-game menu covering the game screen \(P48\)/);
    assert.match(flat, /the in-game screen filling the window \(P49\)/);
    assert.match(flat, /the angle readout coloured by the true-angle band \(P50\)/);
    assert.match(flat, /the character-select tinted by the mobile's own accent \(P51\)/);
    assert.match(flat, /the icon HUD and power gauge \(P54\)/);
    assert.match(flat, /the client that knows which player it is \(P55\)/);
    assert.match(flat, /band-colour, tint and frame-geometry families in the conformance matrix/);
    assert.match(flat, /\*\*The level scenes' motion and light\*\* — the six scenes' parallax \/ animated backgrounds moving \(P52\)/);
    assert.match(flat, /their particles and lighting \(P53\)/);
    assert.match(flat, /\*\*The two-browser match\*\* — two clients in one room play the whole flow with real input to a result \(playtest matrix P46\)/);
  });
});

test("B78.10: the new-bar derivation fails closed when any new playtest row or interface family is missing", async () => {
  await withFixture({}, async (fx) => {
    for (const pid of ["P46", "P47", "P48", "P49", "P50", "P51", "P52", "P53", "P54", "P55"]) {
      rmSync(fx.state, { recursive: true, force: true });
      publishReports(fx, { sha: fx.codeSha, dropDesignRow: pid });
      assertSilent(await runBar(fx), `playtest row ${pid} missing`);
    }
    for (const term of [
      "Interface — the angle readout's band colour (B133)",
      "Interface — the character-select tint (B134)",
      "Interface — the battle frame's geometry (B131)",
    ]) {
      rmSync(fx.state, { recursive: true, force: true });
      publishReports(fx, { sha: fx.codeSha, dropConfTerms: [term] });
      assertSilent(await runBar(fx), `conformance family missing: ${term}`);
    }
    rmSync(fx.state, { recursive: true, force: true });
    publishReports(fx, { sha: fx.codeSha });
    assertFired(await runBar(fx));
  });
});

test("B78.9: the notification's bead range is derived from BEADS, and a report without a design row does not fire", async () => {
  const custom = join(tmpdir(), `bar-custom-${process.pid}.sh`);
  try {
    await withFixture({}, async (fx) => {
      const src = readFileSync(BAR_WATCH, "utf8");
      const modified = src.replace(
        /  b139-the-camera-pans-with-the-mouse\n\)/,
        "  b139-the-camera-pans-with-the-mouse\n  b200-the-added-bead\n)",
      );
      assert.notEqual(modified, src, "the fixture copy adds a bead to BEADS");
      writeFileSync(custom, modified);
      chmodSync(custom, 0o755);
      const res = await runBar(fx, { MJOLNIR_REPO: fx.dir }, custom);
      assertFired(res);
      const flat = res.stdout.replace(/\s+/g, " ");
      assert.match(flat, /every gameplay bead is closed \(B68–B200\)/);
    }, ["b200-the-added-bead"]);
    await withFixture({ dropDesignRow: "P34" }, async (fx) => {
      assertSilent(await runBar(fx), "the playtest report does not carry the Warden row");
    });
  } finally {
    rmSync(custom, { force: true });
  }
});

test("B78.7: refuses when the reports are missing, stale or not regenerated against the deployed sha", async () => {
  // Missing report file.
  await withFixture({}, async (fx) => {
    rmSync(join(fx.dir, "docs", "playtest", "playtest-matrix.md"));
    publishPaths(fx, ["docs/playtest/playtest-matrix.md"], "remove the browser report");
    assertSilent(await runBar(fx), "missing browser report");
  });
  await withFixture({}, async (fx) => {
    rmSync(join(fx.dir, "docs", "playtest", "conformance.json"));
    publishPaths(fx, ["docs/playtest/conformance.json"], "remove the conformance summary");
    assertSilent(await runBar(fx), "missing conformance summary");
  });

  // Stale: the report was computed against an older tree whose code is no
  // longer the deployed tree (a code commit landed afterwards).
  await withFixture({}, async (fx) => {
    writeFileSync(join(fx.dir, "client-app.js"), "export const version = 2;\n");
    git(fx.dir, "add", "client-app.js");
    git(fx.dir, "commit", "-q", "-m", "gameplay code changed after the reports");
    const newMain = git(fx.dir, "rev-parse", "HEAD");
    git(fx.dir, "push", "-q", "origin", "main");
    writeFileSync(join(fx.appHome, "current", "BUILD_SHA"), newMain + "\n");
    assertSilent(await runBar(fx), "reports stale vs deployed code");
  });

  // Not regenerated against the deployed sha: an unknown sha in the report.
  await withFixture({}, async (fx) => {
    publishReports(fx, { sha: "0".repeat(40) });
    assertSilent(await runBar(fx), "report sha is not the deployed sha");
  });

  // Summary disagreement between JSON and matrix.
  await withFixture({}, async (fx) => {
    const playPath = join(fx.dir, "docs", "playtest", "playtest.json");
    const play = JSON.parse(readFileSync(playPath, "utf8"));
    play.propositions = 2;
    play.true = 2;
    writeFileSync(playPath, JSON.stringify(play, null, 2) + "\n");
    publishPaths(fx, ["docs/playtest/playtest.json"], "the JSON and the matrix disagree");
    assertSilent(await runBar(fx), "JSON and matrix disagree");
  });

  // Exact deployed sha in the report (the gate refreshes the sha to HEAD).
  await withFixture({}, async (fx) => {
    publishReports(fx, { sha: fx.deployed });
    assertFired(await runBar(fx));
  });
});

test("B78.8: the canonical bar watcher lives in the repo, parses and is synced by the drift check", () => {
  assert.ok(existsSync(BAR_WATCH), "ops/watchdog/mjolnir-bar-watch.sh is missing");
  assert.ok((readFileSync(BAR_WATCH, "utf8")).length > 500);
  const r = execFileSync("bash", ["-n", BAR_WATCH], { encoding: "utf8" });
  assert.equal(r, "");
  const sync = readFileSync(join(REPO, "scripts", "sync-watchdog.sh"), "utf8");
  assert.match(sync, /for f in "\$SRC"\/\*\.sh/);
});

// The 2027-01-01 miss: the bar was MET for a whole day and the watcher stayed
// silent through every tick, because it read the two playtest reports from
// the WORKING TREE while every other input came from origin/main. The root
// checkout was parked on a two-day-old branch, so the watcher read a report
// measured against an older tree, called it stale, and never fired.
//
// The reports are COMMITTED to main — they are the measurement of the
// deployed build, so main is where they live. Read main's copies.
test("B78.12: the bar reads the reports from MAIN, so a stale checkout cannot silence it", async () => {
  await withFixture({}, async (fx) => {
    // Park the working tree on an OLD state — exactly what the root checkout
    // looked like on 2027-01-01, parked on a two-day-old branch: the report
    // it can see is a STALE one, measured against an older tree.
    const stale = JSON.parse(
      readFileSync(join(fx.dir, "docs", "playtest", "playtest.json"), "utf8"),
    );
    stale.sha = "1".repeat(40);
    writeFileSync(
      join(fx.dir, "docs", "playtest", "playtest.json"),
      JSON.stringify(stale, null, 2) + "\n",
    );
    const onMain = git(fx.dir, "show", "origin/main:docs/playtest/playtest.json");
    assert.ok(onMain.includes(fx.codeSha), "main still carries the current report");
    const res = await runBar(fx);
    assertFired(res);
  });
});

test("B78.13: the bar reads the reports from MAIN even when the working tree has none at all", async () => {
  await withFixture({}, async (fx) => {
    rmSync(join(fx.dir, "docs", "playtest"), { recursive: true, force: true });
    const res = await runBar(fx);
    assertFired(res);
  });
});

// B127: commit something AFTER the reports were measured, then make that the
// deployed build. The report's sha is the commit before the report commit,
// so the diff between them is what report_current() has to judge.
function commitAfterReport(fx, files, message) {
  const paths = [];
  for (const [rel, body] of Object.entries(files)) {
    const p = join(fx.dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
    paths.push(rel);
  }
  // Only the named paths: `git add .` would sweep in the fixture's bare
  // origin.git/ and its app/ tree, which are not part of the repo.
  git(fx.dir, "add", ...paths);
  git(fx.dir, "commit", "-q", "-m", message);
  git(fx.dir, "push", "-q", "origin", "main");
  const deployed = git(fx.dir, "rev-parse", "HEAD");
  writeFileSync(join(fx.appHome, "current", "BUILD_SHA"), deployed + "\n");
  return deployed;
}

test("B127.1: a commit that touches ONLY the bead bookkeeping does not stale the reports - the bar still fires", async () => {
  await withFixture({}, async (fx) => {
    // What closing a bead writes: the merge sha, recorded in its scorecard.
    commitAfterReport(
      fx,
      {
        "queue/scorecards/b127-the-bars-currency-rule-tolerates-the-bead-bookkeeping-scorecard.md":
          "# b127 scorecard\nbead: b127-the-bars-currency-rule-tolerates-the-bead-bookkeeping\n\n| # | Criterion | Status | Evidence |\n|---|---|---|---|\n| 1 | one | PASS | ok |\n\n**Merge sha:** " + "a".repeat(40) + "\n",
        "docs/PLAN.md": "| B127 | the bar's currency rule tolerates the bead bookkeeping | infra | 1 | closed (merged) |\n",
        "progress.txt": "*Appended to by every lane.*\n",
      },
      "docs: record a merge sha in a scorecard",
    );
    const res = await runBar(fx);
    assertFired(res);
  });
});

test("B127.2: a commit that touches the GAME code still stales the reports - the bar stays silent", async () => {
  await withFixture({}, async (fx) => {
    commitAfterReport(fx, { "client/app.js": "export const version = 2;\n" }, "change the game");
    const res = await runBar(fx);
    assertSilent(res);
  });
});
