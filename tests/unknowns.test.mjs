// tests/unknowns.test.mjs
//
// B31 — close the remaining unknowns.
//
// Asserts each of U1, U2, U3, U5, U6, U7 has an explicit final state
// (CLOSED / ADAPTATION / STILL-OPEN), closed items carry value + artefact +
// second agreeing source, adaptation is labelled in spec.md, still-open items
// carry a reason and a next step, disagreements record both positions +
// winner + reason, spec provenance is consistent, and the tables stay 36/36.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const UNKNOWNS = join(ROOT, "docs", "thors-hammer-1to1", "unknowns.md");
const SPEC = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");

const unknowns = readFileSync(UNKNOWNS, "utf8");
const spec = readFileSync(SPEC, "utf8");

function sections() {
  const headings = [...unknowns.matchAll(/^## (U\d) — .*$/gm)];
  const out = {};
  for (let i = 0; i < headings.length; i += 1) {
    const start = headings[i].index;
    const end = i + 1 < headings.length ? headings[i + 1].index : unknowns.length;
    out[headings[i][1]] = unknowns.slice(start, end);
  }
  return out;
}

function statusLine(body) {
  const m = /\*\*Status:\*\* ([^\n]+)/.exec(body);
  assert.ok(m, "section has no **Status:** line");
  return m[1];
}

function finalState(body) {
  const status = statusLine(body);
  const tokens = ["CLOSED", "ADAPTATION", "STILL-OPEN"].filter((token) =>
    new RegExp(`\\b${token}\\b`).test(status),
  );
  assert.equal(tokens.length, 1, `ambiguous final state in status: ${status}`);
  return tokens[0];
}

function parseSpecTableRows() {
  const rows = [];
  // Parse every `| Rule | Value | Prov | Verdict |` table.
  const lines = spec.split("\n");
  let i = 0;
  while (i < lines.length) {
    if (!/^\|\s*Rule\s*\|\s*Value\s*\|\s*Prov\s*\|\s*Verdict\s*\|\s*$/.test(lines[i])) {
      i += 1;
      continue;
    }
    i += 2; // header + separator
    while (i < lines.length && lines[i].startsWith("|")) {
      const cells = lines[i].split("|").slice(1, -1).map((c) => c.trim());
      rows.push({ line: i + 1, cells });
      i += 1;
    }
  }
  return rows;
}

const sectionsMap = sections();
const SIX = ["U1", "U2", "U3", "U5", "U6", "U7"];

// ---------------------------------------------------------------- 1. explicit final state
test("every open unknown carries one explicit final state: CLOSED, ADAPTATION or STILL-OPEN", () => {
  for (const id of SIX) {
    assert.ok(sectionsMap[id], `unknowns.md has no ${id} section`);
    const state = finalState(sectionsMap[id]);
    assert.ok(["CLOSED", "ADAPTATION", "STILL-OPEN"].includes(state));
  }
  assert.equal(finalState(sectionsMap.U1), "STILL-OPEN");
  assert.equal(finalState(sectionsMap.U2), "STILL-OPEN");
  assert.equal(finalState(sectionsMap.U3), "STILL-OPEN");
  assert.equal(finalState(sectionsMap.U5), "STILL-OPEN");
  assert.equal(finalState(sectionsMap.U6), "STILL-OPEN");
  assert.equal(finalState(sectionsMap.U7), "ADAPTATION");
  // The already-closed items stay closed.
  assert.equal(finalState(sectionsMap.U4), "CLOSED");
  assert.equal(finalState(sectionsMap.U8), "CLOSED");
});

// ---------------------------------------------------------------- 2. CLOSED bar
test("each CLOSED item carries a value, an artefact and an agreeing second source (never wiki-only)", () => {
  for (const id of ["U4", "U8"]) {
    const body = sectionsMap[id];
    assert.equal(finalState(body), "CLOSED");
    for (const marker of ["**Value:**", "**Artefact:**", "**Second agreeing"]) {
      const idx = body.indexOf(marker);
      assert.ok(idx >= 0, `${id} missing ${marker}`);
      const after = body.slice(idx + marker.length).trim();
      assert.ok(after.length > 20, `${id} ${marker} is empty`);
    }
    // A wiki-only closed item is a FAIL: require a real artefact and second source.
    assert.ok(
      !/period|community wiki/i.test(
        body.slice(body.indexOf("**Artefact:**"), body.indexOf("**Second agreeing")),
      ),
      `${id} artefact must not be a community wiki`,
    );
  }
  assert.match(sectionsMap.U4, /characterdata\.dat/);
  assert.match(sectionsMap.U4, /tables\/mobiles\.json/);
  assert.match(sectionsMap.U4, /tests\/thors-hammer-tables\.mjs/);
  assert.match(sectionsMap.U4, /48/);
  assert.match(sectionsMap.U8, /SortTurnOrderByDelay/);
  assert.match(sectionsMap.U8, /strictly\s+less-than|strictly less-than/i);
  assert.match(sectionsMap.U8, /tests\/delay\.test\.mjs/);
});

// ---------------------------------------------------------------- 3. ADAPTATION labelled
test("every ADAPTATION item is labelled in spec.md with Verdict adaptation and its source", () => {
  // Only the six open items (U9 is excluded: "out of scope", no final state).
  const adaptationItems = SIX.filter(
    (id) => finalState(sectionsMap[id]) === "ADAPTATION",
  );
  assert.ok(adaptationItems.length > 0, "expected at least one ADAPTATION item");
  const rows = parseSpecTableRows().map((r) => r.cells);
  for (const id of adaptationItems) {
    const body = sectionsMap[id];
    const row = rows.find((cells) => /super shot has a lock after use/i.test(cells[0]));
    assert.ok(row, `${id}: no corresponding spec.md row for the SS lock`);
    assert.equal(row[3], "adaptation", `${id}: spec row must be adaptation`);
    assert.equal(row[2], "port", `${id}: spec Prov must name the faithful rewrite (port)`);
    assert.match(body, /spec\.md`?\s*§6/);
    assert.match(body, /faithful rewrite/i);
    assert.match(body, /guichafy\/gunbound-recomp/);
    assert.match(row[1], /faithful rewrite/i);
  }
});

// ---------------------------------------------------------------- 4. STILL-OPEN bar
test("each STILL-OPEN item carries why it could not be closed and its next step", () => {
  for (const id of SIX) {
    const body = sectionsMap[id];
    if (finalState(body) !== "STILL-OPEN") continue;
    const why = body.indexOf("**Why not closed:**");
    assert.ok(why >= 0, `${id}: missing **Why not closed:**`);
    const next = body.indexOf("**Next step:**");
    assert.ok(next >= 0, `${id}: missing **Next step:**`);
    const whyText = body.slice(why, next > why ? next : undefined);
    const nextEnd = body.indexOf("\n\n", next);
    const nextText = body.slice(next, nextEnd > next ? nextEnd : undefined);
    assert.ok(whyText.length > 60, `${id}: why-not-closed text is too thin`);
    assert.ok(nextText.length > 60, `${id}: next-step text is too thin`);
  }
});

// ---------------------------------------------------------------- 5. disagreements recorded
test("the Moon/Eclipse-vs-remake disagreement names both positions, the winner and the reason", () => {
  const start = unknowns.indexOf("### Recorded disagreements");
  assert.ok(start >= 0, "unknowns.md has no recorded-disagreements section");
  const block = unknowns.slice(start, unknowns.indexOf("\n---", start));
  assert.match(block, /Moon/);
  assert.match(block, /Eclipse/);
  assert.match(block, /weakness/i);
  assert.match(block, /protection/i);
  assert.match(block, /ignorance/i);
  assert.match(block, /mirror/i);
  assert.match(block, /Winner:\s*the original protocol/i);
  assert.match(block, /Reason:/i);
  assert.match(block, /original/i);
  assert.match(block, /protocol/i);
  // The known item-lock correction is recorded too.
  assert.match(block, /Item Lock/i);
  assert.match(block, /room feature/i);
});

// ---------------------------------------------------------------- 6. spec consistency
test("spec.md keeps four columns, legal verdicts, and no contradiction with the final states", () => {
  const rows = parseSpecTableRows();
  assert.ok(rows.length > 80);
  const legal = new Set(["fact", "adaptation", "measured", "ours"]);
  let openRows = 0;
  for (const { line, cells } of rows) {
    assert.equal(cells.length, 4, `spec line ${line}: expected 4 cells`);
    const [rule, value, prov, verdict] = cells;
    assert.ok(rule.length > 0, `spec line ${line}: empty rule`);
    const explicitlyOpen =
      /\*\*unknown\*\*/.test(value) && prov === "—" && verdict === "—";
    if (explicitlyOpen) {
      openRows += 1;
      continue;
    }
    assert.ok(legal.has(verdict), `spec line ${line}: illegal Verdict "${verdict}"`);
    assert.ok(
      ["data", "asm", "proto", "port", "remake", "period", "ours"].includes(prov),
      `spec line ${line}: illegal Prov "${prov}"`,
    );
  }
  assert.ok(openRows >= 1, "expected explicit open rows to remain labelled as open");

  // U7 ADAPTATION -> the SS-lock row is adaptation, never fact/ours.
  const ssLock = rows.find((r) => /super shot has a lock after use/i.test(r.cells[0]));
  assert.equal(ssLock.cells[3], "adaptation");

  // U1 STILL-OPEN -> the §10 rows are our interim implementation (ours), not
  // measured/fact claims of a recovered formula.
  for (const pattern of [
    /damage formula/i,
    /fall-damage rule/i,
    /death condition/i,
    /sudden death/i,
    /victory condition/i,
  ]) {
    const row = rows.find((r) => pattern.test(r.cells[0]));
    assert.ok(row, `missing §10 row ${pattern}`);
    assert.equal(row.cells[3], "ours", `U1 still-open row ${pattern} must stay ours`);
  }

  // U3/U5 STILL-OPEN -> the implementation row is ours and names U3, U5.
  const itemTermRow = rows.find((r) => /Our itemTerm implementation/i.test(r.cells[0]));
  assert.ok(itemTermRow);
  assert.equal(itemTermRow.cells[3], "ours");
  assert.match(itemTermRow.cells[1], /unknowns\.md\s*U3,\s*U5/);

  // U6 STILL-OPEN -> timeout effect is explicitly open, turn window is fact.
  const timeoutRow = rows.find((r) => /timeout-pass effect/i.test(r.cells[0]));
  assert.ok(timeoutRow);
  assert.match(timeoutRow.cells[1], /\*\*unknown\*\*/);
  const windowRow = rows.find((r) => /turn window is 400 ticks/i.test(r.cells[0]));
  assert.equal(windowRow.cells[3], "fact");

  // No `measured` row may exist while no item is CLOSED by measurement.
  assert.equal(rows.filter((r) => r.cells[3] === "measured").length, 0);
});

// ---------------------------------------------------------------- 7. tables
test("the tables still pass all 36 invariants and no table was changed in this bead", () => {
  const r = spawnSync(process.execPath, ["tests/thors-hammer-tables.mjs"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60_000,
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /36\/36 checks passed/);
  assert.ok(existsSync(join(ROOT, "tools", "emit-tables.py")));
  const emit = readFileSync(join(ROOT, "tools", "emit-tables.py"), "utf8");
  assert.match(emit, /tables/);

  let changed = null;
  try {
    changed = execFileSync(
      "git",
      ["diff", "--name-only", "origin/main...HEAD", "--", "docs/thors-hammer-1to1/tables"],
      { cwd: ROOT, encoding: "utf8" },
    )
      .split("\n")
      .filter(Boolean);
  } catch {
    changed = null;
  }
  if (changed) {
    assert.deepEqual(changed, [], "B31 must not change a table without regenerating it");
  }
});
