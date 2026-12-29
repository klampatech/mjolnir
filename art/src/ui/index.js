// art/src/ui/index.js — the UI kit registry.
//
// Every component family is parameterised by data, owns one unique DOM id
// namespace, and resolves every colour through art/src/palette.js. The kit
// does not import from client/render/.

import { createButton } from "./button.js";
import { createPanel } from "./panel.js";
import { createValueBar, VALUE_BAR_PRESETS } from "./valueBar.js";
import { createTooltip } from "./tooltip.js";
import { createItemSlot } from "./itemSlot.js";
import { createRosterList, TEAM_IDS } from "./rosterList.js";
import { createAccentBudget, ACCENT_CAP } from "./accentBudget.js";
import {
  createMenuBackground,
  MENU_ICONS,
  MENU_ICON_NAMES,
  menuIconTile,
  menuIconTileUri,
  MENU_GRADIENT,
} from "./menuBackground.js";
import {
  buildInvertedDropShadow,
  invertedDropShadowForMobile,
  invertedShadowOffset,
  renderInvertedDropShadow,
  SHADOW_HARD_EDGE,
} from "./invertedShadow.js";
import {
  MOTION_TIMINGS,
  MOTION_CSS_VARS,
  REDUCED_MOTION_ATTRIBUTE,
  REDUCED_MOTION_QUERY,
  motionDuration,
  motionVar,
  prefersReducedMotion,
  isAmbientMotionActive,
  applyReduceMotion,
  isReduceMotionApplied,
} from "./motion.js";
import {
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
} from "./design.js";

export const UI_FAMILIES = Object.freeze([
  "button",
  "panel",
  "menuBackground",
  "valueBar",
  "tooltip",
  "itemSlot",
  "rosterList",
]);

export const UI_KIT = Object.freeze({
  button: createButton,
  panel: createPanel,
  menuBackground: createMenuBackground,
  valueBar: createValueBar,
  tooltip: createTooltip,
  itemSlot: createItemSlot,
  rosterList: createRosterList,
});

export {
  createAccentBudget,
  ACCENT_CAP,
  VALUE_BAR_PRESETS,
  TEAM_IDS,
  createMenuBackground,
  MENU_ICONS,
  MENU_ICON_NAMES,
  menuIconTile,
  menuIconTileUri,
  MENU_GRADIENT,
  buildInvertedDropShadow,
  invertedDropShadowForMobile,
  invertedShadowOffset,
  renderInvertedDropShadow,
  SHADOW_HARD_EDGE,
  MOTION_TIMINGS,
  MOTION_CSS_VARS,
  REDUCED_MOTION_ATTRIBUTE,
  REDUCED_MOTION_QUERY,
  motionDuration,
  motionVar,
  prefersReducedMotion,
  isAmbientMotionActive,
  applyReduceMotion,
  isReduceMotionApplied,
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
};

export default UI_KIT;
