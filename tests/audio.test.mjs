// tests/audio.test.mjs — B07: the audio pass.
//
// Covers criteria 1–9 of queue/b07-the-audio-pass.md. The synthesis is
// re-run into temporary directories and compared byte-for-byte with audio/.
// Criterion 10 is MANUAL (no audio device).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const AUDIO_DIR = join(REPO, "audio");
const AUDIO_SRC_DIR = join(REPO, "art", "src", "audio");
const SYNTH = join(AUDIO_SRC_DIR, "synthesize.mjs");
const PACKAGE_JSON = join(REPO, "package.json");

const audio = await import(
  pathToFileURL(join(AUDIO_SRC_DIR, "index.js")).href
);
const {
  AUDIO_CUES,
  CUE_NAMES,
  WEATHER_CUES,
  windIntensity,
  createBreezeBed,
  windDisturbance,
  WIND_OSCILLATION_CYCLE,
  createTurnClock,
  TURN_WINDOW_TICKS,
  createMixer,
  DEFAULT_MAX_VOICES,
  createAudioEngine,
} = audio;

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

function hashTree(dir) {
  const map = {};
  for (const rel of walk(dir)) {
    const buf = readFileSync(join(dir, rel));
    map[rel] = createHash("sha256").update(buf).digest("hex");
  }
  return map;
}

function runSynth(outDir) {
  return spawnSync(process.execPath, [SYNTH, "--out", outDir], {
    encoding: "utf8",
    timeout: 30_000,
  });
}

// Criterion 1 — complete cue set.
test("audio registry exposes exactly the required cue families and weather cues", () => {
  const expected = [
    "shotLaunch",
    "impact",
    "terrainCarve",
    "wind",
    "ui",
    "Beacon",
    "Cyclone",
    "Arc",
    "Gale",
    "Warden",
    "Nightsong",
    "Umbra",
    "turnWarning",
  ];
  assert.deepEqual([...CUE_NAMES], expected);
  assert.deepEqual(Object.keys(AUDIO_CUES), expected);
  assert.deepEqual([...WEATHER_CUES], [
    "Beacon",
    "Cyclone",
    "Arc",
    "Gale",
    "Warden",
    "Nightsong",
    "Umbra",
  ]);
  for (const name of expected) {
    assert.equal(typeof AUDIO_CUES[name].file, "string");
    assert.ok(AUDIO_CUES[name].file.endsWith(".wav"));
  }
});

// Criterion 2 — turn warning fires at exactly tick 400, once.
test("turn warning fires at exactly 400 ticks, not at 399, and only once", () => {
  assert.equal(TURN_WINDOW_TICKS, 400);
  let warnings = [];
  const clock = createTurnClock({
    onWarning: (event) => warnings.push(event),
  });
  assert.equal(clock.advance(399), 399);
  assert.equal(clock.fired, false);
  assert.equal(warnings.length, 0);
  assert.equal(clock.advance(1), 400);
  assert.equal(clock.fired, true);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].tick, 400);
  assert.equal(warnings[0].cue, "turnWarning");
  clock.advance(20);
  assert.equal(warnings.length, 1, "warning must not fire again in the same turn");
});

test("the audio engine schedules the turn warning from the simulation turn ticks", () => {
  const scheduled = [];
  const engine = createAudioEngine({ onSchedule: (voice) => scheduled.push(voice) });
  engine.tick(399);
  assert.equal(engine.turnWarningFired, false);
  engine.tick(1);
  assert.equal(engine.turnWarningFired, true);
  const warnings = scheduled.filter((v) => v.cueName === "turnWarning");
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].tick, 400);
  engine.tick(5);
  assert.equal(scheduled.filter((v) => v.cueName === "turnWarning").length, 1);
});

// Criterion 3 — wind intensity monotonic over 0..26, 0 silent, 26 max loudest.
test("wind gain and playbackRate are monotonic over 0–26; 0 is silent, 26 loudest", () => {
  let prev = windIntensity(0);
  assert.equal(prev.gain, 0, "force 0 is silent");
  let maxGain = prev.gain;
  let maxRate = prev.playbackRate;
  for (let force = 1; force <= 26; force++) {
    const cur = windIntensity(force);
    assert.ok(cur.gain >= prev.gain, `gain monotonic at ${force}`);
    assert.ok(cur.playbackRate >= prev.playbackRate, `rate monotonic at ${force}`);
    prev = cur;
    maxGain = Math.max(maxGain, cur.gain);
    maxRate = Math.max(maxRate, cur.playbackRate);
  }
  assert.equal(windIntensity(26).gain, maxGain);
  assert.equal(windIntensity(26).playbackRate, maxRate);
  assert.ok(windIntensity(26).gain > windIntensity(25).gain);
  assert.equal(windIntensity(100).gain, windIntensity(26).gain);
  assert.equal(windIntensity(-1).gain, 0);
});

// Criterion 4 — continuous smoothed bed, both perturbations smoothed.
test("wind bed updates per tick with a smoothed force covering both perturbations", () => {
  assert.deepEqual([...WIND_OSCILLATION_CYCLE], [-1, 0, 1, 0, 1, 0, -1, 0]);

  // The disturbance is in range and skipped exactly half the time.
  const disturbances = Array.from({ length: 16 }, (_, turn) =>
    windDisturbance(turn, 0),
  );
  assert.equal(disturbances.filter((d) => d.applied).length, 8);
  for (const d of disturbances) {
    assert.ok(d.force >= -2 && d.force <= 1, `disturbance force ${d.force}`);
    assert.ok(d.angle >= -3 && d.angle <= 2, `disturbance angle ${d.angle}`);
  }

  // Oscillation is smoothed (not an instant step).
  const oscBed = createBreezeBed({ baseStrength: 12, smoothing: 0.5 });
  const oscStep = oscBed.update(0, {
    disturbance: { applied: false, force: 0, angle: 0 },
  });
  assert.equal(oscStep.oscillation, -1);
  assert.equal(oscStep.target, 11);
  assert.equal(oscStep.smoothedStrength, 11.5);

  // Disturbance is smoothed too: difference is smoothing * force, not force.
  const bedNoDist = createBreezeBed({ baseStrength: 10, smoothing: 0.5 });
  const bedDist = createBreezeBed({ baseStrength: 10, smoothing: 0.5 });
  const noDist = bedNoDist.update(0, {
    disturbance: { applied: false, force: 0, angle: 0 },
  });
  const withDist = bedDist.update(0, {
    disturbance: { applied: true, force: 1, angle: 0 },
  });
  assert.equal(noDist.target, 9);
  assert.equal(withDist.target, 10);
  assert.equal(noDist.smoothedStrength, 9.5);
  assert.equal(withDist.smoothedStrength, 10);
  assert.ok(
    Math.abs(withDist.smoothedStrength - noDist.smoothedStrength - 0.5) < 1e-9,
    "smoothing is applied to the disturbance as well as the oscillation",
  );

  // Repeated per-tick updates move smoothly through the cycle.
  const bed = createBreezeBed({ baseStrength: 12, smoothing: 0.25 });
  let last = bed.update(0);
  for (let tick = 1; tick < 8; tick++) {
    const next = bed.update(tick);
    assert.ok(next.smoothedStrength >= 0 && next.smoothedStrength <= 26);
    last = next;
  }
  assert.ok(last.smoothedStrength >= 0 && last.smoothedStrength <= 26);
});

// Criterion 5 — playable with audio off: counterparts + muted mode.
test("every cue declares a non-audio counterpart and muted mode schedules nothing", () => {
  for (const name of CUE_NAMES) {
    const counterpart = AUDIO_CUES[name].counterpart;
    assert.ok(counterpart, `${name} counterpart`);
    assert.equal(typeof counterpart.type, "string");
    assert.ok(counterpart.type.length > 0);
    assert.equal(typeof counterpart.element, "string");
    assert.ok(counterpart.element.length > 0);
    assert.equal(typeof counterpart.description, "string");
    assert.ok(counterpart.description.length > 0);
  }
  assert.equal(AUDIO_CUES.wind.counterpart.element, "hud-wind-gauge");

  let scheduleCalls = 0;
  const engine = createAudioEngine({
    muted: true,
    onSchedule: () => {
      scheduleCalls += 1;
    },
  });
  assert.equal(engine.muted, true);
  for (const name of CUE_NAMES) {
    const result = engine.trigger(name, 10);
    assert.equal(result.scheduled, false, `${name} not scheduled when muted`);
    assert.equal(result.muted, true);
    assert.equal(result.reason, "muted");
  }
  assert.equal(scheduleCalls, 0);
  assert.equal(engine.voices.length, 0);
  assert.equal(engine.trigger("wind", 10).scheduled, false);

  // Unmuting is possible and does not throw.
  engine.setMuted(false);
  assert.equal(engine.trigger("impact", 10).scheduled, true);
});

// Criterion 6 — our weather cue names only, none of the original's.
test("weather cues use our names; original weather names are absent as cue names", () => {
  const forbidden = [
    "Force",
    "Tornado",
    "Lightning",
    "Wind",
    "Thor",
    "Moon",
    "Eclipse",
  ];
  assert.deepEqual([...WEATHER_CUES], [
    "Beacon",
    "Cyclone",
    "Arc",
    "Gale",
    "Warden",
    "Nightsong",
    "Umbra",
  ]);
  for (const name of forbidden) {
    assert.equal(CUE_NAMES.includes(name), false, `cue list has ${name}`);
    assert.equal(Object.hasOwn(AUDIO_CUES, name), false, `registry has ${name}`);
    assert.equal(WEATHER_CUES.includes(name), false, `weather list has ${name}`);
  }
  const files = [
    ...walk(AUDIO_DIR).map((f) => join(AUDIO_DIR, f)),
    ...walk(AUDIO_SRC_DIR).map((f) => join(AUDIO_SRC_DIR, f)),
  ];
  for (const full of files) {
    const text = readFileSync(full).toString("latin1");
    for (const name of forbidden) {
      assert.equal(
        text.includes(name),
        false,
        `${relative(REPO, full)} contains forbidden cue name "${name}"`,
      );
    }
  }
});

// Criterion 7 — ours and regenerable, byte-for-byte, no external source.
test("re-running synthesis reproduces every file in audio/ byte-for-byte", () => {
  const root = mkdtempSync(join(tmpdir(), "mjolnir-audio-"));
  try {
    const outA = join(root, "a");
    const outB = join(root, "b");
    for (const out of [outA, outB]) {
      const r = runSynth(out);
      assert.equal(r.status, 0, `synth failed:\n${r.stdout}\n${r.stderr}`);
    }
    const shipped = hashTree(AUDIO_DIR);
    const a = hashTree(outA);
    const b = hashTree(outB);
    assert.deepEqual(a, b, "synthesis is deterministic");
    assert.deepEqual(shipped, a, "audio/ differs from a fresh synthesis");

    // Every shipped file is an output of the synthesis: wavs + manifest + README.
    const expectedFiles = [
      ...CUE_NAMES.map((name) => AUDIO_CUES[name].file),
      "manifest.json",
      "README.md",
    ].sort();
    assert.deepEqual(Object.keys(shipped).sort(), expectedFiles);

    // WAV files are valid RIFF/WAVE headers and every cue file is listed.
    const manifest = JSON.parse(readFileSync(join(AUDIO_DIR, "manifest.json"), "utf8"));
    assert.equal(manifest.cues.length, CUE_NAMES.length);
    for (const entry of manifest.cues) {
      assert.ok(entry.sha256);
      assert.equal(entry.provenance, "synthesized by art/src/audio/synthesize.mjs");
      const buf = readFileSync(join(AUDIO_DIR, entry.file));
      assert.equal(buf.subarray(0, 4).toString("ascii"), "RIFF");
      assert.equal(buf.subarray(8, 12).toString("ascii"), "WAVE");
      assert.equal(
        createHash("sha256").update(buf).digest("hex"),
        entry.sha256,
      );
    }

    // The synthesis source reads nothing from outside its own output tree and
    // references no original assets or external reference material.
    const synthText = readFileSync(SYNTH, "utf8");
    assert.equal(/mjolnir-refs|refs\/|\.dat\b|\.gme\b/i.test(synthText), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Criterion 8 — not a build step: plain node, zero dependencies, no bundler.
test("synthesis runs under plain node with zero package dependencies", () => {
  const pkg = JSON.parse(readFileSync(PACKAGE_JSON, "utf8"));
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0);
  assert.equal(Object.keys(pkg.devDependencies || {}).length, 0);
  const synthText = readFileSync(SYNTH, "utf8");
  for (const m of synthText.matchAll(/from\s+["']([^"']+)["']/g)) {
    const spec = m[1];
    assert.ok(
      spec.startsWith("node:") || spec.startsWith("./"),
      `unexpected non-builtin import ${spec}`,
    );
  }
  assert.equal(/webpack|rollup|esbuild|vite|babel/i.test(synthText), false);
});

// Criterion 9 — bounded deterministic mixer, sim-tick driven.
test("mixer caps simultaneous voices and is driven by the simulation tick, not a wall clock", () => {
  assert.ok(DEFAULT_MAX_VOICES > 0);
  const mixer = createMixer({ maxVoices: 4 });
  mixer.setSimulationTick(1234);
  let scheduled = 0;
  for (let i = 0; i < 20; i++) {
    const result = mixer.trigger("impact");
    if (result.scheduled) scheduled++;
  }
  assert.equal(scheduled, 4, "voices are capped at maxVoices");
  assert.equal(mixer.voices.length, 4);
  assert.equal(mixer.dropped, 16);
  for (const voice of mixer.voices) {
    assert.equal(voice.tick, 1234, "voices carry the simulation tick");
    assert.equal(voice.cueName, "impact");
  }

  // Releasing one voice makes room again.
  assert.equal(mixer.release(mixer.voices[0].id), true);
  assert.equal(mixer.voices.length, 3);
  assert.equal(mixer.trigger("impact").scheduled, true);
  assert.equal(mixer.voices.length, 4);

  // No wall-clock or random source in the audio modules / synthesis.
  const files = [
    ...walk(AUDIO_SRC_DIR).map((f) => join(AUDIO_SRC_DIR, f)),
    SYNTH,
  ];
  for (const full of files) {
    const text = readFileSync(full, "utf8");
    assert.equal(/Date\.now|new Date\(|performance\.now|Math\.random/.test(text), false, `${relative(REPO, full)} uses wall clock/random`);
  }
  const engine = createAudioEngine();
  engine.tick(1, { windStrength: 12 });
  assert.equal(engine.windBed.smoothedStrength >= 0, true);
});
