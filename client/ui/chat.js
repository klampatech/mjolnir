// client/ui/chat.js — the chat panel overlay (B40).
//
// Three channels — room, whisper and guild — each with its own history and
// one shared input. Every control is keyboard reachable end to end: the
// channel tabs, the message input, the send button and the close button
// are all focusable and answer Enter/Space (and Enter in the input sends).
// Sending emits an intent through onSend; incoming lines arrive via
// panel.receive() from the server's chat:message frames.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  makeSection,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";

export const SCREEN_ID = "chat";
const instance = createInstance("screen-chat");
export const SCREEN_NAMESPACE = instance.namespace;

export const CHAT_CHANNELS = Object.freeze(["room", "whisper", "guild"]);

function normalizeChannel(channel, fallback = "room") {
  return CHAT_CHANNELS.includes(channel) ? channel : fallback;
}

export function createChatPanel(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  let channel = normalizeChannel(options.channel ?? options.initialChannel, "room");
  const histories = { room: [], whisper: [], guild: [] };
  if (options.history && typeof options.history === "object") {
    for (const key of CHAT_CHANNELS) {
      if (Array.isArray(options.history[key])) {
        histories[key].push(
          ...options.history[key].map((message) => ({
            from: String(message?.from ?? "server"),
            text: String(message?.text ?? ""),
            channel: key,
          })),
        );
      }
    }
  }

  const api = {
    family: "screen-chat",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    channels: CHAT_CHANNELS,
    language,
    getChannel() {
      return channel;
    },
    setChannel(next) {
      channel = normalizeChannel(next, channel);
      return channel;
    },
    getHistory(ch = channel) {
      return histories[normalizeChannel(ch, channel)].slice();
    },
    receive(message) {
      const ch = normalizeChannel(message?.channel, channel);
      const entry = {
        from: String(message?.from ?? "server"),
        text: String(message?.text ?? ""),
        channel: ch,
      };
      histories[ch].push(entry);
      return entry;
    },
    send(text) {
      const value = String(text ?? "").trim();
      if (value.length === 0) return null;
      const message = { channel, text: value };
      if (typeof options.onSend === "function") options.onSend(message);
      return message;
    },
  };

  return Object.assign(api, {
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-overlay": "chat",
        "role": "dialog",
        "aria-modal": "true",
        "data-channel": channel,
      });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("chat.title")));

      // -- channel tabs: focusable and keyboard-activated --
      const tabs = doc.createElement("div");
      tabs.setAttribute("id", instance.id("tabs"));
      setAttrs(tabs, { role: "tablist", "aria-label": t("chat.title") });
      for (const entry of CHAT_CHANNELS) {
        const active = entry === channel;
        const tab = makeButton(
          doc,
          instance,
          `channel-${entry}`,
          t(`chat.${entry}`),
          () => {
            channel = entry;
            if (typeof options.onChannelChange === "function") options.onChannelChange(entry);
          },
          { action: `channel-${entry}` },
        );
        setAttrs(tab, {
          role: "tab",
          "aria-selected": String(active),
          tabindex: "0",
          "data-channel": entry,
        });
        tabs.appendChild(tab);
      }
      root.appendChild(tabs);

      // -- history of the active channel --
      const history = makeSection(doc, instance, "history", {
        role: "log",
        "aria-live": "polite",
        "aria-label": t(`chat.${channel}`),
        "data-history-channel": channel,
      });
      const entries = histories[channel];
      if (entries.length === 0) {
        const empty = doc.createElement("p");
        empty.setAttribute("id", instance.id("empty"));
        empty.textContent = t("chat.empty");
        setTokenStyle(empty, "color", "sky.sunCore");
        history.appendChild(empty);
      }
      entries.forEach((entry, index) => {
        const row = doc.createElement("div");
        row.setAttribute("id", instance.id(`message-${index}`));
        setAttrs(row, {
          "data-message-index": String(index),
          "data-from": entry.from,
          "data-channel": entry.channel,
        });
        row.textContent = `${entry.from}: ${entry.text}`;
        setTokenStyle(row, "color", "sky.sunCore");
        history.appendChild(row);
      });
      root.appendChild(history);

      // -- input + send --
      const compose = doc.createElement("div");
      compose.setAttribute("id", instance.id("compose"));
      const input = doc.createElement("input");
      input.setAttribute("id", instance.id("input"));
      setAttrs(input, {
        type: "text",
        tabindex: "0",
        role: "textbox",
        placeholder: t("chat.placeholder"),
        "aria-label": t("chat.placeholder"),
        "data-channel": channel,
      });
      input.value = "";
      input.addEventListener("input", (event) => {
        input.value = String(event?.target?.value ?? input.value ?? "");
      });
      input.addEventListener("keydown", (event) => {
        if (!event) return;
        if (event.key === "Enter") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          const sent = api.send(input.value);
          if (sent) input.value = "";
        } else if (event.key === "Escape" && typeof options.onClose === "function") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          options.onClose(event);
        }
      });
      compose.appendChild(input);

      const sendButton = makeButton(
        doc,
        instance,
        "send",
        t("chat.send"),
        () => {
          const sent = api.send(input.value);
          if (sent) input.value = "";
        },
        { action: "send" },
      );
      compose.appendChild(sendButton);
      root.appendChild(compose);

      const closeButton = makeButton(doc, instance, "close", t("chat.close"), options.onClose, {
        action: "close",
      });
      root.appendChild(closeButton);
      root.addEventListener("keydown", (event) => {
        if (event && event.key === "Escape" && typeof options.onClose === "function") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          options.onClose(event);
        }
      });

      finalizeScreenRoot(root, budget);
      return root;
    },
  });
}

export const createScreen = createChatPanel;
export default { SCREEN_ID, SCREEN_NAMESPACE, CHAT_CHANNELS, createChatPanel, createScreen };
