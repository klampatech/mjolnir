// client/ui/notice.js — the notice overlay (B40).
//
// The notices are a FIFO queue (art/src/ui/noticeQueue.js), not a slot: a
// notice arriving while another is showing is queued and never dropped, and
// dismissing shows the next one in arrival order. Server notice events
// arrive through the shell state and are enqueued in order.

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
import { createNoticeQueue } from "../../art/src/ui/noticeQueue.js";

export const SCREEN_ID = "notice";
const instance = createInstance("screen-notice");
export const SCREEN_NAMESPACE = instance.namespace;

export function createNoticeOverlay(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const queue = options.queue ?? createNoticeQueue(options.notices ?? []);

  const api = {
    family: "screen-notice",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    queue,
    enqueue(notice, id) {
      return queue.enqueue(notice, id);
    },
    dismiss() {
      const dismissed = queue.dismiss();
      if (dismissed && typeof options.onDismiss === "function") {
        options.onDismiss(dismissed);
      }
      return dismissed;
    },
    current() {
      return queue.current();
    },
    queueSize() {
      return queue.size;
    },
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      const current = queue.current();
      setAttrs(root, {
        "data-overlay": "notice",
        "role": "status",
        "aria-live": "polite",
        "data-queue-length": String(queue.size),
        "data-empty": String(current === null),
        "data-notice-id": current?.id === null || current?.id === undefined ? "" : String(current.id),
        "data-notice-severity": current?.severity ?? "",
      });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("notice.title")));

      const panel = makeSection(doc, instance, "panel");
      if (current) {
        const text = doc.createElement("p");
        text.setAttribute("id", instance.id("text"));
        text.setAttribute("data-role", "notice-text");
        text.textContent = current.text;
        setTokenStyle(text, "color", "sky.sunCore");
        panel.appendChild(text);
      } else {
        const empty = doc.createElement("p");
        empty.setAttribute("id", instance.id("empty"));
        empty.textContent = t("notice.empty");
        setTokenStyle(empty, "color", "sky.sunCore");
        panel.appendChild(empty);
      }
      root.appendChild(panel);

      const dismiss = makeButton(
        doc,
        instance,
        "dismiss",
        t("notice.dismiss"),
        current ? () => api.dismiss() : null,
        { action: "dismiss" },
      );
      if (!current) {
        dismiss.setAttribute("disabled", "");
        dismiss.setAttribute("aria-disabled", "true");
      }
      root.appendChild(dismiss);
      finalizeScreenRoot(root, budget);
      return root;
    },
  };
  return api;
}

export const createScreen = createNoticeOverlay;
export default { SCREEN_ID, SCREEN_NAMESPACE, createNoticeOverlay, createScreen };
