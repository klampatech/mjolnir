// tests/b30-oracle.test.mjs
//
// B30 — the measurement oracle. These tests assert the runtime/tooling
// surface without needing the original present: help/dry-run work in a clean
// shell, the reference material stays outside the repo, and every open item
// has an honest closed/still-open status with captures traceable on disk.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const ORACLE_DIR = join(REPO, "tools", "oracle");
const ORACLE_SCRIPT = join(ORACLE_DIR, "oracle.sh");
const UNKNOWNS = join(REPO, "docs", "thors-hammer-1to1", "unknowns.md");
const SPEC = join(REPO, "docs", "thors-hammer-1to1", "spec.md");
const CAPTURES_DIR = join(ORACLE_DIR, "captures");
const EXPECTED_GME_SHA =
  "4af6283dfd151f5256b9bc0da8d07fff16384950c00da3b2baae825f5fc0fcde";

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function sectionOf(markdown, id) {
  const start = markdown.indexOf(`## ${id} `);
  assert.ok(start >= 0, `unknowns.md has a section for ${id}`);
  const rest = markdown.slice(start);
  const next = rest.indexOf("\n## ", 4);
  return next < 0 ? rest : rest.slice(0, next);
}

// ── 1. routes table records the real R4 attempt ──────────────────────────
test("B30.1 the measurement routes table records R4 attempted, blocked with tool, command and reason", () => {
  const text = readFileSync(UNKNOWNS, "utf8");
  const routes = text.slice(
    text.indexOf("## The measurement routes"),
    text.indexOf("### R4 attempt"),
  );
  const oracle = join(ORACLE_DIR, "oracle.sh");
  const row = routes
    .split("\n")
    .find((line) => line.includes("R4 — dynamic client"));
  assert.ok(row, "the routes table has an R4 row");
  assert.match(row, /attempted, blocked/i);
  assert.doesNotMatch(row, /not yet available/i);
  assert.match(row, /oracle\.sh attempt-r4/, "the row names the real command");
  assert.match(row, /captures\/r4-wine-attempt-2026-12-28\.json/);
  assert.ok(existsSync(oracle));
  assert.ok(
    text.includes("**Blocking reason.**") &&
      /Launcher\.exe|Wine Mono|command line/.test(text),
    "the blocking reason is spelled out",
  );
  assert.ok(
    text.includes("tools/oracle/captures/r4-wine-attempt-2026-12-28.json"),
    "the capture is referenced from unknowns.md",
  );
  // The credential blocker was solved on 2026-12-28 and the route is still
  // blocked on something else. Both halves must be recorded, or one of them
  // will quietly go stale.
  assert.match(row, /credential blocker is RESOLVED/i, "the row records the solved blocker");
  assert.match(
    text,
    /GunBoundLoginParameters|AES-128-ECB/,
    "the credential algorithm is written down",
  );
  assert.match(
    text,
    /wine32:i386|wine 10/,
    "the doc no longer claims there is no Wine on this box",
  );
});

// ── 2. tools/oracle README + runnable script + help/dry-run ──────────────
test("B30.2 tools/oracle has a README and a runnable script whose --help and --dry-run exit 0 without the original", () => {
  const readme = join(ORACLE_DIR, "README.md");
  assert.ok(existsSync(readme), "tools/oracle/README.md exists");
  const readmeText = readFileSync(readme, "utf8");
  assert.match(readmeText, /MJOLNIR_REFS_DIR/);
  assert.match(readmeText, /outside[\s*]+(?:this[\s*]+)?(?:repo|repository)/i);
  assert.match(readmeText, /capture/i);
  assert.match(readmeText, /wine/i);

  assert.ok(existsSync(ORACLE_SCRIPT), "tools/oracle/oracle.sh exists");
  const mode = statSync(ORACLE_SCRIPT).mode;
  assert.ok((mode & 0o111) !== 0, "tools/oracle/oracle.sh is executable");

  const env = { ...process.env, MJOLNIR_REFS_DIR: "/nonexistent-mjolnir-refs" };
  const help = spawnSync(ORACLE_SCRIPT, ["--help"], {
    encoding: "utf8",
    env,
  });
  assert.equal(help.status, 0, `--help failed: ${help.stderr}`);
  assert.match(help.stdout, /Usage:/);
  assert.match(help.stdout, /attempt-r4/);

  const dry = spawnSync(ORACLE_SCRIPT, ["--dry-run"], {
    encoding: "utf8",
    env,
  });
  assert.equal(dry.status, 0, `--dry-run failed: ${dry.stderr}`);
  assert.match(dry.stdout, /dry-run/);
  assert.match(dry.stdout, /apt-get install/);
  assert.match(dry.stdout, /coordinator\.py/);
  assert.match(dry.stdout, /GunBound\.gme/);
  assert.match(dry.stdout, /\/nonexistent-mjolnir-refs/);
});

// ── 3. the original never enters the repo ────────────────────────────────
test("B30.3 no original binary or asset is tracked, and refs/ stays ignored", () => {
  const ls = spawnSync("git", ["ls-files"], { cwd: REPO, encoding: "utf8" });
  assert.equal(ls.status, 0);
  const tracked = ls.stdout.split("\n").filter(Boolean);
  for (const file of tracked) {
    assert.doesNotMatch(file, /(^|\/)refs\//i, `refs/ path tracked: ${file}`);
    assert.doesNotMatch(file, /\.(?:gme|exe|dat|xfs)$/i, `binary tracked: ${file}`);
  }
  const status = spawnSync("git", ["status", "--porcelain"], {
    cwd: REPO,
    encoding: "utf8",
  });
  assert.equal(status.status, 0);
  for (const line of status.stdout.split("\n").filter(Boolean)) {
    assert.doesNotMatch(line, /(^|\/)refs\//i, `refs/ path in status: ${line}`);
    assert.doesNotMatch(line, /\.(?:gme|exe|dat|xfs)$/i, `binary in status: ${line}`);
  }
  for (const path of ["refs/x.bin", "a/refs/y.bin", "refs/nested/deep/z.bin"]) {
    const ignored = spawnSync("git", ["check-ignore", "-q", path], {
      cwd: REPO,
    });
    assert.equal(ignored.status, 0, `${path} is still gitignored`);
  }
});

// ── 4. captures are machine-readable and carry provenance ────────────────
test("B30.4 the oracle capture exists, parses, and carries value, artefact, method and date", () => {
  const file = join(CAPTURES_DIR, "r4-wine-attempt-2026-12-28.json");
  assert.ok(existsSync(file), "the R4 attempt capture exists");
  const cap = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(cap.schema, "mjolnir/oracle/capture/1");
  assert.equal(cap.route, "R4");
  assert.match(cap.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(cap.value && typeof cap.value === "object");
  assert.match(cap.value.status, /attempted, blocked/i);
  assert.ok(cap.value.reason && cap.value.reason.length > 20);
  assert.ok(cap.artifact && typeof cap.artifact === "object");
  assert.equal(cap.artifact.copied_into_repo, false);
  assert.equal(cap.artifact.sha256, EXPECTED_GME_SHA);
  assert.ok(cap.method && typeof cap.method === "object");
  assert.match(cap.method.tool, /wine/i);
  assert.match(cap.method.command, /GunBound\.gme/);

  // Every capture in the directory parses and has the required fields.
  for (const name of readdirSync(CAPTURES_DIR)) {
    if (!name.endsWith(".json")) continue;
    const c = JSON.parse(readFileSync(join(CAPTURES_DIR, name), "utf8"));
    for (const field of ["schema", "id", "route", "date", "value", "artifact", "method"]) {
      assert.ok(c[field] !== undefined, `${name} missing ${field}`);
    }
    assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/);
  }
});

// ── 5. every open item is honestly closed or still open ──────────────────
test("B30.5 each of U1, U2, U3, U5, U6, U7 says closed or still open, with what was tried", () => {
  const text = readFileSync(UNKNOWNS, "utf8");
  for (const id of ["U1", "U2", "U3", "U5", "U6", "U7"]) {
    const section = sectionOf(text, id);
    const statusLine = section
      .split("\n")
      .find((line) => line.startsWith("**Status:**"));
    assert.ok(statusLine, `${id} has a status line`);
    assert.match(
      statusLine,
      /\*\*Status:\*\*\s+(?:STILL-OPEN|ADAPTATION|CLOSED|still open|closed|✅ \*\*CLOSED\*\*)/i,
      `${id} status line carries an explicit final state, got: ${statusLine}`,
    );
    assert.doesNotMatch(
      statusLine,
      /\*\*Status:\*\*\s+(?:partially closed|open\b)/i,
      `${id} must not be vague`,
    );
    assert.match(
      section,
      /\*\*Tried \(B30, 2026-12-28\)\.\*\*/,
      `${id} states what was tried`,
    );
    assert.match(
      section,
      /r4-wine-attempt-2026-12-28\.json/,
      `${id} references the R4 attempt capture`,
    );
    if (/still[- ]open/i.test(statusLine)) {
      assert.match(section, /\*\*Why not\s+closed:\*\*/i);
    }
  }
  const summary = text.slice(text.indexOf("## Summary"));
  for (const id of ["U1", "U2", "U3", "U5", "U6", "U7"]) {
    const row = summary.split("\n").find((line) => line.startsWith(`| ${id} |`));
    assert.ok(row, `summary table has ${id}`);
    assert.match(row, /still[- ]open|closed|adaptation/i);
  }
});

// ── 6. no unmeasured value is claimed in spec.md ─────────────────────────
test("B30.6 spec.md has no measured/adaptation claim that lacks a route or capture", () => {
  const unknowns = readFileSync(UNKNOWNS, "utf8");
  const spec = readFileSync(SPEC, "utf8");
  const rows = spec.split("\n").filter((line) => /^\|/.test(line));
  for (const row of rows) {
    const cells = row.split("|").map((c) => c.trim());
    const verdict = cells[cells.length - 2];
    if (verdict === "measured") {
      assert.match(
        row,
        /\bR[2345]\b|captures\//,
        `a measured row must name its measurement route: ${row}`,
      );
      assert.match(
        row,
        /captures\//,
        `a measured row must name the capture it is traceable to: ${row}`,
      );
    }
  }

  // For each target item marked closed, its closure must be backed by a
  // capture and reflected in spec.md (measured for R4/R5, adaptation for a
  // wiki-only value). In this sitting all six are still open, so no target
  // item may claim closed without a capture.
  for (const id of ["U1", "U2", "U3", "U5", "U6", "U7"]) {
    const section = sectionOf(unknowns, id);
    const statusLine = section
      .split("\n")
      .find((line) => line.startsWith("**Status:**"));
    if (/\bclosed\b/i.test(statusLine) && !/still open/i.test(statusLine)) {
      assert.match(section, /captures\/[\w.-]+\.json/, `${id} closed needs a capture`);
    }
  }
  // B38 mined U1/U3/U5/U6 from the decompilation (R2): those rows carry
  // measured and every one names its capture. B30's old "no measured row
  // exists" assertion encoded the pre-B38 state and is updated here.
  const measuredRows = rows.filter((line) => /\|\s*measured\s*\|\s*$/.test(line));
  assert.ok(measuredRows.length > 0, "B38's mined rows carry measured verdicts");
  for (const row of measuredRows) {
    assert.match(row, /captures\/[A-Za-z0-9._-]+\.json/, `measured row must name its capture: ${row}`);
  }
});

// ── 7. the gate does not invoke the oracle ───────────────────────────────
test("B30.7 scripts/gate.sh does not invoke the oracle", () => {
  const gate = readFileSync(join(REPO, "scripts", "gate.sh"), "utf8");
  for (const line of gate.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) continue;
    assert.doesNotMatch(
      trimmed,
      /tools\/oracle|oracle\.sh/,
      `gate.sh must not execute the oracle: ${line}`,
    );
  }
});

// ── 8. every referenced capture exists on disk ───────────────────────────
test("B30.8 every capture file referenced in tools/oracle and docs exists", () => {
  const files = walk(ORACLE_DIR);
  const refs = new Set();
  const scan = (file) => {
    if (!/\.(?:md|sh|txt|mjs|js)$/.test(file)) return;
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(
      /(?:tools\/oracle\/)?captures\/[A-Za-z0-9._-]+\.json/g,
    )) {
      refs.add(m[0]);
    }
  };
  scan(UNKNOWNS);
  for (const f of files) scan(f);
  assert.ok(refs.size > 0, "at least one capture is referenced");
  for (const ref of refs) {
    const full = ref.startsWith("tools/oracle/")
      ? join(REPO, ref)
      : join(ORACLE_DIR, ref);
    assert.ok(existsSync(full), `referenced capture does not exist: ${ref}`);
  }
  // And the capture files present are all referenced somewhere.
  for (const name of readdirSync(CAPTURES_DIR)) {
    if (!name.endsWith(".json")) continue;
    const referenced = [...refs].some((r) => r.endsWith(name));
    assert.ok(referenced, `capture ${name} is referenced by the tool/docs`);
  }
});
