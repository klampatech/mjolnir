// art/src/ui/rosterList.js — roster list family.
//
// Up to 8 players (spec.md §1), each with a team identifier and ready
// state. Team identifiers are ours: cinder and tide.

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

export const TEAM_IDS = Object.freeze(["cinder", "tide"]);

export function createRosterList(options = {}) {
  const { players = [] } = options;
  if (!Array.isArray(players)) throw new TypeError("roster players must be an array");
  if (players.length > 8) {
    throw new RangeError("a roster list holds at most 8 players");
  }
  for (const player of players) {
    if (!player || typeof player !== "object") {
      throw new TypeError("each roster player must be an object");
    }
    if (typeof player.name !== "string") {
      throw new TypeError("each roster player needs a name");
    }
    if (!TEAM_IDS.includes(player.team)) {
      throw new Error(
        `unknown team "${player.team}"; teams are ${TEAM_IDS.join(", ")}`,
      );
    }
  }

  const instance = createInstance("rosterList");
  const tokens = deepFreeze({
    background: "fill.near",
    border: "fill.mid",
    text: "accent.neutral",
    ready: "accent.heal",
    waiting: "fill.mid",
  });

  return deepFreeze({
    family: "rosterList",
    namespace: instance.namespace,
    rootId: instance.rootId,
    tokens,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "ul", instance.rootId);
      setAttrs(root, {
        "data-family": "rosterList",
        "data-count": String(players.length),
        role: "list",
      });
      setTokenStyle(root, "backgroundColor", tokens.background);
      setStyle(root, "backgroundImage", "none");

      players.forEach((player, index) => {
        const ready = Boolean(player.ready);
        const row = makeElement(
          target,
          "li",
          instance.id(`player-${index}`),
        );
        setAttrs(row, {
          "data-player-index": String(index),
          "data-team": player.team,
          "data-ready": String(ready),
        });
        setTokenStyle(row, "borderColor", tokens.border);
        setStyle(row, "borderStyle", "solid");
        setStyle(row, "borderWidth", "1px");

        const name = makeElement(
          target,
          "span",
          instance.id(`player-${index}-name`),
          player.name,
        );
        setTokenStyle(name, "color", tokens.text);

        const team = makeElement(
          target,
          "span",
          instance.id(`player-${index}-team`),
          player.team,
        );
        setTokenStyle(team, "color", tokens.text);

        const readyEl = makeElement(
          target,
          "span",
          instance.id(`player-${index}-ready`),
          ready ? "Ready" : "Not ready",
        );
        setAttrs(readyEl, { "data-ready": String(ready) });
        setTokenStyle(readyEl, "color", ready ? tokens.ready : tokens.waiting);

        row.appendChild(name);
        row.appendChild(team);
        row.appendChild(readyEl);
        root.appendChild(row);
      });
      return root;
    },
  });
}
