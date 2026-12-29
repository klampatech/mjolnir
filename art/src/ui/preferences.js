// art/src/ui/preferences.js — the persisted player settings.
//
// B40: settings cover sound, video, controls and language, the language
// switch actually swaps the strings (art/src/ui/i18n.js), and the whole
// record persists across a reload. Persistence is a plain key/value store
// (localStorage in the browser, a Map-like fake in tests) injected through
// the factory — no clock, no random source, no network.

import { deepFreeze } from "./base.js";
import { LANGUAGES, LANGUAGE_CODES, normalizeLanguage } from "./i18n.js";

export const SETTINGS_STORAGE_KEY = "mjolnir.settings.v1";

/** The rebindable actions and their default key. */
export const CONTROL_DEFS = Object.freeze([
  Object.freeze({ action: "aimLeft", defaultKey: "ArrowLeft" }),
  Object.freeze({ action: "aimRight", defaultKey: "ArrowRight" }),
  Object.freeze({ action: "powerUp", defaultKey: "ArrowUp" }),
  Object.freeze({ action: "powerDown", defaultKey: "ArrowDown" }),
  Object.freeze({ action: "fire", defaultKey: "Enter" }),
  Object.freeze({ action: "chat", defaultKey: "T" }),
  Object.freeze({ action: "help", defaultKey: "H" }),
  Object.freeze({ action: "pause", defaultKey: "Escape" }),
]);

export const QUALITY_LEVELS = Object.freeze(["low", "medium", "high"]);

export const DEFAULT_SETTINGS = deepFreeze({
  language: "en",
  sound: Object.freeze({
    muted: false,
    masterVolume: 80,
    music: true,
    effects: true,
    effectsVolume: 80,
    ambienceVolume: 70,
  }),
  video: Object.freeze({
    parallax: true,
    particles: true,
    fullscreen: true,
    reduceMotion: false,
    largeText: false,
    quality: "high",
  }),
  controls: Object.freeze(
    Object.fromEntries(CONTROL_DEFS.map((d) => [d.action, d.defaultKey])),
  ),
});

function booleanOr(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function volumeOr(value, fallback) {
  return Number.isInteger(value) && value >= 0 && value <= 100 ? value : fallback;
}

function keyOr(value, fallback) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : fallback;
}

/** Merge arbitrary loaded JSON with the defaults, field by field. */
export function normalizeSettings(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const sound = src.sound && typeof src.sound === "object" ? src.sound : {};
  const video = src.video && typeof src.video === "object" ? src.video : {};
  const controls = src.controls && typeof src.controls === "object" ? src.controls : {};
  const outControls = {};
  for (const def of CONTROL_DEFS) {
    outControls[def.action] = keyOr(controls[def.action], DEFAULT_SETTINGS.controls[def.action]);
  }
  return {
    language: normalizeLanguage(src.language),
    sound: {
      muted: booleanOr(sound.muted, DEFAULT_SETTINGS.sound.muted),
      masterVolume: volumeOr(sound.masterVolume, DEFAULT_SETTINGS.sound.masterVolume),
      music: booleanOr(sound.music, DEFAULT_SETTINGS.sound.music),
      effects: booleanOr(sound.effects, DEFAULT_SETTINGS.sound.effects),
      effectsVolume: volumeOr(sound.effectsVolume, DEFAULT_SETTINGS.sound.effectsVolume),
      ambienceVolume: volumeOr(sound.ambienceVolume, DEFAULT_SETTINGS.sound.ambienceVolume),
    },
    video: {
      parallax: booleanOr(video.parallax, DEFAULT_SETTINGS.video.parallax),
      particles: booleanOr(video.particles, DEFAULT_SETTINGS.video.particles),
      fullscreen: booleanOr(video.fullscreen, DEFAULT_SETTINGS.video.fullscreen),
      reduceMotion: booleanOr(video.reduceMotion, DEFAULT_SETTINGS.video.reduceMotion),
      largeText: booleanOr(video.largeText, DEFAULT_SETTINGS.video.largeText),
      quality: QUALITY_LEVELS.includes(video.quality)
        ? video.quality
        : DEFAULT_SETTINGS.video.quality,
    },
    controls: outControls,
  };
}

function defaultStorage() {
  try {
    return typeof globalThis !== "undefined" ? globalThis.localStorage ?? null : null;
  } catch {
    return null;
  }
}

/** Read the persisted settings from a storage object (or no storage). */
export function loadSettings(storage) {
  const store = storage ?? defaultStorage();
  if (!store || typeof store.getItem !== "function") {
    return normalizeSettings(DEFAULT_SETTINGS);
  }
  try {
    const text = store.getItem(SETTINGS_STORAGE_KEY);
    if (typeof text !== "string" || text.length === 0) {
      return normalizeSettings(DEFAULT_SETTINGS);
    }
    return normalizeSettings(JSON.parse(text));
  } catch {
    return normalizeSettings(DEFAULT_SETTINGS);
  }
}

/** Persist one settings record. Returns the normalized record written. */
export function saveSettings(storage, settings) {
  const normalized = normalizeSettings(settings);
  const store = storage ?? defaultStorage();
  if (store && typeof store.setItem === "function") {
    try {
      store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // A storage that refuses writes still returns the normalized value;
      // the next load falls back to the defaults rather than throwing.
    }
  }
  return normalized;
}

/** A tiny in-memory storage with the getItem/setItem/removeItem surface. */
export function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

/**
 * The settings store. Every write is normalized and saved immediately, so a
 * new store over the same storage ("a reload") reads the same record back.
 */
export function createSettingsStore(storage) {
  const target = storage ?? defaultStorage();
  let current = loadSettings(target);
  return {
    getStorage() {
      return target;
    },
    getSettings() {
      return current;
    },
    setLanguage(code) {
      current = saveSettings(target, { ...current, language: normalizeLanguage(code) });
      return current;
    },
    setSound(key, value) {
      current = saveSettings(target, { ...current, sound: { ...current.sound, [key]: value } });
      return current;
    },
    setVideo(key, value) {
      current = saveSettings(target, { ...current, video: { ...current.video, [key]: value } });
      return current;
    },
    setControl(action, key) {
      current = saveSettings(target, {
        ...current,
        controls: { ...current.controls, [action]: key },
      });
      return current;
    },
    reload() {
      current = loadSettings(target);
      return current;
    },
  };
}

/** The key bindings in display order, with the current persisted keys. */
export function bindingList(settings = DEFAULT_SETTINGS) {
  const normalized = normalizeSettings(settings);
  return CONTROL_DEFS.map((def) => ({
    action: def.action,
    key: normalized.controls[def.action],
    labelKey: `controls.${def.action}`,
  }));
}

export { LANGUAGES, LANGUAGE_CODES };

export default {
  SETTINGS_STORAGE_KEY,
  DEFAULT_SETTINGS,
  CONTROL_DEFS,
  loadSettings,
  saveSettings,
  normalizeSettings,
  createMemoryStorage,
  createSettingsStore,
  bindingList,
};
