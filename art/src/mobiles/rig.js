// art/src/mobiles/rig.js — the pack's rig: motion maths for the mobile
// art (B89). Hand-written, token-only; the generated modules (build.mjs)
// carry the geometry and this module carries the motion. Every timing is
// the pack's (DESIGN-NOTES.md / animated-roster.html): walk 1.2 s, bob
// 2.5 units on a 0.9 s round trip, wheel 1.4 s, tread 20 units per 0.6 s,
// recoil 9 units (held 0.19 s, back by 0.64 s), kick 3.5 units / 2°
// (peak 0.16 s, settled 0.704 s), flash 0.45 s travelling 34 units.

/** The pack's rig constants, in pack units and seconds. Frozen. */
export const RIG = Object.freeze({
  walkCycle: 1.2,
  // B132: one full walk cycle per 40 px travelled, so the walk/tread/wheel
  // phase advances with the distance actually moved (a short move is a
  // short stride) and stops when the displacement stops.
  walkStride: 40,
  thighSwing: 12,
  shinSwing: 30,
  bobUnits: 2.5,
  bobPeriod: 0.9,
  wheelPeriod: 1.4,
  treadShift: 20,
  treadPeriod: 0.6,
  recoilUnits: 9,
  recoilHold: 0.19,
  recoilBack: 0.64,
  kickUnits: 3.5,
  kickDeg: 2,
  kickPeak: 0.16,
  kickSettle: 0.704,
  kickOrigin: Object.freeze([105, 110]),
  flashFade: 0.45,
  flashTravel: 34,
  shadowOffset: Object.freeze([2.5, -2.5]),
  seamHalo: 13,
  seamStroke: 9.5,
});

/**
 * The knee direction per character (the mock's `dir`): +1 swings the shin
 * forward (+30°), −1 swings it backward (−30°). Everyone else's knee
 * bends backward, as the pack draws it.
 */
const KNEE_SIGN = Object.freeze({ sable: 1, zephyr: 1, maw: 1 });

export function kneeSign(mobileId) {
  return KNEE_SIGN[mobileId] ?? -1;
}

/** The thigh swing: −12°…+12° over the 1.2 s walk cycle; alternate legs
 * offset by half a cycle (leg index 1 swings half a cycle ahead). */
export function thighAngle(time, legIndex) {
  const phase = time + (legIndex % 2) * (RIG.walkCycle / 2);
  return -RIG.thighSwing * Math.cos((2 * Math.PI * phase) / RIG.walkCycle);
}

/** The shin swing: a ±30° pulse peaking at 75 % of the cycle (the mock's
 * 0/50/100 % none — 75 % ±30°), sign by the character's knee. */
export function shinAngle(time, legIndex, mobileId) {
  const phase = time + (legIndex % 2) * (RIG.walkCycle / 2);
  const u = ((phase / RIG.walkCycle) % 1 + 1) % 1;
  let pulse = 0;
  if (u > 0.5 && u <= 0.75) pulse = (u - 0.5) / 0.25;
  else if (u > 0.75) pulse = (1 - u) / 0.25;
  return kneeSign(mobileId) * RIG.shinSwing * pulse;
}

/** The wheel spin: a full turn per 1.4 s (only while the mobile moves). */
export function rotorAngle(time) {
  return 360 * (((time % RIG.wheelPeriod) + RIG.wheelPeriod) % RIG.wheelPeriod / RIG.wheelPeriod);
}

/** The tread dash: 20 units per 0.6 s (only while the mobile moves). */
export function treadOffset(time) {
  return -RIG.treadShift * (((time % RIG.treadPeriod) + RIG.treadPeriod) % RIG.treadPeriod / RIG.treadPeriod);
}

/** The body bob: 2.5 units up on a 0.9 s round trip (idle motion; the
 * accents and the barrel ride with it). */
export function bobUnits(time) {
  return -RIG.bobUnits * (0.5 - 0.5 * Math.cos((2 * Math.PI * time) / RIG.bobPeriod));
}

/** The barrel recoil: 9 units along its own axis, held 0.19 s, back by
 * 0.64 s — once per shot, a pure function of seconds-since-shot. */
export function recoilUnits(since) {
  if (since === null || since === undefined) return 0;
  if (since <= RIG.recoilHold) return RIG.recoilUnits;
  if (since >= RIG.recoilBack) return 0;
  return RIG.recoilUnits * (1 - (since - RIG.recoilHold) / (RIG.recoilBack - RIG.recoilHold));
}

/** The firing kick's shape: 0 → 1 → 0, peaking at 0.16 s (5 % of the
 * 3.2 s loop) and settled by 0.704 s (22 %). */
export function kickShape(since) {
  if (since === null || since === undefined) return 0;
  if (since <= RIG.kickPeak) return since / RIG.kickPeak;
  if (since >= RIG.kickSettle) return 0;
  return 1 - (since - RIG.kickPeak) / (RIG.kickSettle - RIG.kickPeak);
}

/** The kick's horizontal slide: 3.5 units back, mirrored for the
 * rear-facing pair (their muzzle points −x, so "back" is +x). */
export function kickUnits(since, rearFacing) {
  return (rearFacing ? RIG.kickUnits : -RIG.kickUnits) * kickShape(since);
}

/** The kick's tilt: 2°, mirrored for the rear-facing pair. */
export function kickDeg(since, rearFacing) {
  return (rearFacing ? RIG.kickDeg : -RIG.kickDeg) * kickShape(since);
}

/** The muzzle flash: fades over 0.45 s while travelling 34 units along
 * the barrel axis. Returns null once the flash is gone. */
export function flashState(since) {
  if (since === null || since === undefined) return null;
  if (since > RIG.flashFade) return null;
  const t = since / RIG.flashFade;
  return { alpha: 1 - t, travel: RIG.flashTravel * t };
}

/** The aim angle (game degrees: 0 = forward horizontal, 90 = up,
 * 180 = backward) to the SVG clockwise y-down barrel angle. */
export function aimToSvg(angle) {
  return ((360 - angle) % 360 + 360) % 360;
}

/**
 * B91 — the muzzle point: where the barrel ends, in world pixels.
 *
 * The barrel's pivot plus `muzzleDistance` along the aimed barrel — tilted
 * by `angle` in game degrees (or its rest angle when `angle` is null) — and
 * mirrored horizontally when the mobile faces left. The renderer's muzzle
 * flash and the server's shot launch are this SAME computation read from
 * this same art data: the art and the physics cannot disagree about where
 * the gun is.
 */
export function muzzlePoint(
  mobile,
  { x = 0, y = 0, facing = "right", angle = null } = {},
) {
  const { barrel, groundAnchor, viewBox } = mobile;
  const svgAngle =
    angle === null || angle === undefined ? barrel.restAngle : aimToSvg(angle);
  const rad = (svgAngle * Math.PI) / 180;
  const along = barrel.muzzleDistance;
  const localX = barrel.pivot[0] + Math.cos(rad) * along;
  const localY = barrel.pivot[1] + Math.sin(rad) * along;
  const baseX = x - groundAnchor[0];
  const baseY = y - groundAnchor[1];
  if (facing === "left") {
    return { x: baseX + viewBox[2] - localX, y: baseY + localY };
  }
  return { x: baseX + localX, y: baseY + localY };
}
// ------------------------------------------------------------ DOM view
//
// The surfaces that show a mobile off the battlefield (the roster card,
// the character sheet, the portraits) render the SAME production data
// through renderMobileRig: a static SVG of the rig at rest — the drop
// shadow copy (mobility + barrel + hull, monochrome, offset +2.5/−2.5
// in screen space so the offset never mirrors with the character), the
// mobility parts at rest, the barrel at its rest angle, the hull, the
// contour seam clipped to the hull, and the accents in the
// character's own signature colour. No hex literals: every colour is a
// palette token or the level's shadow colour passed in.

import { resolve } from "../palette.js";
import { THEMES } from "../themes/index.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function el(doc, tag, attrs = {}, children = []) {
  // Stub docs (the UI tests) carry createElement only; real DOMs and
  // the browser probes carry createElementNS.
  const node =
    typeof doc.createElementNS === "function"
      ? doc.createElementNS(SVG_NS, tag)
      : doc.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  for (const child of children) node.appendChild(child);
  return node;
}

/** The shadow colour for the surfaces that are not a battle frame:
 * the pack's first theme (Sunset dock). Frozen data, deterministic. */
export function defaultShadowColor() {
  return THEMES[0].shadow;
}

/** Render one mobile's rig as a static SVG at rest. `facing` mirrors
 * the rig (the shadow offset stays up-and-right either way). */
export function renderMobileRig(doc, mobile, { shadowColor = defaultShadowColor(), facing = "forward" } = {}) {
  const mirrored = facing === "left" || facing === "rear";
  const svg = el(doc, "svg", { viewBox: mobile.viewBox.join(" "), "aria-hidden": "true", overflow: "visible" });
  const mirrorAttrs = mirrored ? { transform: `translate(${mobile.viewBox[2]},0) scale(-1,1)` } : {};
  const paint = (shape, color) => {
    const attrs = { d: shape.d };
    attrs.fill = shape.fill === "none" ? "none" : color ?? resolve(shape.fill);
    if (shape.fillRule) attrs["fill-rule"] = shape.fillRule;
    if (shape.stroke) attrs.stroke = color ?? resolve(shape.stroke);
    if (shape.strokeWidth !== undefined) attrs["stroke-width"] = shape.strokeWidth;
    if (shape.strokeOpacity !== undefined) attrs["stroke-opacity"] = shape.strokeOpacity;
    if (shape.dash) attrs["stroke-dasharray"] = shape.dash.join(" ");
    return el(doc, "path", attrs);
  };
  const walk = (nodes, parent, color) => {
    for (const node of nodes) {
      if (!node.part) {
        parent.appendChild(paint(node, color));
        continue;
      }
      const g = el(doc, "g", { transform: `translate(${node.pivot[0]},${node.pivot[1]})` });
      parent.appendChild(g);
      walk(node.nodes, g, color);
    }
  };
  // The drop shadow: mobility + barrel + hull, monochrome, offset
  // up-and-right in screen space (outside the mirror).
  const shadow = el(doc, "g", { transform: `translate(${RIG.shadowOffset[0]},${RIG.shadowOffset[1]})` });
  const shadowBody = el(doc, "g", mirrorAttrs);
  shadow.appendChild(shadowBody);
  svg.appendChild(shadow);
  walk(mobile.mobility, shadowBody, shadowColor);
  const barrelShadow = el(doc, "g", { transform: `translate(${mobile.barrel.pivot[0]},${mobile.barrel.pivot[1]}) rotate(${mobile.barrel.restAngle})` });
  shadowBody.appendChild(barrelShadow);
  for (const shape of mobile.barrel.shapes) barrelShadow.appendChild(paint(shape, shadowColor));
  for (const shape of mobile.body.shapes) shadowBody.appendChild(paint(shape, shadowColor));
  // The live rig at rest.
  const root = el(doc, "g", mirrorAttrs);
  svg.appendChild(root);
  walk(mobile.mobility, root, null);
  const barrel = el(doc, "g", { transform: `translate(${mobile.barrel.pivot[0]},${mobile.barrel.pivot[1]}) rotate(${mobile.barrel.restAngle})` });
  root.appendChild(barrel);
  for (const shape of mobile.barrel.shapes) barrel.appendChild(paint(shape, null));
  for (const shape of mobile.body.shapes) root.appendChild(paint(shape, null));
  // The contour seam (clipped to the hull) + the accents.
  const hullPath = mobile.body.shapes[0]?.d;
  const defs = el(doc, "defs", {});
  svg.appendChild(defs);
  const accents = el(doc, "g", {});
  root.appendChild(accents);
  if (hullPath) {
    const clip = el(doc, "clipPath", { id: `seam-${mobile.id}` });
    clip.appendChild(el(doc, "path", { d: hullPath }));
    defs.appendChild(clip);
    const seam = el(doc, "g", { "clip-path": `url(#seam-${mobile.id})` });
    accents.appendChild(seam);
    seam.appendChild(el(doc, "path", { d: hullPath, fill: "none", stroke: resolve(mobile.accentToken), "stroke-width": RIG.seamHalo }));
    seam.appendChild(el(doc, "path", { d: hullPath, fill: "none", stroke: resolve("fill.near"), "stroke-width": RIG.seamStroke }));
  }
  for (const shape of mobile.accents.shapes) {
    if (shape.stroke) {
      accents.appendChild(el(doc, "path", { d: shape.d, fill: "none", stroke: resolve(shape.stroke), "stroke-width": shape.strokeWidth, "stroke-opacity": shape.strokeOpacity }));
    }
    accents.appendChild(el(doc, "path", { d: shape.d, fill: resolve(shape.fill), "fill-rule": shape.fillRule ?? "nonzero" }));
  }
  return svg;
}
