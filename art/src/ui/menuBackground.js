// art/src/ui/menuBackground.js — the menu background: ONE system.
//
// Design §5.6: every menu screen sits on the same two layers —
//   1. the dusk→plum→clay gradient square (160deg, 20% / 52% / 80%),
//      oversized (1520 × 1520 at -120, -400) and rotating (48 s);
//   2. a repeating 160 × 160 sand icon tile (5 % stripe + 16 % icon),
//      streaming diagonally (12 s).
// The component takes the screen's icon as an argument; the seven icons the
// design names are in MENU_ICONS. The battle stage does not use this.

import { resolve } from "../palette.js";
import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
} from "./base.js";
import { MENU_ICON_SCREENS } from "./design.js";
import {
  MOTION_TIMINGS,
  MOTION_CSS_VARS,
  isAmbientMotionActive,
  prefersReducedMotion,
} from "./motion.js";

const INK = "%INK%";

/** The 160 × 160 tile's inner icon markup, one per designed screen. */
const ICON_BODY = Object.freeze({
  hammer:
    `<g transform="translate(20 20) rotate(-15 20 20)"><path d="M6 6h28v14H6zM17 20h6v18h-6z"/></g>` +
    `<g transform="translate(100 100) rotate(-15 20 20)"><path d="M6 6h28v14H6zM17 20h6v18h-6z"/></g>`,
  globe:
    `<g transform="translate(20 20) rotate(-15 20 20)"><g fill="none" stroke="${INK}" stroke-width="3"><circle cx="20" cy="20" r="15"/><path d="M5 20h30M20 5q-16 15 0 30q16-15 0-30"/></g></g>` +
    `<g transform="translate(100 100) rotate(-15 20 20)"><g fill="none" stroke="${INK}" stroke-width="3"><circle cx="20" cy="20" r="15"/><path d="M5 20h30M20 5q-16 15 0 30q16-15 0-30"/></g></g>`,
  chat:
    `<g transform="translate(20 20) rotate(-15 20 20)"><path d="M4 6h32v22H18l-10 9v-9H4z"/></g>` +
    `<g transform="translate(100 100) rotate(-15 20 20)"><path d="M4 6h32v22H18l-10 9v-9H4z"/></g>`,
  flag:
    `<g transform="translate(20 20) rotate(-15 20 20)"><path d="M8 38V4h4v2h24l-7 9 7 9H12v14z"/></g>` +
    `<g transform="translate(100 100) rotate(-15 20 20)"><path d="M8 38V4h4v2h24l-7 9 7 9H12v14z"/></g>`,
  hat:
    `<g transform="translate(20 20) rotate(-15 20 20)"><path d="M9 26q0-18 11-18t11 18zM2 28h36v6H2z"/></g>` +
    `<g transform="translate(100 100) rotate(-15 20 20)"><path d="M9 26q0-18 11-18t11 18zM2 28h36v6H2z"/></g>`,
  trophy:
    `<g transform="translate(20 20) rotate(-15 20 20)"><path d="M11 4h18v12q-2 9-9 9t-9-9zM4 7h7v4H8q1 5 4 7l-2 3Q4 17 4 7zM36 7h-7v4h3q-1 5-4 7l2 3q6-4 6-14zM17 25h6v7h6v5H11v-5h6z"/></g>` +
    `<g transform="translate(100 100) rotate(-15 20 20)"><path d="M11 4h18v12q-2 9-9 9t-9-9zM4 7h7v4H8q1 5 4 7l-2 3Q4 17 4 7zM36 7h-7v4h3q-1 5-4 7l2 3q6-4 6-14zM17 25h6v7h6v5H11v-5h6z"/></g>`,
  gear:
    `<g transform="translate(20 20) rotate(-15 20 20)"><path fill-rule="evenodd" d="M17 2h6l1 6 4 2 5-4 4 4-4 5 2 4 6 1v6l-6 1-2 4 4 5-4 4-5-4-4 2-1 6h-6l-1-6-4-2-5 4-4-4 4-5-2-4-6-1v-6l6-1 2-4-4-5 4-4 5 4 4-2zM20 14a6 6 0 100 12 6 6 0 000-12z"/></g>` +
    `<g transform="translate(100 100) rotate(-15 20 20)"><path fill-rule="evenodd" d="M17 2h6l1 6 4 2 5-4 4 4-4 5 2 4 6 1v6l-6 1-2 4 4 5-4 4-5-4-4 2-1 6h-6l-1-6-4-2-5 4-4-4 4-5-2-4-6-1v-6l6-1 2-4-4-5 4-4 5 4 4-2zM20 14a6 6 0 100 12 6 6 0 000-12z"/></g>`,
});

/** The seven menu icons: name -> { name, screen, body }. Frozen. */
export const MENU_ICONS = deepFreeze(
  Object.fromEntries(
    Object.entries(ICON_BODY).map(([name, body]) => [
      name,
      { name, screen: MENU_ICON_SCREENS[name], body },
    ]),
  ),
);

export const MENU_ICON_NAMES = Object.freeze(Object.keys(MENU_ICONS));

/** Build the 160 × 160 SVG tile for an icon, with the sand ink resolved from the palette. */
export function menuIconTile(icon, inkToken = "design.sand") {
  if (!Object.hasOwn(MENU_ICONS, icon)) {
    throw new Error(
      `unknown menu icon "${icon}"; expected one of: ${MENU_ICON_NAMES.join(", ")}`,
    );
  }
  const ink = resolve(inkToken);
  const body = MENU_ICONS[icon].body.replaceAll(INK, ink);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160">` +
    `<path d="M0 120L120 0h40L0 160zM120 160l40-40v40z" fill="${ink}" opacity=".05"/>` +
    `<g fill="${ink}" opacity=".16">${body}</g>` +
    `</svg>`
  );
}

/** The repeating tile as a CSS data URI. */
export function menuIconTileUri(icon, inkToken = "design.sand") {
  return `url("data:image/svg+xml,${encodeURIComponent(menuIconTile(icon, inkToken))}")`;
}

export const MENU_GRADIENT = `linear-gradient(160deg, ${resolve("design.dusk")} 20%, ${resolve("design.plum")} 52%, ${resolve("design.clay")} 80%)`;

export function createMenuBackground(options = {}) {
  const {
    icon = "hammer",
    reduceMotion = false,
    env = globalThis,
  } = options;
  if (!Object.hasOwn(MENU_ICONS, icon)) {
    throw new Error(
      `unknown menu icon "${icon}"; expected one of: ${MENU_ICON_NAMES.join(", ")}`,
    );
  }
  const instance = createInstance("menuBackground");
  const reduced = !isAmbientMotionActive({
    reduceMotion,
    prefersReducedMotion: prefersReducedMotion(env),
  });
  const tokens = deepFreeze({
    dusk: "design.dusk",
    plum: "design.plum",
    clay: "design.clay",
    // B95: the next colour set's stops, stop by stop — the design's own
    // plum/clay/dusk tokens, with the stop positions unchanged.
    shiftFirst: "design.plum",
    shiftMid: "design.clay",
    shiftLast: "design.dusk",
    ink: "design.sand",
  });
  const gradient = `linear-gradient(160deg, ${resolve(tokens.dusk)} 20%, ${resolve(tokens.plum)} 52%, ${resolve(tokens.clay)} 80%)`;
  const shiftGradient = `linear-gradient(160deg, ${resolve(tokens.shiftFirst)} 20%, ${resolve(tokens.shiftMid)} 52%, ${resolve(tokens.shiftLast)} 80%)`;
  const tileUri = menuIconTileUri(icon, tokens.ink);

  return deepFreeze({
    family: "menuBackground",
    namespace: instance.namespace,
    rootId: instance.rootId,
    icon,
    iconName: icon,
    tokens,
    gradient,
    shiftGradient,
    tileUri,
    reducedMotion: reduced,
    motionActive: !reduced,
    timings: deepFreeze({
      gradient: MOTION_TIMINGS.gradientRotation,
      watermark: MOTION_TIMINGS.watermarkDrift,
    }),
    cssVars: deepFreeze({
      gradient: MOTION_CSS_VARS.gradientRotation,
      watermark: MOTION_CSS_VARS.watermarkDrift,
    }),
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, {
        "data-family": "menuBackground",
        "data-icon": icon,
        "data-motion": reduced ? "off" : "on",
        "data-reduce-motion": reduced ? "true" : "false",
        "aria-hidden": "true",
      });
      setStyle(root, "position", "absolute");
      setStyle(root, "inset", "0");
      setStyle(root, "overflow", "hidden");
      setStyle(root, "pointerEvents", "none");

      const gradientEl = makeElement(target, "div", instance.id("gradient"));
      setAttrs(gradientEl, {
        "data-layer": "gradient",
        class: reduced ? "mjolnir-menu-gradient is-still" : "mjolnir-menu-gradient",
      });
      setStyle(gradientEl, "position", "absolute");
      setStyle(gradientEl, "left", "-120px");
      setStyle(gradientEl, "top", "-400px");
      setStyle(gradientEl, "width", "1520px");
      setStyle(gradientEl, "height", "1520px");
      setStyle(gradientEl, "backgroundImage", gradient);
      setStyle(
        gradientEl,
        "animation",
        reduced
          ? "none"
          : `mjolnir-gradient-spin var(${MOTION_CSS_VARS.gradientRotation}) linear infinite`,
      );

      // B95: the colour-drift layer — the next set of stops fades in over
      // the base gradient and back out, rotating in step with it. It is a
      // CSS opacity animation on a second static gradient: no JS loop.
      const shiftEl = makeElement(target, "div", instance.id("gradient-shift"));
      setAttrs(shiftEl, {
        "data-layer": "gradient-shift",
        "data-paper": "colour-drift",
        class: reduced
          ? "mjolnir-menu-gradient-shift is-still"
          : "mjolnir-menu-gradient-shift",
      });
      setStyle(shiftEl, "position", "absolute");
      setStyle(shiftEl, "left", "-120px");
      setStyle(shiftEl, "top", "-400px");
      setStyle(shiftEl, "width", "1520px");
      setStyle(shiftEl, "height", "1520px");
      setStyle(shiftEl, "opacity", "0");
      setStyle(shiftEl, "backgroundImage", shiftGradient);
      setStyle(
        shiftEl,
        "animation",
        reduced
          ? "none"
          : `mjolnir-gradient-spin var(${MOTION_CSS_VARS.gradientRotation}) linear infinite, mjolnir-gradient-colours var(${MOTION_CSS_VARS.gradientColours}) ease-in-out infinite`,
      );

      const patternEl = makeElement(target, "div", instance.id("pattern"));
      setAttrs(patternEl, {
        "data-layer": "pattern",
        class: reduced ? "mjolnir-menu-pattern is-still" : "mjolnir-menu-pattern",
      });
      setStyle(patternEl, "position", "absolute");
      setStyle(patternEl, "inset", "0");
      setStyle(patternEl, "backgroundImage", tileUri);
      setStyle(patternEl, "backgroundRepeat", "repeat");
      setStyle(
        patternEl,
        "animation",
        reduced
          ? "none"
          : `mjolnir-watermark-drift var(${MOTION_CSS_VARS.watermarkDrift}) linear infinite`,
      );

      // B96: the character tint layer — transparent until a menu sets the
      // two custom properties (the ready room does). It is above the scene
      // so the whole background takes the picked mobile's colour family.
      const tintEl = makeElement(target, "div", instance.id("tint"));
      setAttrs(tintEl, {
        "data-layer": "tint",
        class: "mjolnir-menu-tint",
      });
      setStyle(tintEl, "position", "absolute");
      setStyle(tintEl, "inset", "0");
      setStyle(tintEl, "pointerEvents", "none");
      setStyle(tintEl, "backgroundImage", "none");
      setStyle(tintEl, "backgroundColor", "var(--mjolnir-tint-color, transparent)");
      setStyle(tintEl, "opacity", "var(--mjolnir-tint-strength, 0)");
      setStyle(
        tintEl,
        "transition",
        `background-color var(${MOTION_CSS_VARS.tint}) ease, opacity var(${MOTION_CSS_VARS.tint}) ease`,
      );

      root.appendChild(gradientEl);
      root.appendChild(shiftEl);
      root.appendChild(patternEl);
      root.appendChild(tintEl);
      return root;
    },
  });
}

export default createMenuBackground;
