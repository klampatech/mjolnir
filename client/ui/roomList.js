// client/ui/roomList.js — the room list screen (B40).
//
// Renders the rooms the server listed, exactly as supplied: name, occupancy
// and state. Joining a room emits the room id through onJoin; creating a
// room calls onCreate; back returns to the title screen.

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

export const SCREEN_ID = "roomList";
const instance = createInstance("screen-roomList");
export const SCREEN_NAMESPACE = instance.namespace;

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "room";
}

export function createRoomListScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const rooms = Array.isArray(options.rooms) ? options.rooms : [];

  return {
    family: "screen-roomList",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    rooms,
    language,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-room-count": String(rooms.length),
        "data-empty": String(rooms.length === 0),
      });
      const t = (key, vars) => translate(language, key, vars);

      root.appendChild(makeHeading(doc, instance, "heading", t("roomList.title")));

      const list = makeSection(doc, instance, "rooms", { "data-list": "rooms" });
      if (rooms.length === 0) {
        const empty = doc.createElement("p");
        empty.setAttribute("id", instance.id("empty"));
        empty.textContent = t("roomList.empty");
        setTokenStyle(empty, "color", "sky.sunCore");
        list.appendChild(empty);
      }
      const setName = (el) => setTokenStyle(el, "color", "sky.sunCore");
      rooms.forEach((room, index) => {
        const id = String(room?.id ?? `room-${index}`);
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`room-${slug(id)}`));
        setAttrs(row, {
          "data-room-id": id,
          "data-room-state": String(room?.state ?? "open"),
          "data-players": String(room?.players ?? 0),
          "data-max-players": String(room?.maxPlayers ?? 8),
        });
        setTokenStyle(row, "color", "sky.sunCore");
        const name = doc.createElement("span");
        name.setAttribute("id", instance.id(`room-${slug(id)}-name`));
        name.textContent = String(room?.name ?? id);
        setName(name);
        row.appendChild(name);
        const count = doc.createElement("span");
        count.setAttribute("id", instance.id(`room-${slug(id)}-count`));
        count.textContent = t("roomList.count", {
          players: room?.players ?? 0,
          max: room?.maxPlayers ?? 8,
        });
        setTokenStyle(count, "color", "sky.sunCore");
        row.appendChild(count);
        const join = makeButton(
          doc,
          instance,
          `room-${slug(id)}-join`,
          t("roomList.join"),
          () => {
            if (typeof options.onJoin === "function") options.onJoin(id, room);
          },
          { action: "join" },
        );
        join.setAttribute("data-room-id", id);
        row.appendChild(join);
        list.appendChild(row);
      });
      root.appendChild(list);

      const create = makeButton(doc, instance, "create", t("roomList.create"), options.onCreate, {
        action: "create",
      });
      root.appendChild(create);
      const back = makeButton(doc, instance, "back", t("roomList.back"), options.onBack, {
        action: "back",
      });
      root.appendChild(back);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createRoomListScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createRoomListScreen, createScreen };
