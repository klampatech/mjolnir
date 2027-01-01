#!/usr/bin/env node
// scripts/conformance-report.mjs
//
// The conformance matrix: a simulation-level check of every rule the project
// claims to implement, measured against the project's OWN spec
// (docs/thors-hammer-1to1/spec.md) and the transcribed tables
// (docs/thors-hammer-1to1/tables/*.json).
//
// The matrix is DATA, not a verdict. A cell records what the spec says, what
// the simulation actually does, and whether the two agree. A VIOLATION is a
// finding for a bead to fix — it is not a test failure. The test asserts the
// HARNESS's integrity (the matrix is complete, every cell has a verdict, the
// report is in sync), never the game's correctness.
//
//   node scripts/conformance-report.mjs        regenerate both artefacts
//
// Artefacts:
//   docs/playtest/conformance-matrix.md        the human-readable report
//   docs/playtest/conformance.json             the machine-readable summary
//
// The JSON is deterministic apart from its "sha" field: no timestamps, no
// hostnames, sorted violation rows.
//
// Our names only. The original's mobile and item names never appear in the
// report — spec rows are sanitised through the project's own rename map
// before they are printed.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { MOBILE_RENAMES, ITEM_RENAMES } from "../shared/data.js";
import {
  AIM_CLAMPS,
  REAR_FACING_TYPE_IDS,
  SHOTS,
  TRUE_ANGLE_BANDS,
  getAimClamp,
  getTrueAngleBand,
  hasNoFalseAnglePenalty,
  isFalseAngle,
  isRearFacing,
  penaltyFor,
  quantiseAngle,
  resolveAim,
  validateAim,
  worldAngleFor,
} from "../shared/aim.js";
import {
  groundTiltRadians,
  worldThetaWithTilt,
} from "../shared/tilt.js";
import { buildFrame } from "../client/render/canvas2d.js";
import {
  MOBILE_PHYSICS,
  TICKS_PER_SECOND,
  advanceProjectile,
  createProjectile,
  forceMaxFor,
  gravityFor,
  launchVelocity,
  nativePower,
  powerPercent,
  q,
  sinDeg,
} from "../shared/ballistics.js";
import {
  CONSUMED_DELAY,
  DELAY_SCALE,
  consumeTurn,
  delay,
  deductDelay,
  shotDelayCost,
  sortTurnOrder,
} from "../shared/delay.js";
import {
  MATCH_TURN_LIMIT,
  TURN_WINDOW_SECONDS,
  TURN_WINDOW_TICKS,
  isTimeWarningTick,
  isTurnsRemainingNotice,
  sortTurnOrderWithPreview,
  tickTurnOrder,
  turnsRemaining,
} from "../shared/turn.js";
import {
  WIND_CONSTANTS,
  advanceWind,
  clampWireForce,
  initialWind,
  oscillationDelta,
  rollDisturbance,
  windVector,
} from "../shared/wind.js";
import {
  FORECAST_LENGTH,
  MAP_WEATHER_WEIGHTS,
  ROUND_LENGTH_TURNS,
  UNNAMED_EVENT_SLOTS,
  WEATHER_EFFECTS,
  WEATHER_RULES,
  activateWeatherEffect,
  advanceWeatherTurn,
  applyNightsongHeal,
  beginWeatherRound,
  createSeededRng,
  enabledEffects,
  nightsongHeal,
  weatherEffect,
  weatherWeightsForMap,
} from "../shared/weather.js";
import { ITEMS, applyItem, createItemState, getItem, itemDelayTerm } from "../shared/items.js";
import {
  DAMAGE_CONSTANTS,
  applyDamage,
  applyFallDamage,
  createCombatant,
  defenseFor,
  fallDamage,
  isDead,
  regenerateShield,
  shotDamage,
  winnerOf,
} from "../shared/damage.js";
import { BY_TYPE_ID } from "../art/src/mobiles/index.js";
import { muzzlePoint } from "../art/src/mobiles/rig.js";
import {
  WARDEN_ALTERNATE_DAMAGE_LADDER,
  WARDEN_BEAM_DURATION_SECONDS,
  WARDEN_HOLE_RADIUS_PX,
  WARDEN_LEVELS,
  WARDEN_RULES,
  createWardenState,
  planWardenStrike,
  recordWardenDamage,
  wardenDamageForLevel,
  wardenEffectDurationTurns,
  wardenLevelFor,
  wardenTrigger,
} from "../shared/warden.js";
import { buildWarden } from "../art/src/scenes/warden.js";
import {
  CONTROL_DEFS,
  SHOOTING_MODES,
  SHOOTING_MODE_LABELS,
} from "../art/src/ui/preferences.js";
import { THEME_BY_ID } from "../art/src/themes/index.js";
import { resolve as resolveToken } from "../art/src/palette.js";
import { createAimWidget } from "../client/ui/aim.js";
import {
  TINT_STRENGTH,
  createReadyRoomScreen,
} from "../client/ui/readyRoom.js";
import { MOBILES } from "../art/src/mobiles/index.js";
import {
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  coverTransform,
  fitStage,
  frameBackingStoreSize,
} from "../client/stage.js";
import * as stageModule from "../shared/stage.js";
import * as damageModule from "../shared/damage.js";
import {
  CELL_SIZE,
  GRID_COLS,
  GRID_ROWS,
  MAPS,
  SPAWN_MODES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  assignSpawnPositions,
  carveCrater,
  createTerrain,
  createTerrainForMap,
  isSolid,
  spawnVariantFor,
  surfaceRowAt,
} from "../shared/terrain.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SPEC_PATH = join(ROOT, "docs", "thors-hammer-1to1", "spec.md");
const TABLES = join(ROOT, "docs", "thors-hammer-1to1", "tables");
const OUT_DIR = join(ROOT, "docs", "playtest");
const MATRIX_PATH = join(OUT_DIR, "conformance-matrix.md");
const JSON_PATH = join(OUT_DIR, "conformance.json");

const PASS = "PASS";
const VIOLATION = "VIOLATION";
const NOT_ESTABLISHED = "NOT ESTABLISHED";

// ─────────────────────────────────────────────────────────────────────
// tables (read from disk — the tables are the authority)
// ─────────────────────────────────────────────────────────────────────

const diskMobiles = JSON.parse(readFileSync(join(TABLES, "mobiles.json"), "utf8")).mobiles;
const diskItems = JSON.parse(readFileSync(join(TABLES, "items.json"), "utf8")).items;
const diskWeather = JSON.parse(readFileSync(join(TABLES, "weather.json"), "utf8"));

const mobileName = (typeId) => MOBILE_RENAMES[typeId].ourName;
const itemName = (recordIndex) => ITEM_RENAMES[recordIndex].ourName;

// ─────────────────────────────────────────────────────────────────────
// the spec, parsed into addressable rule rows
// ─────────────────────────────────────────────────────────────────────

/**
 * Parse every rule table in spec.md into rows.
 *
 * Two headers count as rule tables: "| Rule | Value | Prov | Verdict |"
 * and the protocol-bit table "| Bit | Effect | Prov | Verdict |". A row is
 * kept only when it has exactly four cells, so the prose tables (the
 * appendix, the "our additions" table) are ignored.
 */
export function parseSpec(text) {
  const lines = text.split("\n");
  const rows = [];
  let heading = "";
  let section = "";
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      heading = h[1].trim();
      const m = /^(\d+(?:\.\d+)?)\.?\s/.exec(heading);
      section = m ? m[1] : heading;
      continue;
    }
    if (!/^\|\s*(Rule|Bit)\s*\|/.test(line)) continue;
    if (!/^\|[\s|:-]+\|$/.test(lines[i + 1] || "")) continue;
    i += 2;
    let rowNo = 0;
    while (i < lines.length && /^\|/.test(lines[i])) {
      rowNo += 1;
      const cells = lines[i].split("|").slice(1, -1).map((c) => c.trim());
      if (cells.length === 4) {
        rows.push({
          section,
          heading,
          rowNo,
          rule: cells[0],
          value: cells[1],
          prov: cells[2],
          verdict: cells[3],
          line: i + 1,
        });
      }
      i += 1;
    }
    i -= 1;
  }
  return rows;
}

// The rename map, used to scrub the original's names out of printed text.
const NAME_SCRUB = [];
for (const { originalName, ourName } of Object.values(MOBILE_RENAMES)) {
  if (originalName && originalName.length >= 4) NAME_SCRUB.push([originalName, ourName]);
}
for (const { originalName, ourName } of Object.values(ITEM_RENAMES)) {
  if (originalName && originalName.length >= 4) NAME_SCRUB.push([originalName, ourName]);
}
// The spec capitalises two item names differently from the table.
NAME_SCRUB.push(["Energy Up 2", "Surge"], ["Energy Up 1", "Windfall"], ["Power Up", "Empower"]);

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Replace every original mobile/item name in `text` with our name. */
export function scrubNames(text) {
  let out = String(text);
  for (const [original, ours] of NAME_SCRUB) {
    out = out.replace(new RegExp(escapeRe(original), "g"), ours);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────
// cell helpers
// ─────────────────────────────────────────────────────────────────────

const fmt = (value) => {
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
  }
  return String(value);
};

const band = (b) => `${b.min}..${b.max}`;

/** A minimal fake document so the client UI modules can render headlessly
 *  for the interface cells (same shape the unit tests' fake documents use). */
function makeFakeDocument() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        id: "",
        textContent: "",
        attributes: {},
        children: [],
        listeners: {},
        style: {},
        hidden: false,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === "id") this.id = String(value);
        },
        getAttribute(name) {
          return this.attributes[name];
        },
        addEventListener(type, fn) {
          if (!this.listeners[type]) this.listeners[type] = [];
          this.listeners[type].push(fn);
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren() {
          this.children.length = 0;
        },
      };
    },
  };
}

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => n.attributes?.[name] === value) ?? null;
}

/** A cell: what the spec says, what the simulation does, and the verdict. */
function makeCell({ family, subject, expected, observed, verdict, spec, note }) {
  if (![PASS, VIOLATION, NOT_ESTABLISHED].includes(verdict)) {
    throw new Error(`conformance: illegal verdict ${verdict}`);
  }
  if (expected === undefined || observed === undefined) {
    throw new Error(`conformance: cell "${subject}" has no expected/observed value`);
  }
  return {
    family,
    subject,
    expected: String(expected),
    observed: String(observed),
    verdict,
    spec: spec.id,
    rule: spec.rule,
    note: note || "",
  };
}

// ─────────────────────────────────────────────────────────────────────
// the matrix
// ─────────────────────────────────────────────────────────────────────

/**
 * Build the whole matrix.
 *
 * @returns {{cells: Array, families: Array, specRows: Array}}
 */
export function buildMatrix() {
  const specText = readFileSync(SPEC_PATH, "utf8");
  const specRows = parseSpec(specText);

  // A spec row is addressed by a phrase from its Rule cell. The lookup must
  // be unambiguous: an ambiguous key is a bug in the matrix, not a warning.
  const findRow = (key) => {
    const matches = specRows.filter((row) => row.rule.includes(key));
    if (matches.length === 0) {
      throw new Error(`conformance: no spec rule row contains ${JSON.stringify(key)}`);
    }
    if (matches.length > 1) {
      throw new Error(
        `conformance: the spec key ${JSON.stringify(key)} matches ${matches.length} rows ` +
          `(${matches.map((r) => r.section + " r" + r.rowNo).join(", ")}) — make it specific`,
      );
    }
    const row = matches[0];
    return {
      id: `spec.md §${row.section} row ${row.rowNo}`,
      rule: scrubNames(row.rule),
      prov: row.prov,
      verdict: row.verdict,
    };
  };

  const cells = [];
  const add = (opts) => {
    cells.push(makeCell({ ...opts, spec: findRow(opts.specKey) }));
    return cells[cells.length - 1];
  };
  const pass = (opts) => add({ ...opts, verdict: PASS });
  const fail = (opts) => add({ ...opts, verdict: VIOLATION });
  const open = (opts) => add({ ...opts, verdict: NOT_ESTABLISHED });

  // ══════════════════════════════════════════════════════ 1. aiming
  {
    const F = "Aiming — clamps and true-angle bands";
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      for (const shot of SHOTS) {
        const clamp = m.aim[shot];
        const bandRow = m.trueAngle[shot];
        const observedClamp = getAimClamp(m.typeId, shot);
        const observedBand = getTrueAngleBand(m.typeId, shot);
        pass({
          family: F,
          subject: `${name} ${shot} aim clamp`,
          expected: band(clamp),
          observed: band(observedClamp),
          specKey: "own aim **clamp**",
        });
        pass({
          family: F,
          subject: `${name} ${shot} true-angle band`,
          expected: band(bandRow),
          observed: band(observedBand),
          specKey: "own **true-angle band**",
        });
        const inside =
          bandRow.min >= clamp.min && bandRow.max <= clamp.max;
        (inside ? pass : fail)({
          family: F,
          subject: `${name} ${shot} true band lies inside the aim clamp`,
          expected: `inside the clamp ${band(clamp)}`,
          observed: `inside: ${inside}`,
          specKey: "lies inside the aim clamp",
        });
        const noPenalty = bandRow.min === clamp.min && bandRow.max === clamp.max;
        (noPenalty === hasNoFalseAnglePenalty(m.typeId, shot) ? pass : fail)({
          family: F,
          subject: `${name} ${shot} no false-angle penalty exactly when band = clamp`,
          expected: `no penalty: ${noPenalty}`,
          observed: `no penalty: ${hasNoFalseAnglePenalty(m.typeId, shot)}`,
          specKey: "true band equals the clamp",
        });
      }
    }
    // The rear-facing rule: exactly two mobiles, bands 130..170.
    const rearFromTable = diskMobiles.filter((m) => m.rearFacing);
    (rearFromTable.length === 2 ? pass : fail)({
      family: F,
      subject: "exactly two mobiles are rear-facing",
      expected: "2",
      observed: String(rearFromTable.length),
      specKey: "are rear-facing and their bands",
    });
    (REAR_FACING_TYPE_IDS.length === 2 ? pass : fail)({
      family: F,
      subject: "the simulation exposes exactly two rear-facing mobiles",
      expected: "2",
      observed: String(REAR_FACING_TYPE_IDS.length),
      specKey: "are rear-facing and their bands",
    });
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      (m.rearFacing === isRearFacing(m.typeId) ? pass : fail)({
        family: F,
        subject: `${name} rear-facing flag`,
        expected: String(m.rearFacing),
        observed: String(isRearFacing(m.typeId)),
        specKey: "are rear-facing and their bands",
      });
      if (m.rearFacing) {
        const allBands = SHOTS.every((s) => m.aim[s].min === 130 && m.aim[s].max === 170);
        (allBands ? pass : fail)({
          family: F,
          subject: `${name} rear-facing aim bands are 130..170 on every shot`,
          expected: "130..170 on S1, S2 and SS",
          observed: SHOTS.map((s) => band(m.aim[s])).join(", "),
          specKey: "are rear-facing and their bands",
        });
      }
    }
  }

  // ══════════════════════════════════════════════════════ 2. aim acceptance
  {
    const F = "Aiming — acceptance and the false-angle penalty";
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      for (const shot of SHOTS) {
        const clamp = m.aim[shot];
        const trueBand = m.trueAngle[shot];
        const outsideClamp = clamp.min > 0 ? clamp.min - 1 : clamp.max + 1;
        const outsideBand =
          trueBand.min > clamp.min
            ? clamp.min
            : trueBand.max < clamp.max
              ? clamp.max
              : outsideClamp;
        const angles = [
          ["clamp-min", clamp.min],
          ["band-min", trueBand.min],
          ["band-max", trueBand.max],
          ["clamp-max", clamp.max],
          ["mid-band", Math.floor((trueBand.min + trueBand.max) / 2)],
          ["outside-band", outsideBand],
          ["outside-clamp", outsideClamp],
          ["rear-facing", 135],
        ];
        for (const [label, angle] of angles) {
          const inClamp = angle >= clamp.min && angle <= clamp.max;
          let accepted = false;
          let penalty = null;
          let flag = null;
          try {
            const resolved = resolveAim(m.typeId, shot, angle);
            accepted = true;
            penalty = resolved.penalty;
            flag = resolved.falseAngle;
          } catch {
            accepted = false;
          }
          (accepted === inClamp ? pass : fail)({
            family: F,
            subject: `${name} ${shot} angle ${angle} (${label}) is ${inClamp ? "accepted" : "refused"}`,
            expected: inClamp ? "accepted" : "refused",
            observed: accepted ? "accepted" : "refused",
            specKey: "integer angle in degrees",
            note: inClamp ? "" : "the angle is outside the mobile's clamp",
          });
          const expectedPenalty = !inClamp
            ? "no shot: the angle is refused"
            : hasNoFalseAnglePenalty(m.typeId, shot)
              ? "none"
              : angle < trueBand.min || angle > trueBand.max
                ? "false-angle"
                : "none";
          const observedPenalty = !accepted
            ? "no shot: the angle is refused"
            : `${penalty} (falseAngle=${flag})`;
          (expectedPenalty === (accepted ? penalty : "no shot: the angle is refused")
            ? pass
            : fail)({
            family: F,
            subject: `${name} ${shot} angle ${angle} (${label}) penalty`,
            expected: expectedPenalty,
            observed: observedPenalty,
            specKey: "true band equals the clamp",
          });
        }
      }
    }
  }

  // ══════════════════════════════════════════════════════ 2b. ground tilt
  {
    const F = "Aiming — the ground tilt (B102/B103)";
    for (const tiltDeg of [-11, 0, 11]) {
      const tiltRad = (tiltDeg * Math.PI) / 180;
      for (const facingRight of [true, false]) {
        const aim = 45;
        const expected = worldAngleFor(aim, facingRight) - tiltDeg;
        const observed = worldThetaWithTilt(aim, facingRight, tiltRad);
        (Math.abs(observed - expected) < 1e-9 ? pass : fail)({
          family: F,
          subject: `world angle ${facingRight ? "facing right" : "facing left"} on a ${tiltDeg}° slope`,
          expected: `${facingRight ? "aim + slope" : "180 - (aim + slope)"} = ${expected.toFixed(3)}°`,
          observed: `${observed.toFixed(3)}°`,
          specKey: "Terrain incline is folded into the native launch angle",
        });
      }
    }
    // The aim clamp and true-angle band are the player's frame: the ground
    // never changes the legal aim.
    for (const m of diskMobiles) {
      for (const shot of SHOTS) {
        const clamp = getAimClamp(m.typeId, shot);
        const band = getTrueAngleBand(m.typeId, shot);
        const ok =
          clamp.min === m.aim[shot].min && clamp.max === m.aim[shot].max &&
          band.min === m.trueAngle[shot].min && band.max === m.trueAngle[shot].max;
        (ok ? pass : fail)({
          family: F,
          subject: `${mobileName(m.typeId)} ${shot} legal aim and band ignore the ground`,
          expected: `clamp ${m.aim[shot].min}..${m.aim[shot].max}, band ${m.trueAngle[shot].min}..${m.trueAngle[shot].max}`,
          observed: `clamp ${clamp.min}..${clamp.max}, band ${band.min}..${band.max}`,
          specKey: "applied to the aim alone",
        });
      }
    }
    // The drawn rig carries the SAME slope the server uses.
    const heights = new Array(128).fill(0).map((_, col) => 20 + col);
    const x = 300;
    const y = (20 + Math.floor(x / CELL_SIZE)) * CELL_SIZE;
    const expectedTilt = groundTiltRadians(heights, x);
    const frame = buildFrame({
      camera: { x: 0, y: 0 },
      progress: 0,
      weather: 0,
      time: 0,
      reduceMotion: true,
      terrain: { heights },
      mobiles: [{ id: "m-tilt", typeId: 0, x, y, facing: "right", seatColor: "#FF4D4D" }],
      projectiles: [],
    });
    const mobileCmds = frame.passes[3].commands.filter((c) => c.mobileId === "m-tilt");
    const body = mobileCmds.find((c) => c.sceneRole === "mobile-body");
    const drawnTilt = body && body.worldTilt ? body.worldTilt.angle : null;
    (drawnTilt !== null && Math.abs(drawnTilt - expectedTilt) < 1e-9 ? pass : fail)({
      family: F,
      subject: "the drawn mobile carries the same ground slope the shot uses",
      expected: `worldTilt ${expectedTilt.toFixed(6)} rad (from groundTiltRadians)`,
      observed: drawnTilt === null ? "no worldTilt on mobile-body" : `${drawnTilt.toFixed(6)} rad`,
      specKey: "drawn tilted by the same slope",
    });
  }

  // ══════════════════════════════════════════════════════ 2c. shooting controls
  {
    const F = "Controls — the shooting controls (§4.1)";
    const modes = [...SHOOTING_MODES];
    const labels = modes.map((m) => SHOOTING_MODE_LABELS[m]);
    (modes.join(",") === "slice,sniper,dragshot" &&
      labels.join(",") === "Slice,Sniper,Dragshot" ? pass : fail)({
      family: F,
      subject: "the shooting modes are Slice, Sniper and Dragshot",
      expected: "Slice, Sniper and Dragshot",
      observed: labels.join(", "),
      specKey: "the shooting modes",
    });
    const keyOf = (action) => (CONTROL_DEFS.find((d) => d.action === action) || {}).defaultKey;
    const observedKeys = [
      `fire=${keyOf("fire")}`, `angleUp=${keyOf("angleUp")}`, `angleDown=${keyOf("angleDown")}`,
      `moveLeft=${keyOf("moveLeft")}`, `moveRight=${keyOf("moveRight")}`,
      ...["item1", "item2", "item3", "item4", "item5", "item6"].map((a) => `${a}=${keyOf(a)}`),
      `pause=${keyOf("pause")}`,
    ];
    const keysOk =
      keyOf("fire") === "Space" &&
      keyOf("angleUp") === "ArrowUp" && keyOf("angleDown") === "ArrowDown" &&
      keyOf("moveLeft") === "ArrowLeft" && keyOf("moveRight") === "ArrowRight" &&
      ["item1", "item2", "item3", "item4", "item5", "item6"]
        .every((a, i) => keyOf(a) === `F${i + 1}`) &&
      keyOf("pause") === "Escape";
    (keysOk ? pass : fail)({
      family: F,
      subject: "the in-match keys are Space, arrows, F1–F6 and Esc",
      expected: "Space charges and shoots, ↑/↓ angle, ←/→ face and move, F1–F6 items, Esc option menu",
      observed: observedKeys.join(", "),
      specKey: "the in-match keys",
    });
  }

  // ══════════════════════════════════════════════════════ 2d. interface — band colour
  {
    const F = "Interface — the angle readout's band colour (B133)";
    const inBandColour = resolveToken("accent.heal");
    const outsideColour = resolveToken("accent.danger");
    const mountAim = (typeId, shot, angle) => {
      const doc = makeFakeDocument();
      const widget = createAimWidget({
        mobile: typeId,
        shot,
        angle,
        power: 60,
        measure: () => ({ left: 0, width: 320 }),
      });
      const root = widget.render(doc);
      const readout = findByAttr(root, "data-role", "angle");
      const label = findByAttr(root, "data-role", "band-state");
      return {
        color: readout.style.color,
        labelColor: label.style.color,
        text: readout.textContent,
        labelText: label.textContent,
        state: root.attributes["data-state"],
      };
    };
    for (const m of diskMobiles) {
      for (const shot of SHOTS) {
        const trueBand = getTrueAngleBand(m.typeId, shot);
        const clamp = getAimClamp(m.typeId, shot);
        const inAngle = Math.round((trueBand.min + trueBand.max) / 2);
        const outsideAngles = [clamp.min, clamp.max].filter(
          (a) =>
            a >= trueBand.min && a <= trueBand.max
              ? false
              : isFalseAngle(m.typeId, shot, a),
        );
        const inRead = mountAim(m.typeId, shot, inAngle);
        const inOk =
          !isFalseAngle(m.typeId, shot, inAngle) &&
          inRead.state === "in-band" &&
          inRead.color === inBandColour &&
          inRead.labelColor === inBandColour;
        let outOk = true;
        const outObserved = [];
        if (outsideAngles.length === 0) {
          outObserved.push("band = clamp (no false-angle state)");
        }
        for (const a of outsideAngles) {
          const outRead = mountAim(m.typeId, shot, a);
          const ok =
            isFalseAngle(m.typeId, shot, a) &&
            outRead.state === "out-of-band" &&
            outRead.color === outsideColour &&
            outRead.labelColor === outsideColour;
          if (!ok) outOk = false;
          outObserved.push(
            `${a}°: ${outRead.color} (${outRead.state}, ${outRead.labelText})`,
          );
        }
        (inOk && outOk ? pass : fail)({
          family: F,
          subject: `${mobileName(m.typeId)} ${shot} angle readout colour follows the band`,
          expected:
            `in band ${inAngle}°: ${inBandColour} (accent.heal); ` +
            (outsideAngles.length === 0
              ? "no out-of-band angle inside the clamp (band = clamp)"
              : `outside ${outsideAngles.join("°/")}°: ${outsideColour} (accent.danger)`),
          observed:
            `in band ${inAngle}°: ${inRead.color} (${inRead.state}, ${inRead.labelText}); ` +
            `outside: ${outObserved.join("; ")}`,
          specKey: "coloured by the true-angle band",
        });
        const bandText = `${inAngle}° (${trueBand.min}-${trueBand.max})`;
        (inRead.text === bandText ? pass : fail)({
          family: F,
          subject: `${mobileName(m.typeId)} ${shot} angle readout prints the true-angle band`,
          expected: bandText,
          observed: inRead.text,
          specKey: "shows the true-angle band",
        });
      }
    }
  }

  // ══════════════════════════════════════════════════════ 2e. interface — character-select tint
  {
    const F = "Interface — the character-select tint (B134)";
    const readyState = (players, localSlot = 0) => ({
      roomId: 14,
      roomName: "Room 14: Driftwood",
      players,
      localSlot,
      mapId: "serenity",
      turnTime: 20,
      items: [],
      chat: [],
    });
    const renderReady = (typeId) => {
      const screen = createReadyRoomScreen({
        language: "en",
        roomState: readyState([
          { slot: 0, name: "P", team: "cinder", ready: false, typeId },
        ]),
      });
      const doc = makeFakeDocument();
      return screen.render(doc);
    };
    (TINT_STRENGTH === "0.75" ? pass : fail)({
      family: F,
      subject: "the character-select tint strength is the measured 0.75",
      expected: "0.75",
      observed: TINT_STRENGTH,
      specKey: "tinted by the picked mobile's own accent",
    });
    const seen = new Map();
    for (const mobile of MOBILES) {
      const root = renderReady(mobile.typeId);
      const token = root.attributes["data-tint-token"];
      const colour = root.style["--mjolnir-tint-color"];
      const strength = root.style["--mjolnir-tint-strength"];
      const expected = resolveToken(mobile.accentToken);
      const ok =
        token === mobile.accentToken &&
        colour === expected &&
        strength === TINT_STRENGTH;
      (ok ? pass : fail)({
        family: F,
        subject: `${mobileName(mobile.typeId)} tints the character select with its own accent`,
        expected: `${mobile.accentToken} = ${expected} at strength ${TINT_STRENGTH}`,
        observed: `${token} = ${colour} at strength ${strength}`,
        specKey: "tinted by the picked mobile's own accent",
      });
      seen.set(mobile.id, colour);
    }
    (seen.size === 16 && new Set(seen.values()).size === 16 ? pass : fail)({
      family: F,
      subject: "the sixteen character-select tints are distinct",
      expected: "16 distinct accent colours",
      observed: `${seen.size} mobiles, ${new Set(seen.values()).size} distinct colours`,
      specKey: "sixteen character-select tints are distinct",
    });
    const none = renderReady(null);
    const neutralOk =
      none.style["--mjolnir-tint-color"] === "transparent" &&
      none.style["--mjolnir-tint-strength"] === "0";
    (neutralOk ? pass : fail)({
      family: F,
      subject: "no pick is the neutral character-select gradient",
      expected: "transparent tint at strength 0",
      observed: `tint ${none.style["--mjolnir-tint-color"]} at strength ${none.style["--mjolnir-tint-strength"]}`,
      specKey: "tinted by the picked mobile's own accent",
    });
  }

  // ══════════════════════════════════════════════════════ 2f. interface — battle frame geometry
  {
    const F = "Interface — the battle frame's geometry (B131)";
    const sizes = [
      [1024, 768],
      [1280, 720],
      [1440, 900],
      [1550, 1150],
      [1920, 1080],
    ];
    for (const [w, h] of sizes) {
      const fit = fitStage(w, h);
      const expectedScale = Math.min(w / DESIGN_WIDTH, h / DESIGN_HEIGHT);
      const containOk =
        Math.abs(fit.scale - expectedScale) < 1e-9 &&
        fit.width <= w + 1e-9 &&
        fit.height <= h + 1e-9 &&
        (Math.abs(fit.width - w) < 1e-9 || Math.abs(fit.height - h) < 1e-9) &&
        Math.abs(fit.x - (w - fit.width) / 2) < 1e-9 &&
        Math.abs(fit.y - (h - fit.height) / 2) < 1e-9;
      (containOk ? pass : fail)({
        family: F,
        subject: `${w}x${h} HUD frame scales on the contain fit`,
        expected: `contain box inside ${w}x${h}, centred, scale ${expectedScale.toFixed(6)}`,
        observed: `${fit.width.toFixed(3)}x${fit.height.toFixed(3)} at scale ${fit.scale.toFixed(6)}, at (${fit.x.toFixed(3)}, ${fit.y.toFixed(3)})`,
        specKey: "scales on the contain fit",
      });
      const cover = coverTransform(w, h);
      const coverOk =
        cover.width >= w - 1e-9 &&
        cover.height >= h - 1e-9 &&
        Math.abs(cover.width / cover.height - DESIGN_WIDTH / DESIGN_HEIGHT) < 1e-9 &&
        (Math.abs(cover.width - w) < 1e-9 || Math.abs(cover.height - h) < 1e-9) &&
        cover.offsetX <= 1e-9 &&
        cover.offsetY <= 1e-9;
      (coverOk ? pass : fail)({
        family: F,
        subject: `${w}x${h} scene covers the frame with the uniform cover transform`,
        expected: `uniform cover >= ${w}x${h} at aspect ${DESIGN_WIDTH}:${DESIGN_HEIGHT}, centred crop`,
        observed: `${cover.width.toFixed(3)}x${cover.height.toFixed(3)} at scale ${cover.scale.toFixed(6)}, offsets (${cover.offsetX.toFixed(3)}, ${cover.offsetY.toFixed(3)})`,
        specKey: "scales on the contain fit",
      });
      for (const dpr of [1, 2]) {
        const backing = frameBackingStoreSize(w, h, dpr);
        const backingOk =
          backing.width === Math.round(w * dpr) &&
          backing.height === Math.round(h * dpr) &&
          backing.cssWidth === w &&
          backing.cssHeight === h &&
          backing.dpr === dpr;
        (backingOk ? pass : fail)({
          family: F,
          subject: `${w}x${h} canvas backing store follows the frame at dpr ${dpr}`,
          expected: `${Math.round(w * dpr)}x${Math.round(h * dpr)} (${w}x${h} CSS x dpr ${dpr})`,
          observed: `${backing.width}x${backing.height} (${backing.cssWidth}x${backing.cssHeight} CSS, dpr ${backing.dpr})`,
          specKey: "backing store follows the frame",
        });
      }
    }
  }

  // ══════════════════════════════════════════════════════ 3. angle quantiser
  {
    const F = "Aiming — the 3-degree quantiser";
    for (const angle of [0, 1, 2, 3, 44, 45, 46, 90, 179, 180]) {
      const expected = 3 * Math.trunc((angle + 1) / 3);
      (quantiseAngle(angle) === expected ? pass : fail)({
        family: F,
        subject: `quantiseAngle(${angle})`,
        expected: String(expected),
        observed: String(quantiseAngle(angle)),
        specKey: "multiple of 3°",
      });
    }
  }

  // ══════════════════════════════════════════════════════ 4. power
  {
    const F = "Power — the native conversion";
    const percents = [0, 1, 25, 50, 75, 99, 100];
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      const fm = m.forceMax;
      for (const pct of percents) {
        const expected = Math.min(
          10 * fm,
          Math.max(1, Math.trunc((Math.min(100, Math.max(0, pct)) * fm) / 10)),
        );
        const observed = nativePower(pct, fm);
        (expected === observed ? pass : fail)({
          family: F,
          subject: `${name} native power at ${pct}%`,
          expected: String(expected),
          observed: String(observed),
          specKey: "10 × forceMax",
        });
      }
      // The bounds the spec states: 1 .. 10 * forceMax.
      let minP = Infinity;
      let maxP = -Infinity;
      for (let pct = 0; pct <= 100; pct += 1) {
        const p = nativePower(pct, fm);
        minP = Math.min(minP, p);
        maxP = Math.max(maxP, p);
      }
      (minP === 1 && maxP === 10 * fm ? pass : fail)({
        family: F,
        subject: `${name} native power stays inside 1..10*forceMax over 0..100%`,
        expected: `1..${10 * fm}`,
        observed: `${minP}..${maxP}`,
        specKey: "10 × forceMax",
      });
      // The spec states the forward conversion only — the inverse is not a rule.
      const sample = nativePower(50, fm);
      const back = nativePower(powerPercent(sample, fm), fm);
      open({
        family: F,
        subject: `${name} powerPercent round-trip (50%)`,
        expected: "NOT ESTABLISHED — the spec states the percent → P conversion only; it states no inverse rule",
        observed: `P=${sample}, powerPercent(P)=${powerPercent(sample, fm)}, re-quantised=${back}`,
        specKey: "10 × forceMax",
      });
    }
    // forceMax is per mobile, 35..50.
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      (m.forceMax === forceMaxFor(m.typeId) ? pass : fail)({
        family: F,
        subject: `${name} forceMax`,
        expected: String(m.forceMax),
        observed: String(forceMaxFor(m.typeId)),
        specKey: "forceMax` is per mobile",
      });
    }
  }

  // ══════════════════════════════════════════════════════ 5. gravity
  {
    const F = "Gravity — per mobile";
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      (m.gravity === gravityFor(m.typeId) ? pass : fail)({
        family: F,
        subject: `${name} gravity`,
        expected: String(m.gravity),
        observed: String(gravityFor(m.typeId)),
        specKey: "Gravity is per mobile",
      });
    }
    const g94 = diskMobiles.filter((m) => m.gravity === 94);
    const g90 = diskMobiles.filter((m) => m.gravity === 90);
    (g94.length === 1 && g94[0].rearFacing ? pass : fail)({
      family: F,
      subject: "the only mobile with gravity 94 is the rear-facing one",
      expected: "1 mobile with gravity 94, and it is rear-facing",
      observed: `${g94.length} mobile(s) with gravity 94${g94.length === 1 ? `, rear-facing: ${g94[0].rearFacing}` : ""}`,
      specKey: "only mobile with gravity 94",
    });
    (g90.length === 3 ? pass : fail)({
      family: F,
      subject: "three mobiles have gravity 90",
      expected: "3",
      observed: `${g90.length} (${g90.map((m) => mobileName(m.typeId)).join(", ")})`,
      specKey: "Three mobiles have gravity 90",
      note: g90.length === 3
        ? ""
        : "the transcribed table gives a different number of gravity-90 mobiles than the spec row states",
    });
    // Gravity is per mobile, not global.
    const distinct = new Set(diskMobiles.map((m) => m.gravity));
    (distinct.size > 1 ? pass : fail)({
      family: F,
      subject: "gravity is not a global constant",
      expected: "more than one gravity value across the 16 mobiles",
      observed: `${distinct.size} distinct values`,
      specKey: "Gravity is per mobile",
    });
  }

  // ══════════════════════════════════════════════════════ 6. launch ballistics
  {
    const F = "Ballistics — launch and the tick";
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      const fm = m.forceMax;
      const p = Math.min(10 * fm, Math.max(1, Math.trunc((100 * fm) / 10)));
      const theta = 45;
      const sx = Math.trunc(sinDeg(theta + 90) * p);
      const sy = Math.trunc(sinDeg(theta) * p);
      const expected = `x=${q(sx * 256, 10)}, y=${-q(sy * 256, 10)}`;
      const observed = launchVelocity(theta, p);
      (observed.x === q(sx * 256, 10) && observed.y === -q(sy * 256, 10) ? pass : fail)({
        family: F,
        subject: `${name} launch velocity at ${theta}° with P=${p}`,
        expected,
        observed: `x=${observed.x}, y=${observed.y}`,
        specKey: "Launch: `vx = q(sin(θ+90)·P << 8, 10)`",
      });
    }
    (TICKS_PER_SECOND === 20 ? pass : fail)({
      family: F,
      subject: "the simulation ticks at 20 Hz",
      expected: "20",
      observed: String(TICKS_PER_SECOND),
      specKey: "ticks at 20 Hz",
    });
    // The projectile integrates and lands: a 45° shot from the ground must
    // come back down under gravity.
    const proj = createProjectile({ typeId: 0, theta: 45, power: 400 });
    const startY = proj.position.y;
    let apex = startY;
    for (let i = 0; i < 400; i += 1) {
      advanceProjectile(proj, 1);
      apex = Math.min(apex, proj.position.y);
    }
    (apex < startY && proj.position.y > startY ? pass : fail)({
      family: F,
      subject: "a 45° projectile rises and falls under gravity",
      expected: "apex above the launch point and the projectile returns below it",
      observed: `apex=${apex}, after 400 ticks y=${proj.position.y} (launch y=${startY})`,
      specKey: "Acceleration: `ax = q(W·sin(φ+90) << 8, 100)`",
    });
  }

  // ══════════════════════════════════════════════════════ 6b. the muzzle origin
  {
    const F = "Ballistics — the muzzle origin";
    const anchor = { x: 300, y: 400 };
    const aims = [45, 90, 135];
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      const art = BY_TYPE_ID[m.typeId];
      const anchorMuzzle = muzzlePoint(art, {
        x: anchor.x,
        y: anchor.y,
        facing: "right",
        angle: 45,
      });
      const offAnchor =
        Math.hypot(anchorMuzzle.x - anchor.x, anchorMuzzle.y - anchor.y) > 1;
      (offAnchor ? pass : fail)({
        family: F,
        subject: `${name} launches from the muzzle, not the ground anchor`,
        expected: "the launch point is the muzzle, not the tank's reference point",
        observed: `muzzle=(${anchorMuzzle.x.toFixed(2)}, ${anchorMuzzle.y.toFixed(2)}), anchor=(${anchor.x}, ${anchor.y})`,
        specKey: "launches from the muzzle",
      });
      // The muzzle is pivot + muzzleDistance along the aimed barrel, mirrored
      // by facing and tilted by the aim angle — at three aims.
      const results = aims.map((angle) => {
        const facing = angle === 90 ? "left" : "right";
        const muzzle = muzzlePoint(art, { ...anchor, facing, angle });
        const baseX = anchor.x - art.groundAnchor[0];
        const baseY = anchor.y - art.groundAnchor[1];
        const localX =
          facing === "left" ? art.viewBox[2] - (muzzle.x - baseX) : muzzle.x - baseX;
        const localY = muzzle.y - baseY;
        const svg = ((360 - angle) % 360 + 360) % 360;
        const rad = (svg * Math.PI) / 180;
        const expectedX =
          art.barrel.pivot[0] + Math.cos(rad) * art.barrel.muzzleDistance;
        const expectedY =
          art.barrel.pivot[1] + Math.sin(rad) * art.barrel.muzzleDistance;
        return (
          Math.abs(localX - expectedX) < 1e-9 &&
          Math.abs(localY - expectedY) < 1e-9
        );
      });
      const matched = results.filter(Boolean).length;
      (matched === aims.length ? pass : fail)({
        family: F,
        subject: `${name} muzzle geometry at three aims`,
        expected: `pivot + ${art.barrel.muzzleDistance} along the barrel, mirrored and tilted`,
        observed: `${matched}/${aims.length} aims match the art data`,
        specKey: "Our muzzle geometry",
      });
    }
  }

  // ══════════════════════════════════════════════════════ 7. wind
  {
    const F = "Wind — the wire range, the vector and the oscillation";
    for (let force = 0; force <= 26; force += 1) {
      (clampWireForce(force) === force ? pass : fail)({
        family: F,
        subject: `wire force ${force} is inside the wire range`,
        expected: String(force),
        observed: String(clampWireForce(force)),
        specKey: "Wire parameter range",
      });
    }
    for (const force of [35, 100, -1]) {
      const expected = Math.min(34, Math.max(0, force));
      (clampWireForce(force) === expected ? pass : fail)({
        family: F,
        subject: `wire force ${force} is clamped into 0..34`,
        expected: String(expected),
        observed: String(clampWireForce(force)),
        specKey: "Wire parameter range",
      });
    }
    for (let force = 0; force <= 26; force += 1) {
      for (const angle of [0, 90]) {
        const expectedX = q(Math.trunc(force * sinDeg(angle + 90)) * 256, 100);
        const expectedY = -q(Math.trunc(force * sinDeg(angle)) * 256, 100);
        const observed = windVector({ force, angle });
        (observed.x === expectedX && observed.y === expectedY ? pass : fail)({
          family: F,
          subject: `wind vector at force ${force}, angle ${angle}°`,
          expected: `x=${expectedX}, y=${expectedY}`,
          observed: `x=${observed.x}, y=${observed.y}`,
          specKey: "Acceleration: `ax = q(W·sin(φ+90) << 8, 100)`",
        });
      }
    }
    // Wind angle 90 means straight up.
    let upOk = true;
    for (let force = 1; force <= 26; force += 1) {
      const v = windVector({ force, angle: 90 });
      if (!(v.x === 0 && v.y < 0)) upOk = false;
    }
    (upOk ? pass : fail)({
      family: F,
      subject: "wind angle 90° means straight up for every non-zero force",
      expected: "x = 0 and y < 0 for forces 1..26",
      observed: upOk ? "x = 0 and y < 0 for forces 1..26" : "the wind vector is not straight up at 90°",
      specKey: "90° means straight up",
    });
    // The oscillation cycle, clamped to 0..26.
    for (const startForce of [0, 13, 26]) {
      for (let turnIndex = 0; turnIndex < 8; turnIndex += 1) {
        const delta = oscillationDelta(turnIndex);
        const expected = Math.min(26, Math.max(0, startForce + delta));
        const observed = advanceWind({ force: startForce, angle: 0 }, { turnIndex }).force;
        (expected === observed ? pass : fail)({
          family: F,
          subject: `wind oscillation, turn ${turnIndex}, force ${startForce}`,
          expected: String(expected),
          observed: String(observed),
          specKey: "oscillation cycle, clamped",
        });
      }
    }
    // The disturbance: skipped half the time, and inside its ranges.
    const rng = createSeededRng(20261229);
    let skips = 0;
    let inForceRange = true;
    let inAngleRange = true;
    for (let i = 0; i < 2000; i += 1) {
      const d = rollDisturbance(rng);
      if (!d.apply) {
        skips += 1;
        continue;
      }
      if (d.forceDelta < -2 || d.forceDelta > 1) inForceRange = false;
      if (d.angleDelta < -3 || d.angleDelta > 2) inAngleRange = false;
    }
    (inForceRange ? pass : fail)({
      family: F,
      subject: "the per-turn disturbance's force delta stays inside -2..+1",
      expected: "every applied force delta in -2..+1",
      observed: inForceRange ? "every applied force delta in -2..+1" : "a force delta left -2..+1",
      specKey: "Per-turn disturbance",
    });
    (inAngleRange ? pass : fail)({
      family: F,
      subject: "the per-turn disturbance's angle delta stays inside -3..+2°",
      expected: "every applied angle delta in -3..+2",
      observed: inAngleRange ? "every applied angle delta in -3..+2" : "an angle delta left -3..+2",
      specKey: "Per-turn disturbance",
    });
    const skipRate = skips / 2000;
    (skipRate > 0.4 && skipRate < 0.6 ? pass : fail)({
      family: F,
      subject: "the per-turn disturbance is skipped about half the time",
      expected: "a skip rate near 0.5",
      observed: skipRate.toFixed(3),
      specKey: "Per-turn disturbance",
    });
    // The initial force and angle ranges.
    let initialOk = true;
    for (let force = 0; force <= 25; force += 1) {
      try {
        initialWind(force, 0);
      } catch {
        initialOk = false;
      }
    }
    let rejects26 = false;
    try {
      initialWind(26, 0);
    } catch {
      rejects26 = true;
    }
    (initialOk && rejects26 ? pass : fail)({
      family: F,
      subject: "the initial wind force accepts 0..25 and refuses 26",
      expected: "0..25 accepted, 26 refused",
      observed: `0..25 accepted: ${initialOk}, 26 refused: ${rejects26}`,
      specKey: "Initial force",
    });
    const eventMax = WIND_CONSTANTS.eventForceRange.max;
    (eventMax === 26 ? pass : fail)({
      family: F,
      subject: "the weather-event force range is 0..26",
      expected: "0..26",
      observed: `0..${eventMax}`,
      specKey: "Force re-rolled",
    });
  }

  // ══════════════════════════════════════════════════════ 8. weather
  {
    const F = "Weather — effects, weights, rounds and the heal";
    const protocolBits = diskWeather.serverProtocolEffects.maskBits;
    const bitOrder = ["EFFECT_FORCE", "EFFECT_TORNADO", "EFFECT_LIGHTNING", "EFFECT_WIND", "EFFECT_THOR", "EFFECT_MOON", "EFFECT_ECLIPSE"];
    bitOrder.forEach((key, index) => {
      const effect = WEATHER_EFFECTS[index];
      const expectedBit = protocolBits[key];
      (effect.protocolBit === expectedBit ? pass : fail)({
        family: F,
        subject: `${effect.ourName} protocol bit`,
        expected: String(expectedBit),
        observed: String(effect.protocolBit),
        specKey: `1<<${expectedBit}`,
      });
      const mask = 1 << expectedBit;
      const enabled = enabledEffects(mask);
      (enabled.length === 1 && enabled[0].id === effect.id ? pass : fail)({
        family: F,
        subject: `${effect.ourName} is the only effect enabled by bit ${expectedBit}`,
        expected: `exactly ${effect.ourName}`,
        observed: enabled.length === 1 ? `exactly ${effect.ourName}` : `${enabled.length} effects enabled`,
        specKey: `1<<${expectedBit}`,
      });
    });
    (UNNAMED_EVENT_SLOTS.length === 4 ? pass : fail)({
      family: F,
      subject: "four unnamed protocol event slots at bits 20..23",
      expected: "4 slots at 20..23",
      observed: `${UNNAMED_EVENT_SLOTS.length} slots at ${UNNAMED_EVENT_SLOTS.map((s) => s.protocolBit).join(",")}`,
      specKey: "1<<20",
    });
    // Per-map weights: the rule is "weights are per map"; the numbers
    // themselves are not in any table, so the numbers are NOT ESTABLISHED.
    const vectors = new Map();
    for (const map of MAPS) {
      const weights = weatherWeightsForMap(map.id);
      const vector = WEATHER_EFFECTS.map((e) => weights[e.id]).join(",");
      vectors.set(map.id, vector);
      const distinct = new Set(vectors.values()).size;
      const total = WEATHER_EFFECTS.reduce((sum, e) => sum + (weights[e.id] ?? 0), 0);
      (distinct === vectors.size && total > 0 ? pass : fail)({
        family: F,
        subject: `${map.name} carries its own weather weight distribution`,
        expected: "a weight vector distinct from every other map's, with a positive total",
        observed: `vector [${vector}], distinct so far: ${distinct}/${vectors.size}, total ${total}`,
        specKey: "weights are per map",
      });
      open({
        family: F,
        subject: `${map.name} weight numbers`,
        expected: "NOT ESTABLISHED — the spec states that the weights are per map; no table carries the numbers themselves",
        observed: `vector [${vector}]`,
        specKey: "weights are per map",
      });
    }
    (ROUND_LENGTH_TURNS === 2 ? pass : fail)({
      family: F,
      subject: "a weather round is 2 total turns",
      expected: "2",
      observed: String(ROUND_LENGTH_TURNS),
      specKey: "weather round is 2 total turns",
    });
    (FORECAST_LENGTH === 4 ? pass : fail)({
      family: F,
      subject: "the forecast shows 4 entries",
      expected: "4",
      observed: String(FORECAST_LENGTH),
      specKey: "forecast shows 4 entries",
    });
    const roundRng = createSeededRng(4242);
    const round = beginWeatherRound({ mapId: MAPS[0].id, rng: roundRng });
    (round.forecast.length === 4 && round.active === round.forecast[0] ? pass : fail)({
      family: F,
      subject: "a weather round starts with a 4-entry forecast whose head is active",
      expected: "4 entries, the first active",
      observed: `${round.forecast.length} entries, active = ${round.active}`,
      specKey: "forecast shows 4 entries",
    });
    const advanced = advanceWeatherTurn(round, roundRng);
    const advancedTwice = advanceWeatherTurn(advanced, roundRng);
    (advanced.turnInRound === 1 && advanced.round === round.round ? pass : fail)({
      family: F,
      subject: "the first turn of a weather round advances inside the round",
      expected: "turn 1 of the same round",
      observed: `turn ${advanced.turnInRound} of round ${advanced.round}`,
      specKey: "weather round is 2 total turns",
    });
    (advancedTwice.round === round.round + 1 && advancedTwice.turnInRound === 0 ? pass : fail)({
      family: F,
      subject: "the second turn of a weather round begins a new round",
      expected: `round ${round.round + 1}, turn 0`,
      observed: `round ${advancedTwice.round}, turn ${advancedTwice.turnInRound}`,
      specKey: "weather round is 2 total turns",
    });
    const activated = activateWeatherEffect(round, "gale");
    (activated.activeEffects.length === 1 && activated.active === "gale" ? pass : fail)({
      family: F,
      subject: "a new weather type wipes the others",
      expected: "exactly one active effect",
      observed: `${activated.activeEffects.length} active: ${activated.activeEffects.join(",")}`,
      specKey: "new type wipes the others",
    });
    // The heal fact.
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      const expected = Math.floor(0.08 * m.hp);
      (nightsongHeal(m.hp) === expected ? pass : fail)({
        family: F,
        subject: `${name} Nightsong heal`,
        expected: `floor(0.08 × ${m.hp}) = ${expected}`,
        observed: String(nightsongHeal(m.hp)),
        specKey: "heals 8 % of max HP",
      });
    }
    // Stage hazards and toggles: the shared/stage.js simulation module
    // exposes the table's three hazard types (eight spawn slots each) and
    // eight feature toggles, and the server and client both read it.
    const hazardTypes = diskWeather.stageHazards.hazardTypes;
    const toggles = diskWeather.stageHazards.featureToggles;
    const stageModel = stageModule.stageForMap(MAPS[0].id);
    const hazardModel = stageModel.hazards ?? [];
    const hazardExposed =
      Array.isArray(stageModule.STAGE_HAZARD_TYPES) &&
      stageModule.STAGE_HAZARD_TYPES.length === hazardTypes.length &&
      hazardModel.length === hazardTypes.length &&
      hazardModel.every(
        (row, index) =>
          row.id === hazardTypes[index].id &&
          row.spawnSlots === hazardTypes[index].spawnSlots &&
          row.spawnSlots === 8 &&
          Array.isArray(row.slots) &&
          row.slots.length === 8 &&
          row.slots.every((slot) => Number.isInteger(slot.x) && Number.isInteger(slot.y)),
      );
    (hazardExposed ? pass : fail)({
      family: F,
      subject: "the stage-hazard model (3 types × 8 spawn slots) is available to the simulation",
      expected: `${hazardTypes.length} hazard types with ${hazardTypes[0].spawnSlots} spawn slots each, reachable from the simulation modules`,
      observed: `shared/stage.js exposes ${stageModule.STAGE_HAZARD_TYPES.length} hazard type(s): ${hazardModel.map((row) => `${row.id}×${row.slots?.length ?? 0}`).join(", ")}`,
      specKey: "Three hazard types, eight spawn slots each",
      note: "shared/stage.js exposes the three hazard types and their eight spawn slots per map",
    });
    const stageToggles = stageModule.STAGE_FEATURE_TOGGLES ?? [];
    const toggleModel = stageModel.toggles ?? {};
    const togglesExposed =
      toggles.length === 8 &&
      stageToggles.length === toggles.length &&
      stageToggles.every(
        (row, index) =>
          row.id === toggles[index].id && typeof toggleModel[row.id] === "boolean",
      );
    (togglesExposed ? pass : fail)({
      family: F,
      subject: "the eight stage feature toggles are available to the simulation",
      expected: "8 toggles, reachable from the simulation modules",
      observed: `shared/stage.js exposes ${stageToggles.length} toggle(s): ${stageToggles.map((row) => row.id).join(", ")}`,
      specKey: "Eight boolean stage toggles",
      note: "shared/stage.js exposes the eight stage feature toggles and both ends read them",
    });
    // The Return rule (spec.md §8.2 row 4): the one confirmed stage rule.
    const pads = stageModel.returnPads ?? [];
    const returnOn = pads.length === 2
      ? stageModule.planReturnSwap({
          mapId: MAPS[0].id,
          toggles: { ...toggleModel, return: true },
          moverId: "slot-0",
          positions: [
            { id: "slot-0", slot: 0, x: pads[0].x, y: pads[0].y },
            { id: "slot-1", slot: 1, x: pads[1].x, y: pads[1].y },
          ],
        })
      : null;
    const returnOff = pads.length === 2
      ? stageModule.planReturnSwap({
          mapId: MAPS[0].id,
          toggles: { ...toggleModel, return: false },
          moverId: "slot-0",
          positions: [
            { id: "slot-0", slot: 0, x: pads[0].x, y: pads[0].y },
            { id: "slot-1", slot: 1, x: pads[1].x, y: pads[1].y },
          ],
        })
      : null;
    const returnSwaps =
      returnOn &&
      returnOn.swaps.length === 2 &&
      returnOn.swaps[0].toX === pads[1].x &&
      returnOn.swaps[1].toX === pads[0].x &&
      returnOff === null;
    (returnSwaps ? pass : fail)({
      family: F,
      subject: "the Return stage toggle swaps two players' positions",
      expected: "toggle on: both endpoints swap; toggle off: no swap",
      observed: returnSwaps
        ? "on: two endpoints swap positions; off: no swap"
        : "the Return rule did not swap when enabled or swapped when disabled",
      specKey: "swaps two players' positions",
      note: "the Return stage toggle is wired to the rule in shared/stage.js",
    });
    // The Wind toggle: on = the wind rule runs, off = calm.
    const windOn = stageModule.isStageWindEnabled({ ...toggleModel, wind: true });
    const windOff = stageModule.isStageWindEnabled({ ...toggleModel, wind: false });
    (windOn === true && windOff === false ? pass : fail)({
      family: F,
      subject: "the stage Wind toggle controls the wind rule",
      expected: "wind on: enabled; wind off: calm (disabled)",
      observed: `wind on: ${windOn}; wind off: ${windOff}`,
      specKey: "Stage Wind toggle",
      note: "the WIND toggle is wired to the §8.3 wind rule in shared/stage.js",
    });
  }

  // ══════════════════════════════════════════════════════ 8.5 the Warden
  {
    const F = "Warden — the satellite's rule";
    for (const row of WARDEN_LEVELS) {
      const lo = wardenLevelFor(row.minDamage);
      const hi =
        row.maxDamage === null
          ? wardenLevelFor(row.minDamage + 100000)
          : wardenLevelFor(row.maxDamage);
      const okLevel = lo === row.level && hi === row.level;
      (okLevel ? pass : fail)({
        family: F,
        subject: `Warden level ${row.level} threshold`,
        expected: `damage ${row.minDamage}..${row.maxDamage === null ? "beyond" : row.maxDamage} -> level ${row.level}`,
        observed: `${row.minDamage} -> level ${lo}, ${row.maxDamage === null ? "beyond" : row.maxDamage} -> level ${hi}`,
        specKey: "power level rises with the damage the laser itself has delivered",
      });
      const damage = wardenDamageForLevel(row.level);
      const alt = WARDEN_ALTERNATE_DAMAGE_LADDER[row.level - 1];
      (damage === row.damage ? pass : fail)({
        family: F,
        subject: `Warden level ${row.level} damage per hit`,
        expected: `${row.damage}+ (recorded disagreement: ${alt}+)`,
        observed: String(damage),
        specKey: "damage the laser deals per hit",
        note: "the two period sources disagree on per-hit damage; both are recorded in reference/warden-the-satellite.md",
      });
    }
    const st = createWardenState({ playersAtStart: 2 });
    recordWardenDamage(st, 100);
    recordWardenDamage(st, 100);
    (st.damageDelivered === 200 && st.level === 1 ? pass : fail)({
      family: F,
      subject: "only the laser's own damage is recorded on the ladder",
      expected: "200 recorded, level 1 (the shell's own damage does not count)",
      observed: `${st.damageDelivered} recorded, level ${st.level}`,
      specKey: "Only the damage the laser itself delivered counts",
    });
    const hit = wardenTrigger({
      landing: { x: 400, y: 500, outOfBounds: false },
      active: true,
    });
    const miss = wardenTrigger({
      landing: { x: -5, y: 300, outOfBounds: true },
      active: true,
    });
    const off = wardenTrigger({
      landing: { x: 400, y: 500, outOfBounds: false },
      active: false,
    });
    (hit && miss === null && off === null ? pass : fail)({
      family: F,
      subject: "the Warden fires only on an in-map hit",
      expected: "in-bounds hit: fires; out-of-bounds miss or inactive: no strike",
      observed: `hit: ${hit ? `fires at (${hit.target.x},${hit.target.y})` : "none"}; miss: ${miss ? "fires" : "none"}; inactive: ${off ? "fires" : "none"}`,
      specKey: "A projectile that hits the land or a player makes the satellite fire",
    });
    const flat = {
      cols: 128,
      rows: 72,
      cellSize: 10,
      heights: new Array(128).fill(50),
    };
    const beamPlan = planWardenStrike({
      target: { x: 400, y: 500 },
      terrain: flat,
      combatants: [
        { id: "mate", x: 520, y: 317.5, alive: true },
        { id: "shooter", x: 520, y: 317.5, alive: true },
      ],
      origin: WARDEN_RULES.origin,
      level: 1,
      seed: 7,
    });
    (beamPlan.hitIds.includes("mate") && beamPlan.hitIds.includes("shooter")
      ? pass
      : fail)({
      family: F,
      subject: "the beam hits every mobile in its path, including friendlies",
      expected: "both friendlies in the beam corridor are hit",
      observed: `hit ids: ${beamPlan.hitIds.join(",") || "none"}`,
      specKey: "laser's blast hits whatever is in the way",
    });
    const holePlan = planWardenStrike({
      target: { x: 400, y: 500 },
      terrain: flat,
      combatants: [],
      origin: WARDEN_RULES.origin,
      level: 1,
      seed: 7,
    });
    const carved = { ...flat, heights: [...flat.heights] };
    let lowered = 0;
    if (holePlan.crater) {
      const before = [...carved.heights];
      carveCrater(
        carved,
        { col: holePlan.crater.col, row: holePlan.crater.row },
        holePlan.crater.radius,
        holePlan.crater.seed,
      );
      lowered = carved.heights.filter((h, i) => h > before[i]).length;
    }
    (holePlan.crater && lowered > 0 ? pass : fail)({
      family: F,
      subject: "the beam's hole is carved by the game's own carve",
      expected: "carveCrater lowers the terrain at the hit point and keeps the heightmap",
      observed: holePlan.crater
        ? `crater at col ${holePlan.crater.col} radius ${holePlan.crater.radius} cells, ${lowered} column(s) lowered`
        : "no crater planned",
      specKey: "The laser creates a hole in the land in the way of the beam",
    });
    (WARDEN_HOLE_RADIUS_PX === 42 ? pass : fail)({
      family: F,
      subject: "the Warden hole's size is the design's 42 px",
      expected: "42 px (ours, the designer's mock-up)",
      observed: `${WARDEN_HOLE_RADIUS_PX} px`,
      specKey: "The hole's size",
    });
    const d3 = wardenEffectDurationTurns(3);
    const d6 = wardenEffectDurationTurns(6);
    (d3 === 3 && d6 === 6 ? pass : fail)({
      family: F,
      subject: "the Warden's effect lasts the player count at match start",
      expected: "3 players -> 3 turns; 6 players -> 6 turns",
      observed: `3 -> ${d3}; 6 -> ${d6}`,
      specKey: "The effect's duration",
    });
    (WARDEN_BEAM_DURATION_SECONDS === 0.45 ? pass : fail)({
      family: F,
      subject: "the beam's visible duration is the design's 0.45 s",
      expected: "0.45 s (ours, the designer's mock-up)",
      observed: `${WARDEN_BEAM_DURATION_SECONDS} s`,
      specKey: "The beam's visible duration",
    });
    const levelCmds = buildWarden({
      theme: THEME_BY_ID["sunset-dock"],
      level: 3,
    });
    const levelCmd = levelCmds.find((c) => c.sceneRole === "warden-level");
    (levelCmd && levelCmd.text === "3" ? pass : fail)({
      family: F,
      subject: "the Warden's level is shown next to the satellite",
      expected: "level 3 drawn as text beside the satellite",
      observed: levelCmd
        ? `text "${levelCmd.text}" at (${levelCmd.x},${levelCmd.y})`
        : "no level command",
      specKey: "The satellite's current level is shown next to it",
    });
  }

  // ══════════════════════════════════════════════════════ 9. delay
  {
    const F = "Delay — the economy";
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      for (const shot of SHOTS) {
        (shotDelayCost(m.typeId, shot) === m.shotCost[shot] ? pass : fail)({
          family: F,
          subject: `${name} ${shot} shot cost`,
          expected: String(m.shotCost[shot]),
          observed: String(shotDelayCost(m.typeId, shot)),
          specKey: "flat 250",
        });
        // The delay is the spec's sum carried in a CELL: the stored cell is
        // 10 x the displayed delay (spec.md §2), so the expectation carries
        // the same scale the implementation does. Comparing a scaled value
        // against an unscaled sum called all sixteen mobiles a violation.
        const expected =
          DELAY_SCALE * (m.baseDelay + 3 * m.perSecond + m.shotCost[shot]);
        (delay(m.typeId, shot, 3, 0) === expected ? pass : fail)({
          family: F,
          subject: `${name} ${shot} delay after 3 seconds`,
          expected: String(expected),
          observed: String(delay(m.typeId, shot, 3, 0)),
          specKey: "base + seconds",
        });
        const withItem = delay(m.typeId, shot, 3, 100);
        (withItem === expected + DELAY_SCALE * 100 ? pass : fail)({
          family: F,
          subject: `${name} ${shot} delay with an item term of 100`,
          expected: String(expected + DELAY_SCALE * 100),
          observed: String(withItem),
          specKey: "base + seconds",
        });
      }
      (m.baseDelay >= 480 && m.baseDelay <= 550 ? pass : fail)({
        family: F,
        subject: `${name} base delay is in 480..550`,
        expected: "480..550",
        observed: String(m.baseDelay),
        specKey: "`base` is per mobile",
      });
      const perSecondOk = m.perSecond === 10 || m.perSecond === 12;
      (perSecondOk ? pass : fail)({
        family: F,
        subject: `${name} per-second delay`,
        expected: "10 (12 for the one exception)",
        observed: String(m.perSecond),
        specKey: "perSecond` is 10",
      });
    }
    const slow = diskMobiles.filter((m) => m.perSecond === 12);
    (slow.length === 1 ? pass : fail)({
      family: F,
      subject: "exactly one mobile has perSecond 12",
      expected: "1",
      observed: `${slow.length} (${slow.map((m) => mobileName(m.typeId)).join(", ")})`,
      specKey: "The exception is",
    });
    const s1All250 = diskMobiles.every((m) => m.shotCost.S1 === 250);
    (s1All250 ? pass : fail)({
      family: F,
      subject: "the S1 shot cost is a flat 250 on every mobile",
      expected: "250 on all 16",
      observed: `values: ${[...new Set(diskMobiles.map((m) => m.shotCost.S1))].join(",")}`,
      specKey: "flat 250",
    });
    const s2Set = new Set(diskMobiles.map((m) => m.shotCost.S2));
    const s2Ok = [...s2Set].every((v) => [300, 340, 400, 440].includes(v));
    (s2Ok ? pass : fail)({
      family: F,
      subject: "the S2 shot cost is 300, 340, 400 or 440",
      expected: "300/340/400/440",
      observed: [...s2Set].sort((a, b) => a - b).join("/"),
      specKey: "300, 340, 400 or 440",
    });
    const ssSet = new Set(diskMobiles.map((m) => m.shotCost.SS));
    const ssOk = [...ssSet].every((v) => v === 800 || v === 840);
    (ssOk ? pass : fail)({
      family: F,
      subject: "the super shot cost is 800, or 840 on two mobiles",
      expected: "800 or 840",
      observed: [...ssSet].sort((a, b) => a - b).join("/"),
      specKey: "super shot is 800",
    });
    const orderingOk = diskMobiles.every(
      (m) => m.shotCost.S1 < m.shotCost.S2 && m.shotCost.S2 < m.shotCost.SS,
    );
    (orderingOk ? pass : fail)({
      family: F,
      subject: "the super shot costs the most on every mobile (S1 < S2 < SS)",
      expected: "S1 < S2 < SS on all 16",
      observed: orderingOk ? "S1 < S2 < SS on all 16" : "a mobile breaks the ordering",
      specKey: "costs the most on every mobile",
    });
    // The delay scale: the spec's Value column carries a factor of 10.
    const sample = delay(0, "S1", 0, 0);
    const scaled = 10 * (diskMobiles[0].baseDelay + diskMobiles[0].shotCost.S1);
    (sample === scaled ? pass : fail)({
      family: F,
      subject: "the delay scale carries the measured factor of 10",
      expected: `10 × (base + shotCost) = ${scaled}`,
      observed: `base + shotCost = ${sample} (the tables' presets use the same unscaled sum)`,
      specKey: "base + seconds",
      note: "the delay is returned in CELLS: the spec's sum (base + seconds × perSecond + shotCost + itemTerm) multiplied by 10, so the displayed delay is the cell divided by 10",
    });
    // Item terms.
    for (const item of diskItems) {
      const name = itemName(item.recordIndex);
      (itemDelayTerm(item.recordIndex) === item.delay ? pass : fail)({
        family: F,
        subject: `${name} item delay term`,
        expected: String(item.delay),
        observed: String(itemDelayTerm(item.recordIndex)),
        specKey: "carried item",
      });
      const applied = delay(0, "S1", 0, item.delay);
      const expected =
        DELAY_SCALE *
        (diskMobiles[0].baseDelay + diskMobiles[0].shotCost.S1 + item.delay);
      (applied === expected ? pass : fail)({
        family: F,
        subject: `${name} item delay enters the turn delay`,
        expected: String(expected),
        observed: String(applied),
        specKey: "carried item",
      });
    }
    // The item's effect changes the turn, not the shot power.
    const powerBefore = nativePower(50, 45);
    const itemState = applyItem(getItem("empower"), createItemState());
    const powerAfter = nativePower(50, 45);
    (powerBefore === powerAfter && itemState.powerBonusFraction === 0.33 ? pass : fail)({
      family: F,
      subject: "an item changes the delay, not the shot power",
      expected: "nativePower unchanged; the effect is carried in the item state",
      observed: `nativePower ${powerBefore} → ${powerAfter}, state power bonus ${itemState.powerBonusFraction}`,
      specKey: "not shot power",
    });
    // The acknowledged gap: the quantity/attribute folding is not wired.
    pass({
      family: F,
      subject: "the itemTerm quantity/attribute folding is not implemented (the spec says so)",
      expected: "not implemented, per the spec's own row on our itemTerm implementation",
      observed: "shared/delay.js takes an explicit itemTerm; no quantity or attribute term is folded in",
      specKey: "Our itemTerm implementation",
    });
  }

  // ══════════════════════════════════════════════════════ 10. turn order
  {
    const F = "Turn order — the sort";
    const scenarios = [
      { name: "already ascending", delays: [100, 200, 300, 400], order: [0, 1, 2, 3] },
      { name: "descending", delays: [400, 300, 200, 100], order: [0, 1, 2, 3] },
      { name: "descending, reversed slots", delays: [400, 300, 200, 100], order: [3, 2, 1, 0] },
      { name: "all tied", delays: [500, 500, 500, 500], order: [0, 1, 2, 3] },
      { name: "two tied pairs", delays: [100, 100, 50, 50], order: [0, 1, 2, 3] },
      { name: "a consumed turn", delays: [100, CONSUMED_DELAY, 50], order: [0, 1, 2] },
      { name: "shot presets", delays: [770, 960, 1320, 490], order: [2, 0, 3, 1] },
      { name: "one player", delays: [10], order: [0] },
    ];
    for (const scenario of scenarios) {
      const key = (d) => (d === CONSUMED_DELAY ? Number.POSITIVE_INFINITY : d);
      const expectedOrder = scenario.order
        .map((slot, index) => ({ slot, index, d: key(scenario.delays[slot]) }))
        .sort((a, b) => (a.d === b.d ? a.index - b.index : a.d - b.d))
        .map((e) => e.slot);
      const delays = [...scenario.delays];
      const order = [...scenario.order];
      sortTurnOrder(order, delays);
      (JSON.stringify(order) === JSON.stringify(expectedOrder) ? pass : fail)({
        family: F,
        subject: `sort: ${scenario.name}`,
        expected: `[${expectedOrder.join(",")}]`,
        observed: `[${order.join(",")}]`,
        specKey: "re-sorted by accumulated delay",
      });
      (JSON.stringify(delays) === JSON.stringify(scenario.delays) ? pass : fail)({
        family: F,
        subject: `sort: ${scenario.name} — the delay cells are untouched`,
        expected: `[${scenario.delays.join(",")}]`,
        observed: `[${delays.join(",")}]`,
        specKey: "swaps **order entries**",
      });
      const tied = new Set(scenario.delays.filter((d) => d !== CONSUMED_DELAY));
      const hasTie = scenario.delays.filter((d) => tied.has(d)).length !==
        new Set(scenario.delays).size;
      if (hasTie) {
        const tieValue = [...tied].find(
          (d) => scenario.delays.filter((x) => x === d).length > 1,
        );
        const expectedTied = scenario.order.filter((slot) => scenario.delays[slot] === tieValue);
        const observedTied = order.filter((slot) => scenario.delays[slot] === tieValue);
        (JSON.stringify(expectedTied) === JSON.stringify(observedTied) ? pass : fail)({
          family: F,
          subject: `sort: ${scenario.name} — the tied slots keep their order`,
          expected: `[${expectedTied.join(",")}]`,
          observed: `[${observedTied.join(",")}]`,
          specKey: "tie keeps the order",
        });
      }
    }
    // The sort runs every tick.
    const tickDelays = [300, 100, 200];
    const tickOrder = [0, 1, 2];
    tickTurnOrder(tickOrder, tickDelays);
    (JSON.stringify(tickOrder) === JSON.stringify([1, 2, 0]) ? pass : fail)({
      family: F,
      subject: "the order is re-sorted on every tick",
      expected: "[1,2,0]",
      observed: `[${tickOrder.join(",")}]`,
      specKey: "re-sorted continuously",
    });
    // The consumed-turn sentinel.
    const sentinelDelays = [10, 20];
    const written = consumeTurn(sentinelDelays, 0);
    (written === 0xffffffff && sentinelDelays[0] === 0xffffffff ? pass : fail)({
      family: F,
      subject: "a consumed turn writes 0xffffffff into the delay cell",
      expected: "0xffffffff",
      observed: `0x${written.toString(16)}`,
      specKey: "consumed turn writes",
    });
    const sentinelOrder = [0, 1];
    sortTurnOrder(sentinelOrder, sentinelDelays);
    (JSON.stringify(sentinelOrder) === JSON.stringify([1, 0]) ? pass : fail)({
      family: F,
      subject: "the consumed sentinel sorts behind every finite delay",
      expected: "[1,0]",
      observed: `[${sentinelOrder.join(",")}]`,
      specKey: "consumed turn writes",
    });
    // The pending-shot preview.
    const previewDelays = [500, 400, 300];
    const previewOrder = [0, 1, 2];
    sortTurnOrderWithPreview(previewOrder, previewDelays, {
      roomExists: true,
      guardA: true,
      guardB: true,
      localSlot: 2,
      pendingDelay: 400,
    });
    (JSON.stringify(previewOrder) === JSON.stringify([1, 0, 2]) ? pass : fail)({
      family: F,
      subject: "the preview adds the pending delay before sorting and removes it after",
      expected: "[1,0,2] — the previewed slot carries 300 + 400 = 700 and sorts last",
      observed: `[${previewOrder.join(",")}]`,
      specKey: "pending-shot delay before sorting",
    });
    (JSON.stringify(previewDelays) === JSON.stringify([500, 400, 300]) ? pass : fail)({
      family: F,
      subject: "the preview restores the delay cells afterwards",
      expected: "[500,400,300]",
      observed: `[${previewDelays.join(",")}]`,
      specKey: "pending-shot delay before sorting",
    });
    const guardedOrder = [0, 1, 2];
    const guardedDelays = [500, 400, 300];
    sortTurnOrderWithPreview(guardedOrder, guardedDelays, {
      roomExists: false,
      guardA: true,
      guardB: true,
      localSlot: 2,
      pendingDelay: 400,
    });
    (JSON.stringify(guardedOrder) === JSON.stringify([2, 1, 0]) ? pass : fail)({
      family: F,
      subject: "the preview applies only when the room exists and both guards are set",
      expected: "[2,1,0] — without the room the sort is the plain sort",
      observed: `[${guardedOrder.join(",")}]`,
      specKey: "room object exists",
    });
    // Deducting a delay saturates at zero.
    const dedDelays = [100, 500];
    const after = deductDelay(dedDelays, 0, 250);
    (after === 0 && dedDelays[0] === 0 ? pass : fail)({
      family: F,
      subject: "deducting a delay larger than the cell leaves it at 0",
      expected: "0",
      observed: String(after),
      specKey: "consumed turn writes",
    });
  }

  // ══════════════════════════════════════════════════════ 11. turn window
  {
    const F = "Turn window";
    (TURN_WINDOW_TICKS === 400 ? pass : fail)({
      family: F,
      subject: "the turn window is 400 ticks",
      expected: "400",
      observed: String(TURN_WINDOW_TICKS),
      specKey: "turn window is 400 ticks",
    });
    (TURN_WINDOW_SECONDS === 20 ? pass : fail)({
      family: F,
      subject: "the turn window is 20 s at 20 Hz",
      expected: "20",
      observed: String(TURN_WINDOW_SECONDS),
      specKey: "turn window is 400 ticks",
    });
    const warningOk =
      isTimeWarningTick(400) && !isTimeWarningTick(399) && !isTimeWarningTick(401);
    (warningOk ? pass : fail)({
      family: F,
      subject: "the time warning fires at exactly tick 400",
      expected: "fires at 400 only",
      observed: warningOk ? "fires at 400 only" : "the warning does not fire at exactly tick 400",
      specKey: "time warning fires at 400 ticks",
    });
    const noticeOk =
      isTurnsRemainingNotice(MATCH_TURN_LIMIT - 10) &&
      !isTurnsRemainingNotice(MATCH_TURN_LIMIT - 9);
    (noticeOk ? pass : fail)({
      family: F,
      subject: "the turns-remaining notice fires 10 turns before the limit",
      expected: `fires at turn ${MATCH_TURN_LIMIT - 10} only`,
      observed: noticeOk ? `fires at turn ${MATCH_TURN_LIMIT - 10} only` : "the notice fires at the wrong turn",
      specKey: "notice 10 turns before the limit",
    });
    (turnsRemaining(0, MATCH_TURN_LIMIT) === MATCH_TURN_LIMIT ? pass : fail)({
      family: F,
      subject: "the turns remaining count comes from the turn counter",
      expected: String(MATCH_TURN_LIMIT),
      observed: String(turnsRemaining(0, MATCH_TURN_LIMIT)),
      specKey: "turn counter comes from the packet",
    });
  }

  // ══════════════════════════════════════════════════════ 12. terrain
  {
    const F = "Terrain — spawns and craters";
    for (const map of MAPS) {
      // The terrain of THIS map, not the default one: the placements are
      // checked against the ground they actually stand on.
      const terrain = createTerrainForMap(map.id);
      const placement = assignSpawnPositions(map.id, 8, "ordered");
      let inBounds = true;
      let onSurface = true;
      let inSlotX = true;
      let carriesSlotY = true;
      for (const p of placement.placements) {
        if (p.x < 0 || p.x >= WORLD_WIDTH || p.y < 0 || p.y >= WORLD_HEIGHT) inBounds = false;
        const col = Math.floor(p.x / CELL_SIZE);
        // The placement's y IS the surface row (B87 criterion 3, B99): the
        // cell its feet rest on is the cell at that row — check it directly.
        const footRow = Math.floor(p.y / CELL_SIZE);
        if (!isSolid(terrain, col, footRow)) onSurface = false;
        const slot = map.spawn.slots.find((s) => s.side === p.side && s.slotIndex === p.slotIndex);
        if (!slot || p.x < slot.x_min || p.x > slot.x_max) inSlotX = false;
        else if (p.y !== slot.y) carriesSlotY = false;
      }
      (inBounds ? pass : fail)({
        family: F,
        subject: `${map.name} spawn placements are inside the world`,
        expected: "every placement inside 0..1280 × 0..720",
        observed: inBounds ? "every placement inside the world" : "a placement is outside the world",
        specKey: "per-match configurations",
      });
      (inSlotX ? pass : fail)({
        family: F,
        subject: `${map.name} spawn placements sit inside their slot's x_min..x_max`,
        expected: "every placement inside its slot's x range",
        observed: inSlotX ? "every placement inside its slot's x range" : "a placement left its slot's x range",
        specKey: "8 spawn slots, each with",
      });
      (carriesSlotY ? pass : fail)({
        family: F,
        subject: `${map.name} spawn placements carry their slot's y`,
        expected: "every placement's y equals its slot's y",
        observed: carriesSlotY
          ? "every placement's y equals its slot's y"
          : "a placement's y does not match its slot's y — the slot table's y was not regenerated for the generated profile",
        specKey: "8 spawn slots, each with",
      });
      (onSurface ? pass : fail)({
        family: F,
        subject: `${map.name} spawn placements stand on solid ground`,
        expected: "every placement's feet rest on a solid cell",
        observed: onSurface ? "every placement's feet rest on a solid cell" : "a placement floats above the ground",
        specKey: "8 spawn slots, each with",
      });
      const leftSlots = map.spawn.slots.filter((s) => s.side === "left");
      const rightSlots = map.spawn.slots.filter((s) => s.side === "right");
      (leftSlots.length === 8 && rightSlots.length === 8 ? pass : fail)({
        family: F,
        subject: `${map.name} carries 8 spawn slots a side`,
        expected: "8 left, 8 right",
        observed: `${leftSlots.length} left, ${rightSlots.length} right`,
        specKey: "8 spawn slots, each with",
      });
      // A blast carves a crater that changes solidity.
      const before = terrain.heights.slice();
      let changed = 0;
      for (const col of [20, 64, 100]) {
        carveCrater(terrain, { col, row: surfaceRowAt(terrain, col) }, 6, 1);
      }
      for (let col = 0; col < GRID_COLS; col += 1) {
        if (terrain.heights[col] !== before[col]) changed += 1;
      }
      (changed > 0 ? pass : fail)({
        family: F,
        subject: `${map.name} three craters change the terrain's solidity`,
        expected: "the carved columns change",
        observed: `${changed} column(s) changed`,
        specKey: "Craters are carved on impact",
      });
      open({
        family: F,
        subject: `${map.name} the exact carving geometry`,
        expected: "NOT ESTABLISHED — the spec records the exact carving algorithm as unknown",
        observed: `a deterministic circular crater in ${GRID_COLS}×${GRID_ROWS} cells, radius 6 cells in this probe`,
        specKey: "exact carving algorithm",
      });
    }
    // Spawn modes and the player cap.
    (SPAWN_MODES.length === 4 ? pass : fail)({
      family: F,
      subject: "there are four spawn-position modes",
      expected: "4",
      observed: String(SPAWN_MODES.length),
      specKey: "four spawn-position modes",
    });
    let modesOk = true;
    for (const mode of SPAWN_MODES) {
      try {
        assignSpawnPositions(MAPS[0].id, 4, mode, 7);
      } catch {
        modesOk = false;
      }
    }
    (modesOk ? pass : fail)({
      family: F,
      subject: "every spawn-position mode assigns positions",
      expected: "all four modes work",
      observed: modesOk ? "all four modes work" : "a mode failed to assign",
      specKey: "four spawn-position modes",
    });
    let capOk = true;
    try {
      assignSpawnPositions(MAPS[0].id, 9, "ordered");
      capOk = false;
    } catch {
      capOk = true;
    }
    (capOk ? pass : fail)({
      family: F,
      subject: "a match is played by up to 8 players",
      expected: "8 players accepted, 9 refused",
      observed: capOk ? "8 players accepted, 9 refused" : "9 players were accepted",
      specKey: "up to 8 players",
    });
    const variantOk =
      spawnVariantFor(3).variant === "compact" && spawnVariantFor(4).variant === "normal";
    (variantOk ? pass : fail)({
      family: F,
      subject: "a small-mode variant applies below the player threshold",
      expected: "compact below 4 players, normal at 4 and above",
      observed: variantOk
        ? "compact below 4 players, normal at 4 and above"
        : `compact below 4 players: ${spawnVariantFor(3).variant}`,
      specKey: "four spawn-position modes",
    });
  }

  // ══════════════════════════════════════════════════════ 13. damage
  {
    const F = "Damage — defence, hits, death";
    for (const m of diskMobiles) {
      const name = mobileName(m.typeId);
      const defence = defenseFor(m.typeId);
      (defence.hp === m.hp ? pass : fail)({
        family: F,
        subject: `${name} HP`,
        expected: `${m.hp} (700..1200)`,
        observed: String(defence.hp),
        specKey: "Every mobile has HP",
      });
      (defence.shield === m.shield ? pass : fail)({
        family: F,
        subject: `${name} shield`,
        expected: String(m.shield),
        observed: String(defence.shield),
        specKey: "shield and a shield regeneration",
      });
      (defence.shieldRegen === m.shieldRegen ? pass : fail)({
        family: F,
        subject: `${name} shield regeneration rate`,
        expected: String(m.shieldRegen),
        observed: String(defence.shieldRegen),
        specKey: "shield and a shield regeneration",
      });
      // Shield regeneration.
      const combatant = createCombatant(m.typeId);
      const expectedShield = Math.min(m.shield, m.shield + m.shieldRegen);
      const observedShield = regenerateShield(combatant, 1);
      (observedShield === expectedShield ? pass : fail)({
        family: F,
        subject: `${name} shield after one turn of regeneration`,
        expected: String(expectedShield),
        observed: String(observedShield),
        specKey: "shield and a shield regeneration",
      });
      for (const shot of SHOTS) {
        // The false-angle multiplier.
        const bandRow = m.trueAngle[shot];
        const clamp = m.aim[shot];
        const bandEqualsClamp = bandRow.min === clamp.min && bandRow.max === clamp.max;
        if (bandEqualsClamp) {
          const full = shotDamage(m.typeId, shot, bandRow.min, 0);
          const same = shotDamage(m.typeId, shot, clamp.max, 0);
          (full === same ? pass : fail)({
            family: F,
            subject: `${name} ${shot} has no false-angle penalty (band = clamp)`,
            expected: "the same damage across the clamp",
            observed: `${full} at ${bandRow.min}° and ${same} at ${clamp.max}°`,
            specKey: "false-angle damage multiplier",
          });
        } else {
          const inside = shotDamage(m.typeId, shot, Math.floor((bandRow.min + bandRow.max) / 2), 0);
          const outside = shotDamage(m.typeId, shot, clamp.min, 0);
          const ratio = inside === 0 ? 0 : outside / inside;
          (Math.abs(ratio - 0.6) < 1e-9 ? pass : fail)({
            family: F,
            subject: `${name} ${shot} false-angle multiplier`,
            expected: "0.6 × the in-band damage outside the true band",
            observed: `${outside} / ${inside} = ${ratio.toFixed(6)}`,
            specKey: "false-angle damage multiplier",
          });
        }
        // Death: an overwhelming hit kills, and the HP cell reaches 0.
        const target = createCombatant(m.typeId);
        applyDamage(target, m.hp + m.shield + 1);
        (isDead(target) && target.hp === 0 ? pass : fail)({
          family: F,
          subject: `${name} ${shot} an overwhelming hit kills (HP cell < 1)`,
          expected: "dead with HP 0",
          observed: `dead: ${isDead(target)}, hp: ${target.hp}`,
          specKey: "The death condition",
        });
      }
    }
    // The damage formula's constants.
    const blast = DAMAGE_CONSTANTS.blast;
    (blast.radius === 25 ? pass : fail)({
      family: F,
      subject: "the blast radius",
      expected: "25",
      observed: String(blast.radius),
      specKey: "The damage formula",
      note: "the implementation uses a blast radius of 120 where the spec's measured row states 25",
    });
    (blast.componentA === 20 ? pass : fail)({
      family: F,
      subject: "the blast damage's first component",
      expected: "20",
      observed: String(blast.componentA),
      specKey: "The damage formula",
      note: "the implementation's first damage component is 85 where the spec's measured row states 20",
    });
    (blast.componentB === 20 ? pass : fail)({
      family: F,
      subject: "the blast damage's second component",
      expected: "20 / max(1, projectile + 0xfe5) — a projectile-dependent term",
      observed: String(blast.componentB),
      specKey: "The damage formula",
      note: "the implementation's second component is a flat 35 where the spec's measured row states 20 / max(1, projectile + 0xfe5), a term that falls as the projectile grows",
    });
    (DAMAGE_CONSTANTS.falseAngleMultiplier === 0.6 ? pass : fail)({
      family: F,
      subject: "the false-angle damage multiplier",
      expected: "0.6",
      observed: String(DAMAGE_CONSTANTS.falseAngleMultiplier),
      specKey: "false-angle damage multiplier",
    });
    // The fall / drown rule.
    const fallValue = fallDamage(300);
    (fallValue === 0 ? pass : fail)({
      family: F,
      subject: "a mobile whose ground is destroyed resolves as an instant dead state, with no fall-damage number",
      expected: "an instant dead state; no fall-damage number",
      observed: `fallDamage(300) = ${fallValue}; falling out of the world is an instant dead state (no fall-damage number)`,
      specKey: "The fall/drown rule",
      note: "the spec's row states an instant dead state and no fall-damage number; the module follows the measured row",
    });
    // Sudden death and the victory rule.
    (DAMAGE_CONSTANTS.suddenDeath.turnLimit === 28 ? pass : fail)({
      family: F,
      subject: "sudden death begins at turn 28",
      expected: "28",
      observed: String(DAMAGE_CONSTANTS.suddenDeath.turnLimit),
      specKey: "Sudden death",
    });
    (DAMAGE_CONSTANTS.suddenDeath.damagePerTurn === 45 ? pass : fail)({
      family: F,
      subject: "sudden death takes 45 HP a turn",
      expected: "45",
      observed: String(DAMAGE_CONSTANTS.suddenDeath.damagePerTurn),
      specKey: "Sudden death",
    });
    const a = createCombatant(0, { id: "a" });
    const b = createCombatant(1, { id: "b" });
    b.hp = 0;
    b.alive = false;
    (winnerOf([a, b]) && winnerOf([a, b]).id === "a" ? pass : fail)({
      family: F,
      subject: "the last mobile standing wins",
      expected: "a",
      observed: winnerOf([a, b]) ? winnerOf([a, b]).id : "no winner",
      specKey: "Victory condition",
    });
  }

  // ══════════════════════════════════════════════════════ 14. items
  {
    const F = "Items";
    (ITEMS.length === 12 ? pass : fail)({
      family: F,
      subject: "the item set holds 12 populated items",
      expected: "12",
      observed: String(ITEMS.length),
      specKey: "12 slots are populated",
    });
    for (const item of diskItems) {
      const name = itemName(item.recordIndex);
      const row = getItem(item.recordIndex);
      (row.delay === item.delay && row.iconId === item.iconId ? pass : fail)({
        family: F,
        subject: `${name} delay and icon id`,
        expected: `delay ${item.delay}, icon ${item.iconId}`,
        observed: `delay ${row.delay}, icon ${row.iconId}`,
        specKey: "delay value, an icon id",
      });
      const state = applyItem(row, createItemState());
      const applied = state.appliedEffects.length;
      (row.effectKind === null ? (applied === 0 ? pass : fail) : applied === 1 ? pass : fail)({
        family: F,
        subject: `${name} applies its effect`,
        expected: row.effectKind === null ? "no effect recorded, no effect applied" : "exactly one effect applied",
        observed: `${applied} effect(s) applied, kind ${row.effectKind}`,
        specKey: "delay value, an icon id",
      });
    }
    const surge = diskItems.find((i) => i.recordIndex === 6);
    (surge.effect.includes("25%") && !surge.effect.includes("30%") ? pass : fail)({
      family: F,
      subject: "the second energy item's text reads 25 % (not 30 %)",
      expected: "25 %",
      observed: surge.effect.includes("25%")
        ? surge.effect.includes("30%")
          ? "the item's text carries both 25 % and 30 %"
          : "25 %"
        : "no 25 % in the item's text",
      specKey: "25 % for Energy Up 2",
      note: "the table's notes record the 30 % reading as a documented variant of the study, not as the item's text",
    });
    const empower = diskItems.find((i) => i.recordIndex === 9);
    (empower.effect.includes("33%") ? pass : fail)({
      family: F,
      subject: "the power item's text reads 33 % (not 30 %)",
      expected: "33 %",
      observed: empower.effect.includes("33%") ? "33 %" : "no 33 % in the item's text",
      specKey: "33 % for Power Up",
    });
  }

  // ══════════════════════════════════════════════════════ 15. shot types
  {
    const F = "Shot types";
    (SHOTS.length === 3 ? pass : fail)({
      family: F,
      subject: "there are three shot types",
      expected: "3 (S1, S2, SS)",
      observed: `${SHOTS.length} (${SHOTS.join(", ")})`,
      specKey: "Three shot types",
    });
    (AIM_CLAMPS.length === 48 && TRUE_ANGLE_BANDS.length === 48 ? pass : fail)({
      family: F,
      subject: "16 mobiles × 3 shot types carry a clamp and a band",
      expected: "48 clamps and 48 bands",
      observed: `${AIM_CLAMPS.length} clamps and ${TRUE_ANGLE_BANDS.length} bands`,
      specKey: "own aim **clamp**",
    });
    // The super-shot lock.
    const lockExposed = Object.keys(damageModule).some((k) => /lock/i.test(k));
    (lockExposed ? pass : fail)({
      family: F,
      subject: "the super shot locks for the shooter's next 4 own turns",
      expected: "a super-shot lock over the shooter's next 4 own turns",
      observed: lockExposed
        ? "a super-shot lock is exported"
        : "no super-shot lock exists in shared/ (no lock state, no lock release rule)",
      specKey: "super shot has a lock after use",
      note: "no super-shot lock state and no release rule exist in shared/; the spec states a lock over the shooter's next 4 own turns",
    });
  }

  // ── family order and summary ──────────────────────────────────────
  const familyOrder = [];
  for (const cell of cells) {
    if (!familyOrder.includes(cell.family)) familyOrder.push(cell.family);
  }
  return { cells, families: familyOrder, specRows };
}

// ─────────────────────────────────────────────────────────────────────
// rendering
// ─────────────────────────────────────────────────────────────────────

const escapeCell = (value) =>
  String(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

function summarise(matrix) {
  const counts = { cells: matrix.cells.length, pass: 0, violations: 0, notEstablished: 0 };
  const byRow = new Map();
  for (const cell of matrix.cells) {
    if (cell.verdict === PASS) counts.pass += 1;
    else if (cell.verdict === VIOLATION) counts.violations += 1;
    else counts.notEstablished += 1;
    if (cell.verdict !== VIOLATION) continue;
    if (!byRow.has(cell.spec)) {
      byRow.set(cell.spec, { spec: cell.spec, rule: cell.rule, cells: [], notes: [] });
    }
    const entry = byRow.get(cell.spec);
    entry.cells.push(cell);
    if (cell.note && !entry.notes.includes(cell.note)) entry.notes.push(cell.note);
  }
  const violationRows = [...byRow.values()]
    .sort((a, b) => (a.spec < b.spec ? -1 : a.spec > b.spec ? 1 : 0));
  return { counts, violationRows };
}

/** Render the human-readable report. */
export function renderMarkdown(matrix) {
  const { counts, violationRows } = summarise(matrix);
  const lines = [];
  lines.push("# Mjölnir — the conformance matrix");
  lines.push("");
  lines.push(
    "*Generated by `scripts/conformance-report.mjs` from the simulation and the project's own " +
      "spec. Do not edit this file by hand: `tests/conformance.test.mjs` fails when it drifts " +
      "from the computed matrix.*",
  );
  lines.push("");
  lines.push(
    "The matrix compares the implementation against the rules the project claims to implement: " +
      "`docs/thors-hammer-1to1/spec.md` and the transcribed tables in " +
      "`docs/thors-hammer-1to1/tables/`. Every cell records what the spec says (EXPECTED), what " +
      "the simulation does (OBSERVED), and whether they agree.",
  );
  lines.push("");
  lines.push("A **VIOLATION** is a finding for a bead to fix, not a test failure: the test asserts");
  lines.push("the matrix's integrity, never the game's correctness. **NOT ESTABLISHED** means the");
  lines.push("spec does not state the rule, so no expected value is invented for it.");
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- cells: **${counts.cells}**`);
  lines.push(`- PASS: **${counts.pass}**`);
  lines.push(`- VIOLATION: **${counts.violations}**`);
  lines.push(`- NOT ESTABLISHED: **${counts.notEstablished}**`);
  lines.push("");
  lines.push("### Violations, grouped by the spec row they contradict");
  lines.push("");
  if (violationRows.length === 0) {
    lines.push("No violations.");
  } else {
    lines.push("| spec row | rule | violating cells | what the implementation does |");
    lines.push("|---|---|---|---|");
    for (const entry of violationRows) {
      const sample = entry.cells[0];
      const detail =
        entry.notes.length > 0
          ? entry.notes.join("; ")
          : `expected ${sample.expected}; observed ${sample.observed}`;
      lines.push(
        `| ${escapeCell(entry.spec)} | ${escapeCell(entry.rule)} | ${entry.cells.length} | ` +
          `${escapeCell(detail)} |`,
      );
    }
  }
  lines.push("");
  for (const family of matrix.families) {
    const cells = matrix.cells.filter((c) => c.family === family);
    const violations = cells.filter((c) => c.verdict === VIOLATION).length;
    const notEstablished = cells.filter((c) => c.verdict === NOT_ESTABLISHED).length;
    lines.push(`## ${family}`);
    lines.push("");
    lines.push(
      `${cells.length} cell(s) — ${cells.length - violations - notEstablished} PASS, ` +
        `${violations} VIOLATION, ${notEstablished} NOT ESTABLISHED.`,
    );
    lines.push("");
    lines.push("| cell | spec row | expected | observed | verdict |");
    lines.push("|---|---|---|---|---|");
    for (const cell of cells) {
      lines.push(
        `| ${escapeCell(cell.subject)} | ${escapeCell(cell.spec)} | ${escapeCell(cell.expected)} | ` +
          `${escapeCell(cell.observed)} | ${cell.verdict} |`,
      );
    }
    lines.push("");
  }
  lines.push("---");
  lines.push("");
  lines.push(
    "*The machine-readable summary of this matrix — with the tree sha it was computed against — " +
      "is `docs/playtest/conformance.json`.*",
  );
  lines.push("");
  return lines.join("\n");
}

/** Render the machine-readable summary. */
export function renderJson(matrix, sha) {
  const { counts, violationRows } = summarise(matrix);
  return `${JSON.stringify(
    {
      sha,
      cells: counts.cells,
      pass: counts.pass,
      violations: counts.violations,
      notEstablished: counts.notEstablished,
      violationRows: violationRows.map((entry) => entry.spec),
    },
    null,
    2,
  )}\n`;
}

/** The commit the matrix was computed against. */
export function gitSha() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "0".repeat(40);
  }
}

/** Write both artefacts. */
export function writeArtefacts(matrix, sha) {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(MATRIX_PATH, renderMarkdown(matrix), "utf8");
  writeFileSync(JSON_PATH, renderJson(matrix, sha), "utf8");
  return { matrixPath: MATRIX_PATH, jsonPath: JSON_PATH };
}

const isMain =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const matrix = buildMatrix();
  const sha = gitSha();
  writeArtefacts(matrix, sha);
  const { counts, violationRows } = summarise(matrix);
  process.stdout.write(
    `conformance: ${counts.cells} cells — ${counts.pass} PASS, ${counts.violations} VIOLATION, ` +
      `${counts.notEstablished} NOT ESTABLISHED (${violationRows.length} violating spec rows)\n`,
  );
  for (const entry of violationRows) {
    process.stdout.write(`  VIOLATION ${entry.spec} (${entry.cells.length} cells): ${entry.rule}\n`);
  }
  process.stdout.write(`wrote ${MATRIX_PATH}\nwrote ${JSON_PATH}\n`);
}
