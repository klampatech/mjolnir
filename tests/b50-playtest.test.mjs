// tests/b50-playtest.test.mjs — B50: the playtest sweep.
//
// The gate covers the machine-checkable part of the bead:
//   * docs/playtest/matrix.md exists with all 32 scenarios, one row each,
//     a result (PASS / FAIL) and evidence naming the tool that proved it;
//   * every row is decided (never blank) and the B49 multiplayer subset is
//     green and not waived;
//   * scripts/playtest.sh runs the whole matrix in the three engines and
//     exits non-zero on a red row; the probe fails closed (no browser →
//     non-zero, no JSON) and the explicit-URL path still fails fast on a
//     dead port (B48.1);
//   * the four evidence screenshots are committed under docs/playtest/ and
//     docs/playtest/screenshot-verdicts.md records the examined verdict;
//   * a whole-matrix engine row (27-29) is only PASS when every row is PASS
//     in that engine.
// The whole-matrix run itself is the evidence run of ./scripts/playtest.sh
// recorded in the matrix and the B50 scorecard; the browser probe is
// fail-closed and never skips (a skipped browser is a failed run).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const REPO = join(import.meta.dirname, "..");
const MATRIX = join(REPO, "docs", "playtest", "matrix.md");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");
const SCRIPT = join(REPO, "scripts", "playtest.sh");
const PROBE = join(REPO, "tests", "browser", "b50_sweep_probe.py");
const SHOTS = ["title", "room", "battle", "results"].map((n) => join(REPO, "docs", "playtest", `${n}.png`));

function readMatrix() {
  return readFileSync(MATRIX, "utf8");
}

function matrixRows(text = readMatrix()) {
  return text
    .split("\n")
    .filter((line) => /^\| \d+ \|/.test(line))
    .map((line) => {
      const cells = line.split("|").map((c) => c.trim().replace(/\\\|/g, "|"));
      // | # | Scenario | Result | Evidence (tool) |  →  ["", n, scenario, result, evidence, ""]
      return { n: Number(cells[1]), scenario: cells[2], result: cells[3], evidence: cells[4] };
    });
}

test("B50.1: docs/playtest/matrix.md exists — 45 scenarios, one row each, with result and evidence", () => {
  assert.ok(existsSync(MATRIX), "docs/playtest/matrix.md is missing");
  const text = readMatrix();
  assert.match(text, /# B50 — the playtest matrix/);
  assert.match(text, /\| # \| Scenario \| Result \| Evidence \(tool\) \|/);
  const rows = matrixRows(text);
  assert.equal(rows.length, 45, `expected 45 scenario rows, got ${rows.length}`);
  assert.deepEqual(
    rows.map((r) => r.n),
    Array.from({ length: 45 }, (_, i) => i + 1),
    "the matrix rows must be numbered 1..45 with one row per scenario",
  );
  for (const row of rows) {
    assert.ok(row.scenario.length > 3, `row ${row.n} has no scenario text`);
    assert.ok(row.evidence.length > 10, `row ${row.n} has no evidence`);
    assert.match(
      row.evidence,
      /b50_sweep_probe\.py|screenshot-verdicts\.md/,
      `row ${row.n} does not name the tool that proved it`,
    );
  }
  // The brief's scenario wording is the contract (spot-check across sections).
  const byNumber = new Map(rows.map((r) => [r.n, r]));
  assert.match(byNumber.get(2).scenario, /title → Store → back/);
  assert.match(byNumber.get(11).scenario, /a shot that hits, and a shot that misses/);
  assert.match(byNumber.get(17).scenario, /the match ENDS/);
  assert.match(byNumber.get(27).scenario, /Chromium — the whole matrix/);
  assert.match(byNumber.get(30).scenario, /no console errors and no missing assets/);
  assert.match(byNumber.get(31).scenario, /screenshot.*LOOKED at and said yes/);
  assert.match(byNumber.get(32).scenario, /every mobile fires its own animated projectile/);
  assert.equal(byNumber.get(32).result, "PASS", "row 32 (the projectiles) must be green");
  assert.match(byNumber.get(32).evidence, /projectiles?\.py|b50_sweep_probe/);
  assert.match(text, /\*\*Result:\*\* 45\/45 rows PASS/, "the matrix header must recount to 45/45");
  // B113: the new-design rows 33-45 are pinned one assertion each.
  const NEW_ROWS = {
    33: /slope.*drawn tilted.*tilted world angle/,
    34: /Warden is in the battle.*beam.*hole.*own team/,
    35: /Sunset dock scene/,
    36: /Moonlit jungle scene/,
    37: /Glacier scene/,
    38: /Lava cavern scene/,
    39: /Toxic swamp scene/,
    40: /Neon dusk scene/,
    41: /power charges while the shot key is held/,
    42: /charge held for a known length reaches a known power/,
    43: /Slice charges while the shot key is held/,
    44: /Sniper centres on the grey slider mark/,
    45: /Dragshot follows the drag/,
  };
  for (const [n, pattern] of Object.entries(NEW_ROWS)) {
    const row = byNumber.get(Number(n));
    assert.ok(row, `row ${n} must exist`);
    assert.match(row.scenario, pattern, `row ${n} carries its scenario`);
    assert.equal(row.result, "PASS", `row ${n} (${row.scenario}) must be green`);
    assert.match(row.evidence, /b50_sweep_probe\.py/, `row ${n} names the sweep probe`);
  }
});

test("B50.2: every row is decided — PASS, or FAIL with the reason (never blank, never skipped)", () => {
  for (const row of matrixRows()) {
    assert.ok(
      row.result === "PASS" || row.result === "FAIL",
      `row ${row.n} has an undecided result: "${row.result}"`,
    );
    assert.ok(row.evidence.length > 20, `row ${row.n} has no evidence text`);
    if (row.result === "FAIL") {
      assert.ok(row.evidence.length > 80, `row ${row.n} is FAIL but files no reason`);
    }
  }
});

test("B50.3: the multiplayer rows (B49's subset) are green and not waived", () => {
  const byNumber = new Map(matrixRows().map((r) => [r.n, r]));
  for (const n of [1, 9, 10, 12, 13, 15, 17, 18, 19, 20, 21, 22, 24, 25, 26, 30]) {
    assert.equal(
      byNumber.get(n)?.result,
      "PASS",
      `row ${n} (${byNumber.get(n)?.scenario}) is not green — the multiplayer/B49 subset must not be waived`,
    );
  }
});

test("B50.4: scripts/playtest.sh runs the whole matrix in chromium, webkit and firefox", () => {
  assert.ok(existsSync(SCRIPT), "scripts/playtest.sh is missing");
  assert.ok(statSync(SCRIPT).mode & 0o111, "scripts/playtest.sh must be executable");
  const text = readFileSync(SCRIPT, "utf8");
  assert.match(text, /for ENGINE in chromium webkit firefox/, "the sweep must run all three engines");
  assert.match(text, /b50_sweep_probe\.py/, "the sweep must drive the B50 probe");
  assert.match(text, /matrix\.md/, "the sweep must write the matrix");
  assert.match(text, /\{passed\}\/45 rows PASS/, "the sweep's matrix count must be 45");
  assert.match(text, /playtest OK: 45\/45 rows PASS/, "the sweep's OK count must be 45/45");
  assert.match(text, /sys\.exit\(1\)|exit 1/, "the sweep must exit non-zero on a red row");
  assert.ok(existsSync(PROBE), "tests/browser/b50_sweep_probe.py is missing");
  assert.ok(statSync(PROBE).size > 1000);
});

test("B50.5: the probe fails closed — with no browser it exits non-zero and prints no JSON", () => {
  const dir = mkdtempSync(join(tmpdir(), "b50-failclosed-"));
  try {
    let status = 0;
    let stdout = "";
    try {
      stdout = execFileSync("python3", [PROBE, "chromium", dir], {
        encoding: "utf8",
        timeout: 60_000,
        env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path" },
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      status = err.status ?? 1;
      stdout = err.stdout ?? "";
    }
    assert.notEqual(status, 0, "the probe must fail closed when the engine cannot launch");
    assert.ok(!stdout.includes('"rows"'), "a fail-closed probe prints no JSON");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("B50.6: the explicit-URL path still fails fast on a dead port (B48.1)", () => {
  const res = spawnSync("bash", [SCRIPT], {
    cwd: REPO,
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, MJOLNIR_PLAYTEST_URL: "http://127.0.0.1:1/" },
  });
  assert.notEqual(res.status, 0, `playtest.sh must exit non-zero on a dead port:\n${res.stdout}\n${res.stderr}`);
  assert.ok(!res.stdout.includes("playtest OK"), "no verdict is printed when a step fails");
});

test("B50.7: the four screenshots are committed evidence and the verdicts were recorded", () => {
  for (const shot of SHOTS) {
    assert.ok(existsSync(shot), `${shot} is missing`);
    assert.ok(statSync(shot).size > 10_000, `${shot} is too small to be a real screenshot`);
    const tracked = spawnSync("git", ["ls-files", "--error-unmatch", shot], { cwd: REPO, encoding: "utf8" });
    assert.equal(tracked.status, 0, `${shot} must be committed to git (not ignored)`);
  }
  assert.ok(existsSync(VERDICTS), "docs/playtest/screenshot-verdicts.md is missing");
  const verdicts = readFileSync(VERDICTS, "utf8");
  const found = {};
  for (const line of verdicts.split("\n")) {
    const m = line.match(/^\s*-\s*(title|room|battle|results)\.png:\s*(YES|NO)\b/);
    if (m) found[m[1]] = m[2];
  }
  for (const name of ["title", "room", "battle", "results"]) {
    assert.ok(found[name], `no recorded verdict for ${name}.png`);
  }
  const row31 = matrixRows().find((r) => r.n === 31);
  const allYes = Object.values(found).every((v) => v === "YES");
  assert.equal(
    row31.result,
    allYes ? "PASS" : "FAIL",
    "matrix row 31 must match the recorded verdicts (all YES → PASS, any NO → FAIL)",
  );
});

test("B50.8: a whole-matrix engine row is PASS only when every row is PASS in that engine", () => {
  const rows = matrixRows();
  const byNumber = new Map(rows.map((r) => [r.n, r]));
  const nonEngine = rows.filter((r) => ![27, 28, 29].includes(r.n));
  const anyRed = nonEngine.some((r) => r.result !== "PASS");
  for (const n of [27, 28, 29]) {
    const row = byNumber.get(n);
    if (anyRed) {
      assert.equal(row.result, "FAIL", `row ${n} must be FAIL while the matrix carries red rows`);
      assert.match(row.evidence, /FAIL|not green/i);
    } else {
      assert.equal(row.result, "PASS", `row ${n} must be PASS when the matrix is green`);
    }
  }
});
