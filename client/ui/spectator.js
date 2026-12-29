// client/ui/spectator.js — the spectator overlay (B40).
//
// Shows that the player is spectating and which player/turn the server's
// state says they are following. It never computes a turn or a player
// locally: everything shown comes from the state it is handed.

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

export const SCREEN_ID = "spectator";
const instance = createInstance("screen-spectator");
export const SCREEN_NAMESPACE = instance.namespace;

function followingName(state) {
  if (!state || typeof state !== "object") return null;
  if (typeof state.followingName === "string") return state.followingName;
  if (state.followed && typeof state.followed.name === "string") return state.followed.name;
  const players = Array.isArray(state.players) ? state.players : [];
  const active = players.find((player) => player.slot === state.activeSlot);
  if (active && typeof active.name === "string") return active.name;
  if (active && typeof active.id === "string") return active.id;
  return null;
}

export function createSpectatorOverlay(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const state = options.state ?? {};
  const following = followingName(state);
  const turn = Number.isInteger(state.turn) ? state.turn : null;

  return {
    family: "screen-spectator",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    following,
    turn,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-overlay": "spectator",
        "data-spectating": "true",
        "data-following": following ?? "",
        "data-turn": turn === null ? "" : String(turn),
      });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("spectator.title")));
      const panel = makeSection(doc, instance, "panel");
      const follow = doc.createElement("p");
      follow.setAttribute("id", instance.id("following"));
      follow.textContent = `${t("spectator.following")}: ${following ?? t("results.none")}`;
      setTokenStyle(follow, "color", "sky.sunCore");
      panel.appendChild(follow);
      const turnEl = doc.createElement("p");
      turnEl.setAttribute("id", instance.id("turn"));
      turnEl.textContent = `${t("spectator.turn")}: ${turn ?? t("results.none")}`;
      setTokenStyle(turnEl, "color", "sky.sunCore");
      panel.appendChild(turnEl);
      panel.appendChild(
        makeButton(doc, instance, "leave", t("spectator.leave"), options.onLeave, {
          action: "leave",
        }),
      );
      root.appendChild(panel);
      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createSpectatorOverlay;
export default { SCREEN_ID, SCREEN_NAMESPACE, createSpectatorOverlay, createScreen };
