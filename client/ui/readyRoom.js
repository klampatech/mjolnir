// client/ui/readyRoom.js — the ready room, in the 2026-12-29 design.
//
// Design §8.4: the title bar (room name + "Team red vs team violet"), the
// 4 × 2 player slot grid (200 × 184 at x = 24/236/448/660, y = 96/292) with
// each slot's team-coloured name plate (the design's team red / team violet
// tokens), the stage panel, the mobile + items panel, the chat, the turn time and the
// 6-slot items strip, the commit Ready and the secondary Leave room.
//
// B27's seven features (roster, teams, tank select, team change, item lock,
// ready, map picker) are MOVED into the design panels, not rewritten:
// createRoomScreen() still renders them, and their nodes are placed into
// the design layout below. The item lock stays visible in the items strip.
// Every value (players, teams, readiness, mapId, turn time, items, chat)
// is the server's payload.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { createButton } from "../../art/src/ui/button.js";
import { createMenuBackground } from "../../art/src/ui/menuBackground.js";
import { renderMobileRig } from "../../art/src/mobiles/rig.js";
import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PANEL_POLYGON,
  TYPE_SCALE_VARS,
} from "../../art/src/ui/design.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import { resolve } from "../../art/src/palette.js";
import { MAPS } from "../../shared/terrain.js";
import { BY_TYPE_ID, MOBILES } from "../../art/src/mobiles/index.js";
import { TEAM_IDS } from "../../art/src/ui/rosterList.js";
import { createRoomScreen, ROOM_FEATURES } from "./room.js";

export const SCREEN_ID = "readyRoom";
const instance = createInstance("screen-readyRoom");
export const SCREEN_NAMESPACE = instance.namespace;

export { ROOM_FEATURES };

export const BACKGROUND_ICON = "flag";

/**
 * B96/B134: the tint treatment's opacity over the menu background.
 *
 * B134: the character select's background tint is the picked mobile's
 * OWN accent colour, not a slight wash — the strength is chosen from the
 * measurement: 0.75 puts the accent at three quarters of the backdrop
 * (3× the gradient's share), so the gradient reads as the mobile's own
 * colour. The B96 legibility suite (recomputed with this constant) still
 * passes ≥ 4.5 contrast for every panel's text over the tint, and the
 * B134 probe measures the rendered backdrop as closer to the accent
 * than to any gradient stop, with all 16 tints distinct.
 */
export const TINT_STRENGTH = "0.75";

const SLOT_POSITIONS = Object.freeze(
  [96, 292].flatMap((top) =>
    [24, 236, 448, 660].map((left) => Object.freeze({ left, top })),
  ),
);

const ITEM_SLOT_COUNT = 6;

function allNodes(node, out = []) {
  out.push(node);
  for (const child of node.children || []) allNodes(child, out);
  return out;
}

function attrOf(node, name) {
  if (!node) return undefined;
  if (typeof node.getAttribute === "function") {
    const value = node.getAttribute(name);
    if (value !== undefined && value !== null) return value;
  }
  return node.attributes?.[name];
}

function findByAttr(root, name, value) {
  return allNodes(root).find((n) => attrOf(n, name) === value);
}

function findAllByAttr(root, name, value) {
  return allNodes(root).filter((n) => attrOf(n, name) === value);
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

/** Set a CSS custom property on a real DOM element or a fake style object. */
function setCustomProp(el, name, value) {
  if (!el || !el.style) return;
  if (typeof el.style.setProperty === "function") el.style.setProperty(name, String(value));
  else el.style[name] = String(value);
}

function heading(doc, suffix, text, sizeVar = TYPE_SCALE_VARS.sectionHead) {
  const h = doc.createElement("h2");
  h.setAttribute("id", instance.id(suffix));
  h.textContent = text;
  setStyle(h, "margin", "0 0 6px");
  setStyle(h, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
  setStyle(h, "fontWeight", String(FONT_WEIGHTS.display));
  setStyle(h, "fontSize", `var(${sizeVar})`);
  setStyle(h, "color", resolve("design.sand"));
  return h;
}

function compactButtons(root) {
  for (const node of allNodes(root)) {
    if (attrOf(node, "data-family") !== "button") continue;
    setStyle(node, "padding", "2px 4px");
    setStyle(node, "minHeight", "20px");
    setStyle(node, "fontSize", "11px");
    setStyle(node, "whiteSpace", "nowrap");
  }
}

function itemLabel(item) {
  if (item === null || item === undefined || item === "") return null;
  if (typeof item === "string") return item;
  if (typeof item === "object") {
    if (typeof item.ourName === "string") return item.ourName;
    if (typeof item.name === "string") return item.name;
  }
  return null;
}

function chatText(line) {
  if (typeof line === "string") return line;
  if (line && typeof line === "object") {
    if (typeof line.from === "string" && typeof line.text === "string") {
      return `${line.from}: ${line.text}`;
    }
    if (typeof line.text === "string") return line.text;
  }
  return "";
}

export function createReadyRoomScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const t = (key, vars) => translate(language, key, vars);
  const roomState = options.roomState ?? options.state ?? {};
  const room = createRoomScreen(roomState, {
    onIntent: options.handlers?.onIntent ?? options.onIntent,
  });
  const players = Array.isArray(roomState.players) ? roomState.players : [];
  const localSlot = Number.isInteger(roomState.localSlot) ? roomState.localSlot : 0;
  const localReady = Boolean(players[localSlot]?.ready);

  // B96: the local player's picked mobile tints the background with its OWN
  // signature accent, read from the art data (accent.mobile.<id>), never a
  // second copy in the UI. The other player's pick never reaches this value.
  const localPlayer = players[localSlot] ?? null;
  const localTypeId = Number.isInteger(localPlayer?.typeId) ? localPlayer.typeId : null;
  const localMobile =
    localTypeId === null
      ? null
      : BY_TYPE_ID[localTypeId] ?? MOBILES.find((m) => m.typeId === localTypeId) ?? null;
  const tintToken = localMobile?.accentToken ?? null;
  const tintColor = tintToken ? resolve(tintToken) : null;

  // B96: "Random" picks one of the other mobiles and emits the tankSelect
  // intent with the actually chosen typeId; the server's reply is the pick
  // the tint then reads (never a neutral while waiting).
  function randomTankTypeId() {
    const rand = typeof options.random === "function" ? options.random : Math.random;
    const pool = MOBILES.filter((m) => m.typeId !== localTypeId);
    const list = pool.length > 0 ? pool : MOBILES;
    const raw = Number(rand());
    const fraction = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
    return list[Math.floor(fraction * list.length)].typeId;
  }
  const randomTankButton = createButton({
    label: t("readyRoom.random"),
    onActivate: () => room.selectTank(randomTankTypeId()),
  });

  const turnTime =
    options.turnTime ?? roomState.turnTime ?? roomState.turnTimeSeconds ?? null;
  const items = Array.isArray(options.items)
    ? options.items
    : Array.isArray(roomState.items)
      ? roomState.items
      : [];
  const chat = Array.isArray(options.chat)
    ? options.chat
    : Array.isArray(roomState.chat)
      ? roomState.chat
      : Array.isArray(roomState.chatLines)
        ? roomState.chatLines
        : [];
  const mapId = roomState.mapId;
  const mapRow = MAPS.find((m) => m.id === mapId);
  const stageName =
    typeof options.stageName === "string"
      ? options.stageName
      : typeof roomState.stageName === "string"
        ? roomState.stageName
        : typeof roomState.map === "string"
          ? roomState.map
          : mapRow
            ? mapRow.name
            : MAPS[0].name;

  const leaveButton = createButton({
    label: t("readyRoom.leave"),
    variant: "secondary",
    onActivate: options.onLeave,
  });

  return {
    family: "screen-readyRoom",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    room,
    features: ROOM_FEATURES,
    backgroundIcon: BACKGROUND_ICON,
    tint: {
      typeId: localTypeId,
      mobileId: localMobile?.id ?? null,
      token: tintToken,
      color: tintColor,
      strength: tintColor ? TINT_STRENGTH : "0",
    },
    randomTankTypeId,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-embedded-screen": "room",
        "data-background-icon": BACKGROUND_ICON,
        "data-tint-type-id": localTypeId === null ? "" : String(localTypeId),
        "data-tint-mobile": localMobile?.id ?? "",
        "data-tint-token": tintToken ?? "",
        "data-tint-color": tintColor ?? "",
        "data-tint-strength": tintColor ? TINT_STRENGTH : "0",
      });
      setCustomProp(root, "--mjolnir-tint-color", tintColor ?? "transparent");
      setCustomProp(root, "--mjolnir-tint-strength", tintColor ? TINT_STRENGTH : "0");
      setStyle(root, "position", "relative");
      // B94: the ready room lives inside the fixed 1280 × 720 stage; its
      // height is the frame's 720, not the window's 100vh (which would
      // overflow the stage on a tall window).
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
      setStyle(barRow, "justifyContent", "space-between");
      setStyle(barRow, "alignItems", "center");
      const title = doc.createElement("h1");
      title.setAttribute("id", instance.id("heading"));
      const roomLabel =
        (typeof roomState.roomName === "string" && roomState.roomName) ||
        (typeof options.roomName === "string" && options.roomName) ||
        (roomState.roomId !== undefined && roomState.roomId !== null
          ? `Room ${roomState.roomId}`
          : t("readyRoom.roomFallback"));
      title.textContent = roomLabel;
      setStyle(title, "margin", "0");
      setStyle(title, "whiteSpace", "nowrap");
      setStyle(title, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(title, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(title, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
      setStyle(title, "color", resolve("design.sand"));
      barRow.appendChild(title);
      const teamVs = doc.createElement("span");
      teamVs.setAttribute("id", instance.id("team-vs"));
      // B73: the "Team X vs team Y" line names the room's real teams
      // (cinder vs tide), not the design's static red/violet placeholder.
      teamVs.setAttribute("data-role", "team-vs");
      teamVs.setAttribute("data-team-a", TEAM_IDS[0]);
      teamVs.setAttribute("data-team-b", TEAM_IDS[1]);
      teamVs.textContent = t("readyRoom.teamVs", {
        teamA: t(`team.${TEAM_IDS[0]}`),
        teamB: t(`team.${TEAM_IDS[1]}`),
      });
      setStyle(teamVs, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(teamVs, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      setStyle(teamVs, "color", resolve("design.sand"));
      setStyle(teamVs, "whiteSpace", "nowrap");
      setStyle(teamVs, "flexShrink", "0");
      barRow.appendChild(teamVs);
      titleBar.appendChild(barRow);
      root.appendChild(titleBar);

      // -- move B27's seven feature wrappers into the design layout --
      const roomRoot = room.render(doc);
      const rosterWrap = findByAttr(roomRoot, "data-feature", "roster");
      const tankWrap = findByAttr(roomRoot, "data-feature", "tankSelect");
      const mapWrap = findByAttr(roomRoot, "data-feature", "mapPicker");
      const teamsWrap = findByAttr(roomRoot, "data-feature", "teams");
      const changeWrap = findByAttr(roomRoot, "data-feature", "teamChange");
      const lockWrap = findByAttr(roomRoot, "data-feature", "itemLock");
      const readyWrap = findByAttr(roomRoot, "data-feature", "ready");
      for (const wrap of [rosterWrap, tankWrap, mapWrap, teamsWrap, changeWrap, lockWrap, readyWrap]) {
        if (!wrap) continue;
        setStyle(wrap, "borderTopWidth", "0px");
        setStyle(wrap, "borderRightWidth", "0px");
        setStyle(wrap, "borderBottomWidth", "0px");
        setStyle(wrap, "borderLeftWidth", "0px");
        setStyle(wrap, "padding", "0px");
        setStyle(wrap, "backgroundImage", "none");
        setStyle(wrap, "boxShadow", "none");
        setStyle(wrap, "clipPath", "none");
      }

      // -- the 4 × 2 slot grid --
      const slotsWrap = doc.createElement("div");
      slotsWrap.setAttribute("id", instance.id("slots"));
      setAttrs(slotsWrap, {
        "data-panel": "slots",
        "data-grid-cols": "4",
        "data-grid-rows": "2",
      });
      place(slotsWrap, 24, 96, 836, 380);
      setStyle(slotsWrap, "display", "grid");
      setStyle(slotsWrap, "gridTemplateColumns", "repeat(4, 200px)");
      setStyle(slotsWrap, "gridTemplateRows", "repeat(2, 184px)");
      setStyle(slotsWrap, "columnGap", "12px");
      setStyle(slotsWrap, "rowGap", "12px");
      if (rosterWrap) {
        setStyle(rosterWrap, "display", "contents");
        const roster = findByAttr(rosterWrap, "data-family", "rosterList");
        if (roster) {
          setStyle(roster, "display", "contents");
          const rowEls = allNodes(roster).filter(
            (n) => attrOf(n, "data-player-index") !== undefined,
          );
          rowEls.forEach((row, index) => {
            const player = players[index] ?? {};
            const team = player.team === "tide" ? "tide" : "cinder";
            const slotIndex = Number(attrOf(row, "data-player-index"));
            setAttrs(row, {
              "data-ready-slot": "occupied",
              "data-slot-index": String(slotIndex),
              "data-team": team,
            });
            setStyle(row, "position", "relative");
            setStyle(row, "width", "200px");
            setStyle(row, "height", "184px");
            setStyle(row, "boxSizing", "border-box");
            setStyle(row, "padding", "12px 18px");
            setStyle(row, "margin", "0");
            setStyle(row, "listStyle", "none");
            setStyle(
              row,
              "backgroundImage",
              `linear-gradient(${resolve("ui.warmMid")}, ${resolve("design.ember")} 55%, ${resolve("design.sun")})`,
            );
            setStyle(row, "color", resolve("design.night"));
            setStyle(row, "borderTopColor", resolve("design.ember"));
            setStyle(row, "borderTopStyle", "solid");
            setStyle(row, "borderTopWidth", "3px");
            setStyle(row, "borderRightWidth", "0px");
            setStyle(row, "borderBottomWidth", "0px");
            setStyle(row, "borderLeftWidth", "0px");
            setStyle(row, "clipPath", PANEL_POLYGON);
            setStyle(row, "overflow", "hidden");

            const nameEl = allNodes(row).find((n) => /-name$/.test(n.id || ""));
            if (nameEl) {
              setStyle(nameEl, "display", "none");
            }
            const readyEl = allNodes(row).find((n) => /-ready$/.test(n.id || ""));
            if (readyEl) {
              readyEl.textContent = player.ready
                ? t("readyRoom.ready")
                : t("readyRoom.waiting");
              setStyle(readyEl, "position", "absolute");
              setStyle(readyEl, "right", "18px");
              setStyle(readyEl, "bottom", "12px");
              setStyle(readyEl, "zIndex", "3");
              setStyle(readyEl, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
              setStyle(readyEl, "fontSize", "13px");
              setStyle(readyEl, "color", resolve("design.sand"));
            }
            const plate = allNodes(row).find((n) => /-team$/.test(n.id || ""));
            if (plate) {
              plate.textContent = String(player.name ?? "");
              setAttrs(plate, {
                "data-team-plate": "true",
                "data-team": team,
              });
              setStyle(plate, "position", "absolute");
              setStyle(plate, "left", "0");
              setStyle(plate, "right", "0");
              setStyle(plate, "bottom", "0");
              setStyle(plate, "padding", "10px 18px");
              setStyle(plate, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
              setStyle(plate, "fontWeight", "700");
              setStyle(plate, "fontSize", "14px");
              setStyle(plate, "color", resolve("design.sand"));
              setStyle(
                plate,
                "backgroundColor",
                resolve(team === "tide" ? "design.teamViolet" : "design.teamRed"),
              );
            }
            const typeId = Number.isInteger(player.typeId)
              ? player.typeId
              : MOBILES[index % MOBILES.length].typeId;
            const mobile = BY_TYPE_ID[typeId] ?? MOBILES[index % MOBILES.length];
            const svg = renderMobileRig(doc, mobile, { facing: "forward" });
            setAttrs(svg, {
              "data-role": "slot-mobile",
              "data-mobile-id": mobile.id,
              class: "idle",
            });
            setStyle(svg, "position", "absolute");
            setStyle(svg, "left", "35px");
            setStyle(svg, "top", "24px");
            setStyle(svg, "width", "120px");
            setStyle(svg, "height", "auto");
            setStyle(svg, "overflow", "visible");
            row.appendChild(svg);
          });
        }
        slotsWrap.appendChild(rosterWrap);
      }
      // Empty slots complete the 4 × 2 grid from the server's count.
      for (let index = players.length; index < 8; index += 1) {
        const empty = doc.createElement("div");
        empty.setAttribute("id", instance.id(`slot-empty-${index}`));
        setAttrs(empty, {
          "data-ready-slot": "empty",
          "data-slot-index": String(index),
        });
        setStyle(empty, "width", "200px");
        setStyle(empty, "height", "184px");
        setStyle(empty, "boxSizing", "border-box");
        setStyle(empty, "padding", "12px 18px");
        setStyle(empty, "backgroundColor", resolve("design.night"));
        setStyle(empty, "color", resolve("design.sand"));
        setStyle(empty, "borderTopColor", resolve("design.ember"));
        setStyle(empty, "borderTopStyle", "solid");
        setStyle(empty, "borderTopWidth", "3px");
        setStyle(empty, "clipPath", PANEL_POLYGON);
        const open = doc.createElement("span");
        open.setAttribute("id", instance.id(`slot-empty-${index}-label`));
        open.textContent = `${t("readyRoom.open")} · ${t("readyRoom.waiting")}`;
        setStyle(open, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(open, "fontSize", "13px");
        setStyle(open, "color", resolve("design.sand"));
        empty.appendChild(open);
        slotsWrap.appendChild(empty);
      }
      root.appendChild(slotsWrap);

      // -- stage panel (with the map picker moved in) --
      const stagePanel = doc.createElement("section");
      stagePanel.setAttribute("id", instance.id("stage-panel"));
      stagePanel.setAttribute("data-panel", "stage");
      cutPaper(stagePanel);
      place(stagePanel, 876, 96, 380, 200);
      const stageTitle = heading(doc, "stage-title", t("readyRoom.stage", { stage: stageName }));
      setStyle(stageTitle, "margin", "0 0 4px");
      stagePanel.appendChild(stageTitle);
      const thumb = doc.createElement("div");
      thumb.setAttribute("id", instance.id("stage-thumbnail"));
      thumb.setAttribute("data-role", "stage-thumbnail");
      setStyle(thumb, "height", "50px");
      setStyle(thumb, "backgroundColor", resolve("design.sky"));
      setStyle(thumb, "clipPath", PANEL_POLYGON);
      stagePanel.appendChild(thumb);
      if (mapWrap) {
        setStyle(mapWrap, "display", "flex");
        setStyle(mapWrap, "flexWrap", "wrap");
        setStyle(mapWrap, "alignItems", "flex-start");
        setStyle(mapWrap, "gap", "3px");
        setStyle(mapWrap, "marginTop", "4px");
        compactButtons(mapWrap);
        stagePanel.appendChild(mapWrap);
      }
      root.appendChild(stagePanel);

      // -- mobile + items panel (with the tank select moved in) --
      const mobilePanel = doc.createElement("section");
      mobilePanel.setAttribute("id", instance.id("mobile-panel"));
      mobilePanel.setAttribute("data-panel", "mobile");
      cutPaper(mobilePanel);
      place(mobilePanel, 876, 308, 380, 200);
      mobilePanel.appendChild(
        heading(doc, "mobile-title", t("readyRoom.yourMobile")),
      );
      if (tankWrap) {
        setStyle(tankWrap, "display", "grid");
        setStyle(tankWrap, "gridTemplateColumns", "repeat(4, 1fr)");
        setStyle(tankWrap, "gap", "3px");
        setStyle(tankWrap, "marginTop", "2px");
        // B96: the design's Random choice, alongside the 16 mobiles.
        const randomOption = doc.createElement("div");
        randomOption.setAttribute("id", instance.id("tank-random"));
        setAttrs(randomOption, {
          "data-role": "tank-random",
          "data-tank-option": "random",
        });
        setStyle(randomOption, "gridColumn", "1 / -1");
        randomOption.appendChild(randomTankButton.render(doc));
        tankWrap.appendChild(randomOption);
        compactButtons(tankWrap);
        mobilePanel.appendChild(tankWrap);
      }
      root.appendChild(mobilePanel);

      // -- chat panel --
      const chatPanel = doc.createElement("section");
      chatPanel.setAttribute("id", instance.id("chat-panel"));
      chatPanel.setAttribute("data-panel", "chat");
      cutPaper(chatPanel);
      place(chatPanel, 24, 494, 600, 206);
      chatPanel.appendChild(heading(doc, "chat-title", t("readyRoom.chat")));
      const log = doc.createElement("div");
      log.setAttribute("id", instance.id("chat-log"));
      setStyle(log, "maxHeight", "128px");
      setStyle(log, "overflowY", "auto");
      if (chat.length === 0) {
        const none = doc.createElement("p");
        none.setAttribute("id", instance.id("chat-empty"));
        none.textContent = t("readyRoom.noChat");
        setStyle(none, "color", resolve("design.sand"));
        log.appendChild(none);
      }
      chat.forEach((line, index) => {
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`chat-line-${index}`));
        row.textContent = chatText(line);
        setStyle(row, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(row, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(row, "color", resolve("design.sand"));
        setStyle(row, "padding", "2px 0");
        log.appendChild(row);
      });
      chatPanel.appendChild(log);
      root.appendChild(chatPanel);

      // -- turn-time panel --
      const turnPanel = doc.createElement("section");
      turnPanel.setAttribute("id", instance.id("turn-time-panel"));
      turnPanel.setAttribute("data-panel", "turn-time");
      cutPaper(turnPanel);
      place(turnPanel, 636, 494, 224, 206);
      turnPanel.appendChild(
        heading(doc, "turn-time-title", t("readyRoom.turnTime")),
      );
      const turnValue = doc.createElement("p");
      turnValue.setAttribute("id", instance.id("turn-time-value"));
      turnValue.setAttribute("data-role", "turn-time-value");
      const turnText =
        turnTime === null || turnTime === undefined
          ? "—"
          : typeof turnTime === "number"
            ? t("readyRoom.seconds", { seconds: turnTime })
            : String(turnTime);
      turnValue.setAttribute("data-turn-time", String(turnTime ?? ""));
      turnValue.textContent = turnText;
      setStyle(turnValue, "margin", "0");
      setStyle(turnValue, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(turnValue, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(turnValue, "fontSize", `var(${TYPE_SCALE_VARS.sectionHead})`);
      setStyle(turnValue, "color", resolve("design.sun"));
      turnPanel.appendChild(turnValue);
      if (teamsWrap) {
        setStyle(teamsWrap, "gridTemplateColumns", "1fr 1fr");
        setStyle(teamsWrap, "gap", "6px");
        setStyle(teamsWrap, "marginTop", "6px");
        for (const node of allNodes(teamsWrap)) {
          if (node === teamsWrap) continue;
          if (node.tagName === "DIV") {
            setStyle(node, "display", "flex");
            setStyle(node, "flexDirection", "column");
            setStyle(node, "gap", "2px");
          } else {
            setStyle(node, "fontSize", "11px");
            setStyle(node, "lineHeight", "1.25");
          }
        }
        turnPanel.appendChild(teamsWrap);
      }
      if (changeWrap) {
        setStyle(changeWrap, "display", "flex");
        setStyle(changeWrap, "flexWrap", "wrap");
        setStyle(changeWrap, "gap", "4px");
        setStyle(changeWrap, "marginTop", "4px");
        compactButtons(changeWrap);
        // B73: the team control shows the player's own team as selected —
        // the selected control wears the team's plate colour, the other one
        // stays a dark secondary.
        for (const node of allNodes(changeWrap)) {
          const team = attrOf(node, "data-team-control");
          if (!team) continue;
          const selected = attrOf(node, "data-selected") === "true";
          const plateToken = team === "tide" ? "design.teamViolet" : "design.teamRed";
          setStyle(node, "borderStyle", "solid");
          setStyle(node, "borderWidth", "1px");
          if (selected) {
            setTokenStyle(node, "backgroundColor", plateToken);
            setTokenStyle(node, "color", "design.sand");
            setTokenStyle(node, "borderColor", "design.sand");
          } else {
            setTokenStyle(node, "backgroundColor", "design.night");
            setTokenStyle(node, "color", "design.sand");
            setTokenStyle(node, "borderColor", plateToken);
          }
        }
        turnPanel.appendChild(changeWrap);
      }
      root.appendChild(turnPanel);

      // -- items strip (with the item lock moved in) --
      const itemsPanel = doc.createElement("section");
      itemsPanel.setAttribute("id", instance.id("items-panel"));
      itemsPanel.setAttribute("data-panel", "items");
      cutPaper(itemsPanel);
      place(itemsPanel, 24, 586, 600, 114);
      setStyle(itemsPanel, "zIndex", "2");
      const itemsTitle = heading(
        doc,
        "items-title",
        t("readyRoom.items", { count: ITEM_SLOT_COUNT }),
      );
      setStyle(itemsTitle, "margin", "0 0 2px");
      itemsPanel.appendChild(itemsTitle);
      const strip = doc.createElement("div");
      strip.setAttribute("id", instance.id("items-strip"));
      setStyle(strip, "display", "flex");
      setStyle(strip, "gap", "6px");
      setStyle(strip, "marginTop", "4px");
      for (let index = 0; index < ITEM_SLOT_COUNT; index += 1) {
        const label = itemLabel(items[index]);
        const slot = doc.createElement("div");
        slot.setAttribute("id", instance.id(`item-slot-${index}`));
        setAttrs(slot, {
          "data-item-slot": String(index),
          "data-item-name": label ?? "",
        });
        slot.textContent = label ?? t("readyRoom.emptyItem");
        setStyle(slot, "width", "86px");
        setStyle(slot, "height", "40px");
        setStyle(slot, "boxSizing", "border-box");
        setStyle(slot, "display", "flex");
        setStyle(slot, "alignItems", "center");
        setStyle(slot, "justifyContent", "center");
        setStyle(slot, "backgroundColor", resolve("design.sand"));
        setStyle(slot, "color", resolve("design.night"));
        setStyle(slot, "clipPath", PANEL_POLYGON);
        setStyle(slot, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(slot, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(slot, "fontSize", "11px");
        strip.appendChild(slot);
      }
      itemsPanel.appendChild(strip);
      if (lockWrap) {
        setStyle(lockWrap, "position", "absolute");
        setStyle(lockWrap, "right", "18px");
        setStyle(lockWrap, "top", "6px");
        compactButtons(lockWrap);
        itemsPanel.appendChild(lockWrap);
      }
      root.appendChild(itemsPanel);

      // -- ready (commit) and leave (secondary) --
      if (readyWrap) {
        place(readyWrap, 876, 520, 380, 110);
        const buttons = allNodes(readyWrap).filter(
          (n) => attrOf(n, "data-family") === "button",
        );
        const readyBtn = buttons.find((n) => /Ready/i.test(n.textContent || "")) ?? buttons[0];
        const startBtn = buttons.find((n) => /Start match/.test(n.textContent || ""));
        if (readyBtn) {
          setStyle(readyBtn, "position", "absolute");
          setStyle(readyBtn, "left", "0");
          setStyle(readyBtn, "top", "0");
          setStyle(readyBtn, "width", "380px");
          setStyle(readyBtn, "height", "70px");
          setStyle(readyBtn, "fontSize", `var(${TYPE_SCALE_VARS.headline})`);
          setStyle(readyBtn, "padding", "6px 18px");
        }
        if (startBtn) {
          setStyle(startBtn, "position", "absolute");
          setStyle(startBtn, "left", "0");
          setStyle(startBtn, "top", "76px");
          setStyle(startBtn, "width", "380px");
          setStyle(startBtn, "height", "34px");
          setStyle(startBtn, "padding", "2px 12px");
          setStyle(startBtn, "fontSize", "13px");
        }
        root.appendChild(readyWrap);
      }
      const leave = leaveButton.render(doc);
      leave.setAttribute("data-action", "leave");
      place(leave, 876, 642, 380, 56);
      root.appendChild(leave);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createReadyRoomScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createReadyRoomScreen, createScreen };
