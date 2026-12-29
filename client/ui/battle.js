// client/ui/battle.js — the battle screen (B40).
//
// Composes B26's HUD (client/ui/hud.js) rather than rebuilding it. The
// screen adds the B40 frame and the overlay entry points: help opens over
// the match without leaving it, chat/pause/spectator are overlays the flow
// manages. Authoritative values come from the state the HUD already reads.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  setAttrs,
} from "../../art/src/ui/screen.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import { createHud } from "./hud.js";

export const SCREEN_ID = "battle";
const instance = createInstance("screen-battle");
export const SCREEN_NAMESPACE = instance.namespace;

export function createBattleScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const state = { mobile: 0, ...(options.state ?? {}) };
  const hud = createHud(state);

  return {
    family: "screen-battle",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    hud,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, { "data-embedded-screen": "hud" });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("battle.title")));

      const mount = doc.createElement("div");
      mount.setAttribute("id", instance.id("hud-mount"));
      mount.setAttribute("data-embedded", "hud");
      mount.appendChild(hud.render(doc));
      root.appendChild(mount);

      const controls = doc.createElement("div");
      controls.setAttribute("id", instance.id("controls"));
      controls.appendChild(
        makeButton(doc, instance, "help", t("battle.help"), options.onOpenHelp, {
          action: "help",
        }),
      );
      controls.appendChild(
        makeButton(doc, instance, "pause", t("battle.pause"), options.onPause, {
          action: "pause",
        }),
      );
      controls.appendChild(
        makeButton(doc, instance, "chat", t("battle.chat"), options.onOpenChat, {
          action: "chat",
        }),
      );
      controls.appendChild(
        makeButton(doc, instance, "spectate", t("battle.spectate"), options.onOpenSpectator, {
          action: "spectate",
        }),
      );
      root.appendChild(controls);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createBattleScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createBattleScreen, createScreen };
