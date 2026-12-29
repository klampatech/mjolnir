// tests/styles.test.mjs
//
// The screens must have a stylesheet, and the stylesheet must read the
// SAME palette the components do.
//
// There was NO stylesheet in this repository: the screens were raw DOM
// with the palette's colours applied inline, which is why the waiting room
// looked like an unstyled form. These tests make that impossible to
// reintroduce silently.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { TOKENS } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const CSS = join(REPO, "client", "styles.css");
const INDEX = join(REPO, "client", "index.html");

test("the client has a stylesheet and the page links it", () => {
  assert.ok(existsSync(CSS), "client/styles.css exists");
  const html = readFileSync(INDEX, "utf8");
  assert.match(
    html,
    /<link[^>]+rel=["']stylesheet["'][^>]+href=["']\.\/styles\.css["']/,
    "client/index.html links the stylesheet",
  );
});

test("every colour the stylesheet asks for is a real palette token", () => {
  const css = readFileSync(CSS, "utf8");
  const used = new Set(
    [...css.matchAll(/var\(--mjolnir-([a-zA-Z0-9-]+)/g)].map((m) => m[1]),
  );
  assert.ok(used.size > 0, "the stylesheet uses the palette's variables");

  const known = new Set(
    Object.keys(TOKENS).map((token) => token.replace(".", "-")),
  );
  // The stylesheet's own ink colours are derived, not palette tokens; they
  // are declared in :root and are not looked up.
  const derived = new Set([
    "ink-muted",
    "ink-faint",
    "font-display",
    "font-ui",
    "gap",
    "gap-tight",
    "radius",
    "edge",
  ]);
  for (const name of used) {
    if (derived.has(name)) continue;
    assert.ok(
      known.has(name),
      `the stylesheet asks for --mjolnir-${name}, which is not a palette token (${[
        ...known,
      ].join(", ")})`,
    );
  }
});

test("the stylesheet dresses the kit's components", () => {
  const css = readFileSync(CSS, "utf8");
  for (const family of [
    "panel",
    "rosterList",
    "itemSlot",
    "valueBar",
    "tooltip",
  ]) {
    assert.ok(
      css.includes(`data-family="${family}"`),
      `the stylesheet has no rule for the ${family} component`,
    );
  }
  // The button family is dressed by element: the kit's button carries
  // inline palette colours, and the plain buttons beside it (the "leave
  // room" control) must look like it.
  assert.match(css, /(^|\n)button \{/, "the stylesheet dresses the buttons");
});
