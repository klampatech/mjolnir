// tests/b42-target-ruleset.test.mjs
//
// B42 — the target ruleset is pinned, and it is declared once.
//
// The 2003–2004 Softnyx Korean Thor's Hammer era is the target. The
// declaration lives in docs/thors-hammer-1to1/target-ruleset.json; the spec,
// the tables and these tests read it, and the era's 2004 community guide is
// cited as an era witness only — never as a source of numbers.
//
// Criterion 5 is the anti-drift check: a row that carries a number from a
// later client (the Season-2 OpenBound remake, Season 1/2 World Champion)
// must say which version it is. A test that could never fail would be a
// weak gate, so the checker is also run on a synthetic bad row.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const DOCS = join(ROOT, "docs", "thors-hammer-1to1");
const TABLES = join(DOCS, "tables");
const TARGET_PATH = join(DOCS, "target-ruleset.json");
const SPEC_PATH = join(DOCS, "spec.md");
const CHECKER = join(ROOT, "scripts", "check-spec-rules.mjs");

const TARGET = JSON.parse(readFileSync(TARGET_PATH, "utf8"));
const SPEC = readFileSync(SPEC_PATH, "utf8");
const MOBILES_DOC = JSON.parse(readFileSync(join(TABLES, "mobiles.json"), "utf8"));
const ITEMS_DOC = JSON.parse(readFileSync(join(TABLES, "items.json"), "utf8"));
const WEATHER_DOC = JSON.parse(readFileSync(join(TABLES, "weather.json"), "utf8"));

/** Names are compared case-insensitively: the guide writes "Asate"/"Bunge Shot". */
const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, " ");
const sortedNorm = (xs) => xs.map(norm).sort();

/** Parse every rule table row from spec.md: [rule, value, prov, verdict]. */
function parseSpecRows(text) {
  const lines = text.split("\n");
  const rows = [];
  let i = 0;
  while (i < lines.length) {
    if (/^\|\s*Rule\s*\|\s*Value\s*\|\s*Prov\s*\|\s*Verdict\s*\|\s*$/.test(lines[i])) {
      i += 2; // header + separator
      while (i < lines.length && /^\|/.test(lines[i])) {
        const cells = lines[i].split("|").slice(1, -1).map((c) => c.trim());
        rows.push(cells);
        i++;
      }
      continue;
    }
    i++;
  }
  return rows;
}

// ---------------------------------------------------------------- 1. roster
test("the decoded sixteen equals the 2004 guide's sixteen, name for name; the guide is an era witness only", () => {
  const decoded = MOBILES_DOC.mobiles.map((m) => m.originalName);
  assert.equal(decoded.length, 16);
  assert.equal(new Set(decoded.map(norm)).size, 16, "duplicate name in the decoded roster");

  const witness = TARGET.witness;
  assert.ok(witness, "target-ruleset.json has no era witness");
  assert.match(witness.role, /era witness/i);
  assert.match(witness.role, /never\s+(?:as\s+)?a\s+source\s+of\s+numbers/i);
  assert.match(witness.citation, /GameFAQs/i);
  assert.match(witness.citation, /v1\.2/);
  assert.match(witness.citation, /2004/);

  assert.equal(witness.roster.length, 16, "the witness roster is not sixteen names");
  assert.deepEqual(
    sortedNorm(decoded),
    sortedNorm(witness.roster),
    "our decoded roster differs from the 2004 era witness's sixteen",
  );

  // The single declaration's roster must agree with both the decoded table
  // and the witness, in the declared typeId order.
  const declared = TARGET.roster;
  assert.equal(declared.length, 16);
  assert.deepEqual(declared.map((r) => r.typeId), [...Array(16).keys()]);
  assert.deepEqual(
    declared.map((r) => norm(r.originalName)),
    decoded.map(norm),
    "target-ruleset.json roster disagrees with tables/mobiles.json",
  );
  assert.deepEqual(
    sortedNorm(declared.map((r) => r.originalName)),
    sortedNorm(witness.roster),
  );

  // A witness of the era, not an authority for numbers: it carries names only.
  for (const key of Object.keys(witness)) {
    assert.ok(
      ["role", "citation", "roster", "items", "unnamedItemRecord"].includes(key),
      `the era witness carries unexpected field "${key}" — it must never be a source of numbers`,
    );
  }
});

// ---------------------------------------------------------------- 2. item set
test("the decoded item set equals the era's items, checked the same way", () => {
  const decoded = ITEMS_DOC.items;
  const witness = TARGET.witness;
  assert.ok(Array.isArray(witness.items) && witness.items.length > 0, "no era item list");

  // The guide's era items are the named ones. The one populated record with
  // no usable name ("1", recordIndex 12) is the documented unnamed slot,
  // not an era item the guide names.
  const unnamed = witness.unnamedItemRecord;
  assert.ok(unnamed, "the witness must document the unnamed populated record");
  const decodedNamed = decoded
    .filter((it) => !(it.recordIndex === unnamed.recordIndex && it.originalName === unnamed.originalName))
    .map((it) => it.originalName);
  const decodedUnnamed = decoded.filter(
    (it) => it.recordIndex === unnamed.recordIndex && it.originalName === unnamed.originalName,
  );
  assert.equal(decodedUnnamed.length, 1, "the unnamed record is not exactly one row");
  assert.equal(decodedNamed.length, witness.items.length);
  assert.deepEqual(
    sortedNorm(decodedNamed),
    sortedNorm(witness.items),
    "our decoded item set differs from the era witness's items",
  );

  // The declaration's item set agrees with the decoded table.
  assert.equal(TARGET.items.length, decoded.length);
  assert.deepEqual(
    TARGET.items.map((r) => [r.recordIndex, norm(r.originalName)]),
    decoded.map((r) => [r.recordIndex, norm(r.originalName)]),
    "target-ruleset.json items disagree with tables/items.json",
  );
});

// ---------------------------------------------------------------- 3. declared once
test("target-ruleset.json declares the target once and the spec, tables and tests all read it", () => {
  assert.equal(typeof TARGET.name, "string");
  assert.match(TARGET.name, /Thor's Hammer/);
  assert.equal(TARGET.era.window.from, "2003");
  assert.equal(TARGET.era.window.to, "2004");
  assert.match(TARGET.era.window.text, /2003.*2004/);
  assert.equal(TARGET.roster.length, 16);
  assert.match(TARGET.client.sha256, /^[0-9a-f]{64}$/);
  assert.equal(TARGET.client.name, "GunBound.gme");
  assert.equal(TARGET.client.sha256.length, 64);

  // The client hash is the one the oracle harness pins; a mismatch means
  // the declaration is describing a different binary.
  const r4 = JSON.parse(
    readFileSync(join(ROOT, "tools", "oracle", "captures", "r4-client-run-2026-12-28.json"), "utf8"),
  );
  assert.equal(TARGET.client.sha256, r4.artifact.sha256,
    "target-ruleset.json's client sha256 differs from the oracle capture's GunBound.gme");

  // The spec reads the declaration and states the same identity.
  const decision = SPEC.split(/^## The target ruleset/m)[1].split(/^## /m)[0];
  assert.ok(decision, "spec.md has no target-ruleset decision section");
  const decisionText = decision.replace(/\s+/g, " ");
  assert.ok(decisionText.includes(TARGET.name), "spec.md does not name the target from target-ruleset.json");
  assert.ok(decisionText.includes(TARGET.era.window.text), "spec.md does not state the era window");
  assert.ok(decisionText.includes(TARGET.client.sha256), "spec.md does not carry the client's SHA-256");
  assert.match(decisionText, /target-ruleset\.json/, "spec.md does not point at the declaration");
  assert.match(decisionText, /era witness/i);

  // Every table stamps the same declaration identity, read by the emitter
  // from target-ruleset.json (and hand-curated the same way for weather).
  const expectedRef = {
    declaration: "docs/thors-hammer-1to1/target-ruleset.json",
    name: TARGET.name,
    eraWindow: TARGET.era.window,
    clientSha256: TARGET.client.sha256,
  };
  for (const [label, doc] of [
    ["mobiles.json", MOBILES_DOC],
    ["items.json", ITEMS_DOC],
    ["weather.json", WEATHER_DOC],
  ]) {
    assert.deepEqual(doc.targetRuleset, expectedRef, `${label} does not read target-ruleset.json`);
  }
  // The declaration path named by the tables resolves to this file.
  assert.equal(TARGET_PATH, join(ROOT, expectedRef.declaration));
  // The tables' number rows still match the declared roster and item set.
  assert.deepEqual(
    MOBILES_DOC.mobiles.map((m) => [m.typeId, norm(m.originalName)]),
    TARGET.roster.map((r) => [r.typeId, norm(r.originalName)]),
  );
  assert.deepEqual(
    ITEMS_DOC.items.map((r) => [r.recordIndex, norm(r.originalName)]),
    TARGET.items.map((r) => [r.recordIndex, norm(r.originalName)]),
  );
});

// ---------------------------------------------------------------- 4. on the record
test("the decision is on the record in spec.md with its provenance and date; the spec checker passes", () => {
  assert.equal(TARGET.decision.date, "2026-12-28");
  assert.ok(TARGET.decision.provenance.length > 0);
  assert.match(
    TARGET.decision.provenance.join(" "),
    /artefact set/i,
    "the decision's provenance must name the one artefact set",
  );
  assert.match(TARGET.decision.provenance.join(" "), /witness/i);

  assert.match(
    SPEC,
    /## The target ruleset — decided 2026-12-28/,
    "spec.md does not carry the decision heading with its date",
  );
  const decision = SPEC.split(/^## The target ruleset/m)[1].split(/^## /m)[0];
  const decisionText = decision.replace(/\s+/g, " ");
  assert.match(decisionText, /Provenance \(recorded 2026-12-28\)/);
  assert.match(decisionText, /artefact set/i);
  assert.match(decisionText, /era witness/i);

  // Every rule row keeps a valid Prov and Verdict — run the real checker.
  const r = spawnSync(process.execPath, [CHECKER], { encoding: "utf8", timeout: 30_000 });
  assert.equal(r.status, 0, `scripts/check-spec-rules.mjs failed:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /rule row\(s\) across \d+ table\(s\) carry a Prov and a Verdict/);

  // And no decision or rule row silently lost its four-column shape.
  const rows = parseSpecRows(SPEC);
  assert.ok(rows.length > 80, `expected the spec's rule rows, found ${rows.length}`);
  const legalVerdicts = new Set(["fact", "adaptation", "measured", "ours"]);
  const legalProvs = new Set(["data", "asm", "proto", "port", "remake", "period", "ours"]);
  for (const cells of rows) {
    assert.equal(cells.length, 4, `a spec row has ${cells.length} cells: ${cells.join(" | ")}`);
    const [rule, value, prov, verdict] = cells;
    if (/\*\*unknown\*\*/.test(value) && prov === "—" && verdict === "—") continue;
    assert.ok(legalProvs.has(prov), `illegal Prov "${prov}" in row: ${rule}`);
    assert.ok(legalVerdicts.has(verdict), `illegal Verdict "${verdict}" in row: ${rule}`);
  }
});

// ---------------------------------------------------------------- 5. later versions labelled
/** Return the rows that carry a number from a later client without naming its version. */
function laterClientViolations(rows) {
  const checks = [
    { marker: /\bremake\b|\bopenbound\b|\bseason[\s-]?2\b/i, label: /season[\s-]?2/i, name: "Season 2" },
    { marker: /\bseason[\s-]?1\b/i, label: /season[\s-]?1/i, name: "Season 1" },
    { marker: /\bworld champion\b/i, label: /season[\s-]?1|season[\s-]?2|world champion/i, name: "Season 1/2 or World Champion" },
    { marker: /\blater\s+(?:client|version|balance)\b/i, label: /season[\s-]?1|season[\s-]?2|world champion/i, name: "the later version's name" },
  ];
  const problems = [];
  for (const cells of rows) {
    const rowText = cells.join(" | ");
    for (const { marker, label, name } of checks) {
      if (marker.test(rowText) && !label.test(rowText)) {
        problems.push(`later-client row must say "${name}": ${rowText}`);
      }
    }
  }
  return problems;
}

test("no row carries a number from a later client without saying which version it is", () => {
  // The target itself declares which versions are later.
  assert.ok(Array.isArray(TARGET.laterVersions) && TARGET.laterVersions.length > 0);
  for (const v of TARGET.laterVersions) {
    assert.equal(v.status, "later");
    assert.ok(v.versionLabel && v.versionLabel.length > 0, `later version ${v.id} has no version label`);
  }
  const laterIds = TARGET.laterVersions.map((v) => v.id);
  assert.ok(laterIds.includes("openbound-season-2"), "OpenBound (Season 2) is not declared later");
  assert.ok(laterIds.includes("world-champion-season-1"));
  assert.ok(laterIds.includes("world-champion-season-2"));
  assert.equal(TARGET.provenanceVersions.remake, "OpenBound (Season 2)");

  const rows = parseSpecRows(SPEC);
  const violations = laterClientViolations(rows);
  assert.deepEqual(violations, [], `unlabelled later-version numbers:\n${violations.join("\n")}`);

  // Every `remake` row must name the later version it comes from.
  const remakeRows = rows.filter((cells) => cells[2] === "remake");
  assert.ok(remakeRows.length > 0, "expected the remake-labelled spec rows");
  for (const cells of remakeRows) {
    assert.match(cells.join(" | "), /Season 2/, `remake row lacks its version: ${cells.join(" | ")}`);
  }

  // The checker is not vacuous: a row with a later-client Prov and no version
  // label must be reported.
  assert.ok(
    laterClientViolations([["Initial force", "0–25", "remake", "adaptation"]]).length > 0,
    "the later-version checker failed to flag a silent later-client row",
  );
  assert.ok(
    laterClientViolations([["Initial force", "0–25 (OpenBound, Season 2)", "remake", "adaptation"]]).length === 0,
    "the later-version checker flagged a properly labelled row",
  );
});
