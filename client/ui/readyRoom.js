// client/ui/readyRoom.js — the ready room screen (B40).
//
// Composes B27's room screen (client/ui/room.js) rather than rebuilding it:
// the roster, teams, tank select, team change, item lock, ready and map
// picker all remain B27's. This screen adds the B40 frame, a heading and the
// leave-room path back to the room list.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  setAttrs,
} from "../../art/src/ui/screen.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import { createRoomScreen, ROOM_FEATURES } from "./room.js";

export const SCREEN_ID = "readyRoom";
const instance = createInstance("screen-readyRoom");
export const SCREEN_NAMESPACE = instance.namespace;

export { ROOM_FEATURES };

export function createReadyRoomScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const room = createRoomScreen(options.roomState ?? {}, options.handlers ?? {});

  return {
    family: "screen-readyRoom",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    room,
    features: ROOM_FEATURES,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, { "data-embedded-screen": "room" });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("readyRoom.title")));

      const mount = doc.createElement("div");
      mount.setAttribute("id", instance.id("room-mount"));
      mount.setAttribute("data-embedded", "room");
      mount.appendChild(room.render(doc));
      root.appendChild(mount);

      const leave = makeButton(doc, instance, "leave", t("readyRoom.leave"), options.onLeave, {
        action: "leave",
      });
      root.appendChild(leave);

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createReadyRoomScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createReadyRoomScreen, createScreen };
