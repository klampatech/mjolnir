// client/ui/results.js — the match results screen, in the 2026-12-29 design.
//
// Design §8.7: the server payload rendered exactly — a centred 800 × 580
// cut-paper panel at (240, 70), the winner headline in Rowdies 700 48 px in
// `sun`, the Player / Damage, GP, gold table with a row per player, and the
// commit `Play again` and primary `Return to lobby` buttons. Reads the
// server's result payload and nothing else; missing fields render as "—",
// never as 0 and never as a local guess.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  setAttrs,
  setStyle,
  setTokenStyle,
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

export const SCREEN_ID = "results";
const instance = createInstance("screen-results");
export const SCREEN_NAMESPACE = instance.namespace;

export const BACKGROUND_ICON = "trophy";

function asInteger(v) {
  return Number.isInteger(v) ? v : null;
}

function winnerNameOf(payload) {
  if (!payload || typeof payload !== "object") return null;
  if (typeof payload.winner === "string" && payload.winner.length > 0) {
    return payload.winner;
  }
  if (payload.winner && typeof payload.winner === "object") {
    if (typeof payload.winner.name === "string") return payload.winner.name;
  }
  if (typeof payload.winnerName === "string") return payload.winnerName;
  return null;
}

/** Pure: read the server payload into the exact fields the screen shows. */
export function readServerResult(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      hasPayload: false,
      winner: null,
      scores: [],
      score: null,
      goldEarned: null,
      cashEarned: null,
    };
  }
  const scores = Array.isArray(payload.scores)
    ? payload.scores.map((row) => ({
        name:
          typeof row?.name === "string"
            ? row.name
            : String(row?.playerName ?? row?.player ?? row?.id ?? "—"),
        score: asInteger(row?.score) ?? asInteger(row?.points),
      }))
    : [];
  return {
    hasPayload: true,
    winner: winnerNameOf(payload),
    scores,
    score: Array.isArray(payload.scores) ? null : asInteger(payload.score),
    goldEarned: asInteger(payload.goldEarned) ?? asInteger(payload.gold),
    cashEarned: asInteger(payload.cashEarned) ?? asInteger(payload.cash),
  };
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

export function createResultsScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const payload = options.payload ?? null;
  const view = readServerResult(payload);
  const t = (key, vars) => translate(language, key, vars);

  const playAgainButton = createButton({
    label: t("results.again"),
    variant: "commit",
    onActivate: () => {
      if (typeof options.onPlayAgain === "function") options.onPlayAgain(payload);
    },
  });
  const returnButton = createButton({
    label: t("results.returnToLobby"),
    variant: "primary",
    onActivate: () => {
      if (typeof options.onReturnToLobby === "function") options.onReturnToLobby(payload);
      else if (typeof options.onLeave === "function") options.onLeave(payload);
      else if (typeof options.onBack === "function") options.onBack(payload);
    },
  });

  return {
    family: "screen-results",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    payload,
    view,
    source: "server",
    backgroundIcon: BACKGROUND_ICON,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-source": "server",
        "data-has-payload": String(view.hasPayload),
        "data-winner": view.winner ?? "",
        "data-gold-earned": view.goldEarned === null ? "" : String(view.goldEarned),
        "data-cash-earned": view.cashEarned === null ? "" : String(view.cashEarned),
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

      const panel = doc.createElement("section");
      panel.setAttribute("id", instance.id("panel"));
      panel.setAttribute("data-panel", "results");
      cutPaper(panel);
      place(panel, 240, 70, 800, 580);

      // The winner headline: Rowdies 700 48 px in sun.
      const headline = doc.createElement("h1");
      headline.setAttribute("id", instance.id("heading"));
      headline.textContent = view.hasPayload
        ? t("results.headline", { winner: view.winner ?? t("results.none") })
        : t("results.title");
      setStyle(headline, "margin", "0 0 20px");
      setStyle(headline, "textAlign", "center");
      setStyle(headline, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(headline, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(headline, "fontSize", `var(${TYPE_SCALE_VARS.headline})`);
      setStyle(headline, "color", resolve("design.sun"));
      panel.appendChild(headline);

      if (!view.hasPayload) {
        const waiting = doc.createElement("p");
        waiting.setAttribute("id", instance.id("waiting"));
        waiting.textContent = t("results.waiting");
        setTokenStyle(waiting, "color", "design.sand");
        panel.appendChild(waiting);
      }

      // Table header: Player on the left, Damage, GP, gold on the right.
      const header = doc.createElement("div");
      header.setAttribute("id", instance.id("table-header"));
      setStyle(header, "display", "flex");
      setStyle(header, "justifyContent", "space-between");
      setStyle(header, "gap", "12px");
      setStyle(header, "padding", "6px 0");
      setStyle(header, "borderBottomColor", resolve("ui.rule"));
      setStyle(header, "borderBottomStyle", "solid");
      setStyle(header, "borderBottomWidth", "1px");
      const playerCol = doc.createElement("span");
      playerCol.setAttribute("id", instance.id("player-col"));
      playerCol.textContent = t("results.player");
      setStyle(playerCol, "color", resolve("design.sand"));
      setStyle(playerCol, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(playerCol, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      header.appendChild(playerCol);
      const statCol = doc.createElement("span");
      statCol.setAttribute("id", instance.id("stat-col"));
      statCol.textContent = t("results.tableColumns");
      setStyle(statCol, "color", resolve("design.sun"));
      setStyle(statCol, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(statCol, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      header.appendChild(statCol);
      panel.appendChild(header);

      // Scores: the server's rows, exactly.
      const scores = doc.createElement("div");
      scores.setAttribute("id", instance.id("scores"));
      scores.setAttribute("data-field", "scores");
      const makeRow = (name, scoreValue, detail, index) => {
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`score-row-${index}`));
        setStyle(row, "display", "flex");
        setStyle(row, "justifyContent", "space-between");
        setStyle(row, "gap", "12px");
        setStyle(row, "padding", "6px 0");
        setStyle(row, "borderBottomColor", resolve("ui.rule"));
        setStyle(row, "borderBottomStyle", "solid");
        setStyle(row, "borderBottomWidth", "1px");
        const left = doc.createElement("span");
        left.setAttribute("id", instance.id(`score-${index}-name`));
        left.textContent = `${name}:`;
        setStyle(left, "color", resolve("design.sand"));
        setStyle(left, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(left, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        row.appendChild(left);
        const right = doc.createElement("span");
        right.setAttribute("id", instance.id(`score-${index}`));
        right.setAttribute("data-player", name);
        right.setAttribute(
          "data-score",
          scoreValue === null ? "" : String(scoreValue),
        );
        right.textContent =
          detail ??
          (scoreValue === null ? t("results.none") : String(scoreValue));
        setStyle(right, "color", resolve("design.sun"));
        setStyle(right, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
        setStyle(right, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
        row.appendChild(right);
        return row;
      };

      if (view.score !== null) {
        scores.appendChild(makeRow(view.winner ?? t("results.player"), view.score, null, 0));
      } else if (view.scores.length > 0) {
        view.scores.forEach((row, index) => {
          scores.appendChild(makeRow(row.name, row.score, null, index));
        });
      } else {
        const none = doc.createElement("span");
        none.setAttribute("id", instance.id("score-none"));
        none.setAttribute("data-score", "");
        none.textContent = t("results.none");
        setStyle(none, "color", resolve("design.sand"));
        scores.appendChild(none);
      }
      panel.appendChild(scores);

      // The summary lines keep the winner/gold/cash values plain in text.
      const summary = doc.createElement("div");
      summary.setAttribute("id", instance.id("summary"));
      setStyle(summary, "marginTop", "12px");
      setStyle(summary, "display", "flex");
      setStyle(summary, "flexWrap", "wrap");
      setStyle(summary, "gap", "16px");
      setStyle(summary, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(summary, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      setStyle(summary, "color", resolve("design.sand"));

      const winner = doc.createElement("div");
      winner.setAttribute("id", instance.id("winner"));
      winner.setAttribute("data-field", "winner");
      winner.textContent = `${t("results.winner")}: ${view.winner ?? t("results.none")}`;
      summary.appendChild(winner);

      const gold = doc.createElement("div");
      gold.setAttribute("id", instance.id("gold-earned"));
      gold.setAttribute("data-field", "goldEarned");
      gold.setAttribute("data-gold-earned", view.goldEarned === null ? "" : String(view.goldEarned));
      gold.textContent = `${t("results.gold")}: ${view.goldEarned ?? t("results.none")}`;
      summary.appendChild(gold);

      const cash = doc.createElement("div");
      cash.setAttribute("id", instance.id("cash-earned"));
      cash.setAttribute("data-field", "cashEarned");
      cash.setAttribute("data-cash-earned", view.cashEarned === null ? "" : String(view.cashEarned));
      cash.textContent = `${t("results.cash")}: ${view.cashEarned ?? t("results.none")}`;
      summary.appendChild(cash);

      panel.appendChild(summary);

      root.appendChild(panel);

      const again = playAgainButton.render(doc);
      again.setAttribute("data-action", "play-again");
      place(again, 280, 560, 350, 60);
      root.appendChild(again);
      const back = returnButton.render(doc);
      back.setAttribute("data-action", "back");
      back.setAttribute("data-return-to-lobby", "true");
      place(back, 650, 560, 350, 60);
      root.appendChild(back);
      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createResultsScreen;
export default {
  SCREEN_ID,
  SCREEN_NAMESPACE,
  readServerResult,
  createResultsScreen,
  createScreen,
};
