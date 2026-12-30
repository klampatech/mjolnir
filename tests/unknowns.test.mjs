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
  // B38 mined U1, U3, U5 and U6 from the decompilation; U2 is the
  // third-party emulator's rule and is an adaptation; U7 stays adaptation.
  assert.equal(finalState(sectionsMap.U1), "CLOSED");
  assert.equal(finalState(sectionsMap.U2), "ADAPTATION");
  assert.equal(finalState(sectionsMap.U3), "CLOSED");
  assert.equal(finalState(sectionsMap.U5), "CLOSED");
  assert.equal(finalState(sectionsMap.U6), "CLOSED");
  assert.equal(finalState(sectionsMap.U7), "ADAPTATION");
  // The already-closed items stay closed.
  assert.equal(finalState(sectionsMap.U4), "CLOSED");
  assert.equal(finalState(sectionsMap.U8), "CLOSED");
});

// ---------------------------------------------------------------- 2. CLOSED bar
test("each CLOSED item carries a value, an artefact and a single-source/second-source statement (never wiki-only)", () => {
  for (const id of ["U1", "U3", "U4", "U5", "U6", "U8"]) {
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
  // B38's mined items are single-source: the artefact is a decompiled file
  // with its sha256 and the R2 capture; a second source is recorded as
  // absent without reopening them.
  for (const id of ["U1", "U3", "U5", "U6"]) {
    const body = sectionsMap[id];
    assert.match(body, /single-source/i, `${id} must say single-source`);
    assert.match(body, /r2-mined-decompilation-2026-12-28\.json/, `${id} must name the R2 capture`);
    assert.match(body, /sha256/i, `${id} must record the artefact hash`);
  }
});

// ---------------------------------------------------------------- 3. ADAPTATION labelled
test("every ADAPTATION item is labelled in spec.md with Verdict adaptation and its source", () => {
  // Only the six open items (U9 is excluded: "out of scope", no final state).
  const adaptationItems = SIX.filter(
    (id) => finalState(sectionsMap[id]) === "ADAPTATION",
  );
  assert.deepEqual(adaptationItems.sort(), ["U2", "U7"]);
  const rows = parseSpecTableRows().map((r) => r.cells);

  // U7 — the SS lock, from the faithful rewrite (port).
  const u7 = sectionsMap.U7;
  const ssLock = rows.find((cells) => /super shot has a lock after use/i.test(cells[0]));
  assert.ok(ssLock, "U7: no corresponding spec.md row for the SS lock");
  assert.equal(ssLock[3], "adaptation");
  assert.equal(ssLock[2], "port");
  assert.match(u7, /spec\.md`?\s*§6/);
  assert.match(u7, /faithful rewrite/i);
  assert.match(u7, /guichafy\/gunbound-recomp/);
  assert.match(ssLock[1], /faithful rewrite/i);

  // U2 — every U2 row in spec.md is adaptation and names the emulator.
  const u2 = sectionsMap.U2;
  assert.match(u2, /adaptation/i);
  assert.match(u2, /jglim\/gunbound-server/);
  assert.match(u2, /reimplementation/i);
  assert.match(u2, /original server binary/i);
  const u2Rows = rows.filter((cells) =>
    /sudden death|gold in the original|sudden-death, gold and item-lock|item lock/i.test(cells[0]),
  );
  assert.ok(u2Rows.length >= 3, "expected U2's spec rows");
  for (const row of u2Rows) {
    assert.equal(row[3], "adaptation", `U2 row must be adaptation: ${row[0]}`);
    assert.match(row[1], /jglim\/gunbound-server/, `U2 row must name the emulator: ${row[0]}`);
    assert.match(row[1], /adaptation/i, `U2 row must say adaptation: ${row[0]}`);
  }
  // §8.1's protocol bitmask comes only from the emulator: adaptation, not fact.
  const bitLines = spec
    .split("\n")
    .filter((line) => /^\|\s*1<<\d+/.test(line));
  assert.ok(bitLines.length >= 8, `expected §8.1 bit rows, got ${bitLines.length}`);
  for (const line of bitLines) {
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    assert.equal(cells[3], "adaptation", `emulator-sourced bit row must be adaptation: ${line}`);
    assert.match(cells[1], /jglim\/gunbound-server/);
  }
});

// ---------------------------------------------------------------- 4. STILL-OPEN bar
test("each STILL-OPEN item carries why it could not be closed and its next step", () => {
  let openCount = 0;
  for (const id of SIX) {
    const body = sectionsMap[id];
    if (finalState(body) !== "STILL-OPEN") continue;
    openCount += 1;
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
  // B38 mined all five previously open items (U1/U3/U5/U6 CLOSED; U2
  // ADAPTATION named as adaptation), so none of the six stays STILL-OPEN.
  assert.equal(openCount, 0, "no U1/U2/U3/U5/U6/U7 item is STILL-OPEN after B38");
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

  // U1 CLOSED (client half mined) -> the damage, fall/drown and death rows
  // are measured from R2; the false-angle multiplier and victory stay ours;
  // sudden death is the emulator adaptation.
  for (const pattern of [/damage formula/i, /fall\/drown rule/i, /death condition/i]) {
    const row = rows.find((r) => pattern.test(r.cells[0]));
    assert.ok(row, `missing §10 row ${pattern}`);
    assert.equal(row.cells[3], "measured", `U1 mined row ${pattern} must be measured`);
    assert.equal(row.cells[2], "asm");
    assert.match(row.cells[1], /captures\/r2-mined-decompilation-2026-12-28\.json/);
    assert.match(row.cells[1], /single-source/i);
  }
  const falseAngleRow = rows.find((r) => /false-angle damage multiplier/i.test(r.cells[0]));
  assert.equal(falseAngleRow.cells[3], "ours");
  const suddenRow = rows.find((r) => /^Sudden death$/i.test(r.cells[0]));
  assert.equal(suddenRow.cells[3], "adaptation");
  assert.match(suddenRow.cells[1], /jglim\/gunbound-server/);

  // U3/U5 CLOSED -> the itemTerm rows are measured from R2; our
  // implementation row stays ours and names U3, U5.
  const itemTermRule = rows.find((r) => /^`itemTerm` comes from/i.test(r.cells[0]));
  assert.ok(itemTermRule);
  assert.equal(itemTermRule.cells[3], "measured");
  assert.match(itemTermRule.cells[1], /Peek\(mobile\+0x989c\)/);
  assert.match(itemTermRule.cells[1], /captures\/r2-mined-decompilation-2026-12-28\.json/);
  const quantityRow = rows.find((r) => /quantity − 3 × attribute/i.test(r.cells[0]));
  assert.ok(quantityRow);
  assert.equal(quantityRow.cells[3], "measured");
  assert.match(quantityRow.cells[1], /does \*\*not\*\* multiply|does not multiply/i);
  const itemTermRow = rows.find((r) => /Our itemTerm implementation/i.test(r.cells[0]));
  assert.ok(itemTermRow);
  assert.equal(itemTermRow.cells[3], "ours");
  assert.match(itemTermRow.cells[1], /unknowns\.md\s*U3,\s*U5/);

  // U6 CLOSED -> the timeout pass is measured, the turn window is measured.
  const timeoutRow = rows.find((r) => /When the turn window expires/i.test(r.cells[0]));
  assert.ok(timeoutRow);
  assert.equal(timeoutRow.cells[3], "measured");
  assert.match(timeoutRow.cells[1], /0xffffffff/);
  assert.match(timeoutRow.cells[1], /captures\/r2-mined-decompilation-2026-12-28\.json/);
  const windowRow = rows.find((r) => /turn window is 400 ticks/i.test(r.cells[0]));
  assert.equal(windowRow.cells[3], "measured");
  assert.match(windowRow.cells[1], /\b20\b/);
  assert.match(windowRow.cells[1], /0x32/);

  // B38's mined rows carry `measured`; every measured row names its capture.
  const measured = rows.filter((r) => r.cells[3] === "measured");
  assert.ok(measured.length >= 4, "expected B38's measured rows");
  for (const r of measured) {
    assert.match(r.cells[1], /captures\/[A-Za-z0-9._-]+\.json/, `measured row must name a capture: ${r.cells[0]}`);
  }
});

// ---------------------------------------------------------------- 7. tables
test("the tables still pass all 36 invariants and no table data was changed silently", () => {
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
    // B42 adds the one `targetRuleset` declaration block (read from
    // target-ruleset.json) to every table. That metadata may change with a
    // regenerated emitter; the numbered rows must not drift silently.
    for (const path of changed) {
      const oldDoc = JSON.parse(
        execFileSync("git", ["show", `origin/main:${path}`], {
          cwd: ROOT,
          encoding: "utf8",
        }),
      );
      const newDoc = JSON.parse(readFileSync(join(ROOT, path), "utf8"));
      assert.ok(newDoc.targetRuleset, `${path}: table changed without the targetRuleset declaration`);
      delete oldDoc.targetRuleset;
      delete newDoc.targetRuleset;
      // A table's PROVENANCE LABEL is a claim ABOUT the data, not the data
      // itself. weather.json's `serverProtocolEffects` label was corrected on
      // 2026-12-30 — the bit-to-name mapping rests on two reimplementations
      // agreeing with each other and no ported client code tests bit 17 — and
      // a claim our own research has shown to be overstated has to be
      // correctable in a PR, or the table can only ever be wrong. B42 did
      // the same for the `targetRuleset` block, with the same reasoning. The
      // DATA stays pinned: the mask bits and the named effects are compared
      // exactly, so a number cannot drift quietly.
      for (const doc of [oldDoc, newDoc]) {
        if (doc.serverProtocolEffects) {
          delete doc.serverProtocolEffects.provenance;
          delete doc.serverProtocolEffects.source;
          delete doc.serverProtocolEffects.note;
        }
      }
      assert.deepEqual(
        newDoc,
        oldDoc,
        `${path}: table data changed — regenerate it with tools/emit-tables.py`,
      );
    }
  }
});
