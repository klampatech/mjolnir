// art/src/ui/tooltip.js — tooltip family.
//
// Keyboard- (focus + Escape) and hover-reachable, and never the sole
// carrier of its value: the target itself exposes the value as text, so the
// information survives when the tooltip cannot be shown.

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

export function createTooltip(options = {}) {
  const { label = "Info", value = "" } = options;
  const instance = createInstance("tooltip");
  const tokens = deepFreeze({
    background: "fill.near",
    border: "fill.mid",
    text: "accent.neutral",
  });
  const text = `${label}: ${value}`;

  return deepFreeze({
    family: "tooltip",
    namespace: instance.namespace,
    rootId: instance.rootId,
    tokens,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, { "data-family": "tooltip" });

      const trigger = makeElement(
        target,
        "button",
        instance.id("target"),
        text,
      );
      setAttrs(trigger, {
        type: "button",
        tabindex: "0",
        "data-role": "tooltip-target",
        "aria-describedby": instance.id("body"),
      });
      setTokenStyle(trigger, "backgroundColor", tokens.background);
      setTokenStyle(trigger, "borderColor", tokens.border);
      setTokenStyle(trigger, "color", tokens.text);
      setStyle(trigger, "borderStyle", "solid");
      setStyle(trigger, "borderWidth", "1px");

      const body = makeElement(target, "span", instance.id("body"), text);
      setAttrs(body, {
        role: "tooltip",
        "data-role": "tooltip-body",
        "aria-hidden": "true",
      });
      body.hidden = true;
      setTokenStyle(body, "backgroundColor", tokens.background);
      setTokenStyle(body, "borderColor", tokens.border);
      setTokenStyle(body, "color", tokens.text);

      const show = () => {
        body.hidden = false;
        body.setAttribute("aria-hidden", "false");
      };
      const hide = () => {
        body.hidden = true;
        body.setAttribute("aria-hidden", "true");
      };

      trigger.addEventListener("mouseenter", show);
      trigger.addEventListener("mouseleave", hide);
      trigger.addEventListener("focus", show);
      trigger.addEventListener("blur", hide);
      trigger.addEventListener("keydown", (event) => {
        if (event && event.key === "Escape") hide();
        if (event && (event.key === "Enter" || event.key === " ")) show();
      });

      root.appendChild(trigger);
      root.appendChild(body);
      return root;
    },
  });
}
