// art/src/ui/screen.js — shared helpers for the B40 screens.
//
// A screen owns exactly one DOM id namespace, created once through the
// kit's createInstance(). Its root is laid out by applyScreenLayout(), its
// own accent choices are routed through a per-render accent budget, and
// every colour is set through setTokenStyle() — a palette token resolved
// from the frozen palette module, never a literal.

import { ACCENT_CAP, createAccentBudget } from "./accentBudget.js";
import { applyScreenLayout } from "./layout.js";
import {
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

/** Create a screen's accent budget, counting every request for the audit. */
export function createScreenBudget() {
  const budget = createAccentBudget();
  let requests = 0;
  let granted = 0;
  return {
    get cap() {
      return budget.cap;
    },
    get requests() {
      return requests;
    },
    get granted() {
      return granted;
    },
    get activeCount() {
      return budget.activeCount;
    },
    request(token, owner = null) {
      requests += 1;
      const result = budget.request(token, owner);
      if (result.granted) granted += 1;
      return result;
    },
    token(token) {
      return this.request(token).token;
    },
    release(handle) {
      return budget.release(handle);
    },
  };
}

/** Create a screen root carrying the layout, screen id and namespace. */
export function createScreenRoot(doc, instance, screenId, options = {}) {
  const target = requireDocument(doc);
  const root = makeElement(target, "main", instance.rootId);
  setAttrs(root, {
    "data-screen": screenId,
    "data-namespace": instance.namespace,
    "data-family": `screen-${screenId}`,
    role: "main",
  });
  applyScreenLayout(target, root, {
    namespace: instance.namespace,
    minWidth: options.minWidth,
    breakpoint: options.breakpoint,
  });
  return root;
}

/** Stamp the per-render accent audit onto the root before returning it. */
export function finalizeScreenRoot(root, budget) {
  setAttrs(root, {
    "data-accent-cap": String(ACCENT_CAP),
    "data-accent-requests": String(budget.requests),
    "data-accent-granted": String(budget.granted),
  });
  return root;
}

/** A keyboard-reachable button built from the kit helpers. */
export function makeButton(doc, instance, suffix, label, onActivate, options = {}) {
  const {
    action = suffix,
    text = "sky.sunCore",
    background = "fill.near",
    border = "fill.mid",
  } = options;
  const el = makeElement(doc, "button", instance.id(suffix), String(label));
  setAttrs(el, {
    type: "button",
    tabindex: "0",
    "data-action": action,
  });
  setTokenStyle(el, "backgroundColor", background);
  setTokenStyle(el, "borderColor", border);
  setTokenStyle(el, "color", text);
  setStyle(el, "borderStyle", "solid");
  setStyle(el, "borderWidth", "1px");
  setStyle(el, "backgroundImage", "none");
  setStyle(el, "boxShadow", "none");
  if (typeof onActivate === "function") {
    el.addEventListener("click", (event) => onActivate(event));
    el.addEventListener("keydown", (event) => {
      if (event && (event.key === "Enter" || event.key === " ")) {
        if (typeof event.preventDefault === "function") event.preventDefault();
        onActivate(event);
      }
    });
  }
  return el;
}

/** A heading element in the screen's namespace. */
export function makeHeading(doc, instance, suffix, text, tag = "h1") {
  const el = makeElement(doc, tag, instance.id(suffix), String(text));
  setTokenStyle(el, "color", "sky.sunCore");
  return el;
}

/** A plain section container in the screen's namespace. */
export function makeSection(doc, instance, suffix, attrs = {}) {
  const el = makeElement(doc, "section", instance.id(suffix));
  setAttrs(el, attrs);
  setTokenStyle(el, "backgroundColor", "fill.near");
  setTokenStyle(el, "borderColor", "fill.mid");
  setTokenStyle(el, "color", "sky.sunCore");
  setStyle(el, "borderStyle", "solid");
  setStyle(el, "borderWidth", "1px");
  return el;
}

export { ACCENT_CAP, deepFreeze, makeElement, requireDocument, setAttrs, setStyle, setTokenStyle };
