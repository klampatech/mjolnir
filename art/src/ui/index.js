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

export const UI_FAMILIES = Object.freeze([
  "button",
  "panel",
  "valueBar",
  "tooltip",
  "itemSlot",
  "rosterList",
]);

export const UI_KIT = Object.freeze({
  button: createButton,
  panel: createPanel,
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
};

export default UI_KIT;
