// client/ui/roomList.js — the lobby screen, in the 2026-12-29 design.
//
// Design §8.3: the title bar "Game rooms" with the player/server summary
// on the right; six room cards in two columns (406 × 110 at x = 24 / 444,
// y = 96 / 218 / 340); the friends panel at (876, 96) 380 × 354; the
// action block under it (Create room, Quick join, Avatar shop, Settings,
// Exit, Prev / Next); the lobby chat at (24, 470) 826 × 230.
//
// The rooms, friends, presence, chat and header values are the server's
// payload, rendered as given. A playing room is dimmed and locked. Joining
// emits the room id through onJoin; nothing durable is computed locally.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  setAttrs,
  setStyle,
} from "../../art/src/ui/screen.js";
import { createButton } from "../../art/src/ui/button.js";
import { createMenuBackground } from "../../art/src/ui/menuBackground.js";
import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PANEL_POLYGON,
  TYPE_SCALE_VARS,
} from "../../art/src/ui/design.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import { resolve } from "../../art/src/palette.js";

export const SCREEN_ID = "roomList";
const instance = createInstance("screen-roomList");
export const SCREEN_NAMESPACE = instance.namespace;

export const BACKGROUND_ICON = "chat";

const CARD_POSITIONS = Object.freeze([
  Object.freeze({ left: 24, top: 96 }),
  Object.freeze({ left: 444, top: 96 }),
  Object.freeze({ left: 24, top: 218 }),
  Object.freeze({ left: 444, top: 218 }),
  Object.freeze({ left: 24, top: 340 }),
  Object.freeze({ left: 444, top: 340 }),
]);

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "room";
}

function cutPaper(el, opts = {}) {
  setAttrs(el, { "data-family": "panel" });
  setStyle(el, "boxSizing", "border-box");
  setStyle(el, "padding", opts.padding ?? "12px 18px");
  setStyle(el, "color", opts.color ?? resolve("design.sand"));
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

function isPlayingRoom(room) {
  if (!room || typeof room !== "object") return false;
  if (room.locked === true) return true;
  return String(room.state ?? "").toLowerCase() === "playing";
}

function roomStateLabel(room, t) {
  if (typeof room?.stateLabel === "string") return room.stateLabel;
  const state = String(room?.state ?? "waiting").toLowerCase();
  if (state === "playing") return t("roomList.playing");
  if (state === "open") return t("roomList.open");
  return t("roomList.waiting");
}

function roomSummary(room) {
  if (typeof room?.summary === "string") return room.summary;
  if (typeof room?.line === "string") return room.line;
  const parts = [];
  if (room?.mode) parts.push(String(room.mode));
  if (room?.stageName ?? room?.mapName ?? room?.stage) {
    parts.push(String(room.stageName ?? room.mapName ?? room.stage));
  }
  return parts.join(", ");
}

export function createRoomListScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const t = (key, vars) => translate(language, key, vars);
  const rawState = options.state ?? {};
  const rooms = Array.isArray(options.rooms)
    ? options.rooms
    : Array.isArray(rawState.rooms)
      ? rawState.rooms
      : [];
  const friends = Array.isArray(options.friends)
    ? options.friends
    : Array.isArray(rawState.friends)
      ? rawState.friends
      : [];
  const chat = Array.isArray(options.chat)
    ? options.chat
    : Array.isArray(options.lobbyChat)
      ? options.lobbyChat
      : Array.isArray(rawState.chat)
        ? rawState.chat
        : Array.isArray(rawState.lobbyChat)
          ? rawState.lobbyChat
          : [];
  const serverName = options.serverName ?? rawState.serverName ?? "";
  const gold = options.gold ?? rawState.gold ?? null;
  const headerRight =
    typeof options.headerRight === "string"
      ? options.headerRight
      : [serverName, gold !== null && gold !== undefined ? `${gold} gold` : null]
          .filter((part) => part !== "" && part !== null)
          .join(", ");

  const shownRooms = rooms.slice(0, CARD_POSITIONS.length);
  const joinButtons = shownRooms.map((room, index) => {
    const id = String(room?.id ?? `room-${index}`);
    const locked = isPlayingRoom(room);
    return createButton({
      label: t("roomList.join"),
      variant: "primary",
      disabled: locked,
      onActivate: () => {
        if (locked) return;
        if (typeof options.onJoin === "function") options.onJoin(id, room);
      },
    });
  });

  const action = (label, variant, key, handler, left, top, width, height, extra = {}) =>
    Object.freeze({
      label,
      button: createButton({
        label,
        variant,
        onActivate: handler,
        ...extra,
      }),
      key,
      left,
      top,
      width,
      height,
    });

  const actions = [
    action(t("roomList.create"), "commit", "create", options.onCreate, 876, 462, 184, 56),
    action(t("roomList.quickJoin"), "primary", "quick-join", options.onQuickJoin, 1072, 462, 184, 56),
    action(t("roomList.avatarShop"), "primary", "avatar-shop", options.onStore ?? options.onAvatarShop, 876, 530, 184, 56),
    action(t("roomList.settings"), "primary", "settings", options.onSettings, 1072, 530, 184, 56),
    action(t("roomList.exit"), "secondary", "exit", options.onExit ?? options.onBack, 876, 592, 380, 40),
    action(t("roomList.prev"), "primary", "prev", options.onPrev, 876, 640, 90, 44),
    action(t("roomList.next"), "primary", "next", options.onNext, 1166, 640, 90, 44),
  ];

  return {
    family: "screen-roomList",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    rooms,
    language,
    backgroundIcon: BACKGROUND_ICON,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-room-count": String(rooms.length),
        "data-empty": String(rooms.length === 0),
        "data-background-icon": BACKGROUND_ICON,
      });
      setStyle(root, "position", "relative");
      setStyle(root, "minHeight", "720px");
      setStyle(root, "overflow", "hidden");
      setStyle(root, "padding", "0px");

      const background = createMenuBackground({
        icon: BACKGROUND_ICON,
        reduceMotion: Boolean(options.reduceMotion),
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
      setStyle(barRow, "alignItems", "center");
      setStyle(barRow, "gap", "12px");
      const back = makeButton(doc, instance, "back", t("roomList.back"), options.onBack ?? options.onExit, {
        action: "back",
        text: "design.sand",
        background: "design.night",
        border: "design.ember",
      });
      setStyle(back, "padding", "4px 10px");
      setStyle(back, "minHeight", "28px");
      barRow.appendChild(back);
      const heading = doc.createElement("h1");
      heading.setAttribute("id", instance.id("heading"));
      heading.textContent = t("roomList.title");
      setStyle(heading, "margin", "0");
      setStyle(heading, "flex", "1 1 auto");
      setStyle(heading, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(heading, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(heading, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
      setStyle(heading, "color", resolve("design.sand"));
      barRow.appendChild(heading);
      const status = doc.createElement("span");
      status.setAttribute("id", instance.id("header-right"));
      status.textContent = headerRight;
      setStyle(status, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(status, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      setStyle(status, "color", resolve("design.sand"));
      barRow.appendChild(status);
      titleBar.appendChild(barRow);
      root.appendChild(titleBar);

      // -- the six room cards --
      if (shownRooms.length === 0) {
        const empty = doc.createElement("p");
        empty.setAttribute("id", instance.id("empty"));
        empty.textContent = t("roomList.empty");
        place(empty, 24, 96, 400);
        setStyle(empty, "color", resolve("design.sand"));
        root.appendChild(empty);
      }
      shownRooms.forEach((room, index) => {
        const pos = CARD_POSITIONS[index];
        const id = String(room?.id ?? `room-${index}`);
        const locked = isPlayingRoom(room);
        const players = room?.players ?? 0;
        const max = room?.maxPlayers ?? room?.max ?? 0;
        const card = doc.createElement("article");
        card.setAttribute("id", instance.id(`room-${slug(id)}`));
        setAttrs(card, {
          "data-room-id": id,
          "data-room-state": String(room?.state ?? "open"),
          "data-players": String(players),
          "data-max-players": String(max),
          "data-locked": String(locked),
          "data-dimmed": String(locked),
        });
        cutPaper(card);
        place(card, pos.left, pos.top, 406, 110);
        if (locked) {
          setStyle(card, "backgroundColor", resolve("ui.hover"));
          setStyle(card, "opacity", "0.7");
        }

        const name = doc.createElement("div");
        name.setAttribute("id", instance.id(`room-${slug(id)}-name`));
        name.textContent = String(room?.name ?? id);
        setStyle(name, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(name, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(name, "fontSize", `var(${TYPE_SCALE_VARS.button})`);
        setStyle(name, "color", resolve("design.sand"));
        setStyle(name, "marginBottom", "8px");
        card.appendChild(name);

        const row = doc.createElement("div");
        setStyle(row, "display", "flex");
        setStyle(row, "alignItems", "center");
        setStyle(row, "justifyContent", "space-between");
        setStyle(row, "gap", "10px");
        setStyle(row, "padding", "6px 0");
        setStyle(row, "borderBottomColor", resolve("ui.rule"));
        setStyle(row, "borderBottomStyle", "solid");
        setStyle(row, "borderBottomWidth", "1px");
        const summary = doc.createElement("span");
        summary.setAttribute("id", instance.id(`room-${slug(id)}-summary`));
        summary.textContent = roomSummary(room);
        setStyle(summary, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(summary, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(summary, "color", resolve("design.sand"));
        setStyle(summary, "marginRight", "auto");
        row.appendChild(summary);

        const stateEl = doc.createElement("span");
        stateEl.setAttribute("id", instance.id(`room-${slug(id)}-state`));
        const stateText = roomStateLabel(room, t);
        stateEl.setAttribute("data-state-label", stateText);
        const count = doc.createElement("span");
        count.setAttribute("id", instance.id(`room-${slug(id)}-count`));
        count.textContent = t("roomList.countState", {
          players,
          max,
          state: stateText,
        });
        setStyle(count, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(count, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(count, "color", resolve("design.sun"));
        stateEl.appendChild(count);
        row.appendChild(stateEl);

        // B66: the Join control sits beside the count in the card's own
        // flex row — never absolutely positioned over the text. The row is
        // 370 px wide and the summary + count + Join leave room to spare.
        const join = joinButtons[index].render(doc);
        join.setAttribute("data-action", "join");
        join.setAttribute("data-room-id", id);
        if (locked) {
          join.setAttribute("disabled", "");
          join.setAttribute("aria-disabled", "true");
        }
        setStyle(join, "flex", "0 0 auto");
        setStyle(join, "padding", "2px 10px");
        setStyle(join, "minHeight", "24px");
        row.appendChild(join);
        card.appendChild(row);
        root.appendChild(card);
      });

      // -- friends panel --
      const friendsPanel = doc.createElement("section");
      friendsPanel.setAttribute("id", instance.id("friends-panel"));
      friendsPanel.setAttribute("data-panel", "friends");
      cutPaper(friendsPanel);
      place(friendsPanel, 876, 96, 380, 354);
      const friendsTitle = doc.createElement("h2");
      friendsTitle.setAttribute("id", instance.id("friends-title"));
      friendsTitle.textContent = t("roomList.friends");
      setStyle(friendsTitle, "margin", "0 0 8px");
      setStyle(friendsTitle, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(friendsTitle, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(friendsTitle, "fontSize", `var(${TYPE_SCALE_VARS.sectionHead})`);
      setStyle(friendsTitle, "color", resolve("design.sand"));
      friendsPanel.appendChild(friendsTitle);
      if (friends.length === 0) {
        const none = doc.createElement("p");
        none.setAttribute("id", instance.id("friends-empty"));
        none.textContent = t("roomList.noFriends");
        setStyle(none, "color", resolve("design.sand"));
        friendsPanel.appendChild(none);
      }
      friends.forEach((friend, index) => {
        const name = String(friend?.name ?? friend ?? "");
        const presence = String(friend?.presence ?? "");
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`friend-${index}`));
        row.setAttribute("data-friend", name);
        setStyle(row, "display", "flex");
        setStyle(row, "justifyContent", "space-between");
        setStyle(row, "gap", "12px");
        setStyle(row, "padding", "6px 0");
        setStyle(row, "borderBottomColor", resolve("ui.rule"));
        setStyle(row, "borderBottomStyle", "solid");
        setStyle(row, "borderBottomWidth", "1px");
        const friendName = doc.createElement("span");
        friendName.setAttribute("id", instance.id(`friend-${index}-name`));
        friendName.textContent = name;
        setStyle(friendName, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(friendName, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(friendName, "color", resolve("design.sand"));
        row.appendChild(friendName);
        const presenceEl = doc.createElement("span");
        presenceEl.setAttribute("id", instance.id(`friend-${index}-presence`));
        presenceEl.setAttribute("data-presence", presence);
        presenceEl.textContent = presence;
        setStyle(presenceEl, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(presenceEl, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(presenceEl, "color", resolve("design.sun"));
        row.appendChild(presenceEl);
        friendsPanel.appendChild(row);
      });
      root.appendChild(friendsPanel);

      // -- action block --
      for (const item of actions) {
        if (!item.button) continue;
        const el = item.button.render(doc);
        el.setAttribute("data-action", item.key);
        place(el, item.left, item.top, item.width, item.height);
        if (item.height <= 44) setStyle(el, "padding", "4px 12px");
        root.appendChild(el);
      }

      // -- lobby chat --
      const chatPanel = doc.createElement("section");
      chatPanel.setAttribute("id", instance.id("chat-panel"));
      chatPanel.setAttribute("data-panel", "chat");
      cutPaper(chatPanel);
      place(chatPanel, 24, 470, 826, 230);
      const chatTitle = doc.createElement("h2");
      chatTitle.setAttribute("id", instance.id("chat-title"));
      chatTitle.textContent = t("roomList.chat");
      setStyle(chatTitle, "margin", "0 0 8px");
      setStyle(chatTitle, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(chatTitle, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(chatTitle, "fontSize", `var(${TYPE_SCALE_VARS.sectionHead})`);
      setStyle(chatTitle, "color", resolve("design.sand"));
      chatPanel.appendChild(chatTitle);
      const log = doc.createElement("div");
      log.setAttribute("id", instance.id("chat-log"));
      setStyle(log, "maxHeight", "130px");
      setStyle(log, "overflowY", "auto");
      if (chat.length === 0) {
        const none = doc.createElement("p");
        none.setAttribute("id", instance.id("chat-empty"));
        none.textContent = t("roomList.noChat");
        setStyle(none, "color", resolve("design.sand"));
        log.appendChild(none);
      }
      chat.forEach((line, index) => {
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`chat-line-${index}`));
        row.textContent =
          typeof line === "string"
            ? line
            : `${String(line?.from ?? "")}: ${String(line?.text ?? "")}`;
        setStyle(row, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(row, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(row, "color", resolve("design.sand"));
        setStyle(row, "padding", "2px 0");
        log.appendChild(row);
      });
      chatPanel.appendChild(log);
      const chatInput = doc.createElement("input");
      chatInput.setAttribute("id", instance.id("chat-input"));
      chatInput.setAttribute("type", "text");
      chatInput.setAttribute("placeholder", t("roomList.chatPlaceholder"));
      chatInput.value = "";
      setStyle(chatInput, "display", "block");
      setStyle(chatInput, "width", "100%");
      setStyle(chatInput, "height", "36px");
      setStyle(chatInput, "marginTop", "8px");
      setStyle(chatInput, "boxSizing", "border-box");
      setStyle(chatInput, "backgroundColor", resolve("design.sand"));
      setStyle(chatInput, "color", resolve("design.night"));
      setStyle(chatInput, "borderWidth", "0px");
      setStyle(chatInput, "padding", "0 10px");
      chatInput.addEventListener("keydown", (event) => {
        if (event && event.key === "Enter" && typeof options.onChatSend === "function") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          options.onChatSend(chatInput.value, instance.id("chat-input"));
        }
      });
      chatPanel.appendChild(chatInput);
      root.appendChild(chatPanel);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createRoomListScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createRoomListScreen, createScreen };
