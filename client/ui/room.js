// client/ui/room.js
//
// Owned by: B27 — the room screen (and, with account.js, the account
// screens). B05 owns the components (roster, buttons); B27 owns the
// arrangement and the data binding. One owner per module (PLAN.md §3).
//
// The room is where a player spends the most time before the first shot,
// and the only screen where two players see the same state at once — so
// the state comes from the server (B20's room object over B23's net
// layer) and the local UI renders what it is told. The screen emits
// INTENTS (room:team, room:ready, room:itemLock, room:tankSelect) and
// never assumes success: the roster re-renders from the server's
// authoritative reply, not from an optimistic local mutation.
//
// The item lock is a MATCH-SETUP toggle, not a weather event (spec.md
// §1, §8.1: "Item Lock is a room feature, not weather") — the toggle
// emits room:itemLock and never touches the weather bitmask.
//
// Seven features, exactly (criterion 1): roster (up to 8), teams, tank
// select, team change, item lock, ready, map picker. Tank select lists
// the 16 mobiles under OUR names with silhouettes resolved by typeId
// (never by the original's names); the map picker lists the 11 OUR map
// names (legal-stance §4.3) and never the original's.
//
// The presentation is deterministic: no clock, no random source, no
// network at import time; intents are outbound protocol messages.

import { createMessage } from "../../shared/protocol.js";
import { MAPS } from "../../shared/terrain.js";
import { MOBILES } from "../../art/src/mobiles/index.js";
import { createRosterList, TEAM_IDS } from "../../art/src/ui/rosterList.js";
import { createButton } from "../../art/src/ui/button.js";
import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setTokenStyle,
} from "../../art/src/ui/base.js";

/** The seven room features, exactly (criterion 1). */
export const ROOM_FEATURES = Object.freeze([
  "roster",
  "teams",
  "tankSelect",
  "teamChange",
  "itemLock",
  "ready",
  "mapPicker",
]);

const MAX_ROSTER = 8; // spec.md §1: "up to 8 players"

/** The silhouette asset for a typeId — resolved BY typeId, never by name. */
export function silhouetteForTypeId(typeId) {
  const mobile = MOBILES.find((row) => row.typeId === typeId);
  if (!mobile) {
    throw new RangeError(`room: no silhouette for typeId ${typeId}`);
  }
  return mobile;
}

/**
 * Create the room screen over the server-authoritative state it is
 * given. `handlers.onIntent(message)` sends an outbound protocol intent;
 * the screen never mutates its own state to assume success.
 *
 * @param {object} state - { players (≤8: {name, team, ready}),
 *   itemLock: bool, selectedTank: typeId|null, mapId: string, localSlot }
 * @param {{ onIntent?: Function }} handlers
 */
export function createRoomScreen(state = {}, handlers = {}) {
  const {
    players = [],
    itemLock = false,
    selectedTank = null,
    mapId = MAPS[0].id,
    localSlot = 0,
  } = state;

  if (!Array.isArray(players)) {
    throw new TypeError("room: players must be an array");
  }
  if (players.length > MAX_ROSTER) {
    throw new RangeError(
      `room: the roster holds at most ${MAX_ROSTER} players (got ${players.length})`,
    );
  }

  const onIntent =
    typeof handlers.onIntent === "function" ? handlers.onIntent : () => {};

  // Outbound intents only — these change no rendered state.
  function emit(message) {
    onIntent(message);
    return message;
  }
  function changeTeam(team) {
    return emit(createMessage("room:team", { team }));
  }
  function toggleItemLock(locked) {
    return emit(createMessage("room:itemLock", { locked }));
  }
  function toggleReady(ready) {
    return emit(createMessage("room:ready", { ready }));
  }
  function selectTank(typeId) {
    return emit(createMessage("room:tankSelect", { typeId }));
  }

  // Derived, server-state read: the match is startable only when every
  // player is ready (criterion 7).
  const allReady =
    players.length > 0 && players.every((player) => Boolean(player.ready));
  const startable = allReady;

  const instance = createInstance("room");
  const tokens = deepFreeze({
    text: "accent.neutral",
    active: "accent.heal",
  });

  const localPlayer = players[localSlot];
  const localTeam = localPlayer?.team ?? null;
  const localReady = Boolean(localPlayer && localPlayer.ready);

  // The component instances are created ONCE at factory time (the B05
  // kit is pure and side-effect-free), so re-rendering reproduces the
  // same id namespace — no duplicate ids (criterion 12).
  const roster = createRosterList({ players });

  function tankOption(mobile) {
    const silhouette = silhouetteForTypeId(mobile.typeId);
    const button = createButton({
      label: mobile.name, // OUR name, never the original's
      onActivate: () => selectTank(mobile.typeId),
    });
    // Tag the rendered control so the silhouette is shown to resolve by
    // typeId, and the option is keyed on typeId, not on any name.
    return { button, mobile, silhouette };
  }
  const tankOptions = MOBILES.map(tankOption);

  const mapOptions = MAPS.map((map) =>
    createButton({ label: map.name }), // OUR map name (legal-stance §4.3)
  );

  const teamButtons = TEAM_IDS.map((team) => {
    const teamName = team === "cinder" ? "Cinder" : "Tide";
    const selected = localTeam === team;
    return {
      team,
      selected,
      button: createButton({
        label: selected ? `${teamName} ✓` : teamName,
        onActivate: () => changeTeam(team),
      }),
    };
  });

  const itemLockButton = createButton({
    label: itemLock ? "Item lock: locked" : "Item lock: unlocked",
    onActivate: () => toggleItemLock(!itemLock),
  });

  const readyButton = createButton({
    label: "Ready",
    variant: "commit",
    onActivate: () => toggleReady(!localReady),
  });

  const startButton = createButton({
    label: "Start match",
    variant: "primary",
    disabled: !startable,
  });

  return deepFreeze({
    family: "roomScreen",
    namespace: instance.namespace,
    rootId: instance.rootId,
    features: ROOM_FEATURES,
    players,
    itemLock,
    selectedTank,
    mapId,
    localSlot,
    allReady,
    startable,
    // The intents, exposed for the tests; each emits one protocol
    // message and mutates nothing.
    changeTeam,
    toggleItemLock,
    toggleReady,
    selectTank,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, { "data-family": "roomScreen" });

      function wrapper(key) {
        const el = makeElement(target, "div", instance.id(key));
        setAttrs(el, { "data-feature": key });
        return el;
      }

      // -- roster (up to 8; the B05 list throws past 8) --
      const rosterWrap = wrapper("roster");
      rosterWrap.appendChild(roster.render(doc));
      root.appendChild(rosterWrap);

      // -- teams (the assignment, read from server state) --
      const teamsWrap = wrapper("teams");
      for (const team of TEAM_IDS) {
        const names = players
          .filter((player) => player.team === team)
          .map((player) => player.name);
        const column = makeElement(target, "div", instance.id(`team-${team}`));
        setAttrs(column, {
          "data-team": team,
          "data-count": String(names.length),
        });
        const heading = makeElement(
          target,
          "span",
          instance.id(`team-${team}-label`),
          team === "cinder" ? "Cinder" : "Tide",
        );
        setTokenStyle(heading, "color", tokens.text);
        column.appendChild(heading);
        for (const [index, name] of names.entries()) {
          const seat = makeElement(
            target,
            "span",
            instance.id(`team-${team}-seat-${index}`),
            name,
          );
          setTokenStyle(seat, "color", tokens.text);
          column.appendChild(seat);
        }
        teamsWrap.appendChild(column);
      }
      root.appendChild(teamsWrap);

      // -- tank select (16 OUR names, silhouettes by typeId) --
      const tankWrap = wrapper("tankSelect");
      for (const { button, mobile, silhouette } of tankOptions) {
        const option = makeElement(
          target,
          "div",
          instance.id(`tank-${mobile.typeId}`),
        );
        setAttrs(option, {
          "data-type-id": String(mobile.typeId),
          "data-silhouette-id": silhouette.id,
          "data-selected": String(selectedTank === mobile.typeId),
        });
        option.appendChild(button.render(doc));
        tankWrap.appendChild(option);
      }
      root.appendChild(tankWrap);

      // -- team change (intents; the reply re-renders the roster) --
      const changeWrap = wrapper("teamChange");
      for (const { team, selected, button } of teamButtons) {
        const el = button.render(doc);
        setAttrs(el, {
          "data-team-control": team,
          "data-team": team,
          "data-selected": String(selected),
          "aria-pressed": String(selected),
        });
        changeWrap.appendChild(el);
      }
      root.appendChild(changeWrap);

      // -- item lock (match setup, NEVER weather) --
      const lockWrap = wrapper("itemLock");
      setAttrs(lockWrap, {
        "data-locked": String(itemLock),
        "data-setup": "match",
      });
      lockWrap.appendChild(itemLockButton.render(doc));
      root.appendChild(lockWrap);

      // -- ready (per-player; startable only when every player is ready) --
      const readyWrap = wrapper("ready");
      setAttrs(readyWrap, { "data-startable": String(startable) });
      readyWrap.appendChild(readyButton.render(doc));
      readyWrap.appendChild(startButton.render(doc));
      root.appendChild(readyWrap);

      // -- map picker (the 11 OUR names) --
      const mapWrap = wrapper("mapPicker");
      for (const [index, button] of mapOptions.entries()) {
        const option = makeElement(
          target,
          "div",
          instance.id(`map-${index}`),
        );
        // B148: the picker carries each map's theme id too, so the map
        // picker and the client's theme resolution name the same theme
        // end to end.
        setAttrs(option, {
          "data-map-id": MAPS[index].id,
          "data-theme": MAPS[index].theme,
          "data-selected": String(mapId === MAPS[index].id),
        });
        option.appendChild(button.render(doc));
        mapWrap.appendChild(option);
      }
      root.appendChild(mapWrap);

      return root;
    },
  });
}

export default { ROOM_FEATURES, createRoomScreen, silhouetteForTypeId };