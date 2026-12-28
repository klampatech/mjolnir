// client/ui/aim.js
//
// Owned by: B26 — the aim widget.
//
// The widget shows BOTH bands of the mobile x shot, exactly as the table
// states them (spec.md §3): the AIM CLAMP (what the mobile may be aimed
// at) and the TRUE-ANGLE BAND (the slice that hits true). The band is
// gameplay-critical — a shot inside the band does full damage and one
// outside it does not — so the widget reads the bands from the loaded
// table through shared/aim.js and renders them with no rounding and no
// widening. Where the band equals the clamp there is NO false-angle
// penalty, and the widget's "outside the band" state is unreachable for
// that mobile x shot (it must not imply a penalty that does not exist).
//
// The native angle LUT resolves a velocity angle to a multiple of 3°
// (adaptation); the UI still presents integer degrees (spec.md §3). The
// widget displays the integer aim it is given and emits through
// validateAim, so what it emits is exactly what the simulation accepts.
//
// One owner per DOM id (PLAN.md §3): every id this module creates is
// namespaced `ui-aim-<n>-…` and belongs to this module alone.
//
// The presentation is deterministic and render-agnostic: plain DOM via
// the B05 helpers, no clock, no random source, no network.

import {
  getAimClamp,
  getTrueAngleBand,
  hasNoFalseAnglePenalty,
  isFalseAngle,
  isRearFacing,
  penaltyFor,
  validateAim,
} from "../../shared/aim.js";
import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/base.js";

const FULL_RANGE = 180; // the aim axis is 0..180 degrees (spec.md §3)

function percent(value) {
  return `${((value / FULL_RANGE) * 100).toFixed(4)}%`;
}

/**
 * Create the aim widget for one mobile x shot at one aim angle.
 *
 * @param {object} options
 * @param {number|object} options.mobile - a mobile typeId or row
 * @param {"S1"|"S2"|"SS"} [options.shot] - the shot type
 * @param {number} [options.angle] - the current aim, integer degrees
 */
export function createAimWidget(options = {}) {
  const { mobile, shot = "S1", angle = 0 } = options;

  // The bands come from the loaded table — never from a forged row and
  // never recomputed here. getAimClamp/getTrueAngleBand resolve through
  // shared/aim.js, which always reads the loaded table.
  const clamp = getAimClamp(mobile, shot);
  const band = getTrueAngleBand(mobile, shot);
  const degenerate = hasNoFalseAnglePenalty(mobile, shot);
  const inBand = !isFalseAngle(mobile, shot, angle);
  const penalty = penaltyFor(mobile, shot, angle);
  const rearFacing = isRearFacing(mobile);
  const typeId =
    typeof mobile === "number" ? mobile : mobile?.typeId;

  if (!Number.isInteger(angle)) {
    throw new TypeError(
      `aim widget: angle must be an integer degree (got ${JSON.stringify(angle)})`,
    );
  }

  const instance = createInstance("aim");
  const tokens = deepFreeze({
    track: "fill.near",
    clamp: "accent.neutral",
    band: "accent.heal",
    marker: "accent.danger",
    text: "accent.neutral",
  });

  return deepFreeze({
    family: "aimWidget",
    namespace: instance.namespace,
    rootId: instance.rootId,
    typeId,
    shot,
    angle,
    clamp,
    band,
    degenerate,
    inBand,
    penalty,
    rearFacing,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, {
        "data-family": "aimWidget",
        "data-shot": shot,
        "data-type-id": String(typeId),
        "data-clamp-min": String(clamp.min),
        "data-clamp-max": String(clamp.max),
        "data-band-min": String(band.min),
        "data-band-max": String(band.max),
        "data-angle": String(angle),
        "data-in-band": String(inBand),
        "data-penalty": penalty,
        "data-degenerate": String(degenerate),
        "data-rear-facing": String(rearFacing),
        role: "group",
        "aria-label": `aim ${angle} degrees`,
      });

      // The readout: integer degrees, and the band state.
      const readout = makeElement(
        target,
        "span",
        instance.id("readout"),
        `${angle}°`,
      );
      setAttrs(readout, { "data-role": "angle" });
      setTokenStyle(readout, "color", tokens.text);

      const bandState = makeElement(
        target,
        "span",
        instance.id("band-state"),
        inBand ? "full damage" : "outside true band",
      );
      setAttrs(bandState, { "data-role": "band-state" });
      setTokenStyle(bandState, "color", tokens.text);

      // The clamp track: the whole 0..180 axis, with the clamp segment
      // highlighted and the true-angle band drawn inside it. Positions
      // are exact percentages of the table values — no rounding of the
      // values themselves.
      const track = makeElement(target, "div", instance.id("track"));
      setAttrs(track, { "data-role": "clamp-track" });
      setTokenStyle(track, "backgroundColor", tokens.track);
      setStyle(track, "backgroundImage", "none");

      const clampSegment = makeElement(target, "div", instance.id("clamp"));
      setAttrs(clampSegment, {
        "data-role": "clamp",
        "data-min": String(clamp.min),
        "data-max": String(clamp.max),
        "data-left": percent(clamp.min),
        "data-width": percent(clamp.max - clamp.min),
      });
      setTokenStyle(clampSegment, "backgroundColor", tokens.clamp);
      setStyle(clampSegment, "position", "absolute");
      setStyle(clampSegment, "left", percent(clamp.min));
      setStyle(clampSegment, "width", percent(clamp.max - clamp.min));

      const bandSegment = makeElement(target, "div", instance.id("band"));
      setAttrs(bandSegment, {
        "data-role": "band",
        "data-min": String(band.min),
        "data-max": String(band.max),
        "data-left": percent(band.min),
        "data-width": percent(band.max - band.min),
      });
      setTokenStyle(bandSegment, "backgroundColor", tokens.band);
      setStyle(bandSegment, "position", "absolute");
      setStyle(bandSegment, "left", percent(band.min));
      setStyle(bandSegment, "width", percent(band.max - band.min));

      // The current-aim marker, at the integer angle.
      const marker = makeElement(target, "div", instance.id("marker"));
      setAttrs(marker, {
        "data-role": "marker",
        "data-angle": String(angle),
        "data-left": percent(angle),
      });
      setTokenStyle(marker, "backgroundColor", tokens.marker);
      setStyle(marker, "position", "absolute");
      setStyle(marker, "left", percent(angle));

      track.appendChild(clampSegment);
      track.appendChild(bandSegment);
      track.appendChild(marker);
      root.appendChild(readout);
      root.appendChild(bandState);
      root.appendChild(track);
      return root;
    },
  });
}

/**
 * The aim the widget emits: exactly what the simulation accepts — an
 * integer inside the mobile's clamp for this shot, or a RangeError
 * (spec.md §3: the simulation validates the aim before firing).
 */
export function emitAim(options = {}) {
  const { mobile, shot, angle } = options;
  return validateAim(mobile, shot, angle);
}