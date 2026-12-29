// client/ui/store.js — the store screen (B40).
//
// Shows the cosmetics catalogue and the account's gold balance. Gold is
// earned in matches only; there is no payment or checkout surface anywhere
// in this screen. Owned items can be equipped (an intent through onEquip);
// unowned items are listed read-only.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  makeSection,
  setAttrs,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";

export const SCREEN_ID = "store";
const instance = createInstance("screen-store");
export const SCREEN_NAMESPACE = instance.namespace;

export function createStoreScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const items = Array.isArray(options.items) ? options.items : [];
  const ownedIds = new Set(
    Array.isArray(options.ownedIds) ? options.ownedIds.map(String) : [],
  );
  const gold = Number.isInteger(options.gold) && options.gold >= 0 ? options.gold : 0;

  return {
    family: "screen-store",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    items,
    ownedIds: [...ownedIds],
    gold,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-item-count": String(items.length),
        "data-gold": String(gold),
      });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("store.title")));

      const balance = doc.createElement("div");
      balance.setAttribute("id", instance.id("gold"));
      balance.setAttribute("data-gold", String(gold));
      balance.textContent = `${t("store.gold")}: ${gold}`;
      setTokenStyle(balance, "color", budget.token("accent.neutral"));
      root.appendChild(balance);

      const list = makeSection(doc, instance, "items", { "data-list": "store-items" });
      if (items.length === 0) {
        const empty = doc.createElement("p");
        empty.setAttribute("id", instance.id("empty"));
        empty.textContent = t("store.empty");
        setTokenStyle(empty, "color", "sky.sunCore");
        list.appendChild(empty);
      }
      items.forEach((item, index) => {
        const id = String(item?.id ?? `item-${index}`);
        const owned = ownedIds.has(id) || Boolean(item?.owned);
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`item-${index}`));
        setAttrs(row, {
          "data-item-id": id,
          "data-category": String(item?.category ?? ""),
          "data-owned": String(owned),
        });
        const name = doc.createElement("span");
        name.setAttribute("id", instance.id(`item-${index}-name`));
        name.textContent = String(item?.name ?? id);
        setTokenStyle(name, "color", "sky.sunCore");
        row.appendChild(name);
        const category = doc.createElement("span");
        category.setAttribute("id", instance.id(`item-${index}-category`));
        category.textContent = String(item?.category ?? "");
        setTokenStyle(category, "color", "sky.sunCore");
        row.appendChild(category);
        if (owned) {
          const badge = doc.createElement("span");
          badge.setAttribute("id", instance.id(`item-${index}-owned`));
          badge.textContent = t("store.owned");
          setTokenStyle(badge, "color", "sky.sunCore");
          row.appendChild(badge);
          const equip = makeButton(
            doc,
            instance,
            `item-${index}-equip`,
            t("store.equip"),
            () => {
              if (typeof options.onEquip === "function") options.onEquip(item);
            },
            { action: "equip" },
          );
          equip.setAttribute("data-item-id", id);
          row.appendChild(equip);
        }
        list.appendChild(row);
      });
      root.appendChild(list);
      root.appendChild(
        makeButton(doc, instance, "back", t("store.back"), options.onBack, { action: "back" }),
      );
      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createStoreScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createStoreScreen, createScreen };
