// B50 — the playtest sweep: the matrix, the script and the fail-closed probe.
//
// The gate covers the machine-checkable part: the written matrix exists with
// one row per scenario and a result + evidence column; the sweep is a script
// that is executable and fails closed; the probe never skips (no browser →
// non-zero exit, no JSON); the committed matrix's rows are decided (PASS or
// FAIL-with-reason) and B49's subset rows are green. The whole-matrix runs in
// the three engines are the evidence run — scripts/playtest.sh with no
// arguments — recorded in the scorecard, exactly as B48 did for its walk.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const REPO = join(import.meta.dirname, "..");
const MATRIX = join(REPO, "docs", "playtest", "matrix.md");
const SCRIPT = join(REPO, "scripts", "playtest.sh");
const PROBE = join(REPO, "tests", "browser", "b50_sweep_probe.py");

function readMatrix() {
  return readFileSync(MATRIX, "utf8");
}

function matrixRows(text) {
  return text
    .split("\n")
    .filter((line) => /^\| \d+ \|/.test(line))
    .map((line) => {
      const cells = line.split("|").map((c) => c.trim());
      // | # | Scenario | Result | Evidence |  →  cells: ["", n, scenario, result, evidence, ""]
      return { n: Number(cells[1]), scenario: cells[2], result: cells[3], evidence: cells[4] };
    });
}

test("B50.1: the matrix exists at docs/playtest/matrix.md — one row per scenario, with the result and the evidence", () => {
  const text = readMatrix();
  assert.match(text, /# B50 — the playtest matrix/);
  assert.match(text, /\| # \| Scenario \| Result \| Evidence \(tool\) \|/);
  const rows = matrixRows(text);
  assert.equal(rows.length, 31, `expected 31 scenario rows, got ${rows.length}`);
  assert.deepEqual(rows.map((r) => r.n), Array.from({ length: 31 }, (_, i) => i + 1));
});

test("B50.2: every committed row is decided — PASS, or FAIL with the reason filed (never blank, never skipped)", () => {
  const rows = matrixRows(readMatrix());
  for (const row of rows) {
    assert.ok(
      row.result === "PASS" || /^FAIL \(filed\)$/.test(row.result),
      `row ${row.n} is undecided: "${row.result}"`,
    );
    assert.ok(row.evidence.length > 0, `row ${row.n} has no evidence`);
    if (row.result.startsWith("FAIL")) {
      assert.ok(row.evidence.length > 40, `row ${row.n} files no reason`);
    }
  }
});

test("B50.3: B49's subset is green and not waived — the flow, the turns, the forged refusal, the departure and the reload rows PASS", () => {
  const rows = matrixRows(readMatrix());
  const byNumber = new Map(rows.map((r) => [r.n, r]));
  for (const n of [1, 9, 10, 12, 21, 22, 30]) {
    assert.equal(
      byNumber.get(n)?.result,
      "PASS",
      `row ${n} (${byNumber.get(n)?.scenario}) is not green — B49's subset must not be waived`,
    );
  }
});

test("B50.4: the sweep is a script — executable, and the three engines are its drivers", () => {
  statSync(SCRIPT);
  assert.ok(statSync(SCRIPT).mode & 0o111, "scripts/playtest.sh must be executable");
  const text = readFileSync(SCRIPT, "utf8");
  assert.match(text, /for ENGINE in chromium webkit firefox/, "the sweep must run all three engines");
  assert.match(text, /b50_sweep_probe\.py/, "the sweep drives the B50 probe");
  assert.match(text, /matrix\.md/, "the sweep writes the written matrix");
  assert.ok(statSync(PROBE).size > 0);
});

test("B50.5: the probe fails closed — with no browser it exits non-zero and prints no JSON", () => {
  let status = 0;
  let stdout = "";
  try {
    stdout = execFileSync("python3", [PROBE, "chromium", "http://127.0.0.1:1/", "docs/playtest"], {
      encoding: "utf8",
      timeout: 90_000,
      env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browser-path" },
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    status = err.status;
    stdout = err.stdout ?? "";
  }
  assert.notEqual(status, 0, "the probe must fail closed when the engine cannot launch");
  assert.ok(!stdout.includes('"rows"'), "a fail-closed probe prints no JSON");
});

test("B50.6: the dead-port path still fails fast — an explicit URL that refuses the connection exits non-zero with no verdict", () => {
  // Port 1 is never a game host here: the connection is refused, and the
  // explicit-URL path must fail fast (this is B48.1's path, re-proved for
  // the rewritten script).
  let status = 0;
  let stdout = "";
  try {
    stdout = execFileSync("bash", [SCRIPT], {
      encoding: "utf8",
      timeout: 60_000,
      env: { ...process.env, MJOLNIR_PLAYTEST_URL: "http://127.0.0.1:1/" },
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    status = err.status;
    stdout = err.stdout ?? "";
  }
  assert.notEqual(status, 0, "playtest.sh must exit non-zero on a dead port");
  assert.ok(!stdout.includes("playtest OK"), "no verdict is printed when a step fails");
});