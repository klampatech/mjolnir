// art/src/ui/motion.js — the design's named timings and the Reduce-motion mechanism.
//
// Every timing the design names (design §6) is a named constant here and the
// matching CSS custom property in client/styles.css :root. Ambient loops are
// driven by those custom properties; Reduce motion stops them in two ways:
//   - the browser's `prefers-reduced-motion: reduce` media query;
//   - the in-game Reduce motion setting, applied as `data-reduce-motion="true"`
//     on the document element (B56 wires the checkbox to applyReduceMotion).
//
// With either one on, no ambient loop runs.

/** Every timing the design names, in seconds. */
export const MOTION_TIMINGS = Object.freeze({
  palmSway: 7,
  shipBob: 6,
  waterGlint: 5,
  fireflies: 8,
  watermarkDrift: 12,
  gradientRotation: 48,
  gradientColours: 32,
  tint: 0.3,
  mobileIdleBob: 2.8,
  aimArc: 1.6,
  satelliteHover: 4,
  satelliteBeam: 4,
  readyBreathe: 3,
  hoverLift: 0.2,
  // B118: the Sunset dock live layer, taken from the designer's recipe
  // (20-level-scenes-reference.js L[0]): the periods of t*0.15, t*2,
  // t*0.9, t*35 wrap 1500, t*5, t*1.3 and the mote drift wrap.
  sunRays: 41.89,
  dockReflection: 3.14,
  crateSwing: 6.98,
  gullsCross: 42.86,
  gullFlap: 1.26,
  lanternSway: 4.83,
  dockMotes: 116.67,
  // B119: the Moonlit jungle live layer, taken from the designer's recipe
  // (20-level-scenes-reference.js L[1]): the periods of t*0.7, t*0.8,
  // t*1.5 and the fireflies' t*0.4 / t*0.6 drift, and the 7 s blink cycle
  // with its 5.5 s open window.
  idolGlow: 8.98,
  vineSway: 7.85,
  eyeBlink: 7,
  eyeBlinkOpen: 5.5,
  fireflyPulse: 4.19,
  fireflyDriftX: 15.71,
  fireflyDriftY: 10.47,
  // B120: the Glacier live layer, taken from the designer's recipe
  // (20-level-scenes-reference.js L[2]): the aurora's t*0.35 wave,
  // the glint's 6 s (t % 6) sweep cycle, and the two snow falls'
  // wrap periods (760 / vy for vy 35 and 80).
  auroraRoll: 17.95,
  glintSweep: 6,
  snowFine: 21.71,
  snowFast: 9.5,
  // B121: the Lava cavern live layer, taken from the designer's recipe
  // (20-level-scenes-reference.js L[3]): the lavafall streaks' t*140
  // rise (wrap 370), the bubbles' t*0.35 swell (wrap 1), the cage's
  // t*0.7 swing (2 pi / 0.7), the embers' t*55 rise (wrap 440) and the
  // floor under-glow's t*2 breathe (2 pi / 2).
  lavafallPour: 2.64,
  bubbleSwell: 2.86,
  cageSwing: 8.98,
  emberRise: 13.82,
  underGlow: 3.14,
  // B156: the revised Wyrmspire live layer (2027-01-01 mock-up L[3] V3):
  // the poured sheets' streaks travel down on the t*0.55 cycle (wrap 1 /
  // 0.55) and the lake shimmer drifts on the t*20 wrap 1400.
  lavaSheetPour: 1.82,
  lakeShimmer: 70,
  // B157: the Warmtower live layer (2027-01-01 mock-up L[7] V3+V4): the
  // beacon glow flickers on t*5, its flame leaps on t*9, the balloon
  // drifts on a t*9 wrap 1500 and bobs on t*0.5, the painted sun rays
  // turn on t*0.03, birds cross on t*22 wrap 1700, the nine fog glows
  // slide on t*26 with the 1 / 1.4 / 1.8 depth multipliers, the beacon
  // sparks cycle on t*0.4 wrap 1, and the twelve town glows + flag sway
  // on t*3.
  beaconFlicker: 1.26,
  beaconTongue: 0.7,
  balloonBob: 12.57,
  balloonDrift: 166.67,
  sunRayTurn: 209.44,
  terracottaBirds: 77.27,
  terracottaFogFar: 73.08,
  terracottaFogMid: 52.2,
  terracottaFogNear: 40.6,
  beaconSparks: 2.5,
  terracottaGlow: 2.09,
  // B122: the Toxic swamp live layer, taken from the designer's recipe
  // (20-level-scenes-reference.js L[4]): the lantern pods' t*1 bob
  // (2 pi / 1) and t*2 glow (2 pi / 2), the pipe drips' t*0.8 fall
  // (wrap 1 / 0.8), the three fog bands' linear drift (wrap 1700 over
  // the speeds 12 / 21 / 30), the gas bubbles' rise (wrap 1 / 0.25) and
  // the slow green air motes' t*22 rise (wrap 440 / 22).
  lanternBob: 6.28,
  lanternGlow: 3.14,
  pipeDrip: 1.25,
  fogDriftFar: 141.67,
  fogDriftMid: 80.95,
  fogDriftNear: 56.67,
  bubbleRise: 4,
  moteDrift: 20,
  // B123: the Neon dusk live layer, taken from the designer's recipe
  // (20-level-scenes-reference.js L[5]): the windows' t*0.4 switch
  // (2 pi / 0.4), the monorail's t*190 wrap 2600 cross, the neon ring's
  // 5 s cycle with its 0.12 s stutter, the star's 4 s cycle with its
  // 0.7 s fall, and the pink air motes' linear drift (wrap 1400 over 18).
  windowSwitch: 15.71,
  monorailCross: 13.68,
  neonRing: 5,
  neonRingStutter: 0.12,
  starFall: 4,
  starFallSpan: 0.7,
  neonMotes: 77.78,
  // B124: the Warden, taken from the designer's recipe
  // (20-level-scenes-reference.js: warden/wd): the idle drift t*0.22
  // (2 pi / 0.22), hover t*1.4 (2 pi / 1.4), scan tilt t*0.5 (2 pi / 0.5),
  // the hanging dressings' sway t*1.6 (2 pi / 1.6), the swamp drip t*0.8
  // (1 / 0.8), the neon halo's spin t*2 (2 pi / 2), and the strike's
  // 0.9 s turn + 0.45 s beam (design §3).
  wardenIdleDrift: 28.56,
  wardenIdleHover: 4.49,
  wardenIdleScan: 12.57,
  wardenSway: 3.93,
  wardenDrip: 1.25,
  wardenHalo: 3.14,
  wardenTurn: 0.9,
  wardenBeam: 0.45,
});

/** The CSS custom property carrying each timing. */
export const MOTION_CSS_VARS = Object.freeze({
  palmSway: "--mjolnir-motion-palm-sway",
  shipBob: "--mjolnir-motion-ship-bob",
  waterGlint: "--mjolnir-motion-water-glint",
  fireflies: "--mjolnir-motion-fireflies",
  watermarkDrift: "--mjolnir-motion-watermark-drift",
  gradientRotation: "--mjolnir-motion-gradient-rotation",
  gradientColours: "--mjolnir-motion-gradient-colours",
  tint: "--mjolnir-motion-tint",
  mobileIdleBob: "--mjolnir-motion-mobile-idle-bob",
  aimArc: "--mjolnir-motion-aim-arc",
  satelliteHover: "--mjolnir-motion-satellite-hover",
  satelliteBeam: "--mjolnir-motion-satellite-beam",
  readyBreathe: "--mjolnir-motion-ready-breathe",
  hoverLift: "--mjolnir-motion-hover-lift",
  sunRays: "--mjolnir-motion-sun-rays",
  dockReflection: "--mjolnir-motion-dock-reflection",
  crateSwing: "--mjolnir-motion-crate-swing",
  gullsCross: "--mjolnir-motion-gulls-cross",
  gullFlap: "--mjolnir-motion-gull-flap",
  lanternSway: "--mjolnir-motion-lantern-sway",
  dockMotes: "--mjolnir-motion-dock-motes",
  idolGlow: "--mjolnir-motion-idol-glow",
  vineSway: "--mjolnir-motion-vine-sway",
  eyeBlink: "--mjolnir-motion-eye-blink",
  eyeBlinkOpen: "--mjolnir-motion-eye-blink-open",
  fireflyPulse: "--mjolnir-motion-firefly-pulse",
  fireflyDriftX: "--mjolnir-motion-firefly-drift-x",
  fireflyDriftY: "--mjolnir-motion-firefly-drift-y",
  auroraRoll: "--mjolnir-motion-aurora-roll",
  glintSweep: "--mjolnir-motion-glint-sweep",
  snowFine: "--mjolnir-motion-snow-fine",
  snowFast: "--mjolnir-motion-snow-fast",
  lavafallPour: "--mjolnir-motion-lavafall-pour",
  lavaSheetPour: "--mjolnir-motion-lava-sheet-pour",
  lakeShimmer: "--mjolnir-motion-lake-shimmer",
  beaconFlicker: "--mjolnir-motion-beacon-flicker",
  beaconTongue: "--mjolnir-motion-beacon-tongue",
  balloonBob: "--mjolnir-motion-balloon-bob",
  balloonDrift: "--mjolnir-motion-balloon-drift",
  sunRayTurn: "--mjolnir-motion-sun-ray-turn",
  terracottaBirds: "--mjolnir-motion-terracotta-birds",
  terracottaFogFar: "--mjolnir-motion-terracotta-fog-far",
  terracottaFogMid: "--mjolnir-motion-terracotta-fog-mid",
  terracottaFogNear: "--mjolnir-motion-terracotta-fog-near",
  beaconSparks: "--mjolnir-motion-beacon-sparks",
  terracottaGlow: "--mjolnir-motion-terracotta-glow",
  bubbleSwell: "--mjolnir-motion-bubble-swell",
  cageSwing: "--mjolnir-motion-cage-swing",
  emberRise: "--mjolnir-motion-ember-rise",
  underGlow: "--mjolnir-motion-under-glow",
  lanternBob: "--mjolnir-motion-lantern-bob",
  lanternGlow: "--mjolnir-motion-lantern-glow",
  pipeDrip: "--mjolnir-motion-pipe-drip",
  fogDriftFar: "--mjolnir-motion-fog-drift-far",
  fogDriftMid: "--mjolnir-motion-fog-drift-mid",
  fogDriftNear: "--mjolnir-motion-fog-drift-near",
  bubbleRise: "--mjolnir-motion-bubble-rise",
  moteDrift: "--mjolnir-motion-mote-drift",
  windowSwitch: "--mjolnir-motion-window-switch",
  monorailCross: "--mjolnir-motion-monorail-cross",
  neonRing: "--mjolnir-motion-neon-ring",
  neonRingStutter: "--mjolnir-motion-neon-ring-stutter",
  starFall: "--mjolnir-motion-star-fall",
  starFallSpan: "--mjolnir-motion-star-fall-span",
  neonMotes: "--mjolnir-motion-neon-motes",
  wardenIdleDrift: "--mjolnir-motion-warden-idle-drift",
  wardenIdleHover: "--mjolnir-motion-warden-idle-hover",
  wardenIdleScan: "--mjolnir-motion-warden-idle-scan",
  wardenSway: "--mjolnir-motion-warden-sway",
  wardenDrip: "--mjolnir-motion-warden-drip",
  wardenHalo: "--mjolnir-motion-warden-halo",
  wardenTurn: "--mjolnir-motion-warden-turn",
  wardenBeam: "--mjolnir-motion-warden-beam",
});

export const REDUCED_MOTION_ATTRIBUTE = "data-reduce-motion";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** The CSS value for a named timing ("7s", "2.8s", "0.2s"). */
export function motionDuration(name) {
  const seconds = MOTION_TIMINGS[name];
  if (typeof seconds !== "number") throw new Error(`unknown motion timing "${name}"`);
  return `${seconds}s`;
}

/** `var(--mjolnir-motion-<name>)`, the string the CSS rules use. */
export function motionVar(name) {
  const cssVar = MOTION_CSS_VARS[name];
  if (!cssVar) throw new Error(`unknown motion timing "${name}"`);
  return `var(${cssVar})`;
}

/** Read the browser's prefers-reduced-motion preference, if a browser exists. */
export function prefersReducedMotion(env = globalThis) {
  try {
    if (env && typeof env.matchMedia === "function") {
      return Boolean(env.matchMedia(REDUCED_MOTION_QUERY).matches);
    }
  } catch {
    // An environment without matchMedia has no preference to report.
  }
  return false;
}

/** Whether ambient loops may run, given the setting and the browser query. */
export function isAmbientMotionActive({
  reduceMotion = false,
  prefersReducedMotion: media = false,
} = {}) {
  return !reduceMotion && !media;
}

/** Apply the Reduce motion setting to a document element (or any root). */
export function applyReduceMotion(root, reduced) {
  if (!root) return false;
  const on = Boolean(reduced);
  if (typeof root.setAttribute === "function") {
    root.setAttribute(REDUCED_MOTION_ATTRIBUTE, on ? "true" : "false");
  } else if (root.dataset) {
    root.dataset.reduceMotion = on ? "true" : "false";
  }
  return on;
}

/** Read back the Reduce motion attribute applied to a root. */
export function isReduceMotionApplied(root) {
  if (!root) return false;
  if (typeof root.getAttribute === "function") {
    return root.getAttribute(REDUCED_MOTION_ATTRIBUTE) === "true";
  }
  return root.dataset?.reduceMotion === "true";
}

export default Object.freeze({
  MOTION_TIMINGS,
  MOTION_CSS_VARS,
  REDUCED_MOTION_ATTRIBUTE,
  REDUCED_MOTION_QUERY,
  motionDuration,
  motionVar,
  prefersReducedMotion,
  isAmbientMotionActive,
  applyReduceMotion,
  isReduceMotionApplied,
});
