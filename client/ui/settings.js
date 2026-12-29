// client/ui/settings.js — the settings screen (B40).
//
// Covers sound, video, controls and language. Every control writes through
// the persisted settings store (art/src/ui/preferences.js), and the
// language switch re-renders the screen through art/src/ui/i18n.js so the
// strings actually swap. Reloading the page (a new store over the same
// storage) reads the same record back.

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
import { LANGUAGES, normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import {
  CONTROL_DEFS,
  QUALITY_LEVELS,
  createSettingsStore,
} from "../../art/src/ui/preferences.js";

export const SCREEN_ID = "settings";
const instance = createInstance("screen-settings");
export const SCREEN_NAMESPACE = instance.namespace;

export const SETTINGS_SECTIONS = Object.freeze(["sound", "video", "controls", "language"]);

export function createSettingsScreen(options = {}) {
  const store = options.store ?? createSettingsStore(options.storage);
  const notify = () => {
    if (typeof options.onChange === "function") options.onChange(store.getSettings());
  };

  const api = {
    family: "screen-settings",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    store,
    sections: SETTINGS_SECTIONS,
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
      return next;
    },
    setControl(action, key) {
      const next = store.setControl(action, key);
      notify();
      return next;
    },
  };

  function toggleButton(doc, instanceLocal, suffix, label, onClick, dataAttrs) {
    const button = makeButton(doc, instanceLocal, suffix, label, onClick, { action: suffix });
    setAttrs(button, dataAttrs);
    return button;
  }

  return Object.assign(api, {
    render(doc) {
      const settings = store.getSettings();
      const language = normalizeLanguage(settings.language);
      const t = (key, vars) => translate(language, key, vars);
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-language": language,
        "data-settings-sections": SETTINGS_SECTIONS.join(","),
      });
      root.appendChild(makeHeading(doc, instance, "heading", t("settings.title")));

      // -- sound --
      const sound = makeSection(doc, instance, "section-sound", {
        "data-section": "sound",
      });
      const soundHeading = doc.createElement("h2");
      soundHeading.setAttribute("id", instance.id("sound-title"));
      soundHeading.textContent = t("settings.sound");
      setTokenStyle(soundHeading, "color", "sky.sunCore");
      sound.appendChild(soundHeading);

      sound.appendChild(
        toggleButton(
          doc,
          instance,
          "sound-mute",
          settings.sound.muted ? t("settings.unmute") : t("settings.mute"),
          () => api.setSound("muted", !store.getSettings().sound.muted),
          {
            "data-setting": "sound.muted",
            "data-value": String(settings.sound.muted),
            "aria-pressed": String(settings.sound.muted),
          },
        ),
      );
      const volumeLabel = doc.createElement("label");
      volumeLabel.setAttribute("id", instance.id("master-volume-label"));
      volumeLabel.setAttribute("for", instance.id("master-volume"));
      volumeLabel.textContent = t("settings.masterVolume");
      setTokenStyle(volumeLabel, "color", "sky.sunCore");
      sound.appendChild(volumeLabel);
      const volume = doc.createElement("input");
      volume.setAttribute("id", instance.id("master-volume"));
      setAttrs(volume, {
        type: "range",
        min: "0",
        max: "100",
        value: String(settings.sound.masterVolume),
        tabindex: "0",
        "data-setting": "sound.masterVolume",
        "aria-label": t("settings.masterVolume"),
      });
      setStyle(volume, "width", "100%");
      volume.value = String(settings.sound.masterVolume);
      volume.addEventListener("change", (event) => {
        const next = Number(event?.target?.value ?? volume.value);
        if (Number.isFinite(next)) api.setSound("masterVolume", Math.round(next));
      });
      sound.appendChild(volume);
      sound.appendChild(
        toggleButton(
          doc,
          instance,
          "sound-music",
          `${t("settings.music")}: ${settings.sound.music ? t("settings.on") : t("settings.off")}`,
          () => api.setSound("music", !store.getSettings().sound.music),
          {
            "data-setting": "sound.music",
            "data-value": String(settings.sound.music),
            "aria-pressed": String(settings.sound.music),
          },
        ),
      );
      sound.appendChild(
        toggleButton(
          doc,
          instance,
          "sound-effects",
          `${t("settings.effects")}: ${settings.sound.effects ? t("settings.on") : t("settings.off")}`,
          () => api.setSound("effects", !store.getSettings().sound.effects),
          {
            "data-setting": "sound.effects",
            "data-value": String(settings.sound.effects),
            "aria-pressed": String(settings.sound.effects),
          },
        ),
      );
      root.appendChild(sound);

      // -- video --
      const video = makeSection(doc, instance, "section-video", {
        "data-section": "video",
      });
      const videoHeading = doc.createElement("h2");
      videoHeading.setAttribute("id", instance.id("video-title"));
      videoHeading.textContent = t("settings.video");
      setTokenStyle(videoHeading, "color", "sky.sunCore");
      video.appendChild(videoHeading);
      for (const key of ["parallax", "particles"]) {
        const value = settings.video[key];
        video.appendChild(
          toggleButton(
            doc,
            instance,
            `video-${key}`,
            `${t(`settings.${key}`)}: ${value ? t("settings.on") : t("settings.off")}`,
            () => api.setVideo(key, !store.getSettings().video[key]),
            {
              "data-setting": `video.${key}`,
              "data-value": String(value),
              "aria-pressed": String(value),
            },
          ),
        );
      }
      const qualityLabel = t(`settings.quality${settings.video.quality[0].toUpperCase()}${settings.video.quality.slice(1)}`);
      video.appendChild(
        toggleButton(
          doc,
          instance,
          "video-quality",
          `${t("settings.quality")}: ${qualityLabel}`,
          () => {
            const current = store.getSettings().video.quality;
            const index = QUALITY_LEVELS.indexOf(current);
            const next = QUALITY_LEVELS[(index + 1) % QUALITY_LEVELS.length];
            api.setVideo("quality", next);
          },
          {
            "data-setting": "video.quality",
            "data-value": settings.video.quality,
          },
        ),
      );
      root.appendChild(video);

      // -- controls --
      const controls = makeSection(doc, instance, "section-controls", {
        "data-section": "controls",
      });
      const controlsHeading = doc.createElement("h2");
      controlsHeading.setAttribute("id", instance.id("controls-title"));
      controlsHeading.textContent = t("settings.controls");
      setTokenStyle(controlsHeading, "color", "sky.sunCore");
      controls.appendChild(controlsHeading);
      for (const def of CONTROL_DEFS) {
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`control-${def.action}`));
        setAttrs(row, {
          "data-control-action": def.action,
          "data-key": settings.controls[def.action],
        });
        const label = doc.createElement("label");
        label.setAttribute("id", instance.id(`control-${def.action}-label`));
        label.setAttribute("for", instance.id(`control-${def.action}-input`));
        label.textContent = t(`controls.${def.action}`);
        setTokenStyle(label, "color", "sky.sunCore");
        row.appendChild(label);
        const input = doc.createElement("input");
        input.setAttribute("id", instance.id(`control-${def.action}-input`));
        setAttrs(input, {
          type: "text",
          value: settings.controls[def.action],
          tabindex: "0",
          "data-setting": `controls.${def.action}`,
          "aria-label": t(`controls.${def.action}`),
        });
        input.value = settings.controls[def.action];
        input.addEventListener("change", () => {
          api.setControl(def.action, input.value);
        });
        input.addEventListener("keydown", (event) => {
          if (event && event.key === "Enter") {
            if (typeof event.preventDefault === "function") event.preventDefault();
            api.setControl(def.action, input.value);
          }
        });
        row.appendChild(input);
        controls.appendChild(row);
      }
      root.appendChild(controls);

      // -- language --
      const languageSection = makeSection(doc, instance, "section-language", {
        "data-section": "language",
      });
      const languageHeading = doc.createElement("h2");
      languageHeading.setAttribute("id", instance.id("language-title"));
      languageHeading.textContent = t("settings.language");
      setTokenStyle(languageHeading, "color", "sky.sunCore");
      languageSection.appendChild(languageHeading);
      const accentToken = budget.token("accent.neutral");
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
            text: active ? accentToken : "sky.sunCore",
            border: active ? accentToken : "fill.mid",
          },
        );
        setAttrs(button, {
          "data-language": entry.code,
          "aria-pressed": String(active),
        });
        languageSection.appendChild(button);
      }
      root.appendChild(languageSection);

      root.appendChild(
        makeButton(doc, instance, "back", t("settings.back"), options.onBack, {
          action: "back",
        }),
      );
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
