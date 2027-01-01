// tests/b138-matrices-carry-new-bars.test.mjs — B138: the matrices carry a
// row for each of Kyle's new bars.
//
// The bar is the two generated reports. This test pins that the committed
// reports carry the new rows and families (measured in a real browser / the
// deployed tree), that the spec rows behind the conformance cells carry a
// Prov and a Verdict, and that the bar watcher's derivation names them.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseSpec } from "../scripts/conformance-report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

const CONF_MD = read("docs/playtest/conformance-matrix.md");
const CONF_JSON = JSON.parse(read("docs/playtest/conformance.json"));
const PLAY_MD = read("docs/playtest/playtest-matrix.md");
const PLAY_JSON = JSON.parse(read("docs/playtest/playtest.json"));
const PLAY_DATA = JSON.parse(read("docs/playtest/playtest-matrix.json"));
const BARS = read("ops/watchdog/mjolnir-bar-watch.sh");

test("B138.1 the conformance matrix carries the three new rule-like families, with cells and no violations", () => {
  const families = [
    "Interface — the angle readout's band colour (B133)",
    "Interface — the character-select tint (B134)",
    "Interface — the battle frame's geometry (B131)",
  ];
  for (const family of families) {
    const start = CONF_MD.indexOf(`## ${family}`);
    assert.ok(start >= 0, `conformance matrix is missing the family "${family}"`);
    const end = CONF_MD.indexOf("\n## ", start + 1);
    const section = CONF_MD.slice(start, end < 0 ? undefined : end);
    assert.match(section, /\| PASS \|/, `${family} has no PASS cells`);
    assert.doesNotMatch(section, /\| VIOLATION \|/, `${family} has a VIOLATION cell`);
  }
  assert.equal(CONF_JSON.violations, 0, "zero violations in the conformance matrix");
  assert.deepEqual(CONF_JSON.violationRows, []);
  assert.ok(CONF_JSON.cells > 2100, `expected the new cells, got ${CONF_JSON.cells}`);
  assert.equal(
    CONF_JSON.cells,
    CONF_JSON.pass + CONF_JSON.violations + CONF_JSON.notEstablished,
  );
});

test("B138.2 the spec rows behind the new conformance cells carry a Prov and a Verdict", () => {
  const rows = parseSpec(read("docs/thors-hammer-1to1/spec.md")).filter(
    (r) => r.section === "12.1",
  );
  assert.ok(rows.length >= 6, `expected the §12.1 interface rules, got ${rows.length}`);
  const legalProv = new Set(["data", "asm", "proto", "port", "remake", "period", "ours"]);
  const legalVerdict = new Set(["fact", "adaptation", "measured", "ours"]);
  for (const row of rows) {
    assert.ok(legalProv.has(row.prov), `§12.1 row "${row.rule}" has Prov ${row.prov}`);
    assert.ok(
      legalVerdict.has(row.verdict),
      `§12.1 row "${row.rule}" has Verdict ${row.verdict}`,
    );
  }
  const subjects = [
    "coloured by the true-angle band",
    "tinted by the picked mobile's own accent",
    "scales on the contain fit",
    "backing store follows the frame",
  ];
  for (const subject of subjects) {
    const row = rows.find((r) => r.rule.includes(subject));
    assert.ok(row, `§12.1 has no rule row for ${subject}`);
    assert.ok(
      CONF_MD.includes(`spec.md §12.1 row ${row.rowNo}`),
      `conformance matrix has no cell citing §12.1 row ${row.rowNo} (${subject})`,
    );
  }
  const cited = [...CONF_MD.matchAll(/spec\.md §12\.1 row (\d+)/g)].map((m) => m[1]);
  assert.ok(
    new Set(cited).size >= 6,
    `expected all six §12.1 rows cited by cells, got ${new Set(cited).size}`,
  );
});

test("B138.3 the browser playtest matrix carries a measured row for each new player-visible bar", () => {
  const expected = {
    P47: ["b132_probe.py", "walk animation", "leg", "tread", "wheel"],
    P48: ["b130_probe.py", "pause", "settings", "opaque", "HUD"],
    P49: ["b131_probe.py", "fills the window", "HUD frame", "canvas backing store"],
    P50: ["b133_probe.py", "angle readout", "accent.heal", "accent.danger"],
    P51: ["b134_probe.py", "character-select", "accent", "distinct"],
    P52: ["b135_probe.py", "parallax", "backgrounds move", "pixels"],
    P53: ["b135_probe.py", "particles", "lighting", "Reduce motion"],
    P54: ["b136_probe.py", "icons", "accessible names", "power gauge"],
    P55: ["b129_probe.py", "join state", "you tag", "inert"],
  };
  for (const [pid, terms] of Object.entries(expected)) {
    const m = PLAY_MD.match(new RegExp(`^\\| ${pid} \\| (.*?) \\| \\*\\*(TRUE|FALSE|NOT ESTABLISHED)\\*\\* \\| (.*?) \\|$`, "m"));
    assert.ok(m, `playtest matrix is missing ${pid}`);
    assert.equal(m[2], "TRUE", `${pid} is ${m[2]}`);
    const rowText = `${m[1]} ${m[3]}`;
    for (const term of terms) {
      const probe = term.endsWith("_probe.py");
      assert.ok(
        (probe ? m[3] : rowText).includes(term),
        `${pid} does not name ${term}`,
      );
    }
  }
  assert.equal(PLAY_JSON.propositions, 55, "55 propositions after B138");
  assert.equal(PLAY_JSON.false, 0, "zero FALSE propositions");
  assert.equal(PLAY_JSON.propositions, PLAY_JSON.true + PLAY_JSON.false + PLAY_JSON.notEstablished);
  assert.ok(PLAY_JSON.sha && /^[0-9a-f]{40}$/.test(PLAY_JSON.sha));
  assert.ok(
    PLAY_MD.includes(`- Commit: \`${PLAY_JSON.sha}\``),
    "the markdown commit agrees with playtest.json",
  );
  const phases = PLAY_DATA.phases || {};
  const iface = phases.interface || {};
  for (const key of ["b129", "b130", "b131", "b132", "b133", "b134", "b135", "b136"]) {
    assert.ok(iface[key], `playtest-matrix.json carries no measured interface phase for ${key}`);
  }
});

test("B138.4 the bar watcher requires and names the new rows and families", () => {
  for (const pid of ["P46", "P47", "P48", "P49", "P50", "P51", "P52", "P53", "P54", "P55"]) {
    assert.ok(BARS.includes(`"${pid}":`), `bar derivation does not require ${pid}`);
  }
  for (const pid of ["P47", "P48", "P49", "P50", "P51", "P52", "P53", "P54", "P55"]) {
    assert.ok(BARS.includes(`(${pid})`), `bar notification does not name ${pid}`);
  }
  assert.ok(
    BARS.includes("(playtest matrix P46)"),
    "bar notification does not name P46",
  );
  for (const family of [
    "Interface — the angle readout's band colour (B133)",
    "Interface — the character-select tint (B134)",
    "Interface — the battle frame's geometry (B131)",
  ]) {
    assert.ok(BARS.includes(family), `bar derivation does not require the family "${family}"`);
  }
});
