// art/src/audio/registry.js — the cue registry.
//
// Every cue declares a non-audio counterpart so the game stays fully playable
// with audio OFF (the wind gauge / timer / flashes carry the information).
// Weather cue names are ours (Beacon, Cyclone, Arc, Gale, Warden, Nightsong,
// Umbra); none of the original's weather names are used.

export const WEATHER_CUES = Object.freeze([
  "Beacon",
  "Cyclone",
  "Arc",
  "Gale",
  "Warden",
  "Nightsong",
  "Umbra",
]);

export const CUE_NAMES = Object.freeze([
  "shotLaunch",
  "impact",
  "terrainCarve",
  "wind",
  "ui",
  ...WEATHER_CUES,
  "turnWarning",
]);

const counterpart = (type, element, description) =>
  Object.freeze({ type, element, description });

export const AUDIO_CUES = Object.freeze({
  shotLaunch: Object.freeze({
    file: "shot-launch.wav",
    category: "shot",
    counterpart: counterpart("visual-flash", "hud-muzzle-flash", "muzzle flash on the firing mobile"),
  }),
  impact: Object.freeze({
    file: "impact.wav",
    category: "impact",
    counterpart: counterpart("visual-flash", "hud-impact-flash", "impact flash and debris ring at the hit point"),
  }),
  terrainCarve: Object.freeze({
    file: "terrain-carve.wav",
    category: "terrain",
    counterpart: counterpart("hud-element", "hud-terrain-crater", "the carved crater edge in the terrain"),
  }),
  wind: Object.freeze({
    file: "wind.wav",
    category: "ambient",
    counterpart: counterpart("hud-gauge", "hud-wind-gauge", "B26 wind gauge showing signed strength and direction"),
  }),
  ui: Object.freeze({
    file: "ui.wav",
    category: "ui",
    counterpart: counterpart("hud-element", "ui-focus-ring", "focus ring and pressed-state change on the control"),
  }),
  Beacon: Object.freeze({
    file: "beacon.wav",
    category: "weather",
    counterpart: counterpart("visual-flash", "hud-weather-beacon", "beacon amplification ring flash"),
  }),
  Cyclone: Object.freeze({
    file: "cyclone.wav",
    category: "weather",
    counterpart: counterpart("visual-flash", "hud-weather-cyclone", "cyclone spiral effect on the stage"),
  }),
  Arc: Object.freeze({
    file: "arc.wav",
    category: "weather",
    counterpart: counterpart("visual-flash", "hud-weather-arc", "arc discharge flash across the stage"),
  }),
  Gale: Object.freeze({
    file: "gale.wav",
    category: "weather",
    counterpart: counterpart("hud-gauge", "hud-weather-gale", "gale wind streak and wind gauge change"),
  }),
  Warden: Object.freeze({
    file: "warden.wav",
    category: "weather",
    counterpart: counterpart("visual-flash", "hud-weather-warden", "warden satellite ring pulse"),
  }),
  Nightsong: Object.freeze({
    file: "nightsong.wav",
    category: "weather",
    counterpart: counterpart("visual-flash", "hud-weather-nightsong", "nightsong healing ring and HP change"),
  }),
  Umbra: Object.freeze({
    file: "umbra.wav",
    category: "weather",
    counterpart: counterpart("visual-flash", "hud-weather-umbra", "umbra eclipse darkening overlay"),
  }),
  turnWarning: Object.freeze({
    file: "turn-warning.wav",
    category: "timer",
    counterpart: counterpart("hud-element", "hud-turn-timer-warning", "turn timer warning state at 400 ticks"),
  }),
});

export const CUE_CATEGORIES = Object.freeze([
  "shot",
  "impact",
  "terrain",
  "ambient",
  "ui",
  "weather",
  "timer",
]);

for (const name of CUE_NAMES) {
  const cue = AUDIO_CUES[name];
  if (!cue) throw new Error(`missing cue ${name}`);
  if (!cue.counterpart || !cue.counterpart.element) {
    throw new Error(`cue ${name} has no non-audio counterpart`);
  }
}

export default AUDIO_CUES;
