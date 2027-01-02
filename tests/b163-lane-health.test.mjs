// tests/b163-lane-health.test.mjs — B163: is the LOOP moving?
//
// Behavioural proof of ops/watchdog/mjolnir-lane-health.sh. The script is
// the only thing in the repo that looks at all three lanes at once and at
// the loop as a whole; each lane watchdog can only see itself, so a lane
// that rotates its session forever looks perfectly healthy from inside.
//
// Everything here is hermetic: a fixture git repo with its own queue and
// its own PLAN, a fixture lane-state root with synthetic watchdog logs, and
// a fixture health-state root. The real ~/.hermes/state is never touched,
// and the script itself is read from the repo and run as-is.
//
// The cases that matter:
//   - a lane that rotates and never prompts is LIVELOCKED
//   - a lane whose every bead is closed is DONE (success, not a problem)
//   - a lane waiting on a real, in-flight bead is WAITING (also not a problem)
//   - a lane waiting on a bead that has no brief is UNLANDABLE, and a bead
//     that is in the plan but was never filed is reported as such
//   - a lane whose watchdog stopped logging is DEAD
//   - a loop that has closed no bead while a RUNNABLE bead waits is STUCK
//   - the script says it once, not on every tick
//   - the script only OBSERVES: it never writes to a lane's state

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const HEALTH = join(REPO, "ops", "watchdog", "mjolnir-lane-health.sh");

function git(cwd, args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout.trim();
}

function agoStamp(minutes) {
  const r = spawnSync(
    "date",
    ["-d", `${minutes} minutes ago`, "+%Y-%m-%dT%H:%M:%S%z"],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function terminalScorecard(bead, slug) {
  return [
    `# B${bead} scorecard — fixture`,
    "",
    `**Bead:** \`queue/${slug}.md\``,
    `bead: B${bead}`,
    "",
    "| # | Criterion | Status | Evidence |",
    "|---|---|---|---|",
    "| 1 | the fixture criterion is met | PASS | fixture evidence |",
    "",
  ].join("\n");
}

function openScorecard(bead, slug) {
  return [
    `# B${bead} scorecard — fixture`,
    "",
    `**Bead:** \`queue/${slug}.md\``,
    `bead: B${bead}`,
    "",
    "| # | Criterion | Status | Evidence |",
    "|---|---|---|---|",
    "| 1 | the fixture criterion is met |  |  |",
    "",
  ].join("\n");
}

// The fixture queue. Bead ids are synthetic (B9xx) so they can never
// collide with a real bead.
//
//   B900 logic  closed          -> the logic lane is DONE
//   B901 art    open, on B902   -> the art lane is WAITING on real work
//   B902 infra  open, no deps   -> RUNNABLE
//   B903 infra  open, no deps   -> RUNNABLE
//   B904        in the PLAN, but NO BRIEF -> never filed
//   B905        in neither      -> does not exist
function makeFixture({ scorecardsAgoHours = 0 } = {}) {
  const base = mkdtempSync(join(tmpdir(), "b163-health-"));
  const repo = join(base, "repo");
  const laneState = join(base, "lanestate");
  const health = join(base, "health");
  const home = join(base, "home");
  for (const d of [repo, laneState, health, home]) mkdirSync(d, { recursive: true });
  mkdirSync(join(repo, "queue", "scorecards"), { recursive: true });
  mkdirSync(join(repo, "docs"), { recursive: true });
  mkdirSync(join(repo, "ops", "watchdog"), { recursive: true });
  copyFileSync(
    join(REPO, "ops", "watchdog", "scorecard-done.sh"),
    join(repo, "ops", "watchdog", "scorecard-done.sh"),
  );

  const writeBrief = (bead, lane, deps) => {
    const slug = `b${bead}-fixture`;
    const depText = deps.length ? deps.join(", ") : "—";
    writeFileSync(
      join(repo, "queue", `${slug}.md`),
      [
        `# B${bead} — fixture bead`,
        "",
        `**Lane:** ${lane} · **Tier:** 2 · **Depends on:** ${depText}`,
        `**Scorecard:** \`queue/scorecards/${slug}-scorecard.md\``,
        "",
      ].join("\n"),
    );
    return slug;
  };

  const s900 = writeBrief(900, "logic", []);
  const s901 = writeBrief(901, "art", ["B902"]);
  const s902 = writeBrief(902, "infra", []);
  const s903 = writeBrief(903, "infra", []);
  writeFileSync(join(repo, "queue", "scorecards", `${s900}-scorecard.md`), terminalScorecard(900, s900));
  writeFileSync(join(repo, "queue", "scorecards", `${s901}-scorecard.md`), openScorecard(901, s901));
  writeFileSync(join(repo, "queue", "scorecards", `${s902}-scorecard.md`), openScorecard(902, s902));
  writeFileSync(join(repo, "queue", "scorecards", `${s903}-scorecard.md`), openScorecard(903, s903));

  // B904 is in the plan but was never filed. B905 is nowhere at all.
  writeFileSync(
    join(repo, "docs", "PLAN.md"),
    [
      "| Bead | Title | Lane | Tier | Status |",
      "|---|---|---|---|---|",
      "| B900 | fixture bead | logic | 2 | closed |",
      "| B901 | fixture bead | art | 2 | open |",
      "| B902 | fixture bead | infra | 2 | open |",
      "| B903 | fixture bead | infra | 2 | open |",
      "| B904 | never filed | art | 2 | open |",
      "",
    ].join("\n"),
  );

  git(repo, ["init", "-q", "-b", "main"]);
  git(repo, ["config", "user.email", "b163@example.invalid"]);
  git(repo, ["config", "user.name", "B163"]);
  git(repo, ["add", "."]);
  const when = new Date(Date.now() - scorecardsAgoHours * 3600 * 1000)
    .toISOString()
    .replace(/\.\d+Z$/, " +0000");
  const r = spawnSync("git", ["commit", "-q", "-m", "fixture"], {
    cwd: repo,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: when,
      GIT_COMMITTER_DATE: when,
    },
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);

  return { base, repo, laneState, health, home };
}

function writeLog(fx, lane, lines) {
  const dir = join(fx.laneState, `mjolnir-${lane}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "watchdog.log"), `${lines.join("\n")}\n`);
}

function runHealth(fx, extraEnv = {}) {
  const r = spawnSync("bash", [HEALTH], {
    cwd: fx.repo,
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: fx.home,
      MJOLNIR_REPO: fx.repo,
      MJOLNIR_LANE_STATE: fx.laneState,
      MJOLNIR_HEALTH_STATE: fx.health,
      MJOLNIR_BRIEF_REF: "main",
      ...extraEnv,
    },
  });
  return r;
}

// Log line shapes, copied from the real watchdog's output.
// The real watchdog's log shape, prefix and all.
const P = "[mjolnir-watchdog] ";
const decision = (ts, extra = "") =>
  `${ts} ${P}decision: status=idle age=10s busy=0 next=b902-fixture.md pane=wXA:p1${extra}`;
const rotating = (ts, tokens) =>
  `${ts} ${P}decision: the prompt is ${tokens} tokens (ceiling 250000) — rotating harness=pi model=DeepSeek-Flash effort=high route=pool-a\n` +
  `${ts} ${P}action=rotating the lane's session (prompt bloat (${tokens} tokens))`;
const routeRotating = (ts) =>
  `${ts} ${P}action=rotating the lane's session (model route pool-a -> macmini)`;
const prompted = (ts) =>
  `${ts} ${P}action=prompt delivered (session 0 -> 0 bytes, status=working) bead=b902-fixture.md`;
const held = (ts, bead, deps) => `${ts} ${P}held: bead ${bead} is waiting on ${deps}`;
const blocked = (ts) =>
  `${ts} ${P}decision: status=idle age=10s busy=0 action=queue-blocked pane=wXE:p1 blocked=[ B901 ]`;

// The three lanes' healthy baseline: logic is DONE, art is WAITING on a
// real bead, infra is working.
function baselineLogs(fx) {
  writeLog(fx, "logic", [decision(agoStamp(2), " action=queue-empty")]);
  writeLog(fx, "art", [
    held(agoStamp(3), "B901", "B902"),
    blocked(agoStamp(2)),
  ]);
  writeLog(fx, "infra", [prompted(agoStamp(1))]);
}

test("B163.1 a lane that rotates and never prompts is livelocked, while a done lane and a waiting lane are not called problems", () => {
  const fx = makeFixture();
  try {
    writeLog(fx, "logic", [decision(agoStamp(2), " action=queue-empty")]);
    writeLog(fx, "art", [
      held(agoStamp(3), "B901", "B902"),
      blocked(agoStamp(2)),
    ]);
    // The shape of the 2027-01-02 stall: rotation after rotation, no prompt.
    // Two rotation REASONS, to prove they are joined with a comma and
    // ordered, not run together: the live lane rotates for BOTH prompt
    // bloat and a route change.
    writeLog(fx, "infra", [
      rotating(agoStamp(20), 284364),
      rotating(agoStamp(15), 284364),
      rotating(agoStamp(10), 284364),
      routeRotating(agoStamp(7)),
      rotating(agoStamp(5), 284364),
    ]);
    const r = runHealth(fx);
    assert.equal(r.status, 0, r.stderr);
    const out = r.stdout;
    assert.match(out, /livelocked/, "the livelock is named");
    assert.match(out, /rotated its session \d+ times/, "the count is reported");
    assert.match(out, /delivered no prompt at all/, "the absence of prompts is reported");
    assert.match(out, /prompt bloat \(284364 tokens\)/, "the reason is reported");
    assert.match(
      out,
      /for these reasons: prompt bloat \(284364 tokens\), a model route change/,
      "two reasons are joined with a comma, in a fixed order",
    );
    assert.match(out, /the lane is done/, "a lane with every bead closed is DONE");
    assert.match(out, /waiting on another lane/, "a lane waiting on a real bead is WAITING");
    assert.doesNotMatch(out, /never filed/, "a real dependency is not 'never filed'");
    assert.doesNotMatch(out, /cannot land/, "a real dependency is not unlandable");
    assert.match(out, /Mjölnir's loop is stuck\./, "the header says the loop is stuck");
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});

test("B163.2 a healthy loop reports the lanes and calls nothing a problem", () => {
  const fx = makeFixture();
  try {
    baselineLogs(fx);
    const r = runHealth(fx);
    assert.equal(r.status, 0, r.stderr);
    const out = r.stdout;
    assert.match(out, /Mjölnir's lanes\./, "the header says the lanes, not a stuck loop");
    assert.doesNotMatch(out, /livelocked|stalled|not logging|never filed|cannot land/);
    assert.match(out, /Runnable right now: 2\./, "the runnable count is reported");
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});

test("B163.3 a lane whose watchdog stopped logging is reported as not logging", () => {
  const fx = makeFixture();
  try {
    baselineLogs(fx);
    writeLog(fx, "infra", [decision(agoStamp(120))]);
    const r = runHealth(fx);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /not logging/, "the dead lane is named");
    assert.match(r.stdout, /stopped logging \d+ min ago/, "how long it has been quiet is reported");
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});

test("B163.4 the same state is reported once, not on every tick", () => {
  const fx = makeFixture();
  try {
    baselineLogs(fx);
    writeLog(fx, "infra", [
      rotating(agoStamp(20), 284364),
      rotating(agoStamp(15), 284364),
      rotating(agoStamp(10), 284364),
    ]);
    const first = runHealth(fx);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /livelocked/, "the first tick speaks");
    const second = runHealth(fx);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(second.stdout.trim(), "", "the second tick says nothing");
    const third = runHealth(fx);
    assert.equal(third.stdout.trim(), "", "and the third");
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});

test("B163.5 a loop that has closed no bead while a runnable bead waits is reported as stuck", () => {
  const fx = makeFixture({ scorecardsAgoHours: 10 });
  try {
    baselineLogs(fx);
    const r = runHealth(fx);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /closed no bead for 10 h/, "the stall is reported");
    assert.match(r.stdout, /while 2 bead\(s\) sit runnable/, "the runnable beads are counted");
    assert.match(r.stdout, /Mjölnir's loop is stuck\./);
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});

test("B163.6 a dependency that was never filed is distinguished from one that does not exist", () => {
  const fx = makeFixture();
  try {
    baselineLogs(fx);
    // B904 is in the plan but has no brief.
    writeLog(fx, "art", [
      held(agoStamp(3), "B901", "B904"),
      blocked(agoStamp(2)),
    ]);
    const notFiled = runHealth(fx);
    assert.match(notFiled.stdout, /never filed/, "a planned bead with no brief is 'never filed'");
    assert.match(notFiled.stdout, /B904/, "the bead is named");
    assert.doesNotMatch(notFiled.stdout, /cannot land/);

    // B905 is in neither the plan nor the queue.
    writeLog(fx, "art", [
      held(agoStamp(3), "B901", "B905"),
      blocked(agoStamp(2)),
    ]);
    const missing = runHealth(fx);
    assert.match(missing.stdout, /cannot land/, "a bead that does not exist cannot land");
    assert.match(missing.stdout, /B905/, "the bead is named");
    assert.doesNotMatch(missing.stdout, /never filed/);
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});

test("B163.7 a lane whose agent has been working on a frozen session is reported as stalled", () => {
  const fx = makeFixture();
  try {
    baselineLogs(fx);
    writeLog(fx, "infra", [
      `${agoStamp(1)} decision: status=working age=99999s busy=1 next=b902-fixture pane=wXA:p1`,
    ]);
    const r = runHealth(fx);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /stalled/, "the stall is named");
    assert.match(r.stdout, /frozen session/, "the frozen session is reported");
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});

test("B163.8 the check only observes: it never writes to a lane's state", () => {
  const fx = makeFixture();
  try {
    baselineLogs(fx);
    writeLog(fx, "infra", [
      rotating(agoStamp(20), 284364),
      rotating(agoStamp(15), 284364),
      rotating(agoStamp(10), 284364),
    ]);
    const before = readdirSync(join(fx.laneState, "mjolnir-infra")).sort();
    const logBefore = readFileSync(
      join(fx.laneState, "mjolnir-infra", "watchdog.log"),
      "utf8",
    );
    const r = runHealth(fx);
    assert.equal(r.status, 0, r.stderr);
    const after = readdirSync(join(fx.laneState, "mjolnir-infra")).sort();
    assert.deepEqual(after, before, "the lane's state directory is untouched");
    assert.equal(
      readFileSync(join(fx.laneState, "mjolnir-infra", "watchdog.log"), "utf8"),
      logBefore,
      "the lane's log is untouched",
    );
    // And it wrote nothing outside its own health-state directory.
    assert.equal(existsSync(join(fx.laneState, "mjolnir-infra", "rotations")), false);
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
});
