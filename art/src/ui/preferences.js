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

/**
 * The rebindable actions and their default key.
 *
 * B116: the in-battle defaults are the original's (period documentation —
 * reference/the-in-match-controls.md): Space charges and shoots, ↑/↓ move
 * the angle, ←/→ face and move the mobile, F1–F6 use the six item slots,
 * and Esc opens the option menu. Chat, help and pause stay ours. Every one
 * is still a rebindable setting from this ONE list.
 */
export const CONTROL_DEFS = Object.freeze([
  Object.freeze({ action: "fire", defaultKey: "Space" }),
  Object.freeze({ action: "angleUp", defaultKey: "ArrowUp" }),
  Object.freeze({ action: "angleDown", defaultKey: "ArrowDown" }),
  Object.freeze({ action: "moveLeft", defaultKey: "ArrowLeft" }),
  Object.freeze({ action: "moveRight", defaultKey: "ArrowRight" }),
  Object.freeze({ action: "item1", defaultKey: "F1" }),
  Object.freeze({ action: "item2", defaultKey: "F2" }),
  Object.freeze({ action: "item3", defaultKey: "F3" }),
  Object.freeze({ action: "item4", defaultKey: "F4" }),
  Object.freeze({ action: "item5", defaultKey: "F5" }),
  Object.freeze({ action: "item6", defaultKey: "F6" }),
  Object.freeze({ action: "chat", defaultKey: "T" }),
  Object.freeze({ action: "help", defaultKey: "H" }),
  Object.freeze({ action: "pause", defaultKey: "Escape" }),
]);

/** B116: the six item-slot actions (F1–F6 by default). */
export const ITEM_ACTIONS = Object.freeze([
  "item1",
  "item2",
  "item3",
  "item4",
  "item5",
  "item6",
]);

/**
 * B117: the original's shooting modes (period documentation —
 * reference/the-in-match-controls.md): Slice, Sniper and Dragshot. Slice
 * is the default. The mode is a persisted client setting, changed from the
 * battle's option menu; it never reaches the server.
 */
export const SHOOTING_MODES = Object.freeze(["slice", "sniper", "dragshot"]);
export const DEFAULT_SHOOTING_MODE = "slice";
export const SHOOTING_MODE_LABELS = Object.freeze({
  slice: "Slice",
  sniper: "Sniper",
  dragshot: "Dragshot",
});

/** B117: the mouse's aim speed (the original's MouseSpeed), 1..10; 10 is
 * the existing 1:1 pointer mapping, lower speeds follow the pointer slower. */
export const MOUSE_SPEED_RANGE = Object.freeze({ min: 1, max: 10 });
export const DEFAULT_MOUSE_SPEED = MOUSE_SPEED_RANGE.max;

export const QUALITY_LEVELS = Object.freeze(["low", "medium", "high"]);

export const DEFAULT_SETTINGS = deepFreeze({
  language: "en",
  shootingMode: DEFAULT_SHOOTING_MODE,
  mouseSpeed: DEFAULT_MOUSE_SPEED,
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
  const shootingMode = SHOOTING_MODES.includes(src.shootingMode)
    ? src.shootingMode
    : DEFAULT_SHOOTING_MODE;
  const rawSpeed = Number(src.mouseSpeed);
  const mouseSpeed = Number.isFinite(rawSpeed)
    ? Math.max(MOUSE_SPEED_RANGE.min, Math.min(MOUSE_SPEED_RANGE.max, Math.round(rawSpeed)))
    : DEFAULT_MOUSE_SPEED;
  return {
    language: normalizeLanguage(src.language),
    shootingMode,
    mouseSpeed,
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
    setShootingMode(mode) {
      current = saveSettings(target, {
        ...current,
        shootingMode: SHOOTING_MODES.includes(mode) ? mode : DEFAULT_SHOOTING_MODE,
      });
      return current;
    },
    setMouseSpeed(speed) {
      current = saveSettings(target, {
        ...current,
        mouseSpeed: Number.isFinite(Number(speed))
          ? Math.max(
              MOUSE_SPEED_RANGE.min,
              Math.min(MOUSE_SPEED_RANGE.max, Math.round(Number(speed))),
            )
          : DEFAULT_MOUSE_SPEED,
      });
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
  ITEM_ACTIONS,
  SHOOTING_MODES,
  DEFAULT_SHOOTING_MODE,
  SHOOTING_MODE_LABELS,
  MOUSE_SPEED_RANGE,
  DEFAULT_MOUSE_SPEED,
  loadSettings,
  saveSettings,
  normalizeSettings,
  createMemoryStorage,
  createSettingsStore,
  bindingList,
};
