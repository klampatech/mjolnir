// client/ui/pause.js — the pause overlay (B40).
//
// Resume returns to the match; settings and help are reachable from here;
// leave returns to the title screen. Keyboard: Escape resumes.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  makeSection,
  setAttrs,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";

export const SCREEN_ID = "pause";
const instance = createInstance("screen-pause");
export const SCREEN_NAMESPACE = instance.namespace;

export const PAUSE_ACTIONS = Object.freeze(["resume", "settings", "help", "leave"]);

export function createPauseOverlay(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");

  return {
    family: "screen-pause",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    actions: PAUSE_ACTIONS,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-overlay": "pause",
        role: "dialog",
        "aria-modal": "true",
      });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("pause.title")));
      const panel = makeSection(doc, instance, "panel");
      const buttons = [
        ["resume", "onResume"],
        ["settings", "onSettings"],
        ["help", "onHelp"],
        ["leave", "onLeave"],
      ];
      for (const [name, handler] of buttons) {
        const button = makeButton(
          doc,
          instance,
          name,
          t(`pause.${name}`),
          options[handler],
          { action: name },
        );
        panel.appendChild(button);
      }
      root.appendChild(panel);
      root.addEventListener("keydown", (event) => {
        if (event && event.key === "Escape" && typeof options.onResume === "function") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          options.onResume(event);
        }
      });
      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createPauseOverlay;
export default { SCREEN_ID, SCREEN_NAMESPACE, PAUSE_ACTIONS, createPauseOverlay, createScreen };
