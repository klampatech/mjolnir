#!/usr/bin/env node
// art/tools/build.mjs — the one build entry point for the art pipeline.
//
//   node art/tools/build.mjs
//   node art/tools/build.mjs --src <vectors> --palette <palette.json> --out <dir>
//
// Reads art/src/vectors/*.json and writes vector-path ES modules to
// art/src/generated/. Deterministic: no clock, no randomness, no absolute
// paths in the output. Running it twice gives byte-identical files.

import {
  option,
  DEFAULT_OUT,
  DEFAULT_PALETTE,
  DEFAULT_SRC,
  loadPalette,
  loadSources,
  validatePalette,
  validateSources,
  writeOutputs,
} from "./lib.mjs";

function fail(errors) {
  console.error(`build failed: ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

try {
  const args = process.argv.slice(2);
  const srcDir = option(args, "--src", DEFAULT_SRC);
  const palettePath = option(args, "--palette", DEFAULT_PALETTE);
  const outDir = option(args, "--out", DEFAULT_OUT);

  const palette = loadPalette(palettePath);
  const paletteErrors = validatePalette(palette);
  const loaded = loadSources(srcDir);
  const sourceCheck = validateSources(loaded.assets, palette, {
    requireAllTokens: false,
  });
  const errors = [...paletteErrors, ...loaded.errors, ...sourceCheck.errors];
  if (errors.length) fail(errors);

  const outputs = writeOutputs(outDir, loaded.assets);
  console.log(
    `ok: built ${loaded.assets.length} asset(s) -> ${outputs.size} module(s) in ${outDir}`,
  );
} catch (err) {
  console.error(`build failed: ${err.message}`);
  process.exit(1);
}
