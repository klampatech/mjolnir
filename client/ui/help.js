// client/ui/help.js — the help overlay (B40).
//
// Lists the key bindings from the current settings (defaults when none are
// supplied) and a close control. Reachable from the title screen and from
// inside a battle without leaving the match (the flow keeps the battle
// screen underneath while help is an overlay).

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  makeSection,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { createMenuBackground } from "../../art/src/ui/menuBackground.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import {
  CONTROL_DEFS,
  bindingList,
  DEFAULT_SETTINGS,
} from "../../art/src/ui/preferences.js";

export const SCREEN_ID = "help";
const instance = createInstance("screen-help");
export const SCREEN_NAMESPACE = instance.namespace;
export const BACKGROUND_ICON = "hammer";

// B116: the Help list's actions come from the ONE binding list (CONTROL_DEFS),
// so the original's defaults and any future binding change have one home.
export const KEY_BINDING_ACTIONS = Object.freeze(CONTROL_DEFS.map((def) => def.action));

export function createHelpScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? options.settings?.language ?? "en");
  const bindings = options.settings
    ? bindingList(options.settings)
    : bindingList({ controls: options.controls ?? DEFAULT_SETTINGS.controls });

  return {
    family: "screen-help",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    bindings,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-overlay": "help",
        "role": "dialog",
        "aria-modal": "true",
        "data-binding-count": String(bindings.length),
        "data-background-icon": BACKGROUND_ICON,
      });
      setStyle(root, "position", "relative");
      // B95: help shares the one menu background system (the same
      // transitioning gradient + pattern the other menus sit on).
      const background = createMenuBackground({
        icon: BACKGROUND_ICON,
        reduceMotion: Boolean(options.reduceMotion),
      });
      root.appendChild(background.render(doc));
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("help.title")));

      const list = makeSection(doc, instance, "bindings", { "data-list": "key-bindings" });
      const caption = doc.createElement("h2");
      caption.setAttribute("id", instance.id("bindings-title"));
      caption.textContent = t("help.bindings");
      setTokenStyle(caption, "color", "sky.sunCore");
      list.appendChild(caption);
      for (const binding of bindings) {
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`binding-${binding.action}`));
        setAttrs(row, {
          "data-keybinding": binding.action,
          "data-key": binding.key,
        });
        const label = doc.createElement("span");
        label.setAttribute("id", instance.id(`binding-${binding.action}-label`));
        label.textContent = t(binding.labelKey);
        setTokenStyle(label, "color", "sky.sunCore");
        const key = doc.createElement("kbd");
        key.setAttribute("id", instance.id(`binding-${binding.action}-key`));
        key.textContent = binding.key;
        setTokenStyle(key, "color", "sky.sunCore");
        row.appendChild(label);
        row.appendChild(key);
        list.appendChild(row);
      }
      root.appendChild(list);

      // B116: the screenshot key is labelled honestly — a browser game
      // cannot own F11, so the item keys are F1–F6 and F11 is the browser's.
      const screenshotNote = doc.createElement("p");
      screenshotNote.setAttribute("id", instance.id("screenshot-note"));
      setAttrs(screenshotNote, { "data-role": "screenshot-note" });
      screenshotNote.textContent = t("help.screenshotNote");
      setTokenStyle(screenshotNote, "color", "sky.sunCore");
      root.appendChild(screenshotNote);

      const close = makeButton(doc, instance, "close", t("help.close"), options.onClose, {
        action: "close",
      });
      root.appendChild(close);
      root.addEventListener("keydown", (event) => {
        if (event && event.key === "Escape" && typeof options.onClose === "function") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          options.onClose(event);
        }
      });

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createHelpScreen;
export default {
  SCREEN_ID,
  SCREEN_NAMESPACE,
  KEY_BINDING_ACTIONS,
  createHelpScreen,
  createScreen,
};
