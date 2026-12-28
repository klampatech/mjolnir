// art/src/audio/engine.js — the audio engine facade.
//
// Muted mode schedules nothing and leaves the mixer's state untouched; the
// game stays fully playable with audio OFF (every cue has a visual/HUD
// counterpart in the registry). The turn warning fires from the turn clock
// at exactly 400 simulation ticks.

import { createMixer, DEFAULT_MAX_VOICES } from "./mixer.js";
import { createTurnClock, TURN_WINDOW_TICKS } from "./clock.js";
import { createBreezeBed } from "./wind.js";

export function createAudioEngine({
  muted = false,
  maxVoices = DEFAULT_MAX_VOICES,
  onSchedule = null,
  windBaseStrength = 0,
  windSmoothing = 0.25,
} = {}) {
  const mixer = createMixer({ maxVoices, onSchedule });
  if (muted) mixer.setMuted(true);
  const windBed = createBreezeBed({ baseStrength: windBaseStrength, smoothing: windSmoothing });
  const turnClock = createTurnClock({
    onWarning: ({ tick }) => mixer.trigger("turnWarning", tick),
  });

  return {
    get muted() {
      return mixer.muted;
    },
    setMuted(value) {
      return mixer.setMuted(value);
    },
    get voices() {
      return mixer.voices;
    },
    get turnTicks() {
      return turnClock.tick;
    },
    get turnWarningFired() {
      return turnClock.fired;
    },
    get windBed() {
      return windBed;
    },
    // Simulation-driven: no wall clock and no random source.
    tick(turnTicks = 1, { windStrength, tick } = {}) {
      turnClock.advance(turnTicks);
      if (typeof windStrength === "number") windBed.setBaseStrength(windStrength);
      const simTick = tick ?? turnClock.tick;
      mixer.setSimulationTick(simTick);
      return windBed.update(turnClock.tick, { seed: 0 });
    },
    advanceBreeze(ticks, options = {}) {
      return windBed.update(ticks, options);
    },
    trigger(cueName, tick) {
      return mixer.trigger(cueName, tick);
    },
    resetTurn() {
      turnClock.reset();
    },
    turnLimitTicks: TURN_WINDOW_TICKS,
  };
}
