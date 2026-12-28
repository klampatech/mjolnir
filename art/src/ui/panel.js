// art/src/ui/panel.js — panel family.

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

export function createPanel(options = {}) {
  const { title = "Panel", body = "" } = options;
  const instance = createInstance("panel");
  const tokens = deepFreeze({
    background: "fill.near",
    border: "fill.mid",
    text: "accent.neutral",
  });

  return deepFreeze({
    family: "panel",
    namespace: instance.namespace,
    rootId: instance.rootId,
    tokens,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "section", instance.rootId);
      setAttrs(root, { "data-family": "panel" });
      setTokenStyle(root, "backgroundColor", tokens.background);
      setTokenStyle(root, "borderColor", tokens.border);
      setTokenStyle(root, "color", tokens.text);
      setStyle(root, "borderStyle", "solid");
      setStyle(root, "borderWidth", "1px");
      setStyle(root, "backgroundImage", "none");
      setStyle(root, "boxShadow", "none");

      const header = makeElement(target, "header", instance.id("header"));
      const heading = makeElement(
        target,
        "h2",
        instance.id("title"),
        String(title),
      );
      header.appendChild(heading);
      const content = makeElement(
        target,
        "p",
        instance.id("body"),
        String(body),
      );
      root.appendChild(header);
      root.appendChild(content);
      return root;
    },
  });
}
