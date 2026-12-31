// client/ui/keyboard.js — the global keyboard dispatcher (B97).
//
// The game advertises eight bindings — aim left, aim right, power up, power
// down, fire, chat, help and pause — and they live in the one source of
// truth: art/src/ui/preferences.js's CONTROL_DEFS / bindingList, the same
// list the Help screen renders and the Settings store writes. This module
// reads the player's own settings on every keydown (so a rebind takes effect
// at once) and routes the eight actions from anywhere in the window, without
// the player having to click a widget first.
//
// B115: the fire action is a HOLD — keydown charges, keyup releases. The
// dispatcher routes the keyup of a bound action to the action's
// `<action>Release` handler when one is registered (fireRelease), so the
// shot fires at the power the bar showed at the release.
//
// Rules that keep typing and browser shortcuts safe:
//   - a key aimed at a text entry (input / textarea / select / contenteditable
//     / textbox role) is a letter, never a command;
//   - Ctrl / ⌘ / Alt combinations are left alone for the browser;
//   - an event another handler already claimed (event.defaultPrevented — the
//     aim widget's own focused arrow keys, a button's Enter/Space, an
//     overlay's Escape) is not dispatched a second time;
//   - the dispatcher does no DOM work of its own beyond the listener, so it
//     is importable and testable without a browser.

import {
  CONTROL_DEFS,
  bindingList,
  loadSettings,
} from "../../art/src/ui/preferences.js";

const MODIFIER_ALIASES = Object.freeze({
  ctrl: "ctrl",
  control: "ctrl",
  meta: "meta",
  cmd: "meta",
  command: "meta",
  alt: "alt",
  option: "alt",
  shift: "shift",
});

const KEY_ALIASES = Object.freeze({
  esc: "Escape",
  escape: "Escape",
  space: " ",
  spacebar: " ",
  enter: "Enter",
  return: "Enter",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
});

/** Parse a binding string ("T", "ArrowLeft", "Space", "Ctrl+K") into parts. */
export function parseBinding(spec) {
  const raw = String(spec ?? "").trim();
  if (!raw) return null;
  const parts = raw.split("+").map((p) => p.trim()).filter(Boolean);
  // A literal "+" key (unlikely) would leave no parts; treat it as itself.
  if (parts.length === 0) return { key: "+", ctrl: false, meta: false, alt: false, shift: false };
  const mods = { ctrl: false, meta: false, alt: false, shift: false };
  let key = parts[parts.length - 1];
  for (const part of parts.slice(0, -1)) {
    const mod = MODIFIER_ALIASES[part.toLowerCase()];
    if (mod) mods[mod] = true;
  }
  const lower = key.toLowerCase();
  if (KEY_ALIASES[lower]) key = KEY_ALIASES[lower];
  else if ([...key].length === 1) key = key.toLowerCase();
  else if (lower.startsWith("arrow")) key = KEY_ALIASES[lower] ?? key;
  return { key, ...mods };
}

function normalizeEventKey(key) {
  if (typeof key !== "string") return "";
  if (key === " " || key === "Spacebar") return " ";
  const lower = key.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
  if ([...key].length === 1) return key.toLowerCase();
  return key;
}

/** Does this keydown event match a binding spec? Modifiers must match. */
export function matchBinding(event, spec) {
  const parsed = parseBinding(spec);
  if (!parsed || !event) return false;
  return (
    normalizeEventKey(event.key) === normalizeEventKey(parsed.key) &&
    Boolean(event.ctrlKey) === parsed.ctrl &&
    Boolean(event.metaKey) === parsed.meta &&
    Boolean(event.altKey) === parsed.alt
  );
}

/** True for an event that would type into a text field. */
export function isTypingTarget(target) {
  if (!target) return false;
  if (target.isContentEditable === true) return true;
  const tag = String(target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "OPTION") {
    return true;
  }
  if (typeof target.getAttribute === "function") {
    const editable = target.getAttribute("contenteditable");
    if (editable !== null && editable !== "false") return true;
    const role = String(target.getAttribute("role") ?? "").toLowerCase();
    if (role === "textbox" || role === "searchbox" || role === "combobox") return true;
  }
  return false;
}

/** Ctrl / ⌘ / Alt combinations are never game commands. */
export function isModifiedEvent(event) {
  if (!event) return false;
  return Boolean(event.ctrlKey || event.metaKey || event.altKey);
}

/**
 * Create the dispatcher. `options.handlers` maps each control action to a
 * callback; a callback returning `false` declines the key (so the event's
 * default is not prevented and no other action runs). The settings are read
 * fresh for every keydown unless a `settings`/`getSettings`/`store` is
 * injected, so a write through the settings store takes effect immediately.
 */
export function createKeyDispatcher(options = {}) {
  const {
    window: win = typeof window !== "undefined" ? window : null,
    storage,
    settings = null,
    getSettings = null,
    store = null,
    handlers = {},
  } = options;

  function currentSettings() {
    if (typeof getSettings === "function") return getSettings();
    if (store && typeof store.getSettings === "function") {
      if (typeof store.reload === "function") {
        try {
          store.reload();
        } catch {
          /* a store without persistence keeps its current value */
        }
      }
      return store.getSettings();
    }
    if (settings) return settings;
    const targetStorage =
      storage ?? (typeof globalThis !== "undefined" ? globalThis.localStorage ?? null : null);
    return loadSettings(targetStorage);
  }

  function getBindings() {
    return bindingList(currentSettings());
  }

  function handleKeyDown(event) {
    if (!event) return null;
    if (event.defaultPrevented) return null;
    if (isModifiedEvent(event)) return null;
    if (isTypingTarget(event.target)) return null;
    const controls = currentSettings().controls ?? {};
    for (const def of CONTROL_DEFS) {
      const spec = controls[def.action];
      if (!spec || !matchBinding(event, spec)) continue;
      const handler = handlers[def.action];
      if (typeof handler !== "function") continue;
      const outcome = handler(event);
      if (outcome === false) return null;
      if (typeof event.preventDefault === "function") event.preventDefault();
      return def.action;
    }
    return null;
  }

  // B115: the release half of a hold — the keyup of a bound action runs
  // the action's `<action>Release` handler when one is registered. Only
  // fire has one today; every other action's keyup is a no-op.
  function handleKeyUp(event) {
    if (!event) return null;
    if (event.defaultPrevented) return null;
    if (isModifiedEvent(event)) return null;
    if (isTypingTarget(event.target)) return null;
    const controls = currentSettings().controls ?? {};
    for (const def of CONTROL_DEFS) {
      const spec = controls[def.action];
      if (!spec || !matchBinding(event, spec)) continue;
      const release = handlers[`${def.action}Release`];
      if (typeof release !== "function") continue;
      // B116: a release handler that declines (returns false — e.g. the fire
      // key's keyup outside battle, where Space still activates a focused
      // button) leaves the event unclaimed and the browser default intact.
      const outcome = release(event);
      if (outcome === false) return null;
      if (typeof event.preventDefault === "function") event.preventDefault();
      return def.action;
    }
    return null;
  }

  let attached = false;
  function attach() {
    if (attached || !win || typeof win.addEventListener !== "function") return false;
    win.addEventListener("keydown", handleKeyDown);
    win.addEventListener("keyup", handleKeyUp);
    attached = true;
    return true;
  }
  function detach() {
    if (!attached || !win || typeof win.removeEventListener !== "function") return false;
    win.removeEventListener("keydown", handleKeyDown);
    win.removeEventListener("keyup", handleKeyUp);
    attached = false;
    return true;
  }

  return {
    handleKeyDown,
    handleKeyUp,
    attach,
    detach,
    getBindings,
    isAttached: () => attached,
  };
}

export default {
  parseBinding,
  matchBinding,
  isTypingTarget,
  isModifiedEvent,
  createKeyDispatcher,
};
