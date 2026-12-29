// client/ui/serverSelect.js — the server select screen (B55, new).
//
// Design §8.2: the title bar "Choose a server" with "Signed in as <name>"
// on the right; six server cards in two columns of three (440 × 150 at
// x = 190 / 650, y = 130 / 300 / 470), each with the server's name,
// subtitle, the SERVER'S population percentage bar and a primary Join.
// A full server's Join is disabled. Every value comes from the server
// payload; the client never computes a percentage of its own.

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

export const SCREEN_ID = "serverSelect";
const instance = createInstance("screen-serverSelect");
export const SCREEN_NAMESPACE = instance.namespace;

export const BACKGROUND_ICON = "globe";

const CARD_POSITIONS = Object.freeze([
  Object.freeze({ left: 190, top: 130 }),
  Object.freeze({ left: 650, top: 130 }),
  Object.freeze({ left: 190, top: 300 }),
  Object.freeze({ left: 650, top: 300 }),
  Object.freeze({ left: 190, top: 470 }),
  Object.freeze({ left: 650, top: 470 }),
]);

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "server";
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

/** Read the server's own population percentage — never derive it. */
function serverPercent(server) {
  if (!server || typeof server !== "object") return null;
  if (typeof server.populationPercent === "number") return server.populationPercent;
  if (typeof server.percent === "number") return server.percent;
  if (typeof server.population === "number") return server.population;
  return null;
}

/** Full is the server's flag (or its own 100 % reading). */
export function serverIsFull(server) {
  if (!server || typeof server !== "object") return false;
  if (server.full === true) return true;
  if (server.joinable === false) return true;
  if (server.disabled === true) return true;
  const percent = serverPercent(server);
  return percent !== null && percent >= 100;
}

export function createServerSelectScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const t = (key, vars) => translate(language, key, vars);
  const rawState = options.state ?? {};
  const servers = Array.isArray(options.servers)
    ? options.servers
    : Array.isArray(rawState.servers)
      ? rawState.servers
      : Array.isArray(options.roomList?.servers)
        ? options.roomList.servers
        : [];
  const signedInName =
    options.signedInAs ??
    options.accountName ??
    options.state?.account?.ourName ??
    rawState.signedInAs ??
    "";

  const joinButtons = servers.slice(0, CARD_POSITIONS.length).map((server) => {
    const full = serverIsFull(server);
    return createButton({
      label: t("serverSelect.join"),
      variant: "primary",
      disabled: full,
      onActivate: () => {
        if (full) return;
        if (typeof options.onJoin === "function") options.onJoin(server.id, server);
      },
    });
  });

  return {
    family: "screen-serverSelect",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    servers,
    signedInName,
    backgroundIcon: BACKGROUND_ICON,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-server-count": String(servers.length),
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
      setStyle(barRow, "justifyContent", "space-between");
      setStyle(barRow, "alignItems", "center");
      const heading = doc.createElement("h1");
      heading.setAttribute("id", instance.id("heading"));
      heading.textContent = t("serverSelect.title");
      setStyle(heading, "margin", "0");
      setStyle(heading, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(heading, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(heading, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
      setStyle(heading, "color", resolve("design.sand"));
      barRow.appendChild(heading);
      const signedIn = doc.createElement("span");
      signedIn.setAttribute("id", instance.id("signed-in"));
      signedIn.textContent = signedInName
        ? t("serverSelect.signedInAs", { name: signedInName })
        : "";
      setStyle(signedIn, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(signedIn, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      setStyle(signedIn, "color", resolve("design.sand"));
      barRow.appendChild(signedIn);
      titleBar.appendChild(barRow);
      root.appendChild(titleBar);

      // -- the six server cards --
      const shown = servers.slice(0, CARD_POSITIONS.length);
      if (shown.length === 0) {
        const empty = doc.createElement("p");
        empty.setAttribute("id", instance.id("empty"));
        empty.textContent = t("serverSelect.noData");
        place(empty, 190, 130, 440);
        setStyle(empty, "color", resolve("design.sand"));
        root.appendChild(empty);
      }
      shown.forEach((server, index) => {
        const pos = CARD_POSITIONS[index];
        const id = String(server?.id ?? `server-${index}`);
        const percent = serverPercent(server);
        const full = serverIsFull(server);
        const card = doc.createElement("article");
        card.setAttribute("id", instance.id(`server-${slug(id)}`));
        card.setAttribute("data-server-id", id);
        card.setAttribute("data-full", String(full));
        card.setAttribute("data-population-percent", percent === null ? "" : String(percent));
        cutPaper(card);
        place(card, pos.left, pos.top, 440, 150);

        const name = doc.createElement("div");
        name.setAttribute("id", instance.id(`server-${slug(id)}-name`));
        name.textContent = String(server?.name ?? id);
        setStyle(name, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(name, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(name, "fontSize", `var(${TYPE_SCALE_VARS.sectionHead})`);
        setStyle(name, "color", resolve("design.sand"));
        setStyle(name, "marginBottom", "8px");
        card.appendChild(name);

        const subtitle = doc.createElement("div");
        subtitle.setAttribute("id", instance.id(`server-${slug(id)}-subtitle`));
        subtitle.textContent = String(server?.subtitle ?? "");
        setStyle(subtitle, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(subtitle, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(subtitle, "color", resolve("design.sand"));
        card.appendChild(subtitle);

        const track = doc.createElement("div");
        track.setAttribute("id", instance.id(`server-${slug(id)}-bar`));
        track.setAttribute("data-role", "population-track");
        setStyle(track, "height", "10px");
        setStyle(track, "backgroundColor", resolve("ui.rule"));
        setStyle(track, "marginTop", "14px");
        const fill = doc.createElement("div");
        fill.setAttribute("id", instance.id(`server-${slug(id)}-fill`));
        fill.setAttribute("data-role", "population-fill");
        fill.setAttribute("data-percent", percent === null ? "" : String(percent));
        setStyle(fill, "height", "10px");
        setStyle(fill, "width", percent === null ? "0%" : `${percent}%`);
        setStyle(fill, "backgroundColor", resolve("design.sun"));
        track.appendChild(fill);
        card.appendChild(track);

        const populationText = doc.createElement("div");
        populationText.setAttribute("id", instance.id(`server-${slug(id)}-percent`));
        populationText.setAttribute("data-role", "population-label");
        populationText.textContent =
          typeof server?.populationLabel === "string"
            ? server.populationLabel
            : percent === null
              ? t("serverSelect.noData")
              : t("serverSelect.full", { percent });
        setStyle(populationText, "marginTop", "4px");
        setStyle(populationText, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(populationText, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        setStyle(populationText, "color", resolve("design.sand"));
        card.appendChild(populationText);

        const join = joinButtons[index].render(doc);
        join.setAttribute("data-action", "join");
        join.setAttribute("data-server-id", id);
        if (full) {
          join.setAttribute("disabled", "");
          join.setAttribute("aria-disabled", "true");
        }
        place(join, 302, 18, 120, 44);
        card.appendChild(join);
        root.appendChild(card);
      });

      const back = makeButton(doc, instance, "back", t("serverSelect.back"), options.onBack, {
        action: "back",
        text: "design.sand",
        background: "design.night",
        border: "design.ember",
      });
      place(back, 24, 640, 120, 44);
      root.appendChild(back);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createServerSelectScreen;
export default {
  SCREEN_ID,
  SCREEN_NAMESPACE,
  createServerSelectScreen,
  createScreen,
  serverIsFull,
};
