// client/ui/settings.js — the settings screen, in the 2026-12-29 design.
//
// Design §8.8: the title bar (24, 18) 1232 × 64; three panels at
// (24/440/856, 96) 400 × 510 — Sound (Music, Effects, Ambience sliders),
// Display (Fullscreen, Animated backgrounds, Reduce motion, Large text) and
// Controls (the eight key bindings — the same bindingList the Help screen and
// the keyboard dispatcher read, B97) — with Back bottom-left and the commit
// Save changes bottom-right. The language switch stays in the Display
// panel, and every control still writes through the persisted settings
// store (B40's contract). Reduce motion calls B54's mechanism:
// applyReduceMotion(documentElement, value).

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { createMenuBackground } from "../../art/src/ui/menuBackground.js";
import { applyReduceMotion } from "../../art/src/ui/motion.js";
import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PANEL_POLYGON,
  TYPE_SCALE_VARS,
} from "../../art/src/ui/design.js";
import { LANGUAGES, normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import {
  CONTROL_DEFS,
  QUALITY_LEVELS,
  bindingList,
  createSettingsStore,
} from "../../art/src/ui/preferences.js";
import { resolve } from "../../art/src/palette.js";
import {
  fullscreenSupported,
  isFullscreen,
  onFullscreenChange,
  setFullscreen,
} from "../fullscreen.js";

export const SCREEN_ID = "settings";
const instance = createInstance("screen-settings");
export const SCREEN_NAMESPACE = instance.namespace;

export const SETTINGS_SECTIONS = Object.freeze(["sound", "video", "controls", "language"]);
export const BACKGROUND_ICON = "gear";

const DISPLAY_CHECKBOXES = Object.freeze([
  Object.freeze({ key: "fullscreen", labelKey: "settings.fullscreen", setting: "video.fullscreen" }),
  Object.freeze({ key: "parallax", labelKey: "settings.animated", setting: "video.parallax" }),
  Object.freeze({ key: "reduceMotion", labelKey: "settings.reduceMotion", setting: "video.reduceMotion" }),
  Object.freeze({ key: "largeText", labelKey: "settings.largeText", setting: "video.largeText" }),
]);

function cutPaper(el) {
  setAttrs(el, { "data-family": "panel" });
  setStyle(el, "boxSizing", "border-box");
  setStyle(el, "padding", "12px 18px");
  setStyle(el, "color", resolve("design.sand"));
  setStyle(el, "borderTopColor", resolve("design.ember"));
  setStyle(el, "borderTopStyle", "solid");
  setStyle(el, "borderTopWidth", "3px");
  setStyle(el, "borderRightWidth", "0px");
  setStyle(el, "borderBottomWidth", "0px");
  setStyle(el, "borderLeftWidth", "0px");
  setStyle(el, "clipPath", PANEL_POLYGON);
  setStyle(el, "backgroundImage", "none");
  setStyle(el, "boxShadow", "none");
  return el;
}

function place(el, left, top, width, height) {
  setStyle(el, "position", "absolute");
  setStyle(el, "left", `${left}px`);
  setStyle(el, "top", `${top}px`);
  setStyle(el, "width", `${width}px`);
  if (height !== undefined) setStyle(el, "height", `${height}px`);
  return el;
}

export function createSettingsScreen(options = {}) {
  const store = options.store ?? createSettingsStore(options.storage);
  let currentDoc = null;
  let currentRoot = null;
  let fullscreenDoc = null;
  let fullscreenCleanup = null;
  const notify = () => {
    if (typeof options.onChange === "function") options.onChange(store.getSettings());
  };

  // B94: the Fullscreen checkbox is wired to the browser's Fullscreen API.
  // The game fills the browser window by default; this toggle means
  // OS-level fullscreen (no browser chrome). The checkbox follows the
  // browser's real state, never an optimistic guess.
  function setFullscreenControl(doc, input, actual) {
    if (input) {
      input.checked = actual;
      input.setAttribute("data-value", String(actual));
      if (actual) input.setAttribute("checked", "");
      else if (typeof input.removeAttribute === "function") input.removeAttribute("checked");
    }
    return actual;
  }

  function watchFullscreen(doc, renderInput) {
    if (!doc || fullscreenDoc === doc) return;
    if (typeof fullscreenCleanup === "function") fullscreenCleanup();
    fullscreenDoc = doc;
    fullscreenCleanup = onFullscreenChange(doc, () => {
      const actual = isFullscreen(doc);
      const queried =
        currentRoot && typeof currentRoot.querySelector === "function"
          ? currentRoot.querySelector('[data-setting="video.fullscreen"]')
          : null;
      setFullscreenControl(doc, queried ?? renderInput, actual);
      api.setVideo("fullscreen", actual);
    });
  }

  function applyMotionToDoc(doc, value) {
    const target = doc?.documentElement ?? null;
    if (target) applyReduceMotion(target, Boolean(value));
    if (currentRoot) currentRoot.setAttribute("data-reduce-motion", value ? "true" : "false");
  }

  const api = {
    family: "screen-settings",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    store,
    sections: SETTINGS_SECTIONS,
    backgroundIcon: BACKGROUND_ICON,
    getSettings() {
      return store.getSettings();
    },
    setLanguage(code) {
      const next = store.setLanguage(code);
      notify();
      return next;
    },
    setSound(key, value) {
      const next = store.setSound(key, value);
      notify();
      return next;
    },
    setVideo(key, value) {
      const next = store.setVideo(key, value);
      notify();
      if (key === "reduceMotion") applyMotionToDoc(currentDoc, value);
      return next;
    },
    setControl(action, key) {
      const next = store.setControl(action, key);
      notify();
      return next;
    },
  };

  return Object.assign(api, {
    render(doc) {
      currentDoc = doc;
      const settings = store.getSettings();
      const language = normalizeLanguage(settings.language);
      const t = (key, vars) => translate(language, key, vars);
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      currentRoot = root;
      setAttrs(root, {
        "data-language": language,
        "data-settings-sections": SETTINGS_SECTIONS.join(","),
        "data-background-icon": BACKGROUND_ICON,
        "data-reduce-motion": String(Boolean(settings.video.reduceMotion)),
      });
      setStyle(root, "position", "relative");
      setStyle(root, "minHeight", "720px");
      setStyle(root, "overflow", "hidden");
      setStyle(root, "padding", "0px");
      applyMotionToDoc(doc, settings.video.reduceMotion);

      const background = createMenuBackground({
        icon: BACKGROUND_ICON,
        reduceMotion: Boolean(settings.video.reduceMotion || options.reduceMotion),
      });
      root.appendChild(background.render(doc));

      // -- title bar --
      const titleBar = doc.createElement("section");
      titleBar.setAttribute("id", instance.id("title-bar"));
      titleBar.setAttribute("data-panel", "title-bar");
      cutPaper(titleBar);
      place(titleBar, 24, 18, 1232, 64);
      const barRow = doc.createElement("div");
      setStyle(barRow, "display", "flex");
      setStyle(barRow, "justifyContent", "space-between");
      setStyle(barRow, "alignItems", "center");
      const title = doc.createElement("h1");
      title.setAttribute("id", instance.id("heading"));
      title.textContent = t("settings.title");
      setStyle(title, "margin", "0");
      setStyle(title, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(title, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(title, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
      setStyle(title, "color", resolve("design.sand"));
      barRow.appendChild(title);
      const wordmark = doc.createElement("span");
      wordmark.setAttribute("id", instance.id("wordmark"));
      wordmark.textContent = t("app.title");
      setStyle(wordmark, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(wordmark, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(wordmark, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      setStyle(wordmark, "color", resolve("design.sand"));
      barRow.appendChild(wordmark);
      titleBar.appendChild(barRow);
      root.appendChild(titleBar);

      const panelHeading = (text, idSuffix) => {
        const h = doc.createElement("h2");
        h.setAttribute("id", instance.id(idSuffix));
        h.textContent = text;
        setStyle(h, "margin", "0 0 8px");
        setStyle(h, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(h, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(h, "fontSize", `var(${TYPE_SCALE_VARS.sectionHead})`);
        setStyle(h, "color", resolve("design.sand"));
        return h;
      };
      const subHeading = (text, idSuffix) => {
        const h = doc.createElement("h3");
        h.setAttribute("id", instance.id(idSuffix));
        h.textContent = text;
        setStyle(h, "margin", "10px 0 4px");
        setStyle(h, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(h, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(h, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(h, "color", resolve("design.ember"));
        return h;
      };

      // -- Sound panel (24, 96) 400 × 510 --
      const sound = doc.createElement("section");
      sound.setAttribute("id", instance.id("section-sound"));
      sound.setAttribute("data-section", "sound");
      sound.setAttribute("data-panel", "sound");
      cutPaper(sound);
      place(sound, 24, 96, 400, 510);
      sound.appendChild(panelHeading(t("settings.sound"), "sound-title"));

      const slider = (suffix, labelKey, settingKey, value) => {
        const label = doc.createElement("label");
        label.setAttribute("id", instance.id(`${suffix}-label`));
        label.setAttribute("for", instance.id(`${suffix}-input`));
        setStyle(label, "display", "block");
        setStyle(label, "margin", "14px 0");
        setStyle(label, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(label, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(label, "color", resolve("design.sand"));
        const text = doc.createElement("span");
        text.setAttribute("id", instance.id(`${suffix}-text`));
        text.textContent = t(labelKey);
        setStyle(text, "display", "block");
        label.appendChild(text);
        const input = doc.createElement("input");
        input.setAttribute("id", instance.id(`${suffix}-input`));
        setAttrs(input, {
          type: "range",
          min: "0",
          max: "100",
          value: String(value),
          tabindex: "0",
          "data-setting": settingKey,
          "aria-label": t(labelKey),
        });
        setStyle(input, "display", "block");
        setStyle(input, "width", "100%");
        setStyle(input, "accentColor", resolve("design.sun"));
        input.value = String(value);
        input.addEventListener("change", (event) => {
          const next = Number(event?.target?.value ?? input.value);
          if (Number.isFinite(next)) api.setSound(settingKey.split(".")[1], Math.round(next));
        });
        label.appendChild(input);
        return label;
      };
      sound.appendChild(slider("music", "settings.music", "sound.masterVolume", settings.sound.masterVolume));
      sound.appendChild(slider("effects", "settings.effects", "sound.effectsVolume", settings.sound.effectsVolume));
      sound.appendChild(slider("ambience", "settings.ambience", "sound.ambienceVolume", settings.sound.ambienceVolume));

      const mute = makeButton(
        doc,
        instance,
        "sound-mute",
        settings.sound.muted ? t("settings.unmute") : t("settings.mute"),
        () => api.setSound("muted", !store.getSettings().sound.muted),
        {
          action: "sound-mute",
          text: "design.sand",
          background: "design.night",
          border: "design.ember",
        },
      );
      setAttrs(mute, {
        "data-setting": "sound.muted",
        "data-value": String(settings.sound.muted),
        "aria-pressed": String(settings.sound.muted),
      });
      sound.appendChild(mute);
      root.appendChild(sound);

      // -- Display panel (440, 96) 400 × 510 (data-section video) --
      const display = doc.createElement("section");
      display.setAttribute("id", instance.id("section-video"));
      display.setAttribute("data-section", "video");
      display.setAttribute("data-panel", "display");
      cutPaper(display);
      place(display, 440, 96, 400, 510);
      display.appendChild(panelHeading(t("settings.display"), "video-title"));
      display.appendChild(subHeading(t("settings.video"), "video-subtitle"));

      const usesFullscreenApi = Boolean(options.onFullscreen) || fullscreenSupported(doc);
      for (const box of DISPLAY_CHECKBOXES) {
        const value =
          box.key === "fullscreen" && usesFullscreenApi
            ? isFullscreen(doc)
            : Boolean(settings.video[box.key]);
        const row = doc.createElement("label");
        row.setAttribute("id", instance.id(`video-${box.key}-row`));
        setStyle(row, "display", "flex");
        setStyle(row, "justifyContent", "space-between");
        setStyle(row, "alignItems", "center");
        setStyle(row, "padding", "12px 0");
        setStyle(row, "borderBottomColor", resolve("ui.rule"));
        setStyle(row, "borderBottomStyle", "solid");
        setStyle(row, "borderBottomWidth", "1px");
        setStyle(row, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(row, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(row, "color", resolve("design.sand"));
        const text = doc.createElement("span");
        text.setAttribute("id", instance.id(`video-${box.key}-label`));
        text.textContent = t(box.labelKey);
        row.appendChild(text);
        const input = doc.createElement("input");
        input.setAttribute("id", instance.id(`video-${box.key}`));
        setAttrs(input, {
          type: "checkbox",
          tabindex: "0",
          "data-setting": box.setting,
          "data-value": String(value),
          "aria-label": t(box.labelKey),
        });
        input.checked = value;
        if (value) input.setAttribute("checked", "");
        setStyle(input, "width", "22px");
        setStyle(input, "height", "22px");
        setStyle(input, "accentColor", resolve("design.sun"));
        input.addEventListener("click", (event) => {
          if (box.key === "fullscreen" && usesFullscreenApi) {
            if (event && typeof event.preventDefault === "function") event.preventDefault();
            const want = !isFullscreen(doc);
            let pending;
            try {
              pending =
                typeof options.onFullscreen === "function"
                  ? options.onFullscreen(want)
                  : setFullscreen(doc, want);
            } catch {
              pending = Promise.resolve(isFullscreen(doc));
            }
            Promise.resolve(pending)
              .then((result) => {
                const actual =
                  typeof result === "boolean" ? result : isFullscreen(doc);
                setFullscreenControl(doc, input, actual);
                api.setVideo("fullscreen", actual);
              })
              .catch(() => {
                setFullscreenControl(doc, input, isFullscreen(doc));
              });
            return;
          }
          const next = !store.getSettings().video[box.key];
          api.setVideo(box.key, next);
          input.checked = next;
          input.setAttribute("data-value", String(next));
        });
        row.appendChild(input);
        display.appendChild(row);
        if (box.key === "fullscreen" && usesFullscreenApi) {
          watchFullscreen(doc, input);
        }
      }

      // Legacy video.quality control kept for B40's settings contract; it
      // is not in the mockup, so it sits in a hidden compatibility row.
      const legacy = doc.createElement("div");
      legacy.setAttribute("id", instance.id("legacy-controls"));
      setStyle(legacy, "display", "none");
      const quality = makeButton(
        doc,
        instance,
        "video-quality",
        `${t("settings.quality")}: ${settings.video.quality}`,
        () => {
          const current = store.getSettings().video.quality;
          const index = QUALITY_LEVELS.indexOf(current);
          const next = QUALITY_LEVELS[(index + 1) % QUALITY_LEVELS.length];
          api.setVideo("quality", next);
        },
        { action: "video-quality", text: "design.sand", background: "design.night", border: "design.ember" },
      );
      setAttrs(quality, {
        "data-setting": "video.quality",
        "data-value": settings.video.quality,
      });
      legacy.appendChild(quality);
      display.appendChild(legacy);

      // Language switch (kept in the Display panel; B40's section list).
      const languageSection = doc.createElement("section");
      languageSection.setAttribute("id", instance.id("section-language"));
      languageSection.setAttribute("data-section", "language");
      languageSection.appendChild(subHeading(t("settings.language"), "language-title"));
      for (const entry of LANGUAGES) {
        const active = entry.code === language;
        const button = makeButton(
          doc,
          instance,
          `language-${entry.code}`,
          entry.label,
          () => api.setLanguage(entry.code),
          {
            action: `language-${entry.code}`,
            text: active ? "design.night" : "design.sand",
            background: active ? "design.sun" : "design.night",
            border: active ? "design.sun" : "design.ember",
          },
        );
        setAttrs(button, {
          "data-language": entry.code,
          "aria-pressed": String(active),
        });
        setStyle(button, "padding", "4px 10px");
        setStyle(button, "minHeight", "28px");
        setStyle(button, "marginRight", "6px");
        languageSection.appendChild(button);
      }
      display.appendChild(languageSection);
      root.appendChild(display);

      // -- Controls panel (856, 96) 400 × 510 --
      const controls = doc.createElement("section");
      controls.setAttribute("id", instance.id("section-controls"));
      controls.setAttribute("data-section", "controls");
      controls.setAttribute("data-panel", "controls");
      cutPaper(controls);
      place(controls, 856, 96, 400, 510);
      controls.appendChild(panelHeading(t("settings.controls"), "controls-title"));
      // B97: the Controls panel renders the ONE binding list — the same
      // CONTROL_DEFS / bindingList the Help screen lists and the keyboard
      // dispatcher reads — and each key is editable through the store, so a
      // rebind takes effect at once everywhere.
      for (const binding of bindingList(settings)) {
        const action = binding.action;
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`control-${action}`));
        setAttrs(row, {
          "data-control-action": action,
          "data-key": binding.key,
        });
        setStyle(row, "display", "flex");
        setStyle(row, "justifyContent", "space-between");
        setStyle(row, "alignItems", "center");
        setStyle(row, "gap", "12px");
        // B116: fourteen bindings now share this 400 × 510 panel; keep every
        // row inside it (no overflow) without changing the panel's design box.
        setStyle(row, "padding", "3px 0");
        setStyle(row, "borderBottomColor", resolve("ui.rule"));
        setStyle(row, "borderBottomStyle", "solid");
        setStyle(row, "borderBottomWidth", "1px");
        setStyle(row, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(row, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(row, "color", resolve("design.sand"));
        const label = doc.createElement("span");
        label.setAttribute("id", instance.id(`control-${action}-label`));
        label.textContent = t(binding.labelKey);
        row.appendChild(label);
        const input = doc.createElement("input");
        input.setAttribute("id", instance.id(`control-${action}-input`));
        setAttrs(input, {
          type: "text",
          value: binding.key,
          tabindex: "0",
          "data-setting": `controls.${action}`,
          "aria-label": t(binding.labelKey),
        });
        input.value = binding.key;
        setStyle(input, "width", "132px");
        setStyle(input, "height", "22px");
        setStyle(input, "padding", "2px 6px");
        setStyle(input, "boxSizing", "border-box");
        setStyle(input, "borderStyle", "solid");
        setStyle(input, "borderWidth", "1px");
        setStyle(input, "borderColor", resolve("ui.rule"));
        setStyle(input, "backgroundColor", resolve("design.night"));
        setStyle(input, "color", resolve("design.sun"));
        setStyle(input, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(input, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        const commit = () => {
          const next = String(input.value ?? "").trim();
          if (!next) return;
          api.setControl(action, next);
          row.setAttribute("data-key", next);
        };
        input.addEventListener("change", commit);
        input.addEventListener("keydown", (event) => {
          if (event && event.key === "Enter") {
            if (typeof event.preventDefault === "function") event.preventDefault();
            commit();
          }
        });
        row.appendChild(input);
        controls.appendChild(row);
      }
      root.appendChild(controls);

      // -- Back and Save changes --
      const back = makeButton(doc, instance, "back", t("settings.back"), options.onBack, {
        action: "back",
        text: "design.night",
        background: "design.sun",
        border: "design.sun",
      });
      place(back, 24, 630, 260, 60);
      root.appendChild(back);
      const save = makeButton(
        doc,
        instance,
        "save",
        t("settings.save"),
        () => {
          if (typeof options.onSave === "function") options.onSave(store.getSettings());
          notify();
        },
        {
          action: "save",
          text: "design.sand",
          background: "design.coral",
          border: "design.coral",
        },
      );
      save.setAttribute("data-variant", "commit");
      place(save, 856, 630, 400, 60);
      root.appendChild(save);

      finalizeScreenRoot(root, budget);
      return root;
    },
  });
}

export const createScreen = createSettingsScreen;
export default {
  SCREEN_ID,
  SCREEN_NAMESPACE,
  SETTINGS_SECTIONS,
  createSettingsScreen,
  createScreen,
};
