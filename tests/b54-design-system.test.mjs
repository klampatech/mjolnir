// tests/b54-design-system.test.mjs — B54: the UI design system.
//
// Covers every acceptance criterion of queue/b54-the-ui-design-system.md
// against the runtime surface: the palette data, the stylesheet, the kit's
// rendered DOM, the real server's font responses, the design document's
// tables and the style bible.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createHostServer } from "../server/server.js";
import { TOKENS, resolve as resolveToken } from "../art/src/palette.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const PALETTE_JSON = join(REPO, "art", "palette.json");
const DESIGN_MD = join(REPO, "docs", "design", "2026-12-29-ui-mockups.md");
const CSS_PATH = join(REPO, "client", "styles.css");
const FONTS_DIR = join(REPO, "client", "fonts");
const STYLE_BIBLE = join(REPO, "docs", "style-bible.md");
const UI_KIT_DIR = join(REPO, "art", "src", "ui");
const SCREENS_DIR = join(REPO, "client", "ui");

const palette = JSON.parse(readFileSync(PALETTE_JSON, "utf8"));
const designMd = readFileSync(DESIGN_MD, "utf8");
const css = readFileSync(CSS_PATH, "utf8");
const kit = await import(pathToFileURL(join(UI_KIT_DIR, "index.js")).href);
const design = await import(pathToFileURL(join(UI_KIT_DIR, "design.js")).href);
const motion = await import(pathToFileURL(join(UI_KIT_DIR, "motion.js")).href);
const { BY_TYPE_ID } = await import(
  pathToFileURL(join(REPO, "art", "src", "mobiles", "index.js")).href
);
const { DEFAULT_SETTINGS, normalizeSettings, createMemoryStorage, createSettingsStore } =
  await import(pathToFileURL(join(UI_KIT_DIR, "preferences.js")).href);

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

function findById(root, id) {
  return allNodes(root).find((n) => n.id === id);
}

function cssRootVars(source) {
  const block = source.match(/:root\s*\{([\s\S]*?)\}/);
  assert.ok(block, "styles.css declares :root");
  const vars = {};
  for (const m of block[1].matchAll(/--mjolnir-([a-zA-Z0-9-]+)\s*:\s*([^;]+);/g)) {
    vars[m[1]] = m[2].replace(/\s+/g, " ").trim();
  }
  return vars;
}

const rootVars = cssRootVars(css);

// ── 1. the palette is data, and it is the design's palette ────────────────

test("B54.1 art/palette.json carries every design token and extra with the design's exact hex; the doc cannot drift", () => {
  // The first table in §3 names the twelve design tokens and their hexes.
  const section3 = designMd.slice(
    designMd.indexOf("## 3. The palette"),
    designMd.indexOf("## 4. The type"),
  );
  const designRows = [
    ...section3.matchAll(/^\| `([a-zA-Z]+)` \| `(#[0-9a-f]{6})` \|/gm),
  ].map((m) => ({ token: m[1], hex: m[2] }));
  assert.equal(designRows.length, 12, "the design table names twelve tokens");

  assert.deepEqual(
    Object.keys(palette.design).sort(),
    designRows.map((r) => r.token).sort(),
    "art/palette.json design tokens match the design document exactly",
  );
  for (const { token, hex } of designRows) {
    assert.equal(
      palette.design[token].hex,
      hex,
      `design.${token} is exactly the design document's ${hex}`,
    );
    assert.equal(resolveToken(`design.${token}`), hex);
    assert.equal(TOKENS[`design.${token}`], hex);
  }

  // The extras table in §3 names the mockups' remaining colours.
  const extraRows = [
    ...section3.matchAll(/^\| `(#[0-9a-f]{6})`(?: @ (\d+) %)? \|/gm),
  ].map((m) => ({ hex: m[1], alpha: m[2] ? Number(m[2]) / 100 : null }));
  assert.equal(extraRows.length, 14, "the extras table names fourteen colours");
  assert.equal(Object.keys(palette.ui).length, 14, "fourteen ui tokens");
  const uiHexes = new Set(Object.values(palette.ui).map((t) => t.hex.toLowerCase()));
  for (const row of extraRows) {
    assert.ok(uiHexes.has(row.hex), `extra colour ${row.hex} is a ui token`);
    if (row.alpha !== null) {
      const hover = palette.ui.hover;
      assert.equal(hover.hex.toLowerCase(), row.hex);
      assert.equal(hover.alpha.min, row.alpha);
      assert.equal(hover.alpha.max, row.alpha);
      assert.equal(TOKENS["ui.hover"], row.hex);
    }
  }
  for (const spec of Object.values(palette.ui)) {
    assert.ok(
      extraRows.some((r) => r.hex === spec.hex.toLowerCase()),
      `ui token ${spec.hex} is in the design document`,
    );
  }

  // The accent budget still holds.
  assert.equal(palette.rules.scarceAccent.maxFullySaturatedInFrame, 3);
  assert.equal(TOKENS["design.night"], "#1c0d10");
  assert.equal(TOKENS["design.sand"], "#ffe6c4");
  assert.equal(TOKENS["design.sun"], "#f7bb3d");
  assert.equal(TOKENS["design.coral"], "#c4161c");
  assert.equal(TOKENS["design.rim"], "#ffd56a");
  assert.equal(TOKENS["design.ember"], "#ee7a2a");
});

// ── 2. a colour has one home ──────────────────────────────────────────────

test("B54.2 styles.css and client/ui/* resolve colours from palette tokens and carry zero colour literals", () => {
  const hexLiteral = /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/;
  assert.equal(hexLiteral.test(css), false, "client/styles.css contains a hex literal");
  assert.doesNotMatch(css, /\b(?:rgb|rgba|hsl|hsla)\s*\(/, "styles.css contains a colour function");

  // Every var() in the stylesheet is either a palette token published by
  // boot.js or one of the :root declarations in the same file.
  const used = new Set([...css.matchAll(/var\(--mjolnir-([a-zA-Z0-9-]+)/g)].map((m) => m[1]));
  const known = new Set(Object.keys(TOKENS).map((token) => token.replace(".", "-")));
  const declared = new Set(Object.keys(rootVars));
  assert.ok(used.has("design-night"), "styles.css uses the design palette");
  for (const name of used) {
    assert.ok(
      known.has(name) || declared.has(name),
      `styles.css asks for --mjolnir-${name}, which is neither a palette token nor declared in :root`,
    );
  }
  assert.match(css, /var\(--mjolnir-design-night\)/);
  assert.match(css, /var\(--mjolnir-design-ember\)/);
  assert.match(css, /var\(--mjolnir-design-sand\)/);

  // The existing B40.9 scan: no literal colour in any client/ui module.
  for (const file of readdirSync(SCREENS_DIR).filter((f) => f.endsWith(".js"))) {
    const src = readFileSync(join(SCREENS_DIR, file), "utf8");
    assert.equal(hexLiteral.test(src), false, `client/ui/${file} contains a hex literal`);
    assert.doesNotMatch(
      src,
      /\b(?:rgb|rgba|hsl|hsla)\s*\(/,
      `client/ui/${file} contains a colour function`,
    );
  }
});

// ── 3. the typefaces are wired and served ────────────────────────────────

test("B54.3 @font-face rules for Rowdies and Figtree fetch over the real server as 200 font/woff2", async () => {
  const faces = [];
  for (const m of css.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)) {
    const block = m[1];
    const family = block.match(/font-family\s*:\s*["']?([^"';]+)["']?/)?.[1].trim();
    const src = block.match(/src\s*:\s*url\(["']?([^"')]+)["']?\)/)?.[1];
    faces.push({ family, src });
  }
  assert.ok(faces.length >= 2, "styles.css declares @font-face rules");
  const families = new Set(faces.map((f) => f.family));
  assert.ok(families.has("Rowdies"), "Rowdies @font-face is declared");
  assert.ok(families.has("Figtree"), "Figtree @font-face is declared");
  assert.ok(faces.some((f) => f.family === "Rowdies"), "display face");
  assert.ok(
    faces.some((f) => f.family === "Rowdies" && /font-weight\s*:\s*700/.test(css)),
    "Rowdies 700",
  );

  const srcs = new Set();
  for (const face of faces) {
    assert.ok(face.src, `@font-face ${face.family} has a src`);
    assert.match(face.src, /^\/fonts\/[a-zA-Z0-9._-]+\.woff2$/, `${face.src} is /fonts/*.woff2`);
    srcs.add(face.src);
  }
  for (const src of srcs) {
    assert.ok(existsSync(join(FONTS_DIR, src.slice("/fonts/".length))), `${src} exists in client/fonts/`);
  }

  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", ok);
  });
  try {
    const port = server.address().port;
    for (const src of srcs) {
      const res = await fetch(`http://127.0.0.1:${port}${src}`);
      assert.equal(res.status, 200, `${src} fetched 200 over the real server`);
      assert.match(
        res.headers.get("content-type") || "",
        /font\/woff2/,
        `${src} is served as font/woff2`,
      );
      const body = Buffer.from(await res.arrayBuffer());
      assert.ok(body.length > 100, `${src} has a real body`);
      assert.equal(body.subarray(0, 4).toString("latin1"), "wOF2", `${src} is a woff2 body`);
    }
  } finally {
    await new Promise((ok) => {
      server.closeAllConnections?.();
      server.close(ok);
    });
  }
});

// ── 4. the type scale is the design's ─────────────────────────────────────

test("B54.4 Rowdies display / Figtree body and the design's sizes are named once and used from there", () => {
  assert.equal(design.FONT_FAMILIES.display, "Rowdies");
  assert.equal(design.FONT_FAMILIES.body, "Figtree");
  assert.match(rootVars["font-display"], /Rowdies/);
  assert.match(rootVars["font-body"], /Figtree/);
  assert.equal(rootVars["font-display"], '"Rowdies", sans-serif');
  assert.equal(rootVars["font-body"], '"Figtree", sans-serif');

  const expected = {
    "type-wordmark": "110px",
    "type-panel-title": "30px",
    "type-section-head": "24px",
    "type-button": "20px",
    "type-body": "16px",
  };
  for (const [name, value] of Object.entries(expected)) {
    assert.equal(rootVars[name], value, `--mjolnir-${name} is ${value}`);
  }
  // Each size is written once — in :root — and used through its variable.
  for (const value of Object.values(expected)) {
    const pattern = new RegExp(`(^|[^0-9.])${value.replace(".", "\\.")}(?![0-9])`, "g");
    const occurrences = [...css.matchAll(pattern)].length;
    assert.equal(occurrences, 1, `${value} is named once in styles.css`);
  }
  const fontSizes = [...css.matchAll(/font-size\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.ok(fontSizes.length >= 5, "the stylesheet sets sizes");
  for (const value of fontSizes) {
    assert.match(value, /^var\(--mjolnir-type-/, `font-size ${value} comes from the scale`);
  }
  assert.match(css, /font-family\s*:\s*var\(--mjolnir-font-body\)/);
  assert.match(css, /font-family\s*:\s*var\(--mjolnir-font-display\)/);

  // The kit's button uses the same named scale and display family.
  const doc = makeFakeDocument();
  const button = kit.UI_KIT.button({ label: "Go", variant: "primary" }).render(doc);
  assert.equal(button.style.fontWeight, "700");
  assert.match(button.style.fontFamily, /--mjolnir-font-display/);
  assert.equal(button.style.fontSize, `var(${design.TYPE_SCALE_VARS.button})`);
});

// ── 5. the panel is a cut-paper shape ────────────────────────────────────

test("B54.5 one torn polygon constant and the 3 px ember top rule make every panel", () => {
  const doc = makeFakeDocument();
  const a = kit.UI_KIT.panel({ title: "A", body: "one" });
  const b = kit.UI_KIT.panel({ title: "B", body: "two" });
  assert.equal(a.tokens.background, "design.night");
  assert.equal(a.tokens.border, "design.ember");
  assert.equal(a.tokens.text, "design.sand");
  assert.equal(a.polygon, design.PANEL_POLYGON);
  assert.equal(b.polygon, design.PANEL_POLYGON);

  for (const panel of [a, b]) {
    const root = panel.render(doc);
    assert.equal(root.attributes["data-panel-shape"], "cut-paper");
    assert.equal(root.style.clipPath, design.PANEL_POLYGON);
    assert.equal(root.style.borderTopWidth, "3px");
    assert.equal(root.style.borderTopColor, resolveToken("design.ember"));
    assert.equal(root.style.borderTopStyle, "solid");
    assert.equal(root.style.padding, "12px 18px");
    assert.equal(root.style.boxSizing, "border-box");
  }

  const normalize = (v) => v.replace(/\s+/g, " ").trim();
  assert.equal(
    normalize(rootVars["panel-clip"]),
    normalize(design.PANEL_POLYGON),
    "styles.css's --mjolnir-panel-clip is the same one polygon",
  );
  assert.equal(rootVars["panel-edge"], "3px solid var(--mjolnir-design-ember)");
  assert.match(css, /\[data-family="panel"\][\s\S]*clip-path\s*:\s*var\(--mjolnir-panel-clip\)/);
  assert.match(css, /\[data-family="panel"\][\s\S]*border-top\s*:\s*var\(--mjolnir-panel-edge\)/);

  // The only polygon literals in the kit live in design.js; the stylesheet
  // declares the two custom properties once and references them everywhere.
  for (const file of readdirSync(UI_KIT_DIR).filter((f) => f.endsWith(".js"))) {
    const src = readFileSync(join(UI_KIT_DIR, file), "utf8");
    if (file === "design.js") continue;
    assert.equal(src.includes("polygon("), false, `${file} repeats a polygon literal`);
  }
  assert.equal(
    css.split("--mjolnir-panel-clip:").length - 1,
    1,
    "one panel clip declaration in styles.css",
  );
  assert.equal(
    (css.match(/clip-path\s*:\s*var\(--mjolnir-panel-clip\)/g) || []).length >= 1,
    true,
  );
});

// ── 6. the three button kinds ─────────────────────────────────────────────

test("B54.6 primary (sun/night), commit (coral/sand) and secondary render with the design's fill and ink", () => {
  const doc = makeFakeDocument();
  assert.deepEqual([...kit.BUTTON_KIND_NAMES].sort(), ["commit", "primary", "secondary"]);
  const expected = {
    primary: { bg: "design.sun", ink: "design.night" },
    commit: { bg: "design.coral", ink: "design.sand" },
    secondary: { bg: "design.night", ink: "design.sand" },
  };
  for (const [variant, colors] of Object.entries(expected)) {
    const button = kit.UI_KIT.button({ label: variant, variant });
    const el = button.render(doc);
    assert.equal(el.attributes["data-variant"], variant);
    assert.equal(el.style.backgroundColor, resolveToken(colors.bg), `${variant} fill`);
    assert.equal(el.style.color, resolveToken(colors.ink), `${variant} ink`);
    assert.equal(el.style.clipPath, design.BUTTON_POLYGON);
    assert.equal(button.tokens.background, colors.bg);
    assert.equal(button.tokens.ink, colors.ink);
  }
  assert.equal(resolveToken("design.sun"), "#f7bb3d");
  assert.equal(resolveToken("design.coral"), "#c4161c");
  assert.equal(resolveToken("design.night"), "#1c0d10");
  assert.equal(resolveToken("design.sand"), "#ffe6c4");

  // The stylesheet carries the same three variants and the 0.2 s hover lift.
  assert.match(css, /button\[data-variant="primary"\]/);
  assert.match(css, /button\[data-variant="commit"\]/);
  assert.match(css, /button\[data-variant="secondary"\]/);
  assert.match(css, /hover-lift/);
  assert.match(css, /button:hover[^{]*\{[\s\S]*?translate\s*:\s*0 -3px/);
});

// ── 7. the menu background is one system ──────────────────────────────────

test("B54.7 one background component takes the screen's icon; all seven icons are available", () => {
  assert.deepEqual(
    [...kit.MENU_ICON_NAMES],
    ["hammer", "globe", "chat", "flag", "hat", "trophy", "gear"],
  );
  for (const icon of kit.MENU_ICON_NAMES) {
    const entry = kit.MENU_ICONS[icon];
    assert.equal(entry.name, icon);
    assert.equal(typeof entry.screen, "string");
    const tile = kit.menuIconTile(icon);
    assert.equal(typeof tile, "string");
    assert.ok(tile.includes(resolveToken("design.sand")), `${icon} tile uses sand`);
    assert.ok(tile.includes("160"), `${icon} tile is 160 x 160`);
  }
  assert.equal(new Set(kit.MENU_ICON_NAMES.map((i) => kit.menuIconTile(i))).size, 7);

  const doc = makeFakeDocument();
  for (const icon of kit.MENU_ICON_NAMES) {
    const bg = kit.UI_KIT.menuBackground({ icon });
    const el = bg.render(doc);
    assert.equal(el.attributes["data-icon"], icon);
    assert.equal(el.attributes["data-family"], "menuBackground");
    const gradient = findById(el, `${bg.namespace}-gradient`);
    const pattern = findById(el, `${bg.namespace}-pattern`);
    assert.ok(gradient && pattern);
    assert.match(gradient.style.backgroundImage, /linear-gradient\(160deg/);
    assert.ok(gradient.style.backgroundImage.includes(resolveToken("design.dusk")));
    assert.ok(gradient.style.backgroundImage.includes(resolveToken("design.plum")));
    assert.ok(gradient.style.backgroundImage.includes(resolveToken("design.clay")));
    assert.equal(gradient.style.left, "-120px");
    assert.equal(gradient.style.top, "-400px");
    assert.equal(gradient.style.width, "1520px");
    assert.equal(gradient.style.height, "1520px");
    assert.match(gradient.style.animation, /gradient-rotation/);
    assert.match(pattern.style.animation, /watermark-drift/);
    assert.match(pattern.style.backgroundImage, /data:image\/svg\+xml/);
  }
  assert.throws(() => kit.createMenuBackground({ icon: "not-an-icon" }));

  // ONE implementation: the background is not written seven times.
  let definitions = 0;
  for (const file of readdirSync(UI_KIT_DIR).filter((f) => f.endsWith(".js"))) {
    const src = readFileSync(join(UI_KIT_DIR, file), "utf8");
    definitions += (src.match(/function createMenuBackground\s*\(/g) || []).length;
  }
  assert.equal(definitions, 1, "createMenuBackground is defined once");
  for (const file of readdirSync(SCREENS_DIR).filter((f) => f.endsWith(".js"))) {
    const src = readFileSync(join(SCREENS_DIR, file), "utf8");
    assert.equal(
      /linear-gradient\(\s*160deg/.test(src),
      false,
      `client/ui/${file} re-implements the menu background`,
    );
  }
  assert.match(css, /\[data-family="menuBackground"\]/);
  assert.match(css, /var\(--mjolnir-design-dusk\)\s+20%/);
  assert.match(css, /var\(--mjolnir-design-plum\)\s+52%/);
  assert.match(css, /var\(--mjolnir-design-clay\)\s+80%/);
});

// ── 8. the inverted drop shadow is a primitive ────────────────────────────

test("B54.8 a mobile drawn with the inverted shadow puts a rim copy behind the black shape, offset 3 %, hard and mirrored", () => {
  // B89: the live surfaces draw the rig, not the kit's inverted shadow —
  // the kit recipe is unchanged, so pin it with a legacy shapes fixture.
  const mobile = {
    shapes: [{ path: "M0 0H100V40H0Z", fillRule: "evenodd", role: "silhouette" }],
    viewBox: [0, 0, 100, 40],
  };
  const forward = kit.invertedDropShadowForMobile(mobile, { facing: "forward" });
  assert.equal(forward.rim, "#ffd56a");
  assert.equal(resolveToken("design.rim"), "#ffd56a");
  assert.equal(forward.body, "#1c0d10");
  assert.deepEqual(forward.layers.map((l) => l.role), ["shadow", "body"]);
  assert.equal(forward.shadow.fill, "#ffd56a");
  assert.equal(forward.main.fill, "#1c0d10");

  const [vx, vy, width, height] = mobile.viewBox;
  const [dx, dy] = forward.offset;
  assert.ok(Math.abs(Math.abs(dx) / width - 0.03) < 0.005, `dx ${dx} is ~3% of ${width}`);
  assert.ok(Math.abs(Math.abs(dy) / height - 0.03) < 0.005, `dy ${dy} is ~3% of ${height}`);
  assert.ok(dy < 0, "the shadow sits up toward the light");
  assert.equal(forward.shadow.blur, 0);
  assert.equal(forward.shadow.filter, "none");
  assert.equal(forward.shadow.hardEdge, true);
  assert.equal(forward.main.blur, 0);

  const doc = makeFakeDocument();
  const svg = kit.renderInvertedDropShadow(doc, forward);
  assert.equal(svg.attributes["data-family"], "invertedDropShadow");
  assert.equal(svg.attributes["data-mirrored"], "false");
  assert.equal(svg.children.length, 2);
  const [shadowG, bodyG] = svg.children;
  assert.equal(shadowG.attributes["data-role"], "shadow");
  assert.equal(shadowG.attributes.fill, "#ffd56a");
  assert.equal(shadowG.attributes["data-hard-edge"], "true");
  assert.equal(shadowG.attributes["data-blur"], "0");
  assert.equal(shadowG.attributes.filter, undefined, "no blur filter");
  assert.equal(bodyG.attributes["data-role"], "body");
  assert.equal(bodyG.attributes.fill, "#1c0d10");
  assert.ok(
    shadowG.attributes.transform.startsWith("translate("),
    "the rim copy is offset",
  );
  assert.equal(shadowG.children.length, bodyG.children.length);
  assert.equal(shadowG.children.length, mobile.shapes.filter((s) => s.role === "silhouette").length);

  // Facing the other way mirrors the horizontal offset, not the vertical.
  const rear = kit.invertedDropShadowForMobile(mobile, { facing: "rear" });
  assert.equal(rear.mirrored, true);
  assert.equal(rear.offset[0], -dx);
  assert.equal(rear.offset[1], dy);
  const rearSvg = kit.renderInvertedDropShadow(doc, rear);
  assert.equal(rearSvg.attributes["data-mirrored"], "true");
  assert.equal(rearSvg.children[0].attributes.fill, "#ffd56a");
  assert.equal(rearSvg.children[1].attributes.fill, "#1c0d10");
});

// ── 9. the motion is named and it stops ──────────────────────────────────

test("B54.9 every timing is a named constant, and Reduce motion (setting and media query) stops all loops", () => {
  const expected = {
    palmSway: 7,
    shipBob: 6,
    waterGlint: 5,
    fireflies: 8,
    watermarkDrift: 12,
    gradientRotation: 48,
    gradientColours: 32,
    tint: 0.3,
    mobileIdleBob: 2.8,
    aimArc: 1.6,
    satelliteHover: 4,
    satelliteBeam: 4,
    readyBreathe: 3,
    hoverLift: 0.2,
    sunRays: 41.89,
    dockReflection: 3.14,
    crateSwing: 6.98,
    gullsCross: 42.86,
    gullFlap: 1.26,
    lanternSway: 4.83,
    dockMotes: 116.67,
    // B119: the Moonlit jungle live loops.
    idolGlow: 8.98,
    vineSway: 7.85,
    eyeBlink: 7,
    eyeBlinkOpen: 5.5,
    fireflyPulse: 4.19,
    fireflyDriftX: 15.71,
    fireflyDriftY: 10.47,
    // B120: the Glacier live loops.
    auroraRoll: 17.95,
    glintSweep: 6,
    snowFine: 21.71,
    snowFast: 9.5,
    // B121: the Lava cavern live loops.
    lavafallPour: 2.64,
    bubbleSwell: 2.86,
    cageSwing: 8.98,
    emberRise: 13.82,
    underGlow: 3.14,
    // B156: the revised Wyrmspire live loops.
    lavaSheetPour: 1.82,
    lakeShimmer: 70,
    // B157: the Warmtower live loops.
    beaconFlicker: 1.26,
    beaconTongue: 0.7,
    balloonBob: 12.57,
    balloonDrift: 166.67,
    sunRayTurn: 209.44,
    terracottaBirds: 77.27,
    terracottaFogFar: 73.08,
    terracottaFogMid: 52.2,
    terracottaFogNear: 40.6,
    beaconSparks: 2.5,
    terracottaGlow: 2.09,
    // B122: the Toxic swamp live loops.
    lanternBob: 6.28,
    lanternGlow: 3.14,
    pipeDrip: 1.25,
    fogDriftFar: 141.67,
    fogDriftMid: 80.95,
    fogDriftNear: 56.67,
    bubbleRise: 4,
    moteDrift: 20,
    // B123: the Neon dusk live loops.
    windowSwitch: 15.71,
    monorailCross: 13.68,
    neonRing: 5,
    neonRingStutter: 0.12,
    starFall: 4,
    starFallSpan: 0.7,
    neonMotes: 77.78,
    // B124: the Warden's named timings.
    wardenIdleDrift: 28.56,
    wardenIdleHover: 4.49,
    wardenIdleScan: 12.57,
    wardenSway: 3.93,
    wardenDrip: 1.25,
    wardenHalo: 3.14,
    wardenTurn: 0.9,
    wardenBeam: 0.45,
  };
  assert.deepEqual({ ...motion.MOTION_TIMINGS }, expected);
  for (const [name, seconds] of Object.entries(expected)) {
    const varName = motion.MOTION_CSS_VARS[name].replace(/^--mjolnir-/, "");
    assert.equal(rootVars[varName], `${seconds}s`, `--mjolnir-${varName} matches ${name}`);
    assert.equal(motion.motionDuration(name), `${seconds}s`);
  }
  for (const name of Object.keys(expected)) {
    assert.ok(css.includes(motion.MOTION_CSS_VARS[name]), `${name} custom property is used`);
  }
  // No raw animation duration in the stylesheet: every animation uses a var.
  for (const m of css.matchAll(/animation\s*:\s*([^;]+);/g)) {
    const value = m[1].trim();
    if (/^none\b/.test(value)) continue;
    assert.match(value, /var\(--mjolnir-motion-/, `animation ${value} uses a named timing`);
    assert.doesNotMatch(value, /\b\d+(?:\.\d+)?m?s\b/, `animation ${value} has a raw duration`);
  }

  // Reduce motion mechanism: the setting helper and the CSS kill switch.
  const root = makeFakeDocument().createElement("html");
  assert.equal(motion.isAmbientMotionActive({ reduceMotion: false, prefersReducedMotion: false }), true);
  assert.equal(motion.isAmbientMotionActive({ reduceMotion: true }), false);
  assert.equal(motion.isAmbientMotionActive({ prefersReducedMotion: true }), false);
  assert.equal(motion.applyReduceMotion(root, true), true);
  assert.equal(root.attributes["data-reduce-motion"], "true");
  assert.equal(motion.isReduceMotionApplied(root), true);
  motion.applyReduceMotion(root, false);
  assert.equal(root.attributes["data-reduce-motion"], "false");

  const media = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(media, "styles.css has a prefers-reduced-motion: reduce block");
  assert.match(media[1], /animation\s*:\s*none\s*!important/);
  assert.match(media[1], /transition\s*:\s*none\s*!important/);
  assert.match(css, /\[data-reduce-motion="true"\]/);
  assert.match(
    css,
    /\[data-reduce-motion="true"\][\s\S]*?animation\s*:\s*none\s*!important/,
  );

  const doc = makeFakeDocument();
  for (const reducedOptions of [
    { reduceMotion: true },
    { env: { matchMedia: (query) => ({ matches: query === motion.REDUCED_MOTION_QUERY }) } },
  ]) {
    assert.equal(
      motion.prefersReducedMotion(reducedOptions.env ?? {}) === true ||
        reducedOptions.reduceMotion === true,
      true,
    );
    const still = kit.UI_KIT.menuBackground({ icon: "globe", ...reducedOptions });
    assert.equal(still.reducedMotion, true);
    assert.equal(still.motionActive, false);
    const stillEl = still.render(doc);
    assert.equal(stillEl.attributes["data-motion"], "off");
    assert.equal(stillEl.attributes["data-reduce-motion"], "true");
    const stillGradient = findById(stillEl, `${still.namespace}-gradient`);
    const stillPattern = findById(stillEl, `${still.namespace}-pattern`);
    assert.equal(stillGradient.style.animation, "none");
    assert.equal(stillPattern.style.animation, "none");
    assert.match(stillGradient.attributes.class, /is-still/);
  }

  const moving = kit.UI_KIT.menuBackground({ icon: "globe" });
  assert.equal(moving.motionActive, true);
  const movingEl = moving.render(doc);
  assert.equal(movingEl.attributes["data-motion"], "on");
  assert.match(findById(movingEl, `${moving.namespace}-gradient`).style.animation, /var\(--mjolnir-motion-gradient-rotation\)/);
  assert.match(findById(movingEl, `${moving.namespace}-pattern`).style.animation, /var\(--mjolnir-motion-watermark-drift\)/);

  // The setting persists: Reduce motion is part of the video preferences.
  assert.equal(DEFAULT_SETTINGS.video.reduceMotion, false);
  assert.equal(normalizeSettings({ video: { reduceMotion: true } }).video.reduceMotion, true);
  const storage = createMemoryStorage();
  const store = createSettingsStore(storage);
  store.setVideo("reduceMotion", true);
  assert.equal(createSettingsStore(storage).getSettings().video.reduceMotion, true);
});

// ── 10. the style bible is amended, not contradicted ─────────────────────

test("B54.10 docs/style-bible.md records the new palette, cut-paper panels, type and shadow, and keeps the surviving rules", () => {
  const bible = readFileSync(STYLE_BIBLE, "utf8");
  for (const hex of [
    "#1c0d10",
    "#ffe6c4",
    "#f7bb3d",
    "#c4161c",
    "#ffd56a",
    "#ee7a2a",
    "#3b3462",
    "#8a3440",
    "#c65a26",
    "#625d8c",
    "#8f1d1a",
    "#453e70",
  ]) {
    assert.ok(bible.includes(hex), `style bible records ${hex}`);
  }
  assert.match(bible, /cut[- ]paper/i);
  assert.match(bible, /clip-path|torn/i);
  assert.match(bible, /Rowdies/);
  assert.match(bible, /Figtree/);
  assert.match(bible, /inverted drop shadow/i);
  assert.match(bible, /3\s*%/);
  // The surviving rules stay:
  assert.match(bible, /Silhouette first/);
  assert.match(bible, /Light is painted/);
  assert.match(bible, /Slow and cozy/);
  assert.match(bible, /Not a Thor\/Norse\/thunder theme/);
  assert.match(bible, /hammer watermark/i);
});

// ── 11. the layout still holds ────────────────────────────────────────────

test("B54.11 B40's layout invariants hold; the new panel and background change no screen's box model", async () => {
  const layout = await import(pathToFileURL(join(UI_KIT_DIR, "layout.js")).href);
  assert.equal(layout.SCREEN_MIN_WIDTH, 1024);
  assert.equal(layout.LAYOUT_BREAKPOINT, 1280);
  assert.equal(layout.LAYOUT_MAX_WIDTH, 1920);
  assert.match(layout.LAYOUT_CSS, /@media\s*\(max-width:\s*1280px\)/);
  assert.equal(layout.layoutWidthAt(1280), 1280);
  assert.equal(layout.layoutWidthAt(1920), 1920);

  // The panel does not set a width or height; the background is an
  // absolutely positioned decoration layer, out of flow.
  const doc = makeFakeDocument();
  const panel = kit.UI_KIT.panel({ title: "Room", body: "Waiting" }).render(doc);
  assert.equal(panel.style.width, undefined);
  assert.equal(panel.style.height, undefined);
  assert.equal(panel.style.boxSizing, "border-box");
  const bg = kit.UI_KIT.menuBackground({ icon: "flag" });
  const bgEl = bg.render(doc);
  assert.equal(bgEl.style.position, "absolute");
  assert.equal(bgEl.style.inset, "0");
  assert.equal(bgEl.style.pointerEvents, "none");
  assert.equal(bgEl.style.width, undefined);
  assert.equal(bgEl.style.height, undefined);

  // Every user-facing screen still renders through createScreenRoot with
  // B40's declared box model (the B40.10 test in the gate holds the rest).
  const { instantiateScreen, SCREEN_IDS } = await import(
    pathToFileURL(join(REPO, "client", "app.js")).href
  );
  for (const id of SCREEN_IDS) {
    const screen = await instantiateScreen(id);
    const fake = makeFakeDocument();
    const root = screen.render(fake);
    assert.equal(root.attributes["data-breakpoint"], "1280", `${id} keeps the breakpoint`);
    assert.ok(Number(root.attributes["data-min-width"]) >= 1024, `${id} keeps the minimum width`);
    assert.ok(Number(root.attributes["data-max-width"]) <= 1920, `${id} keeps the maximum width`);
    assert.equal(root.style.boxSizing, "border-box", `${id} keeps its box model`);
    assert.equal(root.style.overflowX, "hidden", `${id} keeps no horizontal scroll`);
  }
});
