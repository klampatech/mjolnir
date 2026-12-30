// tests/b100-gravity-90-count.test.mjs — B100: the gravity-90 count.
//
// Criterion 1: the reference's decoded characterdata.dat gives gravity 90 to
// three mobiles (typeIds 1 Mage, 7 Lightning, 13 Dragon) — ours: Sable,
// Zephyr, Wyrm.
// Criterion 2/3: the spec's §4 row 6 is corrected to three and names OUR
// mobiles, keeping Prov data and Verdict fact.
// Criterion 4: the conformance matrix asserts the settled count (`=== 3`,
// never weakened to `>= 2`) and reports ZERO violations for §4 row 6.
// Criterion 5: the committed conformance report says zero violations.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { MOBILE_RENAMES } from "../shared/data.js";
import { buildMatrix, parseSpec } from "../scripts/conformance-report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SPEC_PATH = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables", "mobiles.json");
const REPORT_PATH = join(ROOT, "scripts", "conformance-report.mjs");
const MATRIX_PATH = join(ROOT, "docs", "playtest", "conformance-matrix.md");
const JSON_PATH = join(ROOT, "docs", "playtest", "conformance.json");

const mobiles = JSON.parse(readFileSync(TABLES, "utf8")).mobiles;
const specText = readFileSync(SPEC_PATH, "utf8");

test("B100.1 the reference-settled gravity-90 mobiles are three: Sable, Zephyr, Wyrm", () => {
  const g90 = mobiles.filter((m) => m.gravity === 90);
  assert.deepEqual(
    g90.map((m) => m.typeId),
    [1, 7, 13],
    "the gravity-90 typeIds changed; the reference's count was settled as three",
  );
  assert.deepEqual(
    g90.map((m) => MOBILE_RENAMES[m.typeId].ourName),
    ["Sable", "Zephyr", "Wyrm"],
  );
});

test("B100.2 spec §4 row 6 says three and names our mobiles, with Prov data and Verdict fact", () => {
  const row = parseSpec(specText).find((r) => r.section === "4" && r.rowNo === 6);
  assert.ok(row, "spec.md §4 row 6 is missing");
  assert.equal(row.rule, "Three mobiles have gravity 90");
  assert.equal(row.value, "Sable, Zephyr, Wyrm");
  assert.equal(row.prov, "data");
  assert.equal(row.verdict, "fact");
  assert.ok(!/\b(Lightning|Dragon)\b/.test(row.value), "row 6 still names the reference's mobiles");
});

test("B100.3 the conformance matrix asserts === 3 and reports ZERO violations for §4 row 6", () => {
  const source = readFileSync(REPORT_PATH, "utf8");
  assert.match(source, /g90\.length === 3/);
  assert.doesNotMatch(source, /g90\.length\s*>=/, "the assertion must not be weakened to >= 2");

  const cells = buildMatrix().cells;
  const row6 = cells.filter((c) => c.spec === "spec.md §4 row 6");
  assert.ok(row6.length > 0, "no matrix cell cites §4 row 6");
  assert.deepEqual(
    row6.filter((c) => c.verdict === "VIOLATION"),
    [],
    "§4 row 6 still has a violating cell",
  );
  const cell = cells.find((c) => c.subject === "three mobiles have gravity 90");
  assert.ok(cell, "the gravity-90 cell is missing");
  assert.equal(cell.verdict, "PASS");
  assert.equal(cell.expected, "3");
  assert.equal(cell.observed, "3 (Sable, Zephyr, Wyrm)");
});

test("B100.4 the committed conformance report says zero violations", () => {
  const summary = JSON.parse(readFileSync(JSON_PATH, "utf8"));
  assert.equal(summary.violations, 0);
  assert.deepEqual(summary.violationRows, []);
  const markdown = readFileSync(MATRIX_PATH, "utf8");
  assert.match(markdown, /- VIOLATION: \*\*0\*\*/);
});
