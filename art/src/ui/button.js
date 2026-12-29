// art/src/ui/button.js — button family: the three button kinds.
//
// Design §5.2: primary (sun on night), commit (coral on sand) and secondary
// (night panel fill on sand). Buttons are cut-paper shapes too — the same
// torn language, shorter — and lift on hover (0.2 s, from styles.css).

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";
import {
  BUTTON_KINDS,
  BUTTON_POLYGON,
  FONT_FAMILIES,
  FONT_WEIGHTS,
  TYPE_SCALE_VARS,
} from "./design.js";

export const BUTTON_VARIANTS = Object.freeze(Object.keys(BUTTON_KINDS));

export function createButton(options = {}) {
  const {
    label = "Button",
    onActivate = null,
    disabled = false,
    variant = "secondary",
  } = options;
  const kind = variant === "neutral" ? "secondary" : variant;
  const spec = BUTTON_KINDS[kind];
  if (!spec) {
    throw new Error(
      `unknown button kind "${variant}"; expected one of: ${BUTTON_VARIANTS.join(", ")}`,
    );
  }
  const instance = createInstance("button");
  const tokens = deepFreeze({
    background: spec.background,
    ink: spec.ink,
  });

  return deepFreeze({
    family: "button",
    namespace: instance.namespace,
    rootId: instance.rootId,
    variant: kind,
    tokens,
    polygon: BUTTON_POLYGON,
    render(doc) {
      const target = requireDocument(doc);
      const el = makeElement(target, "button", instance.rootId, String(label));
      setAttrs(el, {
        type: "button",
        "data-family": "button",
        "data-variant": kind,
        "data-button-shape": "cut-paper",
      });
      // Fill and ink resolve from the palette — the one home for colour.
      setTokenStyle(el, "backgroundColor", tokens.background);
      setTokenStyle(el, "color", tokens.ink);
      setStyle(el, "borderStyle", "solid");
      setStyle(el, "borderWidth", "0px");
      setTokenStyle(el, "borderColor", tokens.background);
      setStyle(el, "backgroundImage", "none");
      setStyle(el, "boxShadow", "none");
      setStyle(el, "clipPath", BUTTON_POLYGON);
      setStyle(el, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(el, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(el, "fontSize", `var(${TYPE_SCALE_VARS.button})`);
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

export default createButton;
