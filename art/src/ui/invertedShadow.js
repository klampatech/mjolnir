// art/src/ui/invertedShadow.js — the inverted drop shadow primitive.
//
// Design §5.5: the signature. A rim-coloured copy of a silhouette
// sits behind the black shape, offset about 3 % up toward the light. Hard
// edge, no blur. Mirror the offset when the character faces the other way.
// Applies to every in-game character.
//
// This module is renderer-agnostic data first (buildInvertedDropShadow) and
// DOM/SVG second (renderInvertedDropShadow): the renderer and the screens
// share the same recipe, and the palette is the one home for the colours.

import { resolve } from "../palette.js";
import { deepFreeze, requireDocument } from "./base.js";
import { SHADOW_OFFSET_FRACTION } from "./design.js";

const FRACTION = SHADOW_OFFSET_FRACTION;

/** The offset vector for a shape facing `facing`; mirrors for the rear facing. */
export function invertedShadowOffset({
  width,
  height,
  facing = "forward",
  fraction = FRACTION,
}) {
  const mirrored = facing === "rear" || facing === "left" || facing === -1;
  const dx = (mirrored ? -1 : 1) * width * fraction;
  // The shadow sits UP toward the light, whichever way the character faces.
  const dy = -height * fraction;
  return { offset: [dx, dy], mirrored };
}

/**
 * Build the two-layer recipe: shadow copy (rim) behind the body copy (near black).
 * `shapes` is a list of { path, fillRule? } vector shapes (a mobile's silhouettes).
 */
export function buildInvertedDropShadow(options = {}) {
  const {
    shapes,
    viewBox = [0, 0, 108, 76],
    facing = "forward",
    rimToken = "design.rim",
    bodyToken = "design.night",
    fraction = FRACTION,
  } = options;
  if (!Array.isArray(shapes) || shapes.length === 0) {
    throw new Error("inverted drop shadow needs at least one silhouette shape");
  }
  if (
    !Array.isArray(viewBox) ||
    viewBox.length !== 4 ||
    viewBox.some((n) => typeof n !== "number" || !Number.isFinite(n))
  ) {
    throw new Error("inverted drop shadow needs a [x, y, width, height] viewBox");
  }
  const [, , width, height] = viewBox;
  const { offset, mirrored } = invertedShadowOffset({
    width,
    height,
    facing,
    fraction,
  });
  const rim = resolve(rimToken);
  const body = resolve(bodyToken);
  const paths = shapes.map((shape) =>
    deepFreeze({
      path: String(shape.path),
      fillRule: shape.fillRule || "nonzero",
    }),
  );

  const shadow = {
    role: "shadow",
    fill: rim,
    offset: [...offset],
    blur: 0,
    hardEdge: true,
    filter: "none",
    shapes: paths,
  };
  const main = {
    role: "body",
    fill: body,
    offset: [0, 0],
    blur: 0,
    hardEdge: true,
    filter: "none",
    shapes: paths,
  };

  return deepFreeze({
    rim,
    body,
    rimToken,
    bodyToken,
    viewBox: [...viewBox],
    facing,
    mirrored,
    offset,
    offsetFraction: fraction,
    shadow,
    main,
    // Draw order: the shadow copy first (behind), the black shape on top.
    layers: [shadow, main],
  });
}

/** The same recipe for one of our mobile modules (silhouette shapes only). */
export function invertedDropShadowForMobile(mobile, options = {}) {
  if (!mobile || !Array.isArray(mobile.shapes)) {
    throw new Error("inverted drop shadow needs a mobile with shapes");
  }
  const silhouettes = mobile.shapes.filter((s) => s.role === "silhouette");
  if (silhouettes.length === 0) silhouettes.push(...mobile.shapes);
  const recipe = buildInvertedDropShadow({
    ...options,
    shapes: silhouettes,
    viewBox: mobile.viewBox,
    facing: options.facing ?? mobile.facing ?? "forward",
  });
  return deepFreeze({ ...recipe, mobileId: mobile.id ?? null });
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgNode(doc, tag) {
  if (typeof doc.createElementNS === "function") {
    return doc.createElementNS(SVG_NS, tag);
  }
  return doc.createElement(tag);
}

/** Render the recipe as an SVG group: rim copy behind, black shape in front. */
export function renderInvertedDropShadow(doc, recipe) {
  const target = requireDocument(doc);
  const [vx, vy, vw, vh] = recipe.viewBox;
  const svg = svgNode(target, "svg");
  svg.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh}`);
  svg.setAttribute("data-family", "invertedDropShadow");
  svg.setAttribute("data-facing", recipe.facing);
  svg.setAttribute("data-mirrored", String(recipe.mirrored));

  const shadow = svgNode(target, "g");
  shadow.setAttribute("data-role", "shadow");
  shadow.setAttribute("fill", recipe.rim);
  shadow.setAttribute("transform", `translate(${recipe.offset[0]} ${recipe.offset[1]})`);
  shadow.setAttribute("data-hard-edge", "true");
  shadow.setAttribute("data-blur", "0");
  for (const shape of recipe.shadow.shapes) {
    const path = svgNode(target, "path");
    path.setAttribute("d", shape.path);
    path.setAttribute("fill-rule", shape.fillRule);
    shadow.appendChild(path);
  }

  const body = svgNode(target, "g");
  body.setAttribute("data-role", "body");
  body.setAttribute("fill", recipe.main.fill);
  for (const shape of recipe.main.shapes) {
    const path = svgNode(target, "path");
    path.setAttribute("d", shape.path);
    path.setAttribute("fill-rule", shape.fillRule);
    body.appendChild(path);
  }

  svg.appendChild(shadow);
  svg.appendChild(body);
  return svg;
}

export const SHADOW_HARD_EDGE = Object.freeze({ blur: 0, filter: "none", hardEdge: true });

export default buildInvertedDropShadow;
