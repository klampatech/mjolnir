// client/ui/results.js — the results screen (B40).
//
// The results screen is REAL: it reads the server's result payload and
// nothing else. It never sums damage events or recomputes a score locally —
// a locally computed guess is exactly the silent wrong answer this screen
// must not show. Missing server fields render as "—", never as 0.
//
// Contract (the server's payload, carried as a `result` event inside
// battle:damage's open events array): { winner | winnerName, scores:
// [{ name, score }] | score, goldEarned | gold, cashEarned | cash }.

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

export const SCREEN_ID = "results";
const instance = createInstance("screen-results");
export const SCREEN_NAMESPACE = instance.namespace;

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

export function createResultsScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const payload = options.payload ?? null;
  const view = readServerResult(payload);

  return {
    family: "screen-results",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    payload,
    view,
    source: "server",
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-source": "server",
        "data-has-payload": String(view.hasPayload),
        "data-winner": view.winner ?? "",
        "data-gold-earned": view.goldEarned === null ? "" : String(view.goldEarned),
        "data-cash-earned": view.cashEarned === null ? "" : String(view.cashEarned),
      });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("results.title")));

      if (!view.hasPayload) {
        const waiting = doc.createElement("p");
        waiting.setAttribute("id", instance.id("waiting"));
        waiting.textContent = t("results.waiting");
        setTokenStyle(waiting, "color", "sky.sunCore");
        root.appendChild(waiting);
      }

      const summary = makeSection(doc, instance, "summary");
      const winner = doc.createElement("div");
      winner.setAttribute("id", instance.id("winner"));
      winner.setAttribute("data-field", "winner");
      winner.textContent = `${t("results.winner")}: ${view.winner ?? t("results.none")}`;
      setTokenStyle(winner, "color", "sky.sunCore");
      summary.appendChild(winner);

      const scores = doc.createElement("div");
      scores.setAttribute("id", instance.id("scores"));
      scores.setAttribute("data-field", "scores");
      const scoreHeading = doc.createElement("span");
      scoreHeading.setAttribute("id", instance.id("score-label"));
      scoreHeading.textContent = `${t("results.score")}:`;
      setTokenStyle(scoreHeading, "color", "sky.sunCore");
      scores.appendChild(scoreHeading);
      if (view.score !== null) {
        const single = doc.createElement("span");
        single.setAttribute("id", instance.id("score"));
        single.setAttribute("data-score", String(view.score));
        single.textContent = String(view.score);
        setTokenStyle(single, "color", "sky.sunCore");
        scores.appendChild(single);
      } else if (view.scores.length > 0) {
        view.scores.forEach((row, index) => {
          const entry = doc.createElement("li");
          entry.setAttribute("id", instance.id(`score-${index}`));
          entry.setAttribute("data-player", row.name);
          entry.setAttribute("data-score", row.score === null ? "" : String(row.score));
          entry.textContent = `${row.name}: ${row.score ?? t("results.none")}`;
          setTokenStyle(entry, "color", "sky.sunCore");
          scores.appendChild(entry);
        });
      } else {
        const none = doc.createElement("span");
        none.setAttribute("id", instance.id("score-none"));
        none.setAttribute("data-score", "");
        none.textContent = t("results.none");
        setTokenStyle(none, "color", "sky.sunCore");
        scores.appendChild(none);
      }
      summary.appendChild(scores);

      const gold = doc.createElement("div");
      gold.setAttribute("id", instance.id("gold-earned"));
      gold.setAttribute("data-field", "goldEarned");
      gold.setAttribute("data-gold-earned", view.goldEarned === null ? "" : String(view.goldEarned));
      gold.textContent = `${t("results.gold")}: ${view.goldEarned ?? t("results.none")}`;
      setTokenStyle(gold, "color", "sky.sunCore");
      summary.appendChild(gold);

      const cash = doc.createElement("div");
      cash.setAttribute("id", instance.id("cash-earned"));
      cash.setAttribute("data-field", "cashEarned");
      cash.setAttribute("data-cash-earned", view.cashEarned === null ? "" : String(view.cashEarned));
      cash.textContent = `${t("results.cash")}: ${view.cashEarned ?? t("results.none")}`;
      setTokenStyle(cash, "color", "sky.sunCore");
      summary.appendChild(cash);
      root.appendChild(summary);

      root.appendChild(
        makeButton(doc, instance, "back", t("results.back"), options.onBack, {
          action: "back",
        }),
      );
      root.appendChild(
        makeButton(doc, instance, "again", t("results.again"), options.onPlayAgain, {
          action: "play-again",
        }),
      );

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
