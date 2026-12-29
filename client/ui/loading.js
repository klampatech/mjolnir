// client/ui/loading.js — the loading screen (B40).
//
// Shows the progress value it is given (0..1) as a flat value plane and a
// percentage; it never advances by itself (no clock — deterministic).
// Leaving goes back to the title screen.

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
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";

export const SCREEN_ID = "loading";
const instance = createInstance("screen-loading");
export const SCREEN_NAMESPACE = instance.namespace;

function clampProgress(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function createLoadingScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const progress = clampProgress(options.progress ?? 0);

  return {
    family: "screen-loading",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    progress,
    language,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-progress": String(progress),
        "data-progress-percent": `${(progress * 100).toFixed(2)}`,
      });
      const t = (key, vars) => translate(language, key, vars);

      root.appendChild(makeHeading(doc, instance, "heading", t("loading.title")));
      const panel = makeSection(doc, instance, "panel");
      const label = doc.createElement("p");
      label.setAttribute("id", instance.id("label"));
      label.textContent = options.label ?? t("loading.label");
      setTokenStyle(label, "color", "sky.sunCore");
      panel.appendChild(label);

      const track = doc.createElement("div");
      track.setAttribute("id", instance.id("track"));
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      track.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
      setTokenStyle(track, "backgroundColor", "fill.mid");
      setStyle(track, "width", "100%");
      setStyle(track, "height", "12px");
      const fill = doc.createElement("div");
      fill.setAttribute("id", instance.id("fill"));
      fill.setAttribute("data-role", "loading-fill");
      setTokenStyle(fill, "backgroundColor", budget.token("accent.neutral"));
      setStyle(fill, "width", `${(progress * 100).toFixed(2)}%`);
      setStyle(fill, "height", "100%");
      track.appendChild(fill);
      panel.appendChild(track);

      const percent = doc.createElement("span");
      percent.setAttribute("id", instance.id("percent"));
      percent.textContent = `${Math.round(progress * 100)}%`;
      setTokenStyle(percent, "color", "sky.sunCore");
      panel.appendChild(percent);
      root.appendChild(panel);

      const cancel = makeButton(doc, instance, "cancel", t("loading.cancel"), options.onCancel, {
        action: "cancel",
      });
      root.appendChild(cancel);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createLoadingScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createLoadingScreen, createScreen };
