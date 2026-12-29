// art/src/ui/valueBar.js — the value bar family: HP, shield, delay, wind.
//
// Flat value plane + a 1 px separator; no gradient, no inner shadow
// (style-bible §2). Fill fraction is derived from value and max, never
// hand-set. Wind is the only bidirectional/signed bar (spec.md §8.3).

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";

export const VALUE_BAR_PRESETS = deepFreeze({
  hp: {
    kind: "hp",
    label: "HP",
    unit: "hp",
    range: { min: 0, max: 1200 },
    token: "accent.heal",
    bidirectional: false,
    signed: false,
  },
  shield: {
    kind: "shield",
    label: "Shield",
    unit: "shield",
    range: { min: 0, max: 300 },
    token: "accent.neutral",
    bidirectional: false,
    signed: false,
  },
  delay: {
    kind: "delay",
    label: "Delay",
    unit: "delay",
    range: { min: 0, max: 2000 },
    token: "accent.danger",
    bidirectional: false,
    signed: false,
  },
  wind: {
    kind: "wind",
    label: "Wind",
    unit: "wind",
    range: { min: -26, max: 26 },
    magnitudeMax: 26,
    token: "accent.neutral",
    bidirectional: true,
    signed: true,
  },
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatSigned(value) {
  return value > 0 ? `+${value}` : String(value);
}

export function createValueBar(options = {}) {
  const { kind = "hp", value = 0, max } = options;
  const preset = VALUE_BAR_PRESETS[kind];
  if (!preset) throw new Error(`unknown value bar kind "${kind}"`);
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError("value bar value must be a finite number");
  }

  const effectiveMax =
    typeof max === "number" && Number.isFinite(max)
      ? max
      : preset.kind === "wind"
        ? preset.magnitudeMax
        : preset.range.max;
  if (effectiveMax <= 0) throw new RangeError("value bar max must be > 0");

  const instance = createInstance("valueBar");
  const tokens = deepFreeze({
    fill: preset.token,
    track: "fill.near",
    separator: "fill.mid",
    text: "accent.neutral",
  });

  const fraction =
    preset.bidirectional
      ? clamp(Math.abs(value) / effectiveMax, 0, 1)
      : clamp(
          (value - preset.range.min) / (effectiveMax - preset.range.min),
          0,
          1,
        );
  const direction =
    value < 0 ? "left" : value > 0 ? "right" : "calm";
  const valueText = preset.signed ? formatSigned(value) : String(value);

  return deepFreeze({
    family: "valueBar",
    namespace: instance.namespace,
    rootId: instance.rootId,
    tokens,
    preset,
    fraction,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, {
        "data-family": "valueBar",
        "data-kind": preset.kind,
        "data-unit": preset.unit,
        "data-min": String(preset.range.min),
        "data-max": String(effectiveMax),
        "data-value": String(value),
        "data-fraction": fraction.toFixed(6),
        "data-bidirectional": String(preset.bidirectional),
        "data-signed": String(preset.signed),
        "data-direction": preset.bidirectional ? direction : "unipolar",
        role: "meter",
        "aria-valuemin": String(preset.bidirectional ? -effectiveMax : preset.range.min),
        "aria-valuemax": String(effectiveMax),
        "aria-valuenow": String(value),
        "aria-valuetext": valueText,
      });
      setTokenStyle(root, "backgroundColor", tokens.track);
      setStyle(root, "backgroundImage", "none");
      setStyle(root, "boxShadow", "none");
      setStyle(root, "display", "flex");
      setStyle(root, "alignItems", "center");
      setStyle(root, "gap", "4px");
      // The stylesheet's 7 px meter height is for the bare track; this
      // component carries the label and value in the same root, so keep
      // the text visible and let the track own the bar height.
      setStyle(root, "height", "auto");
      setStyle(root, "overflow", "visible");

      const label = makeElement(
        target,
        "span",
        instance.id("label"),
        preset.label,
      );
      setTokenStyle(label, "color", tokens.text);

      const valueEl = makeElement(
        target,
        "span",
        instance.id("value"),
        valueText,
      );
      setTokenStyle(valueEl, "color", tokens.text);
      setAttrs(valueEl, { "data-signed": String(preset.signed) });

      const track = makeElement(target, "div", instance.id("track"));
      setTokenStyle(track, "backgroundColor", tokens.track);
      setStyle(track, "backgroundImage", "none");
      setStyle(track, "boxShadow", "none");
      setStyle(track, "position", "relative");
      setStyle(track, "height", "7px");
      setStyle(track, "minWidth", "90px");
      setStyle(track, "flex", "1 1 90px");
      setStyle(track, "borderRadius", "999px");
      setStyle(track, "overflow", "hidden");

      const fill = makeElement(target, "div", instance.id("fill"));
      setAttrs(fill, {
        "data-role": "fill",
        "data-token": tokens.fill,
        "data-width": `${(fraction * 100).toFixed(4)}%`,
      });
      setTokenStyle(fill, "backgroundColor", tokens.fill);
      setStyle(fill, "width", `${(fraction * 100).toFixed(4)}%`);
      setStyle(fill, "backgroundImage", "none");
      setStyle(fill, "boxShadow", "none");
      setStyle(fill, "height", "100%");

      const separator = makeElement(
        target,
        "div",
        instance.id("separator"),
      );
      setAttrs(separator, {
        "data-role": "separator",
        "data-token": tokens.separator,
        "data-thickness": "1px",
      });
      setTokenStyle(separator, "backgroundColor", tokens.separator);
      setStyle(separator, "width", "1px");
      setStyle(separator, "height", "100%");
      setStyle(separator, "backgroundImage", "none");
      setStyle(separator, "boxShadow", "none");

      track.appendChild(fill);
      track.appendChild(separator);
      root.appendChild(label);
      root.appendChild(valueEl);
      root.appendChild(track);
      return root;
    },
  });
}
