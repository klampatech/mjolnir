// art/src/ui/base.js — shared helpers for the UI kit.
//
// No framework, no hex literals: every colour is a palette token resolved
// through art/src/palette.js. Components create plain DOM with unique,
// family-namespaced ids.

import { resolve } from "../palette.js";

let instanceCounter = 0;

export function createInstance(family) {
  instanceCounter += 1;
  const namespace = `ui-${family}-${instanceCounter}`;
  return {
    family,
    namespace,
    rootId: namespace,
    id(suffix) {
      return `${namespace}-${suffix}`;
    },
  };
}

export function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

export function makeElement(doc, tag, id = null, text = null) {
  const el = doc.createElement(tag);
  if (id !== null) {
    el.id = id;
    if (typeof el.setAttribute === "function") el.setAttribute("id", id);
  }
  if (text !== null) el.textContent = String(text);
  return el;
}

export function setAttrs(el, attrs) {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (typeof el.setAttribute === "function") el.setAttribute(name, String(value));
  }
  return el;
}

function ensureStyle(el) {
  if (!el.style) el.style = {};
  return el.style;
}

/** Set a CSS property to a palette token's resolved hex. */
export function setTokenStyle(el, property, token) {
  const style = ensureStyle(el);
  style[property] = resolve(token);
  return style[property];
}

/** Set a non-colour style property (length, "none", etc.). */
export function setStyle(el, property, value) {
  ensureStyle(el)[property] = String(value);
  return value;
}

export function requireDocument(doc) {
  const target = doc || (typeof document !== "undefined" ? document : null);
  if (!target || typeof target.createElement !== "function") {
    throw new Error("a document is required to render this UI component");
  }
  return target;
}
