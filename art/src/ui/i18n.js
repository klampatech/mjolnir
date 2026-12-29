// art/src/ui/i18n.js — the UI string table and the language switch.
//
// B40: the settings screen's language switch actually swaps the strings.
// Every new screen in client/ui/ renders its user-facing text through
// translate(); no screen carries a hard-coded English sentence. Adding a
// language is adding one dictionary beside `en` and one entry in LANGUAGES.
//
// Plain data, frozen, no clock and no random source. Our own words only.

export const LANGUAGES = Object.freeze([
  Object.freeze({ code: "en", label: "English" }),
  Object.freeze({ code: "es", label: "Español" }),
]);

export const LANGUAGE_CODES = Object.freeze(LANGUAGES.map((l) => l.code));

const EN = Object.freeze({
  "app.title": "Mjolnir",
  "title.play": "Play",
  "title.store": "Store",
  "title.settings": "Settings",
  "title.help": "Help",
  "title.credits": "Credits",
  "title.exit": "Exit",
  "title.tagline": "Silhouettes under a deep sky.",
  "title.creditsBody":
    "Original silhouette art, audio, code, names, maps and UI. No original assets, code or names are used.",
  "title.creditsOpen": "Credits",
  "title.creditsClose": "Close credits",
  "loading.title": "Loading",
  "loading.label": "Preparing the match",
  "loading.cancel": "Back to title",
  "roomList.title": "Rooms",
  "roomList.join": "Join",
  "roomList.create": "Create room",
  "roomList.back": "Back to title",
  "roomList.empty": "No rooms open right now.",
  "roomList.count": "{players}/{max} players",
  "readyRoom.title": "Ready room",
  "readyRoom.leave": "Leave room",
  "battle.title": "Battle",
  "battle.help": "Help",
  "battle.pause": "Pause",
  "battle.chat": "Chat",
  "battle.spectate": "Spectate",
  "results.title": "Results",
  "results.winner": "Winner",
  "results.score": "Score",
  "results.gold": "Gold earned",
  "results.cash": "Cash earned",
  "results.back": "Back to title",
  "results.again": "Play again",
  "results.waiting": "Waiting for the server's result.",
  "results.none": "—",
  "store.title": "Store",
  "store.gold": "Gold",
  "store.owned": "Owned",
  "store.equip": "Equip",
  "store.back": "Back to title",
  "store.empty": "No cosmetics listed.",
  "settings.title": "Settings",
  "settings.sound": "Sound",
  "settings.video": "Video",
  "settings.controls": "Controls",
  "settings.language": "Language",
  "settings.mute": "Mute sound",
  "settings.unmute": "Unmute sound",
  "settings.masterVolume": "Master volume",
  "settings.music": "Music",
  "settings.effects": "Effects",
  "settings.parallax": "Parallax",
  "settings.particles": "Particles",
  "settings.quality": "Quality",
  "settings.qualityLow": "Low",
  "settings.qualityMedium": "Medium",
  "settings.qualityHigh": "High",
  "settings.on": "On",
  "settings.off": "Off",
  "settings.back": "Back to title",
  "controls.aimLeft": "Aim left",
  "controls.aimRight": "Aim right",
  "controls.powerUp": "Power up",
  "controls.powerDown": "Power down",
  "controls.fire": "Fire",
  "controls.chat": "Chat",
  "controls.help": "Help",
  "controls.pause": "Pause",
  "help.title": "Help",
  "help.bindings": "Key bindings",
  "help.close": "Close help",
  "chat.title": "Chat",
  "chat.room": "Room",
  "chat.whisper": "Whisper",
  "chat.guild": "Guild",
  "chat.placeholder": "Type a message",
  "chat.send": "Send",
  "chat.close": "Close chat",
  "chat.empty": "No messages yet.",
  "notice.title": "Notice",
  "notice.dismiss": "Dismiss",
  "notice.empty": "No notices.",
  "pause.title": "Paused",
  "pause.resume": "Resume",
  "pause.settings": "Settings",
  "pause.help": "Help",
  "pause.leave": "Leave match",
  "spectator.title": "Spectating",
  "spectator.following": "Following",
  "spectator.turn": "Turn",
  "spectator.leave": "Leave",
});

const ES = Object.freeze({
  "app.title": "Mjolnir",
  "title.play": "Jugar",
  "title.store": "Tienda",
  "title.settings": "Ajustes",
  "title.help": "Ayuda",
  "title.credits": "Créditos",
  "title.exit": "Salir",
  "title.tagline": "Siluetas bajo un cielo profundo.",
  "title.creditsBody":
    "Arte de siluetas, audio, código, nombres, mapas e interfaz originales. No se usan recursos, código ni nombres originales.",
  "title.creditsOpen": "Créditos",
  "title.creditsClose": "Cerrar créditos",
  "loading.title": "Cargando",
  "loading.label": "Preparando la partida",
  "loading.cancel": "Volver al título",
  "roomList.title": "Salas",
  "roomList.join": "Entrar",
  "roomList.create": "Crear sala",
  "roomList.back": "Volver al título",
  "roomList.empty": "No hay salas abiertas ahora.",
  "roomList.count": "{players}/{max} jugadores",
  "readyRoom.title": "Sala de espera",
  "readyRoom.leave": "Salir de la sala",
  "battle.title": "Batalla",
  "battle.help": "Ayuda",
  "battle.pause": "Pausa",
  "battle.chat": "Chat",
  "battle.spectate": "Observar",
  "results.title": "Resultados",
  "results.winner": "Ganador",
  "results.score": "Puntuación",
  "results.gold": "Oro ganado",
  "results.cash": "Efectivo ganado",
  "results.back": "Volver al título",
  "results.again": "Jugar de nuevo",
  "results.waiting": "Esperando el resultado del servidor.",
  "results.none": "—",
  "store.title": "Tienda",
  "store.gold": "Oro",
  "store.owned": "En posesión",
  "store.equip": "Equipar",
  "store.back": "Volver al título",
  "store.empty": "No hay cosméticos listados.",
  "settings.title": "Ajustes",
  "settings.sound": "Sonido",
  "settings.video": "Vídeo",
  "settings.controls": "Controles",
  "settings.language": "Idioma",
  "settings.mute": "Silenciar sonido",
  "settings.unmute": "Activar sonido",
  "settings.masterVolume": "Volumen maestro",
  "settings.music": "Música",
  "settings.effects": "Efectos",
  "settings.parallax": "Paralaje",
  "settings.particles": "Partículas",
  "settings.quality": "Calidad",
  "settings.qualityLow": "Baja",
  "settings.qualityMedium": "Media",
  "settings.qualityHigh": "Alta",
  "settings.on": "Sí",
  "settings.off": "No",
  "settings.back": "Volver al título",
  "controls.aimLeft": "Apuntar a la izquierda",
  "controls.aimRight": "Apuntar a la derecha",
  "controls.powerUp": "Más potencia",
  "controls.powerDown": "Menos potencia",
  "controls.fire": "Disparar",
  "controls.chat": "Chat",
  "controls.help": "Ayuda",
  "controls.pause": "Pausa",
  "help.title": "Ayuda",
  "help.bindings": "Teclas",
  "help.close": "Cerrar ayuda",
  "chat.title": "Chat",
  "chat.room": "Sala",
  "chat.whisper": "Susurro",
  "chat.guild": "Gremio",
  "chat.placeholder": "Escribe un mensaje",
  "chat.send": "Enviar",
  "chat.close": "Cerrar chat",
  "chat.empty": "Aún no hay mensajes.",
  "notice.title": "Aviso",
  "notice.dismiss": "Descartar",
  "notice.empty": "No hay avisos.",
  "pause.title": "En pausa",
  "pause.resume": "Reanudar",
  "pause.settings": "Ajustes",
  "pause.help": "Ayuda",
  "pause.leave": "Salir de la partida",
  "spectator.title": "Observando",
  "spectator.following": "Siguiendo",
  "spectator.turn": "Turno",
  "spectator.leave": "Salir",
});

export const STRINGS = Object.freeze({ en: EN, es: ES });
export const BASE_LANGUAGE = "en";

export function hasLanguage(code) {
  return typeof code === "string" && Object.hasOwn(STRINGS, code);
}

export function normalizeLanguage(code) {
  return hasLanguage(code) ? code : BASE_LANGUAGE;
}

/** Translate one key for a language, with {var} interpolation. */
export function translate(lang, key, vars = {}) {
  const code = normalizeLanguage(lang);
  const dict = STRINGS[code];
  const template =
    dict && Object.hasOwn(dict, key)
      ? dict[key]
      : Object.hasOwn(EN, key)
        ? EN[key]
        : key;
  return String(template).replace(/\{(\w+)\}/g, (match, name) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : match,
  );
}

/** A bound translator for one language. */
export function translator(lang) {
  return (key, vars) => translate(lang, key, vars);
}

export default { LANGUAGES, LANGUAGE_CODES, STRINGS, translate, translator, hasLanguage };
