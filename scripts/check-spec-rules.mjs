#!/usr/bin/env node
// scripts/check-spec-rules.mjs
//
// Every rule row in the spec must carry its provenance and its verdict.
//
// STANDING-RULES §The law: "Every rule you implement cites its provenance.
// spec.md carries a Prov and a Verdict per row. An implementation with no
// provenance is an invention." A row that quietly loses its verdict is a
// silent wrong answer — so the gate checks it.
//
// A row is valid when its Verdict is one of:
//     fact | adaptation | measured | ours
// or when the row is EXPLICITLY an open item — Value reads "**unknown**"
// and both Prov and Verdict are "—". An open item must LOOK open.
//
// Only tables whose header is exactly
//     | Rule | Value | Prov | Verdict |
// are checked. The art section and the appendix use different tables and
// are not rule tables.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const SPEC = join(HERE, "..", "docs", "thors-hammer-1to1", "spec.md");

const VERDICTS = new Set(["fact", "adaptation", "measured", "ours"]);
const PROVS = new Set(["data", "asm", "proto", "port", "remake", "period", "ours"]);

const lines = readFileSync(SPEC, "utf8").split("\n");

const problems = [];
let checked = 0;
let tables = 0;

let i = 0;
while (i < lines.length) {
  const header = lines[i];
  if (!/^\|\s*Rule\s*\|\s*Value\s*\|\s*Prov\s*\|\s*Verdict\s*\|\s*$/.test(header)) {
    i++;
    continue;
  }
  tables++;
  // The header must be followed by the separator row.
  if (!/^\|[\s|:-]+\|$/.test(lines[i + 1] || "")) {
    problems.push(`line ${i + 1}: a rule table has no separator row`);
    i++;
    continue;
  }
  i += 2;
  let rowNo = 0;
  while (i < lines.length && /^\|/.test(lines[i])) {
    rowNo++;
    const lineNo = i + 1;
    const cells = lines[i]
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    const [rule, value, prov, verdict] = cells;

    if (cells.length !== 4) {
      problems.push(`line ${lineNo}: a rule row has ${cells.length} cells, expected 4`);
      i++;
      continue;
    }
    if (!rule || rule === "—") {
      problems.push(`line ${lineNo}: a rule row has no rule text`);
      i++;
      continue;
    }

    const explicitlyOpen =
      /\*\*unknown\*\*|\*\*unknown\b/i.test(value) && prov === "—" && verdict === "—";

    if (explicitlyOpen) {
      // An open item may still name a route; it must not claim a verdict.
      checked++;
      i++;
      continue;
    }

    if (!VERDICTS.has(verdict)) {
      problems.push(
        `line ${lineNo}: verdict "${verdict}" is not one of ${[...VERDICTS].join(", ")}` +
          ` — rule: ${rule.slice(0, 70)}`,
      );
    }
    if (!PROVS.has(prov)) {
      problems.push(
        `line ${lineNo}: provenance "${prov}" is not one of ${[...PROVS].join(", ")}` +
          ` — rule: ${rule.slice(0, 70)}`,
      );
    }
    checked++;
    i++;
  }
}

if (tables === 0) {
  console.error("FAIL: no rule table was found in spec.md — the spec's shape changed.");
  process.exit(1);
}

if (problems.length) {
  console.error(`FAIL: ${problems.length} provenance problem(s) in spec.md:\n`);
  for (const p of problems) console.error("  " + p);
  process.exit(1);
}

console.log(`ok: ${checked} rule row(s) across ${tables} table(s) carry a Prov and a Verdict`);
