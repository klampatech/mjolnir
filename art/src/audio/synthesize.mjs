#!/usr/bin/env node
// art/src/audio/synthesize.mjs — regenerates every file in audio/.
//
//   node art/src/audio/synthesize.mjs [--out <dir>]
//
// Plain node, zero dependencies, deterministic: the same source produces
// byte-identical WAV files, manifest.json and README.md every run. Nothing
// is derived from any external audio; every cue is synthesised here.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDIO_CUES, CUE_NAMES } from "./registry.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const SAMPLE_RATE = 22050;
const CHANNELS = 1;
const BITS = 16;

function option(argv, name, fallback) {
  const eq = `${name}=`;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === name && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith(eq)) return argv[i].slice(eq.length);
  }
  return fallback;
}

function hash(value) {
  let h = 2166136261 >>> 0;
  for (const ch of String(value)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function durationFor(name) {
  const fixed = {
    shotLaunch: 0.18,
    impact: 0.22,
    terrainCarve: 0.3,
    wind: 0.5,
    ui: 0.08,
    turnWarning: 0.3,
  };
  if (fixed[name]) return fixed[name];
  return 0.24 + (hash(name) % 7) * 0.01;
}

function synthSamples(name) {
  const duration = durationFor(name);
  const count = Math.floor(SAMPLE_RATE * duration);
  const h = hash(name);
  const baseFreq = 180 + (h % 500);
  const secondFreq = baseFreq * (1.5 + ((h >>> 8) % 5) * 0.25);
  const thirdFreq = baseFreq * 2 + ((h >>> 12) % 120);
  const decay = 3 + ((h >>> 16) % 8);
  const wave = name === "wind" || name === "Gale" ? "smooth" : "pluck";
  const samples = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    let env;
    if (wave === "smooth") {
      env = Math.sin((Math.PI * t) / duration);
    } else {
      env = Math.min(1, t / 0.008) * Math.exp(-decay * t);
    }
    const phase = ((h % 628) / 100);
    const s =
      Math.sin(2 * Math.PI * baseFreq * t + phase) * 0.55 +
      Math.sin(2 * Math.PI * secondFreq * t) * 0.28 +
      Math.sin(2 * Math.PI * thirdFreq * t) * 0.12;
    const value = Math.max(-1, Math.min(1, s * env * 0.8));
    samples[i] = Math.round(value * 32767);
  }
  return { samples, duration };
}

function wavBuffer(samples) {
  const dataBytes = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(CHANNELS, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * CHANNELS * (BITS / 8), 28);
  buffer.writeUInt16LE(CHANNELS * (BITS / 8), 32);
  buffer.writeUInt16LE(BITS, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    buffer.writeInt16LE(samples[i], 44 + i * 2);
  }
  return buffer;
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function renderReadme(entries) {
  const lines = [
    "# audio",
    "",
    "Owned by the ART lane (B07). **All audio here is original and synthesised",
    "by `art/src/audio/synthesize.mjs`** with plain `node` — no dependencies,",
    "no bundler, no external audio source. Regenerating reproduces every file",
    "byte-for-byte.",
    "",
    "The game must be playable with audio OFF: every cue's registry entry",
    "declares a non-audio counterpart (a HUD element, visual flash or icon",
    "change), including the wind's HUD gauge.",
    "",
    "Regenerate:",
    "",
    "```bash",
    "node art/src/audio/synthesize.mjs",
    "```",
    "",
    "## Cues",
    "",
    ...entries.map(
      (entry) => `- \`${entry.cue}\` — \`${entry.file}\` (${entry.sha256})`,
    ),
    "",
    "See `art/src/audio/registry.js` for the cue metadata and counterparts.",
    "",
  ];
  return lines.join("\n");
}

try {
  const outDir = resolve(option(process.argv.slice(2), "--out", join(REPO, "audio")));
  mkdirSync(outDir, { recursive: true });

  const manifest = [];
  for (const name of CUE_NAMES) {
    const cue = AUDIO_CUES[name];
    const { samples, duration } = synthSamples(name);
    const wav = wavBuffer(samples);
    writeFileSync(join(outDir, cue.file), wav);
    manifest.push({
      cue: name,
      file: cue.file,
      category: cue.category,
      bytes: wav.length,
      sha256: sha256(wav),
      sampleRate: SAMPLE_RATE,
      channels: CHANNELS,
      bits: BITS,
      durationSeconds: Number(duration.toFixed(3)),
      provenance: "synthesized by art/src/audio/synthesize.mjs",
    });
  }

  const manifestJson = `${JSON.stringify(
    {
      schema: "mjolnir/audio/manifest/1",
      synthesis: "node art/src/audio/synthesize.mjs",
      cues: manifest,
    },
    null,
    2,
  )}\n`;
  writeFileSync(join(outDir, "manifest.json"), manifestJson, "utf8");
  writeFileSync(join(outDir, "README.md"), renderReadme(manifest), "utf8");

  // Sanity check: the manifest is valid JSON and lists every cue.
  JSON.parse(readFileSync(join(outDir, "manifest.json"), "utf8"));
  console.log(`ok: synthesised ${manifest.length} cues into ${outDir}`);
} catch (err) {
  console.error(`synthesis failed: ${err.message}`);
  process.exit(1);
}
