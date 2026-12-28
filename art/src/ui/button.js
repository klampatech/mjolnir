// art/src/ui/button.js — button family.

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

export function createButton(options = {}) {
  const {
    label = "Button",
    onActivate = null,
    disabled = false,
    variant = "neutral",
  } = options;
  const instance = createInstance("button");
  const tokens = deepFreeze({
    background: "fill.near",
    border: "fill.mid",
    text: "accent.neutral",
  });

  return deepFreeze({
    family: "button",
    namespace: instance.namespace,
    rootId: instance.rootId,
    tokens,
    render(doc) {
      const target = requireDocument(doc);
      const el = makeElement(target, "button", instance.rootId, String(label));
      setAttrs(el, {
        type: "button",
        "data-family": "button",
        "data-variant": variant,
      });
      setTokenStyle(el, "backgroundColor", tokens.background);
      setTokenStyle(el, "borderColor", tokens.border);
      setTokenStyle(el, "color", tokens.text);
      setStyle(el, "borderStyle", "solid");
      setStyle(el, "borderWidth", "1px");
      setStyle(el, "backgroundImage", "none");
      setStyle(el, "boxShadow", "none");
      if (disabled) {
        el.setAttribute("disabled", "");
        setAttrs(el, { "aria-disabled": "true" });
      }
      if (typeof onActivate === "function") {
        el.addEventListener("click", onActivate);
      }
      return el;
    },
  });
}
