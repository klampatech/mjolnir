// client/ui/hud.js
//
// Owned by: B26 — the HUD and the aim widget's arrangement. B45 arranged
// the battle frame's instruments the way the original battle frame
// arranges the same server-owned information: the TANK PANEL (the
// mobile's portrait, the HP/shield bars, the delay cells and the item
// slots), the WIND DIAL with its speed, the TURN ORDER with each player's
// bar, and the AIM GAUGES (the angle arc, the power bar, Fire) along the
// bottom.
//
// The HUD is NOT the source of truth for anything the server owns
// (spec.md §1: "The turn counter comes from the packet, not the client";
// "Two per-turn shot parameters are seeded from the packet, not the
// client"). It reads the turn counter, the delay, the wind and the
// forecast from the state it is given and renders them exactly; it never
// computes an authoritative value of its own. The delay readout shows the
// value the authoritative delay function produced (itemTerm included —
// spec.md §2); the wind dial shows the wind's signed force and direction
// and is the audio-off path for the wind (B07), so it is never merely
// decorative.
//
// B05 owns the components (bars, slots); B26 owns the arrangement and
// the data binding. The kit components are imported statically — they
// are pure, side-effect-free, in-repo modules; the guarded dynamic-import
// contract belongs to the optional renderer modules B23 owns.
//
// One owner per DOM id (PLAN.md §3): HUD-owned ids are namespaced
// `ui-hud-<n>-…`; the kit children keep their own family namespaces
// (`ui-valueBar-<n>`, `ui-itemSlot-<n>`), and the aim widget its own
// (`ui-aim-<n>-…`). Every id has exactly one owning module.
//
// The presentation is deterministic: no clock, no random source, no
// network, no wall-clock branch. The turn timer counts ticks, not time.

import { mobileByTypeId } from "../../shared/protocol.js";
import {
  TICK_HZ,
  TURN_WINDOW_TICKS,
  isTimeWarningTick,
} from "../../shared/turn.js";
import { weatherEffect } from "../../shared/weather.js";
import { BY_TYPE_ID } from "../../art/src/mobiles/index.js";
import { renderMobileRig } from "../../art/src/mobiles/rig.js";
import { resolve } from "../../art/src/palette.js";
import { UI_ICON_BY_ID } from "../../art/src/ui-icons/index.js";
import { renderIcon } from "./icon.js";
import { createValueBar, VALUE_BAR_PRESETS } from "../../art/src/ui/valueBar.js";
import { createItemSlot } from "../../art/src/ui/itemSlot.js";
import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/base.js";
import { createAimWidget } from "./aim.js";
import {
  DEFAULT_MOUSE_SPEED,
  DEFAULT_SHOOTING_MODE,
} from "../../art/src/ui/preferences.js";
import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PANEL_POLYGON,
  TYPE_SCALE_VARS,
} from "../../art/src/ui/design.js";

/**
 * The HUD's element registry — exactly the eight named elements, in
 * order (criterion 1). Each is present in the rendered output as an
 * element carrying `data-element="<key>"`.
 */
export const HUD_ELEMENTS = Object.freeze([
  "windGauge",
  "delayReadout",
  "hpBar",
  "shieldBar",
  "turnTimer",
  "itemBar",
  "forecastStrip",
  "aimWidget",
]);

const COS_EPSILON = 1e-9;
const SVG_NS = "http://www.w3.org/2000/svg";
const DELAY_CELL_COUNT = 10;
const DELAY_RANGE_MAX = VALUE_BAR_PRESETS.delay.range.max;
// B82: the turn timer shows a low-time warning during the last five seconds
// before the window expires (the spec's tick-400 warning stays data-warning).
const TIME_WARNING_SECONDS = 5;
const TIME_WARNING_TICKS = TIME_WARNING_SECONDS * TICK_HZ;
// B88: the B69 mobile draw box in world coordinates — the 64×48 viewBox at
// MOBILE_RENDER_SCALE (2.5) is 160×120 px, its top at anchor y − 100.
// The mobile label is anchored to that box instead of a fixed sky position.
const MOBILE_DRAW_WIDTH = 160;
const MOBILE_DRAW_TOP_OFFSET = -100;
const MOBILE_LABEL_WIDTH = 130;
const MOBILE_LABEL_HEIGHT = 48;
const MOBILE_LABEL_GAP = 6;
const MOBILE_LABEL_STEM_HEIGHT = 28;

function svgElement(doc, tag) {
  if (typeof doc.createElementNS === "function") {
    return doc.createElementNS(SVG_NS, tag);
  }
  return doc.createElement(tag);
}

/**
 * The wind's signed horizontal force: force 0..26 (spec.md §8.3) with
 * the sign of its horizontal component (angle 0 = right, 180 = left,
 * 90 = straight up with no horizontal component). This is the gauge's
 * readout — the wind value from the authoritative state, signed by its
 * direction. The gauge is the audio-off path for the wind (B07), so it
 * always shows the state's value, never a decoration.
 */
export function signedWindForce(wind) {
  const force = wind?.force ?? 0;
  const angle = wind?.angle ?? 0;
  if (force === 0) return 0;
  const cos = Math.cos((angle * Math.PI) / 180);
  if (cos > COS_EPSILON) return force;
  if (cos < -COS_EPSILON) return -force;
  return 0; // vertical: no horizontal component
}

/** The gauge's direction label for a wind state. */
export function windDirection(wind) {
  const signed = signedWindForce(wind);
  return signed > 0 ? "right" : signed < 0 ? "left" : "calm";
}

function resolveMobile(mobile) {
  if (typeof mobile === "number") return mobileByTypeId(mobile);
  if (mobile && Number.isInteger(mobile.typeId)) {
    // Always resolve through the loaded table so a forged row cannot
    // change the authoritative HP/shield maxima.
    return mobileByTypeId(mobile.typeId);
  }
  throw new TypeError("hud: mobile must be a typeId or a mobile row");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function panelStyle(panel, extra = {}) {
  // B57 design: the battle instruments are cut-paper panels in the battle
  // ink palette (design §8.5 / §9). Colours resolve from the palette tokens.
  setStyle(
    panel,
    "backgroundColor",
    `color-mix(in srgb, ${resolve("ui.battleInk")} 93%, transparent)`,
  );
  setTokenStyle(panel, "borderTopColor", "design.ember");
  setStyle(panel, "borderTopStyle", "solid");
  setStyle(panel, "borderTopWidth", "3px");
  setStyle(panel, "borderRightWidth", "0px");
  setStyle(panel, "borderBottomWidth", "0px");
  setStyle(panel, "borderLeftWidth", "0px");
  setStyle(panel, "borderRadius", "0px");
  setStyle(panel, "padding", "8px 12px");
  setStyle(panel, "boxSizing", "border-box");
  setStyle(panel, "boxShadow", "none");
  setStyle(panel, "backgroundImage", "none");
  setStyle(panel, "clipPath", PANEL_POLYGON);
  setStyle(panel, "color", resolve("ui.battlePaper"));
  setStyle(panel, "pointerEvents", "auto");
  for (const [key, value] of Object.entries(extra)) setStyle(panel, key, value);
  return panel;
}

function insetStyle(panel, extra = {}) {
  panelStyle(panel, extra);
  setStyle(panel, "padding", "12px 18px");
  return panel;
}

/**
 * Create the HUD over the state it is given. Every authoritative value
 * (turn, delay, wind, forecast) is read from `state` — never computed
 * here. Missing fields render as their empty state (gauge 0/calm, delay
 * 0, timer at the window start, empty item bar, empty strip); a present
 * field is rendered exactly as given.
 *
 * @param {object} state - { mobile, shot, angle, tick, turn, delay,
 *   wind: { force, angle }, item, forecast: [active, next, next, next] }
 */
export function createHud(state = {}, handlers = {}) {
  const {
    mobile,
    shot = "S1",
    angle = 0,
    power = 60,
    tick = 0,
    turn = 0,
    delay = 0,
    wind = { force: 0, angle: 0 },
    item = null,
    items = null,
    itemId = null,
    forecast = null,
    players = [],
    activeSlot = null,
    turnOrder = null,
    selfSlot = null,
    shotDelays = null,
    mobileAnchor = null,
    holdStartMs = null,
    shootingMode = DEFAULT_SHOOTING_MODE,
    mouseSpeed = DEFAULT_MOUSE_SPEED,
    // B129: whether the server's active slot is the local player's own.
    isMyTurn = true,
    source = "state",
  } = state;
  const {
    onAimChange = null,
    onFire = null,
    onItemSelect = null,
    onShotSelect = null,
    onHoldStart = null,
  } = handlers;

  const row = resolveMobile(mobile);
  const signedWind = signedWindForce(wind);
  const hasShield = Number.isInteger(row.shield) && row.shield > 0;
  const shieldValue = state.shield ?? 0;
  const remainingTicks = Math.max(0, TURN_WINDOW_TICKS - tick);
  const warn = isTimeWarningTick(tick);
  // B82: the warning state the player sees while the window is still
  // running out (the final five seconds, before the tick-400 expiry warning).
  const timeWarning = remainingTicks > 0 && remainingTicks <= TIME_WARNING_TICKS;
  const entries = Array.isArray(forecast) ? forecast : null;

  // The component instances are created ONCE, at factory time, with the
  // state bound; render() only draws them. Re-rendering the same HUD
  // therefore reproduces the same id namespace — no duplicate ids.
  const aim = createAimWidget({
    mobile,
    shot,
    angle,
    power,
    holdStartMs,
    itemId,
    shootingMode,
    mouseSpeed,
    isMyTurn,
    onAimChange,
    onFire,
    onHoldStart,
  });
  const windBar = createValueBar({ kind: "wind", value: signedWind });
  const hpBarComp = createValueBar({ kind: "hp", value: state.hp ?? row.hp, max: row.hp });
  const shieldBarComp = hasShield
    ? createValueBar({ kind: "shield", value: shieldValue, max: row.shield })
    : null;
  const itemSlot =
    item !== null && item !== undefined ? createItemSlot({ item }) : null;
  const slotItems = Array.isArray(items)
    ? items
    : item !== null && item !== undefined
      ? [item]
      : [];
  const slotItemCount = slotItems.length;

  const instance = createInstance("hud");
  const tokens = deepFreeze({
    text: "ui.battlePaper",
    absent: "ui.battleDeep",
    panelEdge: "ui.battleDeep",
    activeEdge: "ui.battleSignal",
    hpFill: "ui.battlePaper",
    barTrack: "ui.battleDeep",
    ink: "ui.battleInk",
    paper: "ui.battlePaper",
    deep: "ui.battleDeep",
    signal: "ui.battleSignal",
    ember: "design.ember",
    night: "design.night",
    sand: "design.sand",
    sun: "design.sun",
    rule: "ui.rule",
  });

  // Turn-order display order: the server's order when supplied (slot
  // numbers), otherwise the server's player list order. Never a local sort.
  const playerList = Array.isArray(players) ? players : [];
  const serverOrder = Array.isArray(turnOrder) ? turnOrder : null;
  const orderedPlayers = serverOrder && serverOrder.length > 0
    ? [...playerList].sort((a, b) => {
        const ai = serverOrder.indexOf(a?.slot ?? 0);
        const bi = serverOrder.indexOf(b?.slot ?? 0);
        return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi);
      })
    : [...playerList];

  // B74: the local player's own delay cell — the value every other row's
  // relative display is measured against. Boot tracks the local player's
  // slot (`selfSlot`); when it is absent or matches no player there is no
  // "you" to compare against and every row renders its own absolute
  // delay, as before.
  const selfPlayer = playerList.find((player) => player?.slot === selfSlot);
  const selfDelay = selfPlayer ? selfPlayer.delay : null;

  const delayFraction = clamp(
    Number.isFinite(delay) ? delay / DELAY_RANGE_MAX : 0,
    0,
    1,
  );
  const filledDelayCells = Math.min(
    DELAY_CELL_COUNT,
    Math.max(0, Math.ceil(delayFraction * DELAY_CELL_COUNT)),
  );

  return deepFreeze({
    family: "hud",
    namespace: instance.namespace,
    rootId: instance.rootId,
    // B115: the live aim widget (its charge loop and release), so the
    // shell can drive the hold from the keyboard/pointer without
    // re-reading the DOM.
    aim,
    registry: HUD_ELEMENTS,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, {
        "data-family": "hud",
        "data-source": source,
        "data-turn": String(turn),
        "data-tick": String(tick),
        "data-active-slot": activeSlot === null || activeSlot === undefined ? "" : String(activeSlot),
        // B129: whose turn it is, and whether the local player owns it.
        "data-self-slot": Number.isInteger(selfSlot) ? String(selfSlot) : "",
        "data-is-my-turn": String(isMyTurn),
      });
      // The HUD is an overlay inside the battle stage: panels take pointer
      // input, the gaps between them do not.
      setStyle(root, "position", "absolute");
      setStyle(root, "left", "0");
      setStyle(root, "top", "0");
      setStyle(root, "width", "100%");
      setStyle(root, "height", "100%");
      setStyle(root, "display", "block");
      setStyle(root, "padding", "0");
      setStyle(root, "pointerEvents", "none");

      // ── a panel helper (every panel is one of the HUD's instruments) ──
      const makePanel = (suffix, instrument, extra = {}) => {
        const panel = makeElement(target, "div", instance.id(suffix));
        setAttrs(panel, {
          "data-instrument": instrument,
          "data-role": instrument,
        });
        panelStyle(panel, extra);
        return panel;
      };

      // ── the moon panel (24, 16) 220 × 90 ──
      const moonPanel = makePanel("moonPanel", "moon-panel", {
        position: "absolute",
        left: "24px",
        top: "16px",
        width: "220px",
        height: "90px",
      });
      moonPanel.setAttribute("data-panel", "moon");
      const moonRow = makeElement(target, "div", instance.id("moon-label"));
      setAttrs(moonRow, {
        "data-role": "moon-label",
        "data-turn": String(turn),
      });
      const moonData = state.moon && typeof state.moon === "object" ? state.moon : null;
      moonRow.textContent =
        (moonData && typeof moonData.label === "string" && moonData.label) ||
        (typeof state.moonLabel === "string" && state.moonLabel) ||
        "Moon disk";
      setStyle(moonRow, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(moonRow, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(moonRow, "fontSize", "18px");
      setStyle(moonRow, "color", resolve("design.sand"));
      setStyle(moonRow, "marginBottom", "2px");
      moonPanel.appendChild(moonRow);
      const moonShiftsValue =
        moonData?.shiftsIn ??
        moonData?.shifts ??
        state.moonShiftsIn ??
        state.moonShifts ??
        null;
      // B76: the moon panel shows the number of turns until the moon shifts,
      // or states plainly that there is none — never an em-dash.
      const moonShiftsText =
        moonShiftsValue === null
          ? "No moon shift"
          : `Shifts in ${moonShiftsValue} turns`;
      const moonShifts = makeElement(
        target,
        "div",
        instance.id("moon-shifts"),
        moonShiftsText,
      );
      setAttrs(moonShifts, {
        "data-role": "moon-shifts",
        "data-shifts": moonShiftsValue === null ? "" : String(moonShiftsValue),
        "data-turn": String(turn),
      });
      setStyle(moonShifts, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(moonShifts, "fontSize", "13px");
      setStyle(moonShifts, "color", resolve("design.sand"));
      moonPanel.appendChild(moonShifts);

      const strip = makeElement(target, "div", instance.id("forecastStrip"));
      setAttrs(strip, {
        "data-element": "forecastStrip",
        "data-empty": String(entries === null),
        "data-length": String(entries ? entries.length : 0),
      });
      setStyle(strip, "fontSize", "10px");
      setStyle(strip, "marginTop", "2px");
      if (entries) {
        entries.forEach((effectId, index) => {
          const effect = weatherEffect(effectId);
          const entry = makeElement(
            target,
            "span",
            instance.id(`forecast${index}`),
            effect.ourName,
          );
          setAttrs(entry, {
            "data-forecast-entry": String(index),
            "data-active": String(index === 0),
            "data-effect-id": effect.id,
          });
          setTokenStyle(entry, "color", "design.sand");
          strip.appendChild(entry);
        });
      }
      moonPanel.appendChild(strip);
      root.appendChild(moonPanel);

      // ── the turn timer panel (1100, 16) 156 × 90 ──
      const timerPanel = makePanel("timerPanel", "timer-panel", {
        position: "absolute",
        left: "1100px",
        top: "16px",
        width: "156px",
        height: "90px",
      });
      timerPanel.setAttribute("data-panel", "timer");
      const remainingSeconds = remainingTicks / TICK_HZ;
      // B82: the displayed seconds count down once per second — 0:20 stays
      // until one whole second has elapsed (ceil), then 0:19, ... 0:00.
      const remainingWholeSeconds = Math.ceil(remainingSeconds);
      const timerMinutes = Math.floor(remainingWholeSeconds / 60);
      const timerSeconds = remainingWholeSeconds % 60;
      const timerText = `${timerMinutes}:${String(timerSeconds).padStart(2, "0")}`;
      const turnTimer = makeElement(
        target,
        "div",
        instance.id("turnTimer"),
        timerText,
      );
      setAttrs(turnTimer, {
        "data-element": "turnTimer",
        "data-turn": String(turn),
        "data-tick": String(tick),
        "data-remaining-ticks": String(remainingTicks),
        "data-remaining-seconds": String(remainingTicks / TICK_HZ),
        "data-remaining-whole-seconds": String(remainingWholeSeconds),
        "data-warning": String(warn),
        "data-time-warning": String(timeWarning),
        "data-warning-state": warn ? "expired" : timeWarning ? "warning" : "none",
      });
      setStyle(turnTimer, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(turnTimer, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(turnTimer, "fontSize", "36px");
      setStyle(turnTimer, "lineHeight", "1");
      setStyle(turnTimer, "color", resolve(warn || timeWarning ? "accent.danger" : "design.sun"));
      setStyle(turnTimer, "marginBottom", "10px");
      timerPanel.appendChild(turnTimer);
      const turnReadout = makeElement(
        target,
        "div",
        instance.id("turn"),
        `Turn ${turn}`,
      );
      setAttrs(turnReadout, {
        "data-role": "turn",
        "data-turn": String(turn),
        "data-source": source,
      });
      setStyle(turnReadout, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(turnReadout, "fontSize", "11px");
      setStyle(turnReadout, "color", resolve("design.sand"));
      timerPanel.appendChild(turnReadout);
      root.appendChild(timerPanel);

      // ── the mobile label: attached to the active mobile's drawn box ──
      // B88: when the render state names the active mobile's position, the
      // plate sits directly above that mobile's silhouette with a short
      // stem, instead of floating at a fixed point in the sky.
      const anchorX = Number.isFinite(mobileAnchor?.x) ? mobileAnchor.x : null;
      const anchorY = Number.isFinite(mobileAnchor?.y) ? mobileAnchor.y : null;
      const labelAttached = anchorX !== null && anchorY !== null;
      let labelLeft = 270;
      let labelTop = 180;
      if (labelAttached) {
        const mobileTop = anchorY + MOBILE_DRAW_TOP_OFFSET;
        const mobileCenter = anchorX + MOBILE_DRAW_WIDTH / 2;
        labelLeft = Math.round(
          clamp(
            mobileCenter - MOBILE_LABEL_WIDTH / 2,
            8,
            1280 - MOBILE_LABEL_WIDTH - 8,
          ),
        );
        labelTop = Math.round(
          clamp(
            mobileTop - MOBILE_LABEL_HEIGHT - MOBILE_LABEL_GAP,
            8,
            720 - MOBILE_LABEL_HEIGHT - 8,
          ),
        );
      }
      const mobileLabel = makePanel("mobileLabel", "mobile-label", {
        position: "absolute",
        left: `${labelLeft}px`,
        top: `${labelTop}px`,
        width: `${MOBILE_LABEL_WIDTH}px`,
        height: `${MOBILE_LABEL_HEIGHT}px`,
        padding: "8px 12px",
      });
      mobileLabel.setAttribute("data-panel", "mobile-label");
      if (labelAttached) {
        setAttrs(mobileLabel, {
          "data-attached": "true",
          "data-anchor-x": String(anchorX),
          "data-anchor-y": String(anchorY),
          "data-anchor-facing": String(mobileAnchor?.facing ?? ""),
        });
      }
      root.appendChild(mobileLabel);
      if (labelAttached) {
        const labelStem = makeElement(
          target,
          "div",
          instance.id("mobileLabelStem"),
        );
        setAttrs(labelStem, {
          "data-role": "mobile-label-stem",
          "aria-hidden": "true",
        });
        setStyle(labelStem, "position", "absolute");
        setStyle(labelStem, "left", `${labelLeft + MOBILE_LABEL_WIDTH / 2 - 1}px`);
        setStyle(labelStem, "top", `${labelTop + MOBILE_LABEL_HEIGHT}px`);
        setStyle(labelStem, "width", "2px");
        setStyle(labelStem, "height", `${MOBILE_LABEL_STEM_HEIGHT}px`);
        setStyle(labelStem, "backgroundColor", resolve("design.ember"));
        setStyle(labelStem, "pointerEvents", "none");
        root.appendChild(labelStem);
      }

      // ── the chat line (360, 478) 330 × 48 ──
      const chatLines = Array.isArray(state.chatLines)
        ? state.chatLines
        : Array.isArray(state.chat)
          ? state.chat
          : typeof state.chatLine === "string"
            ? [state.chatLine]
            : typeof state.lastChat === "string"
              ? [state.lastChat]
              : [];
      const lastChat = chatLines.length > 0 ? chatLines[chatLines.length - 1] : null;
      const chatLineText = typeof lastChat === "string"
        ? lastChat
        : lastChat && typeof lastChat === "object"
          ? (typeof lastChat.from === "string" && typeof lastChat.text === "string"
              ? `${lastChat.from}: ${lastChat.text}`
              : String(lastChat.text ?? ""))
          : "No chat yet";
      const chatLine = makePanel("chatLine", "chat-line", {
        position: "absolute",
        left: "360px",
        top: "478px",
        width: "330px",
        height: "48px",
        padding: "10px 14px",
      });
      chatLine.setAttribute("data-panel", "chat-line");
      chatLine.setAttribute("data-role", "chat-line");
      chatLine.setAttribute("data-line-count", String(chatLines.length));
      chatLine.setAttribute("tabindex", "0");
      chatLine.textContent = chatLineText;
      // B76: the chat line is never an opaque box over the battlefield — its
      // background is transparent so the scene shows through.
      setStyle(chatLine, "backgroundColor", "transparent");
      setStyle(chatLine, "backgroundImage", "none");
      setStyle(chatLine, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(chatLine, "fontSize", "13px");
      setStyle(chatLine, "color", resolve("design.sand"));
      chatLine.addEventListener("keydown", (event) => {
        if (event && event.key === "Enter" && typeof handlers.onChatSend === "function") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          handlers.onChatSend({ angle, power });
        }
      });
      root.appendChild(chatLine);

      // ── the tank panel: portrait, HP/shield, delay cells, item slots ──
      // B77: the power panel moves right to 640 so the 344px angle gauge
      // (286..630) does not sit under it — the clamp track stays playable.
      const tankPanel = makePanel("tankPanel", "tank-panel", {
        position: "absolute",
        left: "640px",
        top: "536px",
        width: "610px",
        height: "166px",
        padding: "6px 10px",
      });
      tankPanel.setAttribute("data-panel", "power");
      tankPanel.setAttribute("data-role", "power-panel");

      const activePlayer =
        playerList.find((p) => p?.slot === activeSlot) ??
        playerList.find((p) => p?.typeId === row.typeId) ??
        null;
      const seatToken = activePlayer?.team === "tide" ? "accent.playerB" : "accent.playerA";

      const portrait = makeElement(target, "div", instance.id("tankPortrait"));
      setAttrs(portrait, {
        "data-role": "tank-portrait",
        "data-type-id": String(row.typeId),
        "data-mobile": row.ourName,
        role: "img",
        "aria-label": row.ourName,
      });
      // B89: the portrait tile is LIGHT and the art carries the
      // character — the rig at rest in its own signature colour; the
      // seat colour lives on the name plate and the team chip.
      setTokenStyle(portrait, "backgroundColor", "ui.battlePaper");
      setStyle(portrait, "position", "absolute");
      setStyle(portrait, "left", "10px");
      setStyle(portrait, "top", "3px");
      setStyle(portrait, "width", "44px");
      setStyle(portrait, "height", "34px");
      setStyle(portrait, "borderRadius", "0px");
      setStyle(portrait, "float", "none");
      setStyle(portrait, "marginRight", "0px");
      setStyle(portrait, "overflow", "hidden");
      const tankArt = BY_TYPE_ID[row.typeId];
      if (tankArt) {
        const svg = renderMobileRig(target, tankArt, { facing: "forward" });
        setAttrs(svg, {
          preserveAspectRatio: "xMidYMid meet",
          "data-role": "tank-silhouette",
          "data-type-id": String(row.typeId),
        });
        setStyle(svg, "width", "100%");
        setStyle(svg, "height", "100%");
        setStyle(svg, "display", "block");
        portrait.appendChild(svg);
      }
      tankPanel.appendChild(portrait);

      const mobileName = makeElement(
        target,
        "div",
        instance.id("mobile-name"),
        row.ourName,
      );
      setAttrs(mobileName, {
        "data-role": "mobile-name",
        "data-type-id": String(row.typeId),
        "data-mobile": row.ourName,
      });
      setTokenStyle(mobileName, "color", tokens.sand);
      setStyle(mobileName, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(mobileName, "fontSize", "13px");
      mobileLabel.appendChild(mobileName);

      // B71: the active mobile's stamina budget and remaining stamina,
      // rendered from the server's turn:state players verbatim.
      const staminaValue = Number.isFinite(activePlayer?.stamina)
        ? activePlayer.stamina
        : Number.isFinite(state.stamina)
          ? state.stamina
          : null;
      const staminaMax = Number.isFinite(activePlayer?.maxStamina)
        ? activePlayer.maxStamina
        : Number.isFinite(state.maxStamina)
          ? state.maxStamina
          : null;
      const staminaReadout = makeElement(
        target,
        "div",
        instance.id("stamina"),
        `Stamina ${staminaValue === null ? "—" : staminaValue} / ${staminaMax === null ? "—" : staminaMax}`,
      );
      setAttrs(staminaReadout, {
        "data-role": "stamina",
        "data-stamina": staminaValue === null ? "" : String(staminaValue),
        "data-stamina-max": staminaMax === null ? "" : String(staminaMax),
      });
      setStyle(staminaReadout, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(staminaReadout, "fontSize", "9px");
      setTokenStyle(staminaReadout, "color", tokens.sand);
      mobileLabel.appendChild(staminaReadout);

      // -- HP bar (max from the mobile's own row) --
      const hpBar = makeElement(target, "div", instance.id("hpBar"));
      setAttrs(hpBar, { "data-element": "hpBar" });
      setStyle(hpBar, "position", "absolute");
      setStyle(hpBar, "left", "60px");
      setStyle(hpBar, "top", "4px");
      setStyle(hpBar, "width", "180px");
      setStyle(hpBar, "fontSize", "11px");
      hpBar.appendChild(hpBarComp.render(doc));
      tankPanel.appendChild(hpBar);

      // -- shield bar (max from the mobile's own row; empty when the
      //      row carries no shield — 12 of 16 rows do not) --
      const shieldBar = makeElement(target, "div", instance.id("shieldBar"));
      setAttrs(shieldBar, {
        "data-element": "shieldBar",
        "data-shield": hasShield ? "present" : "absent",
      });
      setStyle(shieldBar, "position", "absolute");
      setStyle(shieldBar, "left", "250px");
      setStyle(shieldBar, "top", "4px");
      setStyle(shieldBar, "width", "180px");
      setStyle(shieldBar, "fontSize", "11px");
      if (hasShield) {
        shieldBar.appendChild(shieldBarComp.render(doc));
      } else {
        // B76: the shield bar states plainly that there is none — never an em-dash.
        shieldBar.textContent = "No shield";
        setTokenStyle(shieldBar, "color", tokens.absent);
      }
      tankPanel.appendChild(shieldBar);

      // -- delay cells (the authoritative value, itemTerm included) --
      const delayRow = makeElement(target, "div", instance.id("delayRow"));
      setStyle(delayRow, "position", "absolute");
      setStyle(delayRow, "left", "440px");
      setStyle(delayRow, "top", "6px");
      setStyle(delayRow, "display", "flex");
      setStyle(delayRow, "alignItems", "center");
      setStyle(delayRow, "gap", "4px");
      setStyle(delayRow, "fontSize", "11px");
      const delayLabel = makeElement(
        target,
        "span",
        instance.id("delay-label"),
        "Delay",
      );
      setAttrs(delayLabel, { "data-role": "delay-label" });
      setTokenStyle(delayLabel, "color", tokens.text);
      delayRow.appendChild(delayLabel);
      const delayReadout = makeElement(
        target,
        "div",
        instance.id("delayReadout"),
        String(delay),
      );
      setAttrs(delayReadout, {
        "data-element": "delayReadout",
        "data-delay": String(delay),
      });
      setTokenStyle(delayReadout, "color", tokens.text);
      delayRow.appendChild(delayReadout);

      const delayCells = makeElement(target, "div", instance.id("delayCells"));
      setAttrs(delayCells, {
        "data-role": "delay-cells",
        "data-delay": String(delay),
        "data-cells": String(DELAY_CELL_COUNT),
        "data-filled": String(filledDelayCells),
      });
      setStyle(delayCells, "display", "flex");
      setStyle(delayCells, "gap", "2px");
      for (let i = 0; i < DELAY_CELL_COUNT; i += 1) {
        const filled = i < filledDelayCells;
        const cell = makeElement(target, "span", instance.id(`delayCell${i}`));
        setAttrs(cell, {
          "data-role": "delay-cell",
          "data-index": String(i),
          "data-filled": String(filled),
        });
        setTokenStyle(cell, "backgroundColor", filled ? tokens.text : tokens.barTrack);
        setStyle(cell, "display", "inline-block");
        setStyle(cell, "width", "7px");
        setStyle(cell, "height", "9px");
        delayCells.appendChild(cell);
      }
      delayRow.appendChild(delayCells);
      tankPanel.appendChild(delayRow);

      // -- item bar (icon + delay cost; empty with no item) --
      const itemBar = makeElement(target, "div", instance.id("itemBar"));
      setAttrs(itemBar, {
        "data-element": "itemBar",
        "data-role": "item",
        "data-empty": String(item === null || item === undefined),
        "data-item-id": item && item.id ? String(item.id) : "",
      });
      setStyle(itemBar, "position", "absolute");
      setStyle(itemBar, "left", "60px");
      setStyle(itemBar, "top", "28px");
      setStyle(itemBar, "display", "flex");
      setStyle(itemBar, "alignItems", "center");
      setStyle(itemBar, "gap", "4px");
      setStyle(itemBar, "height", "22px");
      if (itemSlot) {
        const itemSlotEl = itemSlot.render(doc);
        // The kit's itemSlot is a 36×36 icon tile; inside the power panel
        // it is a compact label chip so its text stays inside the card.
        setStyle(itemSlotEl, "width", "auto");
        setStyle(itemSlotEl, "minWidth", "0px");
        setStyle(itemSlotEl, "height", "22px");
        setStyle(itemSlotEl, "padding", "0 6px");
        setStyle(itemSlotEl, "gap", "5px");
        setStyle(itemSlotEl, "boxSizing", "border-box");
        setStyle(itemSlotEl, "flex", "0 0 auto");
        setStyle(itemSlotEl, "fontSize", "11px");
        setStyle(itemSlotEl, "lineHeight", "1");
        setStyle(itemSlotEl, "whiteSpace", "nowrap");
        itemBar.appendChild(itemSlotEl);
      }
      tankPanel.appendChild(itemBar);

      // -- item slots (from server state; empty slots when no item) --
      const itemSlots = makeElement(target, "div", instance.id("itemSlots"));
      setAttrs(itemSlots, {
        "data-role": "item-slots",
        "data-count": String(slotItemCount),
        "data-source": source,
      });
      setStyle(itemSlots, "position", "absolute");
      setStyle(itemSlots, "left", "300px");
      setStyle(itemSlots, "top", "29px");
      setStyle(itemSlots, "width", "298px");
      setStyle(itemSlots, "display", "flex");
      setStyle(itemSlots, "alignItems", "center");
      setStyle(itemSlots, "gap", "5px");
      setStyle(itemSlots, "fontSize", "11px");
      setStyle(itemSlots, "lineHeight", "1");
      setStyle(itemSlots, "whiteSpace", "nowrap");
      const itemSlotsLabel = makeElement(
        target,
        "span",
        instance.id("itemSlots-label"),
        "Items",
      );
      setTokenStyle(itemSlotsLabel, "color", tokens.text);
      itemSlots.appendChild(itemSlotsLabel);
      if (slotItems.length > 0) {
        slotItems.forEach((entry, index) => {
          const slotWrap = makeElement(
            target,
            "div",
            instance.id(`itemSlotEntry${index}`),
          );
          setAttrs(slotWrap, {
            "data-role": "item-slot",
            "data-filled": "true",
            "data-item-id": String(entry.id ?? entry.itemId ?? ""),
          });
          setStyle(slotWrap, "display", "inline-flex");
          setStyle(slotWrap, "alignItems", "center");
          setStyle(slotWrap, "gap", "4px");
          const icon = makeElement(
            target,
            "span",
            instance.id(`itemSlotIcon${index}`),
            "◆",
          );
          setTokenStyle(icon, "color", tokens.text);
          const label = makeElement(
            target,
            "span",
            instance.id(`itemSlotName${index}`),
            String(entry.ourName ?? entry.name ?? "Item"),
          );
          setTokenStyle(label, "color", tokens.text);
          slotWrap.appendChild(icon);
          slotWrap.appendChild(label);
          const delayCost = entry.delay ?? entry.delayCost;
          if (delayCost !== undefined && delayCost !== null) {
            const delayEl = makeElement(
              target,
              "span",
              instance.id(`itemSlotDelay${index}`),
              `Delay: ${delayCost}`,
            );
            setTokenStyle(delayEl, "color", tokens.text);
            slotWrap.appendChild(delayEl);
          }
          itemSlots.appendChild(slotWrap);
        });
      } else {
        // B76: empty item slots render as empty boxes (no em-dash text).
        for (let i = 0; i < 3; i += 1) {
          const empty = makeElement(
            target,
            "span",
            instance.id(`itemSlotEmpty${i}`),
            "",
          );
          setAttrs(empty, {
            "data-role": "item-slot",
            "data-filled": "false",
            "data-slot": String(i),
          });
          setTokenStyle(empty, "color", tokens.text);
          setStyle(empty, "display", "inline-block");
          setStyle(empty, "width", "18px");
          setStyle(empty, "textAlign", "center");
          setTokenStyle(empty, "borderColor", tokens.absent);
          setStyle(empty, "borderStyle", "solid");
          setStyle(empty, "borderWidth", "1px");
          setStyle(empty, "marginRight", "4px");
          itemSlots.appendChild(empty);
        }
      }
      tankPanel.appendChild(itemSlots);

      // ── the wind dial: the signed force and its direction ──
      const windPanel = makePanel("windPanel", "wind-panel", {
        position: "absolute",
        left: "540px",
        top: "16px",
        width: "200px",
        height: "90px",
        textAlign: "center",
        padding: "6px 12px",
      });
      windPanel.setAttribute("data-panel", "wind");
      // B76: the wind heading is just "Wind" (no force); the bar below carries
      // the signed force, so the force is not printed twice.
      const windHeading = makeElement(
        target,
        "div",
        instance.id("wind-heading"),
        "Wind",
      );
      setAttrs(windHeading, {
        "data-role": "wind-heading",
        "data-force": String(wind?.force ?? 0),
      });
      setStyle(windHeading, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(windHeading, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(windHeading, "fontSize", "16px");
      setStyle(windHeading, "lineHeight", "1");
      setStyle(windHeading, "color", resolve("design.sand"));
      setStyle(windHeading, "marginBottom", "6px");
      windPanel.appendChild(windHeading);
      const windPhrase = makeElement(
        target,
        "div",
        instance.id("wind-phrase"),
        `Blowing ${windDirection(wind) === "right" ? "east" : windDirection(wind) === "left" ? "west" : "calm"}`,
      );
      setAttrs(windPhrase, { "data-role": "wind-phrase", "data-direction": windDirection(wind) });
      setStyle(windPhrase, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(windPhrase, "fontSize", "11px");
      setStyle(windPhrase, "color", resolve("design.sand"));
      setStyle(windPhrase, "marginBottom", "4px");
      windPanel.appendChild(windPhrase);
      const windGauge = makeElement(target, "div", instance.id("windGauge"));
      setAttrs(windGauge, {
        "data-element": "windGauge",
        "data-force": String(wind?.force ?? 0),
        "data-direction": windDirection(wind),
      });
      setStyle(windGauge, "display", "inline-flex");
      setStyle(windGauge, "alignItems", "center");
      setStyle(windGauge, "gap", "5px");
      setStyle(windGauge, "verticalAlign", "middle");
      const windBarEl = windBar.render(doc);
      setStyle(windBarEl, "display", "inline-flex");
      setStyle(windBarEl, "alignItems", "center");
      setStyle(windBarEl, "gap", "2px");
      setStyle(windBarEl, "height", "16px");
      setStyle(windBarEl, "fontSize", "10px");
      // B76: hide the bar's "Wind" label span so the heading is the only place
      // the label appears; the bar carries the signed force value.
      const windBarLabel = windBarEl.children ? windBarEl.children[0] : null;
      if (windBarLabel) {
        setStyle(windBarLabel, "display", "none");
      }
      const windBarTrack = windBarEl.children ? windBarEl.children[2] : null;
      if (windBarTrack) {
        setStyle(windBarTrack, "minWidth", "34px");
        setStyle(windBarTrack, "flex", "0 0 34px");
        setStyle(windBarTrack, "height", "5px");
      }
      windGauge.appendChild(windBarEl);
      const windDirEl = makeElement(
        target,
        "span",
        instance.id("wind-direction"),
        windDirection(wind),
      );
      setAttrs(windDirEl, {
        "data-role": "wind-direction",
        "data-direction": windDirection(wind),
      });
      setTokenStyle(windDirEl, "color", tokens.text);
      setStyle(windDirEl, "fontSize", "11px");
      setStyle(windDirEl, "lineHeight", "1");
      windGauge.appendChild(windDirEl);
      windPanel.appendChild(windGauge);

      const needleDeg = clamp(signedWind / 34, -1, 1) * 80;
      const windDial = makeElement(target, "div", instance.id("windDial"));
      setAttrs(windDial, {
        "data-role": "wind-dial",
        "data-force": String(wind?.force ?? 0),
        "data-signed-force": String(signedWind),
        "data-direction": windDirection(wind),
        "data-needle-deg": needleDeg.toFixed(2),
      });
      setStyle(windDial, "position", "relative");
      setStyle(windDial, "display", "inline-block");
      setStyle(windDial, "verticalAlign", "middle");
      setStyle(windDial, "width", "34px");
      setStyle(windDial, "height", "34px");
      setStyle(windDial, "margin", "0 0 0 8px");
      setStyle(windDial, "borderRadius", "50%");
      setStyle(windDial, "boxSizing", "border-box");
      setTokenStyle(windDial, "borderColor", tokens.text);
      setStyle(windDial, "borderStyle", "solid");
      setStyle(windDial, "borderWidth", "2px");
      setTokenStyle(windDial, "backgroundColor", tokens.panelEdge);
      const windNeedle = makeElement(target, "div", instance.id("windNeedle"));
      setAttrs(windNeedle, { "data-role": "wind-needle", "data-needle-deg": needleDeg.toFixed(2) });
      setTokenStyle(windNeedle, "backgroundColor", tokens.text);
      setStyle(windNeedle, "position", "absolute");
      setStyle(windNeedle, "left", "50%");
      setStyle(windNeedle, "bottom", "50%");
      setStyle(windNeedle, "width", "3px");
      setStyle(windNeedle, "height", "14px");
      setStyle(windNeedle, "marginLeft", "-1.5px");
      setStyle(windNeedle, "transformOrigin", "50% 100%");
      setStyle(windNeedle, "transform", `rotate(${needleDeg.toFixed(2)}deg)`);
      windDial.appendChild(windNeedle);
      windPanel.appendChild(windDial);
      root.appendChild(windPanel);

      // ── the turn order: every player, with each player's bar ──
      const orderPanel = makePanel("orderPanel", "turn-order", {
        position: "absolute",
        left: "24px",
        top: "536px",
        width: "250px",
        height: "166px",
      });
      orderPanel.setAttribute("data-panel", "turn-order");
      const roster = makeElement(target, "div", instance.id("roster"));
      setAttrs(roster, {
        "data-role": "roster",
        "data-count": String(playerList.length),
        "data-source": source,
      });
      // B74: the player list is a list — one row per player, stacked with
      // a gap, so eight rows fit the panel's design box without a
      // run-on string or a scroll.
      setStyle(roster, "display", "flex");
      setStyle(roster, "flexDirection", "column");
      setStyle(roster, "gap", "2px");
      const rosterLabel = makeElement(
        target,
        "span",
        instance.id("roster-label"),
        "Turn order",
      );
      setTokenStyle(rosterLabel, "color", tokens.text);
      // B74: the label is compact (10px, line 1) so the label plus eight
      // rows fit the panel's padded content box.
      setStyle(rosterLabel, "fontSize", "10px");
      setStyle(rosterLabel, "lineHeight", "1");
      roster.appendChild(rosterLabel);
      for (const [index, player] of orderedPlayers.entries()) {
        const typeId = player?.typeId;
        let rowData = null;
        try {
          rowData = Number.isInteger(typeId) ? mobileByTypeId(typeId) : null;
        } catch {
          rowData = null;
        }
        // B81: the server's HP can be fractional (damage is a float). The
        // roster binds the SERVER's value — never falling back to the
        // mobile's table HP just because the number is not an integer.
        // The data attribute keeps the exact server HP; the text shows a
        // whole number; the bar shows the exact fraction.
        const hp = Number.isFinite(player?.hp)
          ? player.hp
          : rowData
            ? rowData.hp
            : null;
        const hpMax =
          Number.isFinite(player?.maxHp)
            ? player.maxHp
            : rowData
              ? rowData.hp
              : null;
        const hpDisplay = hp === null ? null : Math.round(hp);
        const hpFraction =
          hp !== null && hpMax && hpMax > 0 ? clamp(hp / hpMax, 0, 1) : 0;
        // B81: the roster's delay is the server's own delay — never zeroed
        // and never a table default.
        const delayValue = Number.isFinite(player?.delay) ? player.delay : null;
        const slot = player?.slot ?? index;
        const name = player?.displayName ?? player?.name ?? player?.id ?? `Slot ${slot}`;
        const team = player?.team ?? "—";
        const isActive =
          activeSlot !== null && activeSlot !== undefined && slot === activeSlot;
        // B74: the player list reads the way the original's reads (the
        // reference's §4.3 row): your own delay is an ABSOLUTE number and
        // every other player's a SIGNED RELATIVE value against yours
        // ("%5d" vs "%+5d"), read as "how much earlier or later than me
        // is this person" — the turn order sorts by delay ascending, so
        // a NEGATIVE relative (earlier than you) is AHEAD (cool signal)
        // and a POSITIVE one (later than you) is BEHIND (warm ember).
        const isSelf = Number.isInteger(selfSlot) && slot === selfSlot;
        const rel =
          !isSelf && Number.isFinite(selfDelay) && Number.isFinite(delayValue)
            ? delayValue - selfDelay
            : null;
        const delayText = isSelf
          ? Number.isFinite(delayValue)
            ? String(delayValue)
            : "—"
          : rel === null
            ? Number.isFinite(delayValue)
              ? String(delayValue)
              : "—"
            : rel > 0
              ? `+${rel}`
              : rel < 0
                ? `-${Math.abs(rel)}`
                : "0";
        const delayState = isSelf
          ? "self"
          : rel === null
            ? "absolute"
            : rel < 0
              ? "ahead"
              : rel > 0
                ? "behind"
                : "even";
        const delayColor =
          delayState === "ahead"
            ? tokens.signal
            : delayState === "behind"
              ? "design.ember"
              : tokens.text;
        const fullText = `${name} · ${team} · ${rowData ? rowData.ourName : "—"} · HP ${hpDisplay === null ? "—" : hpDisplay} · ${delayText}${isSelf ? " · you" : ""}${isActive ? " · now" : ""}`;
        const entry = makeElement(
          target,
          "div",
          instance.id(`roster-${index}`),
        );
        if (isActive) entry.setAttribute("data-now", "true");
        if (isSelf) entry.setAttribute("data-self", "true");
        setAttrs(entry, {
          "data-role": "roster-player",
          "data-player-slot": String(slot),
          "data-player-team": String(team),
          "data-player-type-id": Number.isInteger(typeId) ? String(typeId) : "",
          "data-active": String(isActive),
          "data-self": String(isSelf),
          "data-hp": hp === null ? "" : String(hp),
          "data-hp-display": hpDisplay === null ? "" : String(hpDisplay),
          "data-hp-max": hpMax === null ? "" : String(hpMax),
          "data-delay": delayValue === null ? "" : String(delayValue),
          "aria-label": fullText,
        });
        setTokenStyle(entry, "color", tokens.text);
        setTokenStyle(entry, "backgroundColor", isActive ? tokens.panelEdge : "fill.near");
        setTokenStyle(entry, "borderColor", isActive ? tokens.activeEdge : tokens.panelEdge);
        setStyle(entry, "display", "flex");
        setStyle(entry, "alignItems", "center");
        setStyle(entry, "gap", "4px");
        setStyle(entry, "borderStyle", "solid");
        setStyle(entry, "borderWidth", "1px");
        setStyle(entry, "borderRadius", "5px");
        setStyle(entry, "padding", "0px 4px");
        setStyle(entry, "fontSize", "10px");
        setStyle(entry, "lineHeight", "1");
        // B74: the row is a list row, not a run-on string — portrait,
        // name, team plate, HP bar, delay cells and the number beside
        // them. The portrait is the mobile's own silhouette (body shapes
        // only; the accent shapes stay out of the roster so eight rows
        // cannot burn the accent budget).
        const portrait = makeElement(target, "div", instance.id(`rosterPortrait${index}`));
        setAttrs(portrait, {
          "data-role": "roster-portrait",
          "data-player-slot": String(slot),
          "data-type-id": Number.isInteger(typeId) ? String(typeId) : "",
        });
        // B89: the roster tile is LIGHT and shows the rig at rest in the
        // character's own colours.
        setTokenStyle(portrait, "backgroundColor", "ui.battlePaper");
        setStyle(portrait, "display", "flex");
        setStyle(portrait, "alignItems", "center");
        setStyle(portrait, "justifyContent", "center");
        setStyle(portrait, "flex", "0 0 10px");
        setStyle(portrait, "width", "10px");
        setStyle(portrait, "height", "10px");
        setStyle(portrait, "overflow", "hidden");
        const portraitArt = Number.isInteger(typeId) ? BY_TYPE_ID[typeId] : null;
        if (portraitArt) {
          const svg = renderMobileRig(target, portraitArt, { facing: "forward" });
          setAttrs(svg, {
            preserveAspectRatio: "xMidYMid meet",
            "data-role": "roster-portrait-art",
            "data-type-id": String(typeId),
          });
          setStyle(svg, "width", "100%");
          setStyle(svg, "height", "100%");
          setStyle(svg, "display", "block");
          portrait.appendChild(svg);
        }
        entry.appendChild(portrait);
        // B73: the battle frame's player name plate carries the team — the
        // name with the team's plate colour and label, both bound from the
        // server's turn:state (never a client guess).
        const namePlate = makeElement(target, "span", instance.id(`rosterName${index}`));
        setAttrs(namePlate, {
          "data-role": "name-plate",
          "data-player-slot": String(slot),
          "data-player-team": String(team),
        });
        const playerName = makeElement(
          target,
          "span",
          instance.id(`rosterPlayerName${index}`),
          name,
        );
        setTokenStyle(playerName, "color", tokens.text);
        namePlate.appendChild(playerName);
        const teamPlate = makeElement(
          target,
          "span",
          instance.id(`rosterTeam${index}`),
          team === "cinder" ? "Cinder" : team === "tide" ? "Tide" : String(team),
        );
        setAttrs(teamPlate, {
          "data-role": "team-plate",
          "data-team": String(team),
          "data-player-slot": String(slot),
        });
        setTokenStyle(
          teamPlate,
          "backgroundColor",
          team === "tide"
            ? "design.teamViolet"
            : team === "cinder"
              ? "design.teamRed"
              : "fill.mid",
        );
        setTokenStyle(teamPlate, "color", tokens.sand);
        setStyle(teamPlate, "display", "inline-block");
        setStyle(teamPlate, "padding", "0px 4px");
        setStyle(teamPlate, "marginLeft", "4px");
        setStyle(teamPlate, "borderRadius", "2px");
        setStyle(teamPlate, "fontWeight", "700");
        namePlate.appendChild(teamPlate);
        entry.appendChild(namePlate);
        // Fake-DOM tests read row.textContent directly; a real DOM derives
        // the text from the children appended below.
        if (Array.isArray(entry.children)) entry.textContent = fullText;
        const bar = makeElement(target, "div", instance.id(`rosterBar${index}`));
        setAttrs(bar, {
          "data-role": "roster-bar",
          "data-player-slot": String(slot),
          "data-fraction": hpFraction.toFixed(6),
        });
        setTokenStyle(bar, "backgroundColor", tokens.barTrack);
        setStyle(bar, "flex", "0 0 22px");
        setStyle(bar, "height", "3px");
        const barFill = makeElement(target, "div", instance.id(`rosterFill${index}`));
        setAttrs(barFill, {
          "data-role": "roster-fill",
          "data-player-slot": String(slot),
          "data-width": `${(hpFraction * 100).toFixed(4)}%`,
        });
        setTokenStyle(barFill, "backgroundColor", tokens.hpFill);
        setStyle(barFill, "height", "100%");
        setStyle(barFill, "width", `${(hpFraction * 100).toFixed(4)}%`);
        bar.appendChild(barFill);
        entry.appendChild(bar);
        // The turn order's delay cells come from the player's server delay.
        const rowCells = makeElement(target, "div", instance.id(`rosterDelay${index}`));
        setAttrs(rowCells, {
          "data-role": "turn-delay-cell",
          "data-player-slot": String(slot),
          "data-delay": delayValue === null ? "" : String(delayValue),
        });
        setStyle(rowCells, "display", "flex");
        setStyle(rowCells, "gap", "1px");
        setStyle(rowCells, "flex", "0 0 24px");
        const rowDelayFraction = clamp(
          Number.isFinite(delayValue) ? delayValue / DELAY_RANGE_MAX : 0,
          0,
          1,
        );
        const rowFilled = Math.min(5, Math.max(1, Math.ceil(rowDelayFraction * 5)));
        for (let cellIndex = 0; cellIndex < 5; cellIndex += 1) {
          const cell = makeElement(target, "span", instance.id(`rosterDelay${index}-${cellIndex}`));
          setAttrs(cell, {
            "data-role": "row-delay-cell",
            "data-filled": String(cellIndex < rowFilled),
            "data-index": String(cellIndex),
          });
          setTokenStyle(cell, "backgroundColor", cellIndex < rowFilled ? "design.sun" : "ui.battleDeep");
          setStyle(cell, "display", "inline-block");
          setStyle(cell, "width", "4px");
          setStyle(cell, "height", "4px");
          rowCells.appendChild(cell);
        }
        entry.appendChild(rowCells);
        // B74: the number alongside the cells — your own delay absolute,
        // every other player's a signed relative value, coloured so "you
        // are ahead" (cool signal) and "you are behind" (warm ember)
        // read at a glance.
        const number = makeElement(
          target,
          "span",
          instance.id(`rosterDelayNumber${index}`),
          delayText,
        );
        setAttrs(number, {
          "data-role": "delay-number",
          "data-player-slot": String(slot),
          "data-delay-state": delayState,
        });
        setTokenStyle(number, "color", delayColor);
        setStyle(number, "flex", "0 0 auto");
        entry.appendChild(number);
        if (isSelf) {
          // B129: the visible "you" affordance on the turn-order roster —
          // the HUD never leaves which player you are ambiguous.
          const youTag = makeElement(
            target,
            "span",
            instance.id(`rosterYou${index}`),
            "you",
          );
          setAttrs(youTag, {
            "data-role": "self-tag",
            "data-player-slot": String(slot),
          });
          setTokenStyle(youTag, "color", tokens.signal);
          setStyle(youTag, "flex", "0 0 auto");
          setStyle(youTag, "fontWeight", "700");
          entry.appendChild(youTag);
        }
        if (isActive) {
          const nowTag = makeElement(
            target,
            "span",
            instance.id(`rosterNow${index}`),
            "now",
          );
          setAttrs(nowTag, {
            "data-role": "now-tag",
            "data-player-slot": String(slot),
          });
          setTokenStyle(nowTag, "color", tokens.text);
          entry.appendChild(nowTag);
        }
        roster.appendChild(entry);
      }
      orderPanel.appendChild(roster);
      root.appendChild(orderPanel);

      // ── the angle gauge (286, 536) 160 × 166 and the power panel
      //    (458, 536) 610 × 166 — the aim widget's elements are placed
      //    into the two design panels (readout + arc in the gauge; power +
      //    Fire + shot types + item buttons + Skip in the power panel).
      const aimWrap = makeElement(target, "div", instance.id("aimWidget"));
      setAttrs(aimWrap, { "data-element": "aimWidget", "data-instrument": "aim-gauges" });
      setStyle(aimWrap, "position", "absolute");
      setStyle(aimWrap, "left", "0px");
      setStyle(aimWrap, "top", "0px");
      setStyle(aimWrap, "width", "100%");
      setStyle(aimWrap, "height", "100%");
      setStyle(aimWrap, "pointerEvents", "none");

      // B77: the angle gauge is 344px wide so the 320px clamp track fits its
      // 12px-padded content box exactly (8px/12px padding => 344 - 24 = 320).
      const angleGauge = makePanel("angle-gauge", "angle-gauge", {
        position: "absolute",
        left: "286px",
        top: "536px",
        width: "344px",
        height: "166px",
      });
      angleGauge.setAttribute("data-panel", "angle-gauge");
      const powerPanel = tankPanel;
      powerPanel.setAttribute("data-role", "power-panel");

      const aimRoot = aim.render(doc);
      const aimChildren = aimRoot.children ? [...aimRoot.children] : [];
      const attrOf = (n, name) => {
        if (!n) return undefined;
        if (typeof n.getAttribute === "function") {
          const v = n.getAttribute(name);
          if (v !== undefined && v !== null) return v;
        }
        return n.attributes?.[name];
      };
      const childByRole = (role) =>
        aimChildren.find((n) => attrOf(n, "data-role") === role) ?? null;
      const angleReadout = childByRole("angle");
      const bandState = childByRole("band-state");
      const clampTrack = childByRole("clamp-track");
      const powerReadout = childByRole("power-readout");
      const powerTrack = childByRole("power-track");
      const modeIndicator = childByRole("shooting-mode");
      const fireButton = childByRole("fire");
      const turnOwner = childByRole("turn-owner");

      if (angleReadout) {
        setStyle(angleReadout, "display", "block");
        setStyle(angleReadout, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(angleReadout, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(angleReadout, "fontSize", "24px");
        // B133: the readout's colour belongs to the aim widget — it
        // follows the band state (band colour in band, out-of-band
        // colour outside), so the HUD does not override it here.
        setStyle(angleReadout, "marginBottom", "2px");
        angleGauge.appendChild(angleReadout);
      }
      if (bandState) {
        setStyle(bandState, "display", "block");
        setStyle(bandState, "fontSize", "10px");
        angleGauge.appendChild(bandState);
      }
      if (turnOwner) {
        // B129: the visible whose-turn mark sits in the angle gauge beside
        // the readout ("Your turn" / "Not your turn").
        setStyle(turnOwner, "position", "absolute");
        setStyle(turnOwner, "right", "12px");
        setStyle(turnOwner, "top", "10px");
        setStyle(turnOwner, "display", "block");
        setStyle(turnOwner, "fontSize", "10px");
        setStyle(turnOwner, "fontWeight", "700");
        setStyle(turnOwner, "lineHeight", "1");
        setTokenStyle(turnOwner, "color", isMyTurn ? "accent.heal" : "accent.danger");
        angleGauge.appendChild(turnOwner);
      }
      if (clampTrack) {
        // B77: the angle track is 320px wide so a 40-degree mobile has 8px per degree.
        setStyle(clampTrack, "width", "320px");
        setStyle(clampTrack, "height", "72px");
        setStyle(clampTrack, "overflow", "hidden");
        const arcSvg = [...(clampTrack.children || [])].find(
          (n) => attrOf(n, "data-role") === "angle-arc",
        );
        if (arcSvg) {
          setStyle(arcSvg, "width", "320px");
          setStyle(arcSvg, "height", "72px");
        }
        angleGauge.appendChild(clampTrack);
      }

      if (powerReadout) {
        setStyle(powerReadout, "position", "absolute");
        setStyle(powerReadout, "left", "64px");
        setStyle(powerReadout, "top", "54px");
        setStyle(powerReadout, "fontSize", "11px");
        setStyle(powerReadout, "lineHeight", "1");
        setStyle(powerReadout, "color", resolve("ui.battlePaper"));
      }
      const powerHeading = makeElement(target, "span", instance.id("power-label"), "Power");
      setStyle(powerHeading, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(powerHeading, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(powerHeading, "fontSize", "13px");
      setStyle(powerHeading, "lineHeight", "1");
      setStyle(powerHeading, "color", resolve("design.sand"));
      setStyle(powerHeading, "position", "absolute");
      setStyle(powerHeading, "left", "12px");
      setStyle(powerHeading, "top", "52px");
      powerPanel.appendChild(powerHeading);
      if (powerReadout) powerPanel.appendChild(powerReadout);
      if (powerTrack) {
        // B77: the power track is 28px tall so it can be grabbed with a finger.
        setStyle(powerTrack, "position", "absolute");
        setStyle(powerTrack, "left", "12px");
        setStyle(powerTrack, "top", "74px");
        setStyle(powerTrack, "width", "580px");
        setStyle(powerTrack, "height", "28px");
        powerPanel.appendChild(powerTrack);
      }
      const powerScale = makeElement(target, "div", instance.id("power-scale"));
      setAttrs(powerScale, { "data-role": "power-scale" });
      // B136: the scale marks belong to the game's own power range
      // (0..100, sections at 25/50/75) — the original's 0..400 scale is
      // not ours (recorded in the scorecard).
      const scaleLabels = ["0", "·", "25", "·", "50", "·", "75", "·", "100"];
      scaleLabels.forEach((label, index) => {
        const span = makeElement(
          target,
          "span",
          instance.id(`power-scale-${index}`),
          label,
        );
        setAttrs(span, {
          "data-role": label === "·" ? "power-scale-sep" : "power-scale-label",
        });
        setTokenStyle(span, "color", "ui.battlePaper");
        powerScale.appendChild(span);
      });
      setStyle(powerScale, "fontSize", "10px");
      setStyle(powerScale, "lineHeight", "1");
      setStyle(powerScale, "color", resolve("ui.battlePaper"));
      setStyle(powerScale, "position", "absolute");
      setStyle(powerScale, "left", "12px");
      // B77: the power track is 28px tall (bottom at 102), so the scale moves
      // down to 104 to stay clear of it.
      setStyle(powerScale, "top", "104px");
      setStyle(powerScale, "width", "580px");
      setStyle(powerScale, "display", "flex");
      setStyle(powerScale, "justifyContent", "space-between");
      setStyle(powerScale, "alignItems", "center");
      powerPanel.appendChild(powerScale);

      const shotRow = makeElement(target, "div", instance.id("shot-types"));
      setAttrs(shotRow, { "data-role": "shot-types" });
      setStyle(shotRow, "position", "absolute");
      setStyle(shotRow, "left", "12px");
      setStyle(shotRow, "top", "124px");
      setStyle(shotRow, "display", "flex");
      setStyle(shotRow, "gap", "4px");
      const shotDefs = [
        { key: "S1", label: "1" },
        { key: "S2", label: "2" },
        { key: "SS", label: "SS" },
      ];
      for (const def of shotDefs) {
        const active = shot === def.key;
        // B80: the shot buttons show the table delay cost passed in the
        // state (bound, not computed here — the HUD owns no delay rule).
        const cost =
          shotDelays && shotDelays[def.key] !== undefined
            ? shotDelays[def.key]
            : undefined;
        // Show the shot's own delay cost beside its label so the player
        // can see what each shot costs before choosing it.
        const label = cost === undefined ? def.label : `${def.label} · ${cost}`;
        const btn = makeElement(target, "button", instance.id(`shot-${def.key}`), label);
        setAttrs(btn, {
          type: "button",
          tabindex: "0",
          "data-role": "shot-type",
          "data-shot": def.key,
          "data-active": String(active),
          "aria-pressed": String(active),
          "data-cost": cost === undefined ? "" : String(cost),
          "aria-label": cost === undefined
            ? `${def.key} shot`
            : `${def.key} shot, delay cost ${cost}`,
        });
        setStyle(btn, "padding", "2px 6px");
        setStyle(btn, "borderWidth", "0px");
        setStyle(btn, "clipPath", "polygon(3% 8%, 97% 0, 100% 90%, 0 100%)");
        setTokenStyle(btn, "backgroundColor", active ? "design.sun" : "ui.emberDeep");
        setTokenStyle(btn, "color", active ? "design.night" : "design.sand");
        setStyle(btn, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(btn, "fontSize", "10px");
        setStyle(btn, "cursor", "pointer");
        const activateShot = (event) => {
          if (event && typeof event.preventDefault === "function") event.preventDefault();
          if (typeof onShotSelect === "function") onShotSelect(def.key);
        };
        btn.addEventListener("click", activateShot);
        btn.addEventListener("keydown", (event) => {
          if (event && (event.key === "Enter" || event.key === " ")) activateShot(event);
        });
        shotRow.appendChild(btn);
      }
      powerPanel.appendChild(shotRow);

      const itemButtons = makeElement(target, "div", instance.id("item-buttons"));
      setAttrs(itemButtons, {
        "data-role": "item-buttons",
        "data-count": String(slotItems.length),
      });
      setStyle(itemButtons, "position", "absolute");
      // B80: the shot buttons now show their cost, so the item buttons start
      // after the wider shot row (the browser probe proves they do not collide).
      setStyle(itemButtons, "left", "204px");
      setStyle(itemButtons, "top", "124px");
      setStyle(itemButtons, "display", "flex");
      setStyle(itemButtons, "gap", "4px");
      slotItems.forEach((entry, index) => {
        const label = String(entry?.ourName ?? entry?.name ?? "Item");
        const btn = makeElement(target, "button", instance.id(`item-button-${index}`), label);
        const entryId = String(entry?.id ?? entry?.itemId ?? "");
        setAttrs(btn, {
          type: "button",
          tabindex: "0",
          "data-role": "item-button",
          "data-item-index": String(index),
          "data-item-id": entryId,
          "data-selected": String(Boolean(itemId && entryId && itemId === entryId)),
        });
        setStyle(btn, "padding", "2px 8px");
        setStyle(btn, "borderWidth", "0px");
        setStyle(btn, "clipPath", "polygon(3% 8%, 97% 0, 100% 90%, 0 100%)");
        setTokenStyle(btn, "backgroundColor", "ui.emberDeep");
        setTokenStyle(btn, "color", "design.sand");
        setStyle(btn, "fontSize", "10px");
        const activateItem = (event) => {
          if (event && typeof event.preventDefault === "function") event.preventDefault();
          if (typeof onItemSelect === "function") onItemSelect(entry);
        };
        btn.addEventListener("click", activateItem);
        btn.addEventListener("keydown", (event) => {
          if (event && (event.key === "Enter" || event.key === " ")) activateItem(event);
        });
        itemButtons.appendChild(btn);
      });
      powerPanel.appendChild(itemButtons);
      // B136: Skip is an icon, not a word — the glyph carries the drawn
      // chevrons and the accessible name / binding ride with it.
      const skipButton = makeElement(target, "button", instance.id("skip"), "");
      skipButton.appendChild(renderIcon(UI_ICON_BY_ID.skip, target));
      setAttrs(skipButton, {
        type: "button",
        tabindex: "0",
        "data-role": "skip",
        "aria-label": "Skip",
        title: "Skip",
      });
      setStyle(skipButton, "position", "absolute");
      setStyle(skipButton, "right", "80px");
      setStyle(skipButton, "top", "124px");
      setStyle(skipButton, "padding", "2px 8px");
      setStyle(skipButton, "borderWidth", "0px");
      setStyle(skipButton, "clipPath", "polygon(3% 8%, 97% 0, 100% 90%, 0 100%)");
      setTokenStyle(skipButton, "backgroundColor", "ui.emberDeep");
      setTokenStyle(skipButton, "color", "design.sand");
      setStyle(skipButton, "fontSize", "10px");
      powerPanel.appendChild(skipButton);
      if (modeIndicator) {
        // B117: the selected shooting mode sits at the left of the power bar.
        setStyle(modeIndicator, "position", "absolute");
        setStyle(modeIndicator, "left", "100px");
        setStyle(modeIndicator, "top", "53px");
        setStyle(modeIndicator, "fontSize", "10px");
        setStyle(modeIndicator, "lineHeight", "1");
        setTokenStyle(modeIndicator, "color", tokens.text);
        powerPanel.appendChild(modeIndicator);
      }
      if (fireButton) {
        setStyle(fireButton, "position", "absolute");
        setStyle(fireButton, "right", "10px");
        setStyle(fireButton, "top", "122px");
        setStyle(fireButton, "zIndex", "2");
        setStyle(fireButton, "padding", "3px 12px");
        setStyle(fireButton, "clipPath", "polygon(3% 8%, 97% 0, 100% 90%, 0 100%)");
        setTokenStyle(fireButton, "backgroundColor", "design.coral");
        setTokenStyle(fireButton, "color", "design.sand");
        setTokenStyle(fireButton, "borderColor", "design.coral");
        powerPanel.appendChild(fireButton);
      }

      // In a real DOM appendChild moved the children out of aimRoot; in the
      // fake DOM they remain in both lists, so clear the original list to
      // keep each id in one place. aimRoot itself stays (it carries the
      // widget's data-* aim state).
      if (Array.isArray(aimRoot.children)) aimRoot.children = [];
      setStyle(aimRoot, "position", "absolute");
      setStyle(aimRoot, "left", "0");
      setStyle(aimRoot, "top", "0");
      setStyle(aimRoot, "width", "100%");
      setStyle(aimRoot, "height", "100%");
      setStyle(aimRoot, "pointerEvents", "none");
      aimWrap.appendChild(angleGauge);
      aimWrap.appendChild(powerPanel);
      aimWrap.appendChild(aimRoot);
      root.appendChild(aimWrap);

      return root;
    },
  });
}
