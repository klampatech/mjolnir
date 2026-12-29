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
import { createHud } from "./hud.js";

export const SCREEN_ID = "battle";
const instance = createInstance("screen-battle");
export const SCREEN_NAMESPACE = instance.namespace;

export function createBattleScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const state = { mobile: 0, ...(options.state ?? {}) };
  const hud = createHud(state, {
    onAimChange: options.onAimChange,
    onFire: options.onFire,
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
      setTokenStyle(heading, "color", "sky.sunCore");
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
      setStyle(controls, "position", "absolute");
      setStyle(controls, "right", "12px");
      setStyle(controls, "bottom", "12px");
      setStyle(controls, "width", "auto");
      setStyle(controls, "display", "flex");
      setStyle(controls, "gap", "8px");
      setStyle(controls, "pointerEvents", "auto");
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
