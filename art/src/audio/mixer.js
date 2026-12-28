// art/src/audio/mixer.js — bounded, deterministic, sim-tick-driven mixer.
//
// No clock calls, no random source: voices are tagged with the simulation
// tick passed in by the caller, so audio never feeds back into the rules.

import { AUDIO_CUES } from "./registry.js";

export const DEFAULT_MAX_VOICES = 8;

export function createMixer({ maxVoices = DEFAULT_MAX_VOICES, onSchedule = null } = {}) {
  if (!Number.isInteger(maxVoices) || maxVoices < 1) {
    throw new RangeError("maxVoices must be a positive integer");
  }
  let voices = [];
  let simulationTick = 0;
  let muted = false;
  let nextId = 1;
  let dropped = 0;

  return {
    get maxVoices() {
      return maxVoices;
    },
    get muted() {
      return muted;
    },
    get simulationTick() {
      return simulationTick;
    },
    get voices() {
      return Object.freeze(voices.slice());
    },
    get dropped() {
      return dropped;
    },
    setMuted(value) {
      muted = Boolean(value);
      if (muted) voices = [];
      return muted;
    },
    setSimulationTick(tick) {
      if (!Number.isInteger(tick) || tick < 0) {
        throw new RangeError("simulation tick must be a non-negative integer");
      }
      simulationTick = tick;
      return simulationTick;
    },
    trigger(cueName, tick = simulationTick) {
      if (!Object.hasOwn(AUDIO_CUES, cueName)) {
        throw new Error(`unknown audio cue "${cueName}"`);
      }
      if (!Number.isInteger(tick) || tick < 0) {
        throw new RangeError("voice tick must be a non-negative simulation tick");
      }
      if (muted) {
        return Object.freeze({
          scheduled: false,
          muted: true,
          reason: "muted",
          cueName,
          tick,
        });
      }
      if (voices.length >= maxVoices) {
        dropped += 1;
        return Object.freeze({
          scheduled: false,
          muted: false,
          reason: "voice-cap",
          cueName,
          tick,
        });
      }
      const voice = Object.freeze({ id: nextId++, cueName, tick });
      voices.push(voice);
      if (typeof onSchedule === "function") onSchedule(voice);
      return Object.freeze({
        scheduled: true,
        muted: false,
        cueName,
        tick,
        voice,
        activeVoices: voices.length,
      });
    },
    release(id) {
      const index = voices.findIndex((voice) => voice.id === id);
      if (index < 0) return false;
      voices.splice(index, 1);
      return true;
    },
    reset() {
      voices = [];
      dropped = 0;
      nextId = 1;
    },
  };
}
