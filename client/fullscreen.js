// client/fullscreen.js — the Fullscreen setting's browser wiring (B94).
//
// The game fills the browser window by default; the Display panel's
// Fullscreen checkbox is OS-level fullscreen (no browser chrome), so it is
// wired to the browser's Fullscreen API instead of being a dead checkbox.
// Every browser call is guarded and a refused request is reported honestly
// (the checkbox follows the browser's real state, never the request).

export function fullscreenElement(doc) {
  if (!doc) return null;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function isFullscreen(doc) {
  return Boolean(fullscreenElement(doc));
}

export function fullscreenSupported(doc) {
  const el = doc?.documentElement;
  return Boolean(
    el &&
      (typeof el.requestFullscreen === "function" ||
        typeof el.webkitRequestFullscreen === "function"),
  );
}

/** Ask the browser for OS-level fullscreen (or leave it); resolves to the real state. */
export async function setFullscreen(doc, want) {
  if (!doc) return false;
  try {
    if (want) {
      const el = doc.documentElement;
      const request = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
      if (typeof request === "function") await request.call(el);
    } else {
      const exit = doc.exitFullscreen ?? doc.webkitExitFullscreen;
      if (typeof exit === "function") await exit.call(doc);
    }
  } catch {
    // The browser refused (not a user gesture, or the host forbids it).
  }
  return isFullscreen(doc);
}

/** Subscribe to the browser's fullscreen change; returns the unsubscribe. */
export function onFullscreenChange(doc, listener) {
  if (!doc || typeof doc.addEventListener !== "function") return () => {};
  const events = ["fullscreenchange", "webkitfullscreenchange"];
  for (const event of events) doc.addEventListener(event, listener);
  return () => {
    for (const event of events) {
      if (typeof doc.removeEventListener === "function") {
        doc.removeEventListener(event, listener);
      }
    }
  };
}

export default {
  fullscreenElement,
  isFullscreen,
  fullscreenSupported,
  setFullscreen,
  onFullscreenChange,
};
