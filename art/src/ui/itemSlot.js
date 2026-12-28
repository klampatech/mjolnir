// art/src/ui/itemSlot.js — item slot family.
//
// Renders an item icon element plus OUR name and, when present, the delay
// cost from the item record. It never touches item.originalName: the slot's
// text is built from our names only (legal-stance §4.2/§6.3).

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

export function createItemSlot(options = {}) {
  const provided = options.item;
  const item =
    provided === undefined
      ? { ourName: "Item", delay: null, iconId: null }
      : provided;
  const displayName =
    typeof item.ourName === "string" && item.ourName.length > 0
      ? item.ourName
      : typeof item.name === "string" && item.name.length > 0
        ? item.name
        : null;
  if (!displayName) {
    throw new Error("item slot needs a name from item.ourName (never originalName)");
  }
  const delay = item.delay ?? item.delayCost;
  const hasDelay = delay !== undefined && delay !== null;
  const iconId = item.iconId ?? item.recordIndex ?? item.id ?? "";
  const instance = createInstance("itemSlot");
  const tokens = deepFreeze({
    background: "fill.near",
    border: "fill.mid",
    icon: "accent.neutral",
    name: "accent.neutral",
    delay: "accent.danger",
  });

  return deepFreeze({
    family: "itemSlot",
    namespace: instance.namespace,
    rootId: instance.rootId,
    tokens,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, {
        "data-family": "itemSlot",
        "data-item-id": String(item.recordIndex ?? item.id ?? ""),
        role: "listitem",
      });
      setTokenStyle(root, "backgroundColor", tokens.background);
      setTokenStyle(root, "borderColor", tokens.border);
      setStyle(root, "borderStyle", "solid");
      setStyle(root, "borderWidth", "1px");

      const icon = makeElement(target, "span", instance.id("icon"));
      setAttrs(icon, {
        "data-role": "item-icon",
        "data-icon-id": String(iconId),
        "aria-hidden": "true",
      });
      setTokenStyle(icon, "backgroundColor", tokens.icon);
      setStyle(icon, "backgroundImage", "none");

      const name = makeElement(
        target,
        "span",
        instance.id("name"),
        displayName,
      );
      setTokenStyle(name, "color", tokens.name);

      root.appendChild(icon);
      root.appendChild(name);

      if (hasDelay) {
        const delayEl = makeElement(
          target,
          "span",
          instance.id("delay"),
          `Delay: ${delay}`,
        );
        setAttrs(delayEl, {
          "data-role": "item-delay",
          "data-delay": String(delay),
        });
        setTokenStyle(delayEl, "color", tokens.delay);
        root.appendChild(delayEl);
      }
      return root;
    },
  });
}
