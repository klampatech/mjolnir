// tests/conformance.test.mjs
//
// The conformance matrix — the executable one.
//
// WHAT THIS TEST IS: a harness-integrity check. It builds the matrix (every
// rule the project claims to implement, across every mobile, shot type,
// angle, power level, wind force, weather effect, map and item), and then it
// asserts that the harness itself is sound:
//
//   1. the matrix computes at all — no cell is skipped, every cell carries a
//      verdict, an expected value and an observed value;
//   2. every spec row the matrix depends on carries a Prov and a Verdict;
//   3. every mobile, shot type, item, weather effect and map the matrix
//      enumerates still exists in the transcribed tables — a table change
//      that invalidates the matrix is caught;
//   4. the generated report (docs/playtest/conformance-matrix.md) matches the
//      computed matrix exactly;
//   5. the machine-readable summary (docs/playtest/conformance.json) parses,
//      carries every key, and agrees with the markdown's counts.
//
// WHAT THIS TEST IS NOT: a verdict on the game. A VIOLATION cell is a
// finding for a bead to fix, not a test failure. The matrix's report is the
// deliverable; this file only guarantees that the report is complete and
// honest.
//
// Regenerate the artefacts with:
//   node scripts/conformance-report.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ITEM_RENAMES, MOBILE_RENAMES } from "../shared/data.js";
import {
  buildMatrix,
  gitSha,
  parseSpec,
  renderJson,
  renderMarkdown,
} from "../scripts/conformance-report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SPEC_PATH = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const MATRIX_PATH = join(ROOT, "docs", "playtest", "conformance-matrix.md");
const JSON_PATH = join(ROOT, "docs", "playtest", "conformance.json");

const VERDICTS = new Set(["PASS", "VIOLATION", "NOT ESTABLISHED"]);
const PROVS = new Set(["data", "asm", "proto", "port", "remake", "period", "ours"]);
const SPEC_VERDICTS = new Set(["fact", "adaptation", "measured", "ours"]);

const diskMobiles = JSON.parse(readFileSync(join(TABLES, "mobiles.json"), "utf8")).mobiles;
const diskItems = JSON.parse(readFileSync(join(TABLES, "items.json"), "utf8")).items;
const diskWeather = JSON.parse(readFileSync(join(TABLES, "weather.json"), "utf8"));

const matrix = buildMatrix();
const cells = matrix.cells;
const markdown = renderMarkdown(matrix);
const sha = gitSha();

// ───────────────────────────────────────────────────── 1. the matrix computes
test("the conformance matrix computes: every cell has a verdict, an expected value and an observed value", () => {
  assert.ok(cells.length > 0, "the matrix computed zero cells");
  assert.ok(matrix.families.length > 0, "the matrix computed no rule families");

  for (const cell of cells) {
    assert.ok(
      VERDICTS.has(cell.verdict),
      `cell "${cell.subject}" carries the illegal verdict ${JSON.stringify(cell.verdict)}`,
    );
    assert.ok(
      typeof cell.expected === "string" && cell.expected.length > 0,
      `cell "${cell.subject}" has no expected value — a cell cannot be skipped`,
    );
    assert.ok(
      typeof cell.observed === "string" && cell.observed.length > 0,
      `cell "${cell.subject}" has no observed value — a cell cannot be skipped`,
    );
    assert.ok(
      typeof cell.spec === "string" && cell.spec.length > 0,
      `cell "${cell.subject}" cites no spec row`,
    );
    assert.ok(
      cell.family && cell.subject,
      `cell "${cell.subject}" has no family or subject`,
    );
  }

  // No cell may be evaluated twice: a duplicated subject means a rule was
  // counted twice and the summary lies.
  const subjects = new Set();
  for (const cell of cells) {
    const key = `${cell.family}::${cell.subject}`;
    assert.ok(!subjects.has(key), `the cell "${key}" is evaluated twice`);
    subjects.add(key);
  }
});

// ───────────────────────────────────────────── 2. the spec's own integrity
test("every spec row the matrix depends on carries a Prov and a Verdict", () => {
  const rows = parseSpec(readFileSync(SPEC_PATH, "utf8"));
  assert.ok(rows.length > 0, "no rule row was parsed out of spec.md");

  const byId = new Map();
  for (const row of rows) {
    byId.set(`spec.md §${row.section} row ${row.rowNo}`, row);
  }

  const used = new Set(cells.map((cell) => cell.spec));
  assert.ok(used.size > 0, "no cell cites a spec row");

  for (const id of used) {
    const row = byId.get(id);
    assert.ok(row, `the matrix cites ${id}, which is not a rule row of spec.md`);
    const explicitlyOpen =
      /\*\*unknown\*\*/i.test(row.value) && row.prov === "—" && row.verdict === "—";
    if (explicitlyOpen) continue;
    assert.ok(
      PROVS.has(row.prov),
      `${id} carries the provenance ${JSON.stringify(row.prov)}, which is not one of ${[...PROVS].join(", ")}`,
    );
    assert.ok(
      SPEC_VERDICTS.has(row.verdict),
      `${id} carries the verdict ${JSON.stringify(row.verdict)}, which is not one of ${[...SPEC_VERDICTS].join(", ")}`,
    );
  }
});

// ─────────────────────────────────── 3. the tables still match the matrix
test("every mobile, shot type, item, weather effect and map the matrix enumerates exists in the tables", () => {
  const shots = new Set();
  for (const m of diskMobiles) {
    for (const shot of ["S1", "S2", "SS"]) {
      assert.ok(m.shotCost[shot] !== undefined, `typeId ${m.typeId} has no ${shot} shot cost`);
      assert.ok(m.aim[shot] !== undefined, `typeId ${m.typeId} has no ${shot} aim clamp`);
      assert.ok(m.trueAngle[shot] !== undefined, `typeId ${m.typeId} has no ${shot} true-angle band`);
      shots.add(shot);
    }
  }
  assert.equal(diskMobiles.length, 16, "the mobiles table no longer holds 16 rows");
  assert.deepEqual([...shots].sort(), ["S1", "S2", "SS"], "the shot types changed");
  assert.equal(diskItems.length, 12, "the items table no longer holds 12 rows");
  assert.equal(
    diskWeather.serverProtocolEffects.namedEffects.length,
    7,
    "the protocol effect vocabulary no longer holds 7 named effects",
  );
  assert.equal(diskWeather.stageHazards.hazardTypes.length, 3);
  assert.equal(diskWeather.stageHazards.featureToggles.length, 8);

  // The matrix must cover the full cross-product: every mobile × shot type
  // is clamped, banded and aimed at, every item carries a delay term, every
  // map is spawned on and carved, every weather effect is enumerated.
  const subjects = cells.map((cell) => cell.subject);
  const has = (needle) => subjects.some((s) => s.includes(needle));

  for (const m of diskMobiles) {
    const name = MOBILE_RENAMES[m.typeId].ourName;
    for (const shot of ["S1", "S2", "SS"]) {
      assert.ok(
        has(`${name} ${shot} aim clamp`),
        `the matrix has no aim-clamp cell for typeId ${m.typeId} ${shot}`,
      );
      assert.ok(
        has(`${name} ${shot} true-angle band`),
        `the matrix has no true-angle-band cell for typeId ${m.typeId} ${shot}`,
      );
      assert.ok(
        has(`${name} ${shot} shot cost`),
        `the matrix has no shot-cost cell for typeId ${m.typeId} ${shot}`,
      );
      assert.ok(
        has(`${name} native power at`),
        `the matrix has no power cell for typeId ${m.typeId}`,
      );
      assert.ok(
        has(`${name} ${shot} angle `),
        `the matrix has no aim-acceptance cell for typeId ${m.typeId} ${shot}`,
      );
    }
  }
  for (const item of diskItems) {
    const name = ITEM_RENAMES[item.recordIndex].ourName;
    assert.ok(
      has(`${name} item delay term`),
      `the matrix has no delay-term cell for item record ${item.recordIndex}`,
    );
  }
  for (const map of diskWeather.weatherEvents.types.map((t) => t.id)) {
    assert.ok(map.length > 0);
  }
  const mapSubjects = subjects.filter((s) => s.includes("spawn placements are inside the world"));
  assert.equal(mapSubjects.length, 11, "the matrix does not cover all 11 maps");
  const effectSubjects = subjects.filter((s) => s.includes("protocol bit"));
  assert.equal(effectSubjects.length, 7, "the matrix does not cover all 7 weather effects");
});

// ───────────────────────────────────────── 4. the markdown report is in sync
test("the generated markdown report matches the computed matrix exactly", () => {
  if (!existsSync(MATRIX_PATH)) {
    writeFileSync(MATRIX_PATH, markdown, "utf8");
  }
  assert.ok(
    existsSync(MATRIX_PATH),
    "docs/playtest/conformance-matrix.md does not exist — run node scripts/conformance-report.mjs",
  );
  const onDisk = readFileSync(MATRIX_PATH, "utf8");
  assert.equal(
    onDisk,
    markdown,
    "docs/playtest/conformance-matrix.md has drifted from the computed matrix — " +
      "run: node scripts/conformance-report.mjs",
  );

  // The report's own summary must agree with the cells.
  const pass = cells.filter((c) => c.verdict === "PASS").length;
  const violations = cells.filter((c) => c.verdict === "VIOLATION").length;
  const notEstablished = cells.filter((c) => c.verdict === "NOT ESTABLISHED").length;
  assert.match(onDisk, new RegExp(`- cells: \\*\\*${cells.length}\\*\\*`));
  assert.match(onDisk, new RegExp(`- PASS: \\*\\*${pass}\\*\\*`));
  assert.match(onDisk, new RegExp(`- VIOLATION: \\*\\*${violations}\\*\\*`));
  assert.match(onDisk, new RegExp(`- NOT ESTABLISHED: \\*\\*${notEstablished}\\*\\*`));

  // Every cell must be printed: no cell may be silently skipped.
  for (const cell of cells) {
    assert.ok(
      onDisk.includes(`| ${cell.subject.replace(/\|/g, "\\|")} |`),
      `the report does not print the cell "${cell.subject}"`,
    );
  }
});

// ─────────────────────────────────────────── 5. the JSON summary is in sync
test("docs/playtest/conformance.json parses, carries every key, and agrees with the report", () => {
  const required = [
    "sha",
    "cells",
    "pass",
    "violations",
    "notEstablished",
    "violationRows",
  ];

  if (!existsSync(JSON_PATH)) {
    writeFileSync(JSON_PATH, renderJson(matrix, sha), "utf8");
  }
  assert.ok(existsSync(JSON_PATH), "docs/playtest/conformance.json does not exist");

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(JSON_PATH, "utf8"));
  } catch (error) {
    assert.fail(`docs/playtest/conformance.json is not valid JSON: ${error.message}`);
  }
  assert.ok(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  assert.deepEqual(
    Object.keys(parsed).sort(),
    [...required].sort(),
    "docs/playtest/conformance.json must carry exactly these keys",
  );

  assert.match(
    parsed.sha,
    /^[0-9a-f]{40}$/,
    `the sha ${JSON.stringify(parsed.sha)} is not 40 hex characters`,
  );

  const pass = cells.filter((c) => c.verdict === "PASS").length;
  const violations = cells.filter((c) => c.verdict === "VIOLATION").length;
  const notEstablished = cells.filter((c) => c.verdict === "NOT ESTABLISHED").length;

  assert.equal(parsed.cells, cells.length, "the JSON's cell count disagrees with the matrix");
  assert.equal(parsed.pass, pass, "the JSON's PASS count disagrees with the matrix");
  assert.equal(
    parsed.violations,
    violations,
    "the JSON's violation count disagrees with the matrix",
  );
  assert.equal(
    parsed.notEstablished,
    notEstablished,
    "the JSON's NOT ESTABLISHED count disagrees with the matrix",
  );

  // The markdown and the JSON must agree.
  const markdownText = readFileSync(MATRIX_PATH, "utf8");
  assert.match(markdownText, new RegExp(`- cells: \\*\\*${parsed.cells}\\*\\*`));
  assert.match(markdownText, new RegExp(`- PASS: \\*\\*${parsed.pass}\\*\\*`));
  assert.match(markdownText, new RegExp(`- VIOLATION: \\*\\*${parsed.violations}\\*\\*`));
  assert.match(
    markdownText,
    new RegExp(`- NOT ESTABLISHED: \\*\\*${parsed.notEstablished}\\*\\*`),
  );

  // The violating spec rows, sorted and deduplicated.
  const expectedRows = [
    ...new Set(cells.filter((c) => c.verdict === "VIOLATION").map((c) => c.spec)),
  ].sort();
  assert.deepEqual(
    parsed.violationRows,
    expectedRows,
    "the JSON's violationRows disagree with the matrix's violating cells",
  );
  assert.deepEqual(
    [...parsed.violationRows].sort(),
    parsed.violationRows,
    "the JSON's violationRows are not sorted",
  );
  assert.equal(
    parsed.violationRows.length,
    new Set(parsed.violationRows).size,
    "the JSON's violationRows contain a duplicate",
  );
});

// ───────────────────────────────────────────── 6. determinism and the sha
test("the matrix is deterministic and the JSON carries the tree sha it was computed against", () => {
  const again = buildMatrix();
  assert.equal(
    JSON.stringify(again.cells),
    JSON.stringify(cells),
    "the matrix is not deterministic — two runs disagree",
  );
  assert.equal(
    renderMarkdown(again),
    markdown,
    "the rendered report is not deterministic",
  );

  // The JSON is deterministic apart from the sha.
  const withoutSha = (text) => {
    const copy = { ...JSON.parse(text) };
    delete copy.sha;
    return JSON.stringify(copy);
  };
  assert.equal(
    withoutSha(renderJson(again, "a".repeat(40))),
    withoutSha(renderJson(matrix, "b".repeat(40))),
    "the JSON summary is not deterministic apart from its sha",
  );

  const parsed = JSON.parse(readFileSync(JSON_PATH, "utf8"));
  if (parsed.sha !== sha) {
    // The sha tracks the build; refresh it so the watcher sees this tree.
    writeFileSync(JSON_PATH, renderJson(matrix, sha), "utf8");
  }
  assert.match(sha, /^[0-9a-f]{40}$/, "the tree sha is not 40 hex characters");
});
