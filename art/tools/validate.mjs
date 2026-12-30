#!/usr/bin/env node
// art/tools/validate.mjs — the self-check for the art tree.
//
//   node art/tools/validate.mjs
//   node art/tools/validate.mjs --src <vectors> --palette <palette.json> --out <dir>
//
// Exits non-zero on:
//   - a source shape with no fill rule (missing/unknown fill token or fillRule)
//   - a palette token no source asset references
//   - a missing or stale built asset
//   - a hex literal in built output

import {
  option,
  DEFAULT_MOBILE_SRC,
  DEFAULT_OUT,
  DEFAULT_PALETTE,
  DEFAULT_SRC,
  loadMobileSources,
  loadPalette,
  loadSources,
  validateMobileSources,
  validateOutputs,
  validatePalette,
  validateSources,
} from "./lib.mjs";

try {
  const args = process.argv.slice(2);
  const srcDir = option(args, "--src", DEFAULT_SRC);
  const palettePath = option(args, "--palette", DEFAULT_PALETTE);
  const outDir = option(args, "--out", DEFAULT_OUT);

  const palette = loadPalette(palettePath);
  const errors = validatePalette(palette);

  const loaded = loadSources(srcDir);
  errors.push(...loaded.errors);

  let sourceCheck = { errors: [], referenced: new Set(), shapeCount: 0 };
  if (loaded.errors.length === 0) {
    sourceCheck = validateSources(loaded.assets, palette, { requireAllTokens: true });
    errors.push(...sourceCheck.errors);
  }

  // B89: the generated mobile sources (art/mobiles/*.json) are
  // token-only game art — validate them too.
  const mobileDir = option(args, "--mobiles", DEFAULT_MOBILE_SRC);
  const mobile = loadMobileSources(mobileDir);
  errors.push(...mobile.errors);
  if (mobile.errors.length === 0) {
    const mobileCheck = validateMobileSources(mobile.assets, palette);
    errors.push(...mobileCheck.errors);
  }

  if (errors.length === 0) {
    errors.push(...validateOutputs(loaded.assets, outDir));
  }

  if (errors.length) {
    console.error(`FAIL: validator found ${errors.length} problem(s):`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  console.log(
    `ok: ${loaded.assets.length} source asset(s) + ${mobile.assets.length} mobile source(s), ` +
      `${sourceCheck.shapeCount} shape(s), ` +
      `${sourceCheck.referenced.size} palette token(s) referenced, outputs fresh in ${outDir}`,
  );
} catch (err) {
  console.error(`FAIL: ${err.message}`);
  process.exit(1);
}
