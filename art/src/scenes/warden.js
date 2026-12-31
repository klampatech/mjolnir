// art/src/scenes/warden.js — the Warden scene entry (the system's slot;
// B124 lands its chassis, beam and playback).
//
// The Warden is the repo's name for the original's sky satellite
// (legal-stance.md §4). It is a scene-system id so the renderer can resolve
// it like any other scene; its drawing is B124's.

export const scene = Object.freeze({
  id: "warden",
  name: "Warden",
  kind: "warden",
  solid: false,
  props: Object.freeze([]),
});

export default scene;
