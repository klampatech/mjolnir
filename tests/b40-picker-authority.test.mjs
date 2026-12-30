// tests/b40-picker-authority.test.mjs — the PICKER must let MAIN decide.
//
// WHY THIS TEST EXISTS
// --------------------
// On 2026-12-28 Kyle reopened B40's MANUAL criterion (the title screen's
// art direction had been ticked without anyone looking at the frame). The
// scorecard on `main` therefore has that row UNCHECKED, so B40 is not
// terminal and the art lane must be handed it again.
//
// The picker did not. `bead_done()` asked every ref whether it held a
// TERMINAL scorecard for the bead, and seven branches still carried the
// OLDER all-PASS copy of B40's card - a snapshot from before the reopen.
// One stale branch saying "all PASS" was enough, so B40 read as finished
// forever and Kyle's reopen was silently ignored. The lane never picked
// the bead up again.
//
// The fix: MAIN IS AUTHORITATIVE for a bead main has a card for. A branch
// still speaks only for a bead MAIN HAS NO CARD FOR, because a lane's
// branch is pushed by URL (which does not create refs/remotes/origin/<b>),
// so a finished bead that is not yet merged would otherwise be
// re-dispatched forever.
//
// The two cases are asserted here as a PAIR, because each one alone is a
// half-fix: main-only would break the un-merged lane branch, and
// any-branch is the bug.
//
// The functions under test are read out of the real watchdog script, so
// this test cannot pass while the shipped script is broken - a copy of the
// logic in the test file would prove nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const WATCHDOG = join(REPO, "ops", "watchdog", "mjolnir-watchdog.sh");
const SCORECARD_DONE = join(REPO, "ops", "watchdog", "scorecard-done.sh");

/**
 * Pull the named shell functions out of the real watchdog script.
 *
 * The functions are top-level and each closes with a `}` in column 0, so
 * the extraction is exact: from the `name() {` line to the first column-0
 * `}`. Reading the REAL script is the point - a copy of the logic here
 * would let the test stay green while the shipped picker is broken.
 */
function extractFunctions(src, names) {
  const lines = src.split("\n");
  const out = {};
  for (const name of names) {
    const start = lines.findIndex((l) => l === `${name}() {`);
    assert.notEqual(start, -1, `watchdog script has no function ${name}()`);
    let end = -1;
    for (let i = start + 1; i < lines.length; i++) {
      if (lines[i] === "}") { end = i; break; }
    }
    assert.notEqual(end, -1, `function ${name}() is not closed in the watchdog script`);
    out[name] = lines.slice(start, end + 1).join("\n");
  }
  return out;
}

const FUNCTIONS = [
  "scorecard_done",
  "scorecard_path_by_id",
  "scorecard_done_by_id",
  "all_refs",
  "bead_done",
];

/** A scorecard body: `bead:` line, then the criterion rows. */
function scorecard(bead, { allPass }) {
  const rows = [
    [1, "the first criterion holds", allPass ? "PASS" : "PASS"],
    [2, "the second criterion holds", allPass ? "PASS" : "PASS"],
    [3, "the third criterion holds", allPass ? "PASS" : "PASS"],
  ];
  const body = rows.map(([n, text, verdict]) => {
    const cell = allPass ? verdict : (n === 3 ? "☐" : verdict);
    const evidence = allPass
      ? "PASS — verified."
      : `**REOPENED — judged 2026-12-28, and it FAILS.**`;
    return `| ${n} | ${text} | ${cell} | ${evidence} |`;
  });
  return `# ${bead} scorecard\n\nbead: ${bead}\n**Status:** open\n\n| # | Criterion | Status | Evidence |\n|---|---|---|---|\n${body.join("\n")}\n`;
}

/** Run `git` in the fixture repo. */
function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
}

/**
 * Build a fixture repo that reproduces the shape of the real bug:
 *
 *   refs/remotes/origin/main   - B40's card has row 3 UNCHECKED (reopened)
 *   refs/remotes/origin/stale  - B40's card is the OLDER all-PASS copy
 *
 * plus a second bead that exists ONLY on the stale branch and is terminal
 * there - the "lane finished it, it is not merged yet" case that a
 * main-only policy would break.
 */
function makeFixture() {
  const dir = mkdtempSync(join(tmpdir(), "mjolnir-picker-"));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "test");

  mkdirSync(join(dir, "queue", "scorecards"), { recursive: true });

  // The stale branch: every card is terminal.
  writeFileSync(
    join(dir, "queue", "scorecards", "b40-the-complete-ui-scorecard.md"),
    scorecard("B40", { allPass: true }),
  );
  writeFileSync(
    join(dir, "queue", "scorecards", "b97-unmerged-lane-scorecard.md"),
    scorecard("B97", { allPass: true }),
  );
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "stale: all-PASS copies of B40 and B97");
  const stale = git(dir, "rev-parse", "HEAD").trim();
  git(dir, "update-ref", "refs/remotes/origin/stale", stale);

  // main: B40's row 3 is reopened, and B97's card does not exist at all.
  writeFileSync(
    join(dir, "queue", "scorecards", "b40-the-complete-ui-scorecard.md"),
    scorecard("B40", { allPass: false }),
  );
  rmSync(join(dir, "queue", "scorecards", "b97-unmerged-lane-scorecard.md"));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "main: B40 reopened (row 3 unchecked)");
  const main = git(dir, "rev-parse", "HEAD").trim();
  git(dir, "update-ref", "refs/remotes/origin/main", main);

  return dir;
}

/** Run `bead_done <bead>` against the fixture, with the REAL functions. */
function beadDone(fixture, bead) {
  const src = readFileSync(WATCHDOG, "utf8");
  const fns = extractFunctions(src, FUNCTIONS);
  const script = [
    "#!/usr/bin/env bash",
    "set -uo pipefail",
    `WATCHDOG_DIR=${JSON.stringify(dirname(SCORECARD_DONE))}`,
    fns["scorecard_done"],
    fns["scorecard_path_by_id"],
    fns["scorecard_done_by_id"],
    fns["all_refs"],
    fns["bead_done"],
    `if bead_done ${JSON.stringify(bead)}; then echo DONE; else echo NOTDONE; fi`,
  ].join("\n");
  const scriptPath = join(fixture, "probe.sh");
  writeFileSync(scriptPath, script, { mode: 0o755 });
  return execFileSync("bash", [scriptPath], {
    cwd: fixture,
    encoding: "utf8",
  }).trim();
}

test("the picker lets MAIN decide for a bead main has a card for", () => {
  const fixture = makeFixture();
  try {
    // B40: main's card has row 3 unchecked (Kyle reopened it), while the
    // stale branch still carries the older all-PASS copy. Main must win,
    // so the bead reads NOT done and the lane is handed it again.
    assert.equal(beadDone(fixture, "B40"), "NOTDONE");
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("a branch still speaks for a bead main has NO card for", () => {
  const fixture = makeFixture();
  try {
    // B97: finished on the lane's branch, not merged to main. A
    // main-authoritative-only policy would read this as not done and
    // re-dispatch it forever. It must read DONE.
    assert.equal(beadDone(fixture, "B97"), "DONE");
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("a bead that is terminal on main still reads done", () => {
  const fixture = makeFixture();
  try {
    // The fix must not regress the ordinary case: main's card is terminal
    // and nothing else changes the verdict.
    git(fixture, "update-ref", "refs/remotes/origin/main", git(fixture, "rev-parse", "refs/remotes/origin/stale").trim());
    assert.equal(beadDone(fixture, "B40"), "DONE");
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
