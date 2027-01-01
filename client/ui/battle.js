// client/ui/battle.js — the battle screen (B40; live HUD mount by B43).
//
// Composes B26's HUD (client/ui/hud.js) rather than rebuilding it. The
// screen adds the B40 frame and the overlay entry points: help opens over
// the match without leaving it, chat/pause/spectator are overlays the flow
// manages. Authoritative values come from the state the HUD already reads;
// B43 mounts this screen OVER the canvas so the HUD is on the battle frame,
// with the aim widget's pointer and Fire wired to the caller's handlers.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import {
  DEFAULT_SETTINGS,
  ITEM_ACTIONS,
  bindingList,
} from "../../art/src/ui/preferences.js";
import { resolve } from "../../art/src/palette.js";
import { UI_ICON_BY_ID } from "../../art/src/ui-icons/index.js";
import { renderIcon } from "./icon.js";
import { createHud } from "./hud.js";

export const SCREEN_ID = "battle";
const instance = createInstance("screen-battle");
export const SCREEN_NAMESPACE = instance.namespace;

export function createBattleScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  // B97: the battle controls show their key hints from the same binding list
  // the Help screen lists and the keyboard dispatcher reads.
  const bindings = Object.freeze(
    Object.fromEntries(
      bindingList(options.settings ?? DEFAULT_SETTINGS).map((b) => [b.action, b.key]),
    ),
  );
  const state = { mobile: 0, ...(options.state ?? {}) };
  const hud = createHud(state, {
    onAimChange: options.onAimChange,
    onFire: options.onFire,
    onItemSelect: options.onItemSelect,
    onShotSelect: options.onShotSelect,
    // B115: the Fire control is a hold — the press anchors the charge.
    onHoldStart: options.onHoldStart,
  });

  return {
    family: "screen-battle",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    hud,
    state,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-embedded-screen": "hud",
        "data-source": state.source ?? "state",
      });
      // The battle screen is an overlay on the canvas: the frame stays
      // transparent so the rendered match is visible underneath, and only
      // its panels take pointer input.
      setStyle(root, "backgroundColor", "transparent");
      setStyle(root, "backgroundImage", "none");
      setStyle(root, "borderStyle", "none");
      setStyle(root, "boxShadow", "none");
      setStyle(root, "height", "100%");
      setStyle(root, "pointerEvents", "none");
      setStyle(root, "lineHeight", "normal");
      const t = (key, vars) => translate(language, key, vars);
      const heading = makeHeading(doc, instance, "heading", t("battle.title"));
      setStyle(heading, "position", "absolute");
      setStyle(heading, "left", "344px");
      setStyle(heading, "top", "14px");
      setStyle(heading, "fontSize", "20px");
      setStyle(heading, "letterSpacing", "2px");
      setTokenStyle(heading, "color", "ui.battlePaper");
      setStyle(heading, "display", "none");
      root.appendChild(heading);

      const mount = doc.createElement("div");
      mount.setAttribute("id", instance.id("hud-mount"));
      mount.setAttribute("data-embedded", "hud");
      // B45: the HUD is an overlay across the whole battle frame — its
      // instruments sit at the frame's corners (tank panel bottom-left,
      // wind dial and turn order right, aim gauges bottom-centre) the way
      // the battle frame arranges them. The HUD root is pointer-transparent
      // and each panel opts in.
      setStyle(mount, "position", "absolute");
      setStyle(mount, "left", "0");
      setStyle(mount, "top", "0");
      setStyle(mount, "width", "100%");
      setStyle(mount, "height", "100%");
      setStyle(mount, "pointerEvents", "none");
      mount.appendChild(hud.render(doc));
      root.appendChild(mount);

      const controls = doc.createElement("div");
      controls.setAttribute("id", instance.id("controls"));
      // B126: the controls row sits in the free strip BELOW the top panel
      // band (the timer panel ends at y 106) — the key hints widened the
      // row to 370px, which printed `Spectate` over the `0:20` timer at
      // top 20px. The toolbar moves; the timer stays where the original
      // put it (1100/16).
      setAttrs(controls, { "data-role": "controls" });
      setStyle(controls, "position", "absolute");
      setStyle(controls, "left", "760px");
      setStyle(controls, "top", "112px");
      setStyle(controls, "width", "auto");
      setStyle(controls, "display", "flex");
      setStyle(controls, "gap", "4px");
      setStyle(controls, "pointerEvents", "auto");
      // B136: the controls are icons, not words — each button carries the
      // drawn glyph (from the art pipeline's UI-icon set) plus its
      // accessible name and its binding in the tooltip.
      const iconButton = (name, action, handler, binding) => {
        const btn = makeButton(doc, instance, name, name, handler, {
          action,
          text: "design.sand",
          background: "ui.battleDeep",
          border: "ui.battleDeep",
        });
        btn.textContent = "";
        btn.appendChild(renderIcon(UI_ICON_BY_ID[name], doc));
        setAttrs(btn, {
          "aria-label": name,
          title: binding ? `${name} (${binding})` : name,
        });
        setStyle(btn, "padding", "4px 10px");
        setStyle(btn, "minHeight", "24px");
        setStyle(btn, "fontSize", "11px");
        return btn;
      };
      for (const spec of [
        ["help", t("battle.help"), options.onOpenHelp, "help"],
        ["pause", t("battle.pause"), options.onPause, "pause"],
        ["chat", t("battle.chat"), options.onOpenChat, "chat"],
        ["spectate", t("battle.spectate"), options.onOpenSpectator, "spectate"],
      ]) {
        const btn = iconButton(spec[0], spec[3], spec[2]);
        const keyForBinding = bindings[spec[0]];
        if (keyForBinding) {
          // B136: the binding rides in the glyph's tooltip / accessible
          // name instead of a printed keycap.
          btn.setAttribute("aria-keyshortcuts", keyForBinding);
          btn.setAttribute("title", `${spec[1]} (${keyForBinding})`);
        }
        controls.appendChild(btn);
      }
      root.appendChild(controls);

      // B117/B136: the option-menu button at the top left of the battle
      // screen — an icon, with its accessible name and Escape binding in
      // the tooltip (Esc opens the same option menu).
      const optionsButton = makeButton(
        doc,
        instance,
        "options",
        t("battle.options"),
        options.onPause,
        {
          action: "options",
          text: "design.sand",
          background: "ui.battleDeep",
          border: "ui.battleDeep",
        },
      );
      optionsButton.textContent = "";
      optionsButton.appendChild(renderIcon(UI_ICON_BY_ID.options, doc));
      setAttrs(optionsButton, {
        "data-role": "open-options",
        "aria-label": t("battle.options"),
        "aria-keyshortcuts": "Escape",
        title: `${t("battle.options")} (Escape)`,
      });
      setStyle(optionsButton, "position", "absolute");
      setStyle(optionsButton, "left", "24px");
      setStyle(optionsButton, "top", "112px");
      setStyle(optionsButton, "padding", "4px 10px");
      setStyle(optionsButton, "minHeight", "24px");
      setStyle(optionsButton, "fontSize", "11px");
      setStyle(optionsButton, "pointerEvents", "auto");
      root.appendChild(optionsButton);

      // B136: the key-hint block is gone — the bindings are
      // discoverable from the glyphs' tooltips and accessible names
      // (the toolbar icons carry their binding; the aim widget's track
      // and Fire carry theirs), not printed across the play area.

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createBattleScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createBattleScreen, createScreen };
