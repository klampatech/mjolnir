// art/src/ui/noticeQueue.js — server notices as a FIFO queue.
//
// B40 criterion 8: a notice that arrives while another is showing is not
// dropped; the queue drains in arrival order. Pure data, deterministic.

export const NOTICE_SEVERITIES = Object.freeze(["info", "warning", "danger", "heal"]);

function normalizeNotice(notice, fallbackId = null) {
  if (typeof notice === "string") {
    return { id: fallbackId, text: notice, severity: "info" };
  }
  const src = notice && typeof notice === "object" ? notice : {};
  return {
    ...src,
    id: src.id ?? fallbackId,
    text: String(src.text ?? ""),
    severity: NOTICE_SEVERITIES.includes(src.severity) ? src.severity : "info",
  };
}

export function createNoticeQueue(initial = []) {
  const items = [];
  const list = Array.isArray(initial) ? initial : [];
  for (const [index, notice] of list.entries()) {
    if (notice !== null && notice !== undefined) {
      items.push(normalizeNotice(notice, `notice-${index}`));
    }
  }

  return {
    enqueue(notice, id = null) {
      if (notice === null || notice === undefined) return null;
      const normalized = normalizeNotice(notice, id ?? `notice-${items.length}`);
      items.push(normalized);
      return normalized;
    },
    enqueueMany(notices) {
      if (!Array.isArray(notices)) return [];
      return notices
        .filter((notice) => notice !== null && notice !== undefined)
        .map((notice) => this.enqueue(notice));
    },
    get size() {
      return items.length;
    },
    get pending() {
      return items.length;
    },
    current() {
      return items.length > 0 ? { ...items[0] } : null;
    },
    dismiss() {
      return items.length > 0 ? items.shift() : null;
    },
    drain() {
      return items.splice(0, items.length);
    },
    list() {
      return items.map((notice) => ({ ...notice }));
    },
  };
}

export default { createNoticeQueue, NOTICE_SEVERITIES };
