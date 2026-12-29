// art/src/ui/design.js — the UI design system's non-colour constants.
//
// The design of record is docs/design/2026-12-29-ui-mockups.md and the
// mockups under docs/design/mockups/. Colours live in the palette data
// (art/src/palette.js, the `design` and `ui` categories); the type scale, the paper shapes and
// the inverted-shadow recipe live here, named once and used by the kit.
//
// The type sizes are declared once in client/styles.css (:root custom
// properties) and referenced from there; this module exports the names so
// the kit never repeats a pixel size.

/** The two typefaces, exactly as the @font-face rules and the design name them. */
export const FONT_FAMILIES = Object.freeze({
  display: "Rowdies",
  body: "Figtree",
});

export const FONT_WEIGHTS = Object.freeze({
  display: 700,
  body: 500,
});

/**
 * The CSS custom property that carries each type-scale step. The values
 * live in client/styles.css :root and nowhere else; this module exports
 * their names so every kit component uses the one type scale.
 */
export const TYPE_SCALE_VARS = Object.freeze({
  wordmark: "--mjolnir-type-wordmark",
  headline: "--mjolnir-type-headline",
  panelTitle: "--mjolnir-type-panel-title",
  sectionHead: "--mjolnir-type-section-head",
  button: "--mjolnir-type-button",
  body: "--mjolnir-type-body",
});

export function typeVar(step) {
  const name = TYPE_SCALE_VARS[step];
  if (!name) throw new Error(`unknown type scale step "${step}"`);
  return `var(${name})`;
}

/** The cut-paper panel's ONE torn polygon (design §5.1). */
export const PANEL_POLYGON =
  "polygon(0 6px, 30% 0, 72% 5px, 100% 0, calc(100% - 5px) 55%, 100% 100%, 62% calc(100% - 5px), 24% 100%, 0 calc(100% - 4px), 4px 45%)";

/** The panel's top rule: 3 px ember along the torn edge (design §5.1). */
export const PANEL_TOP_RULE = Object.freeze({
  width: "3px",
  token: "design.ember",
});

export const PANEL_PADDING = "12px 18px";

/** Buttons are cut-paper shapes too — the same language, shorter (design §5.2). */
export const BUTTON_POLYGON =
  "polygon(3% 8%, 97% 0, 100% 90%, 0 100%)";

/** The three button kinds and their fill/ink tokens (design §5.2). */
export const BUTTON_KINDS = Object.freeze({
  primary: Object.freeze({ background: "design.sun", ink: "design.night" }),
  commit: Object.freeze({ background: "design.coral", ink: "design.sand" }),
  secondary: Object.freeze({ background: "design.night", ink: "design.sand" }),
});

export const BUTTON_KIND_NAMES = Object.freeze(Object.keys(BUTTON_KINDS));

/** The inverted drop shadow: ~3 % of the shape, hard edge, no blur (design §5.5). */
export const SHADOW_OFFSET_FRACTION = 0.03;

/** The seven menu watermark icons and their screen (design §5.6). */
export const MENU_ICON_SCREENS = Object.freeze({
  hammer: "logIn",
  globe: "serverSelect",
  chat: "lobby",
  flag: "readyRoom",
  hat: "avatarShop",
  trophy: "matchResults",
  gear: "settings",
});

export default Object.freeze({
  FONT_FAMILIES,
  FONT_WEIGHTS,
  TYPE_SCALE_VARS,
  typeVar,
  PANEL_POLYGON,
  PANEL_TOP_RULE,
  PANEL_PADDING,
  BUTTON_POLYGON,
  BUTTON_KINDS,
  BUTTON_KIND_NAMES,
  SHADOW_OFFSET_FRACTION,
  MENU_ICON_SCREENS,
});
