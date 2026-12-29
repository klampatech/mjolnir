// client/ui/store.js — the avatar shop, in the 2026-12-29 design.
//
// Design §8.6: the title bar "Avatar shop" with the server's gold/pearl
// balances on the right; the preview panel at (24, 96) 384 × 604 with
// "Your look", the preview at (44, 150) 344 × 450 and "Back to lobby"; the
// five category tabs at x = 424/592/760/928/1096, y = 96, 156 × 48 each;
// six item cards in a 3 × 2 grid at 270 × 220 (424/706/988 × 160/396) with
// the item's name, price, stat and a primary Buy.
//
// The catalogue, prices, gold and pearls are the server payload, rendered
// as given — no price and no balance is computed here. Trying an item on
// updates the preview; Buy asks for confirmation BEFORE the purchase is
// sent through onBuy/onPurchase.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  setAttrs,
  setStyle,
} from "../../art/src/ui/screen.js";
import { createButton } from "../../art/src/ui/button.js";
import { createMenuBackground } from "../../art/src/ui/menuBackground.js";
import {
  invertedDropShadowForMobile,
  renderInvertedDropShadow,
} from "../../art/src/ui/invertedShadow.js";
import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PANEL_POLYGON,
  TYPE_SCALE_VARS,
} from "../../art/src/ui/design.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import { resolve } from "../../art/src/palette.js";
import { BY_TYPE_ID, MOBILES } from "../../art/src/mobiles/index.js";

export const SCREEN_ID = "store";
const instance = createInstance("screen-store");
export const SCREEN_NAMESPACE = instance.namespace;

export const BACKGROUND_ICON = "hat";

const TABS = Object.freeze([
  Object.freeze({ key: "head", labelKey: "store.tab.head", x: 424 }),
  Object.freeze({ key: "body", labelKey: "store.tab.body", x: 592 }),
  Object.freeze({ key: "eyes", labelKey: "store.tab.eyes", x: 760 }),
  Object.freeze({ key: "flag", labelKey: "store.tab.flag", x: 928 }),
  Object.freeze({ key: "pets", labelKey: "store.tab.pets", x: 1096 }),
]);

const CARD_POSITIONS = Object.freeze([
  Object.freeze({ left: 424, top: 160 }),
  Object.freeze({ left: 706, top: 160 }),
  Object.freeze({ left: 988, top: 160 }),
  Object.freeze({ left: 424, top: 396 }),
  Object.freeze({ left: 706, top: 396 }),
  Object.freeze({ left: 988, top: 396 }),
]);

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

function cutPaper(el) {
  setAttrs(el, { "data-family": "panel" });
  setStyle(el, "boxSizing", "border-box");
  setStyle(el, "padding", "12px 18px");
  setStyle(el, "color", resolve("design.sand"));
  setStyle(el, "borderTopColor", resolve("design.ember"));
  setStyle(el, "borderTopStyle", "solid");
  setStyle(el, "borderTopWidth", "3px");
  setStyle(el, "borderRightWidth", "0px");
  setStyle(el, "borderBottomWidth", "0px");
  setStyle(el, "borderLeftWidth", "0px");
  setStyle(el, "clipPath", PANEL_POLYGON);
  setStyle(el, "backgroundImage", "none");
  setStyle(el, "boxShadow", "none");
  return el;
}

function place(el, left, top, width, height) {
  setStyle(el, "position", "absolute");
  setStyle(el, "left", `${left}px`);
  setStyle(el, "top", `${top}px`);
  setStyle(el, "width", `${width}px`);
  if (height !== undefined) setStyle(el, "height", `${height}px`);
  return el;
}

function itemName(item, fallback) {
  if (typeof item?.name === "string" && item.name) return item.name;
  if (typeof item?.ourName === "string" && item.ourName) return item.ourName;
  if (typeof item === "string" && item) return item;
  return fallback;
}

function itemPriceText(item, t) {
  if (typeof item?.priceLabel === "string") return item.priceLabel;
  if (typeof item?.price === "string") return item.price;
  if (typeof item?.price === "number") return t("store.priceGold", { price: item.price });
  if (typeof item?.priceGold === "number") return t("store.priceGold", { price: item.priceGold });
  return t("store.none");
}

function itemStatText(item) {
  if (typeof item?.stat === "string") return item.stat;
  if (typeof item?.statLabel === "string") return item.statLabel;
  return "";
}

export function createStoreScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const t = (key, vars) => translate(language, key, vars);
  const rawState = options.state ?? {};
  const items = Array.isArray(options.items)
    ? options.items
    : Array.isArray(options.catalogue)
      ? options.catalogue
      : Array.isArray(rawState.catalogue)
        ? rawState.catalogue
        : Array.isArray(rawState.items)
          ? rawState.items
          : [];
  const ownedIds = new Set(
    Array.isArray(options.ownedIds) ? options.ownedIds.map(String) : [],
  );
  const gold = options.gold ?? rawState.gold ?? null;
  const pearls = options.pearls ?? rawState.pearls ?? null;
  const headerRight =
    typeof options.headerRight === "string"
      ? options.headerRight
      : [
          gold !== null && gold !== undefined ? t("store.goldAmount", { gold }) : null,
          pearls !== null && pearls !== undefined ? t("store.pearls", { pearls }) : null,
        ]
          .filter(Boolean)
          .join(", ");

  let activeTab = String(options.activeTab ?? "head").toLowerCase();
  let triedOn = null;
  let pendingBuy = null;
  let currentRoot = null;
  let confirmBox = null;
  let confirmText = null;
  let previewBox = null;
  let previewItem = null;
  const tabEls = new Map();

  const shownItems = items.slice(0, CARD_POSITIONS.length);

  function applyReduceMotion() {
    return Boolean(options.reduceMotion);
  }

  function findItem(idOrItem) {
    if (idOrItem && typeof idOrItem === "object") return idOrItem;
    return items.find((item, index) => String(item?.id ?? index) === String(idOrItem)) ?? null;
  }

  function updatePreview() {
    if (!previewBox || !previewItem) return;
    const name = triedOn ? itemName(triedOn, String(triedOn)) : null;
    previewBox.setAttribute("data-tried-on", triedOn ? String(triedOn.id ?? name) : "");
    previewItem.setAttribute("data-tried-on", triedOn ? String(triedOn.id ?? name) : "");
    previewItem.textContent = name
      ? t("store.triedOn", { name })
      : t("store.none");
  }

  function updateConfirm() {
    if (!confirmBox || !confirmText) return;
    if (!pendingBuy) {
      confirmBox.setAttribute("data-pending-id", "");
      confirmBox.setAttribute("data-visible", "false");
      setStyle(confirmBox, "display", "none");
      confirmText.textContent = "";
      return;
    }
    const name = itemName(pendingBuy, String(pendingBuy.id ?? "—"));
    const price = itemPriceText(pendingBuy, t);
    confirmBox.setAttribute("data-pending-id", String(pendingBuy.id ?? name));
    confirmBox.setAttribute("data-visible", "true");
    setStyle(confirmBox, "display", "block");
    confirmText.textContent = t("store.confirmQuestion", { name, price });
  }

  function updateTabs() {
    for (const tab of TABS) {
      const el = tabEls.get(tab.key);
      if (!el) continue;
      const active = tab.key === activeTab;
      el.setAttribute("data-active", String(active));
      el.setAttribute("aria-pressed", String(active));
      el.setAttribute("data-variant", active ? "primary" : "secondary");
      setStyle(el, "backgroundColor", resolve(active ? "design.sun" : "design.sand"));
      setStyle(el, "color", resolve("design.night"));
    }
  }

  function tryOn(idOrItem) {
    const item = findItem(idOrItem);
    if (!item) return null;
    triedOn = item;
    updatePreview();
    if (typeof options.onTryOn === "function") options.onTryOn(item);
    return item;
  }

  function requestBuy(idOrItem) {
    const item = findItem(idOrItem);
    if (!item) return null;
    pendingBuy = item;
    updateConfirm();
    return item;
  }

  function confirmBuy() {
    if (!pendingBuy) return false;
    const item = pendingBuy;
    pendingBuy = null;
    updateConfirm();
    const handler = options.onBuy ?? options.onPurchase;
    if (typeof handler === "function") handler(item);
    return true;
  }

  function cancelBuy() {
    if (!pendingBuy) return false;
    pendingBuy = null;
    updateConfirm();
    return true;
  }

  const buyButtons = shownItems.map((item) =>
    createButton({
      label: t("store.buy"),
      variant: "primary",
      onActivate: () => requestBuy(item),
    }),
  );

  const tabButtons = TABS.map((tab) =>
    createButton({
      label: t(tab.labelKey),
      variant: tab.key === activeTab ? "primary" : "secondary",
      onActivate: () => {
        activeTab = tab.key;
        updateTabs();
      },
    }),
  );

  const confirmButton = createButton({
    label: t("store.confirm"),
    variant: "commit",
    onActivate: () => confirmBuy(),
  });
  const cancelButton = createButton({
    label: t("store.cancel"),
    variant: "secondary",
    onActivate: () => cancelBuy(),
  });
  const backButton = createButton({
    label: t("store.backToLobby"),
    variant: "primary",
    onActivate: () => {
      if (typeof options.onBack === "function") options.onBack();
    },
  });

  return {
    family: "screen-store",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    items,
    ownedIds: [...ownedIds],
    gold,
    pearls,
    backgroundIcon: BACKGROUND_ICON,
    getTriedOn() {
      return triedOn;
    },
    getPendingBuy() {
      return pendingBuy;
    },
    getActiveTab() {
      return activeTab;
    },
    tryOn,
    requestBuy,
    confirmBuy,
    cancelBuy,
    setTab(key) {
      activeTab = String(key).toLowerCase();
      updateTabs();
      return activeTab;
    },
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-item-count": String(items.length),
        "data-gold": gold === null || gold === undefined ? "" : String(gold),
        "data-pearls": pearls === null || pearls === undefined ? "" : String(pearls),
        "data-background-icon": BACKGROUND_ICON,
      });
      setStyle(root, "position", "relative");
      setStyle(root, "minHeight", "720px");
      setStyle(root, "overflow", "hidden");
      setStyle(root, "padding", "0px");
      currentRoot = root;

      const background = createMenuBackground({
        icon: BACKGROUND_ICON,
        reduceMotion: applyReduceMotion(),
      });
      root.appendChild(background.render(doc));

      // -- title bar --
      const titleBar = doc.createElement("section");
      titleBar.setAttribute("id", instance.id("title-bar"));
      titleBar.setAttribute("data-panel", "title-bar");
      cutPaper(titleBar);
      place(titleBar, 24, 18, 1232, 64);
      const barRow = doc.createElement("div");
      setStyle(barRow, "display", "flex");
      setStyle(barRow, "justifyContent", "space-between");
      setStyle(barRow, "alignItems", "center");
      const heading = doc.createElement("h1");
      heading.setAttribute("id", instance.id("heading"));
      heading.textContent = t("store.title");
      setStyle(heading, "margin", "0");
      setStyle(heading, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(heading, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(heading, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
      setStyle(heading, "color", resolve("design.sand"));
      barRow.appendChild(heading);
      const balances = doc.createElement("span");
      balances.setAttribute("id", instance.id("balances"));
      balances.setAttribute("data-gold", gold === null || gold === undefined ? "" : String(gold));
      balances.setAttribute("data-pearls", pearls === null || pearls === undefined ? "" : String(pearls));
      balances.textContent = headerRight;
      setStyle(balances, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(balances, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      setStyle(balances, "color", resolve("design.sand"));
      barRow.appendChild(balances);
      titleBar.appendChild(barRow);
      root.appendChild(titleBar);

      // -- preview panel --
      const previewPanel = doc.createElement("section");
      previewPanel.setAttribute("id", instance.id("preview-panel"));
      previewPanel.setAttribute("data-panel", "preview");
      cutPaper(previewPanel);
      place(previewPanel, 24, 96, 384, 604);
      const previewTitle = doc.createElement("h2");
      previewTitle.setAttribute("id", instance.id("preview-title"));
      previewTitle.textContent = t("store.yourLook");
      setStyle(previewTitle, "margin", "0 0 8px");
      setStyle(previewTitle, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(previewTitle, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(previewTitle, "fontSize", `var(${TYPE_SCALE_VARS.sectionHead})`);
      setStyle(previewTitle, "color", resolve("design.sand"));
      previewPanel.appendChild(previewTitle);
      root.appendChild(previewPanel);

      previewBox = doc.createElement("div");
      previewBox.setAttribute("id", instance.id("preview"));
      previewBox.setAttribute("data-panel", "preview-scene");
      previewBox.setAttribute("data-role", "preview");
      previewBox.setAttribute("data-tried-on", triedOn ? String(triedOn.id ?? itemName(triedOn, "")) : "");
      cutPaper(previewBox);
      place(previewBox, 44, 150, 344, 450);
      setStyle(
        previewBox,
        "backgroundImage",
        `radial-gradient(circle at 50% 62%, ${resolve("design.sun")} 0px, ${resolve("design.sun")} 110px, transparent 111px), linear-gradient(${resolve("design.sky")}, ${resolve("design.ember")} 62%, ${resolve("ui.emberDeep")} 62%)`,
      );
      const previewMobile = BY_TYPE_ID[options.previewTypeId ?? 0] ?? MOBILES[0];
      const recipe = invertedDropShadowForMobile(previewMobile, { facing: "forward" });
      const svg = renderInvertedDropShadow(doc, recipe);
      setAttrs(svg, {
        "data-role": "preview-mobile",
        "data-mobile-id": previewMobile.id,
        class: "idle",
      });
      setStyle(svg, "position", "absolute");
      setStyle(svg, "left", "26px");
      setStyle(svg, "top", "160px");
      setStyle(svg, "width", "290px");
      setStyle(svg, "height", "auto");
      setStyle(svg, "overflow", "visible");
      previewBox.appendChild(svg);
      previewItem = doc.createElement("div");
      previewItem.setAttribute("id", instance.id("preview-item"));
      previewItem.setAttribute("data-role", "preview-item");
      previewItem.setAttribute("data-tried-on", triedOn ? String(triedOn.id ?? itemName(triedOn, "")) : "");
      previewItem.textContent = triedOn
        ? t("store.triedOn", { name: itemName(triedOn, String(triedOn)) })
        : t("store.none");
      setStyle(previewItem, "position", "absolute");
      setStyle(previewItem, "left", "12px");
      setStyle(previewItem, "bottom", "12px");
      setStyle(previewItem, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(previewItem, "fontSize", "13px");
      setStyle(previewItem, "color", resolve("design.night"));
      previewBox.appendChild(previewItem);
      root.appendChild(previewBox);

      const back = backButton.render(doc);
      back.setAttribute("data-action", "back");
      place(back, 44, 630, 344, 50);
      root.appendChild(back);

      // -- category tabs --
      tabEls.clear();
      TABS.forEach((tab) => {
        const el = tabButtons[TABS.indexOf(tab)].render(doc);
        tabEls.set(tab.key, el);
        el.setAttribute("data-tab", tab.key);
        place(el, tab.x, 96, 156, 48);
        root.appendChild(el);
      });
      updateTabs();

      // -- the six item cards in a 3 × 2 grid --
      if (shownItems.length === 0) {
        const empty = doc.createElement("p");
        empty.setAttribute("id", instance.id("empty"));
        empty.textContent = t("store.empty");
        place(empty, 424, 160, 500);
        setStyle(empty, "color", resolve("design.sand"));
        root.appendChild(empty);
      }
      shownItems.forEach((item, index) => {
        const pos = CARD_POSITIONS[index];
        const id = String(item?.id ?? `item-${index}`);
        const owned = ownedIds.has(id) || Boolean(item?.owned);
        const name = itemName(item, id);
        const price = itemPriceText(item, t);
        const stat = itemStatText(item);
        const card = doc.createElement("article");
        card.setAttribute("id", instance.id(`item-${index}`));
        setAttrs(card, {
          "data-item-id": id,
          "data-category": String(item?.category ?? ""),
          "data-owned": String(owned),
          "data-action": "try-on",
        });
        cutPaper(card);
        place(card, pos.left, pos.top, 270, 220);
        card.addEventListener("click", () => tryOn(item));

        const nameEl = doc.createElement("div");
        nameEl.setAttribute("id", instance.id(`item-${index}-name`));
        nameEl.textContent = name;
        setStyle(nameEl, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(nameEl, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(nameEl, "fontSize", `var(${TYPE_SCALE_VARS.button})`);
        setStyle(nameEl, "color", resolve("design.sand"));
        setStyle(nameEl, "marginBottom", "6px");
        card.appendChild(nameEl);

        const priceEl = doc.createElement("div");
        priceEl.setAttribute("id", instance.id(`item-${index}-price`));
        priceEl.setAttribute("data-price", price);
        priceEl.textContent = price;
        setStyle(priceEl, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(priceEl, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(priceEl, "color", resolve("design.sun"));
        card.appendChild(priceEl);

        const statEl = doc.createElement("div");
        statEl.setAttribute("id", instance.id(`item-${index}-stat`));
        statEl.textContent = stat;
        setStyle(statEl, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(statEl, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(statEl, "color", resolve("design.sand"));
        setStyle(statEl, "marginTop", "4px");
        card.appendChild(statEl);

        const buy = buyButtons[index].render(doc);
        buy.setAttribute("data-action", "buy");
        buy.setAttribute("data-item-id", id);
        place(buy, 20, 156, 230, 44);
        card.appendChild(buy);
        root.appendChild(card);
      });

      // -- the buy confirmation (hidden until Buy is pressed) --
      confirmBox = doc.createElement("section");
      confirmBox.setAttribute("id", instance.id("buy-confirm"));
      confirmBox.setAttribute("data-role", "buy-confirm");
      confirmBox.setAttribute("data-pending-id", pendingBuy ? String(pendingBuy.id ?? "") : "");
      confirmBox.setAttribute("data-visible", String(Boolean(pendingBuy)));
      cutPaper(confirmBox);
      place(confirmBox, 430, 270, 420, 190);
      setStyle(confirmBox, "zIndex", "5");
      if (!pendingBuy) setStyle(confirmBox, "display", "none");
      confirmText = doc.createElement("p");
      confirmText.setAttribute("id", instance.id("confirm-text"));
      confirmText.textContent = pendingBuy
        ? t("store.confirmQuestion", {
            name: itemName(pendingBuy, String(pendingBuy.id ?? "—")),
            price: itemPriceText(pendingBuy, t),
          })
        : "";
      setStyle(confirmText, "margin", "0 0 12px");
      setStyle(confirmText, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(confirmText, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      setStyle(confirmText, "color", resolve("design.sand"));
      confirmBox.appendChild(confirmText);
      const confirmEl = confirmButton.render(doc);
      confirmEl.setAttribute("data-action", "confirm-buy");
      place(confirmEl, 20, 110, 180, 44);
      confirmBox.appendChild(confirmEl);
      const cancelEl = cancelButton.render(doc);
      cancelEl.setAttribute("data-action", "cancel-buy");
      place(cancelEl, 220, 110, 180, 44);
      confirmBox.appendChild(cancelEl);
      root.appendChild(confirmBox);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createStoreScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createStoreScreen, createScreen };
