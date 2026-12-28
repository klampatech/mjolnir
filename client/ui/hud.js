// client/ui/hud.js
//
// Owned by: B26 — the HUD and the aim widget's arrangement.
//
// The in-match HUD: the wind gauge, the delay readout, the HP and shield
// bars, the turn timer, the item bar, the forecast strip (4 entries: the
// active one plus 3, spec.md §8.4) and the aim widget (client/ui/aim.js).
//
// The HUD is NOT the source of truth for anything the server owns
// (spec.md §1: "The turn counter comes from the packet, not the client";
// "Two per-turn shot parameters are seeded from the packet, not the
// client"). It reads the turn counter, the delay, the wind and the
// forecast from the state it is given and renders them exactly; it never
// computes an authoritative value of its own. The delay readout shows the
// value the authoritative delay function produced (itemTerm included —
// spec.md §2); the wind gauge shows the wind's signed force and
// direction and is the audio-off path for the wind (B07), so it is never
// merely decorative.
//
// B05 owns the components (bars, slots); B26 owns the arrangement and
// the data binding. The kit components are imported statically — they
// are pure, side-effect-free, in-repo modules; the guarded dynamic-import
// contract belongs to the optional renderer modules B23 owns.
//
// One owner per DOM id (PLAN.md §3): HUD-owned ids are namespaced
// `ui-hud-<n>-…`; the kit children keep their own family namespaces
// (`ui-valueBar-<n>`, `ui-itemSlot-<n>`), and the aim widget its own
// (`ui-aim-<n>-…`). Every id has exactly one owning module.
//
// The presentation is deterministic: no clock, no random source, no
// network, no wall-clock branch. The turn timer counts ticks, not time.

import { mobileByTypeId } from "../../shared/protocol.js";
import {
  TICK_HZ,
  TURN_WINDOW_TICKS,
  isTimeWarningTick,
} from "../../shared/turn.js";
import { weatherEffect } from "../../shared/weather.js";
import { createValueBar } from "../../art/src/ui/valueBar.js";
import { createItemSlot } from "../../art/src/ui/itemSlot.js";
import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setTokenStyle,
} from "../../art/src/ui/base.js";
import { createAimWidget } from "./aim.js";

/**
 * The HUD's element registry — exactly the eight named elements, in
 * order (criterion 1). Each is present in the rendered output as an
 * element carrying `data-element="<key>"`.
 */
export const HUD_ELEMENTS = Object.freeze([
  "windGauge",
  "delayReadout",
  "hpBar",
  "shieldBar",
  "turnTimer",
  "itemBar",
  "forecastStrip",
  "aimWidget",
]);

const COS_EPSILON = 1e-9;

/**
 * The wind's signed horizontal force: force 0..26 (spec.md §8.3) with
 * the sign of its horizontal component (angle 0 = right, 180 = left,
 * 90 = straight up with no horizontal component). This is the gauge's
 * readout — the wind value from the authoritative state, signed by its
 * direction. The gauge is the audio-off path for the wind (B07), so it
 * always shows the state's value, never a decoration.
 */
export function signedWindForce(wind) {
  const force = wind?.force ?? 0;
  const angle = wind?.angle ?? 0;
  if (force === 0) return 0;
  const cos = Math.cos((angle * Math.PI) / 180);
  if (cos > COS_EPSILON) return force;
  if (cos < -COS_EPSILON) return -force;
  return 0; // vertical: no horizontal component
}

/** The gauge's direction label for a wind state. */
export function windDirection(wind) {
  const signed = signedWindForce(wind);
  return signed > 0 ? "right" : signed < 0 ? "left" : "calm";
}

function resolveMobile(mobile) {
  if (typeof mobile === "number") return mobileByTypeId(mobile);
  if (mobile && Number.isInteger(mobile.typeId)) {
    // Always resolve through the loaded table so a forged row cannot
    // change the authoritative HP/shield maxima.
    return mobileByTypeId(mobile.typeId);
  }
  throw new TypeError("hud: mobile must be a typeId or a mobile row");
}

/**
 * Create the HUD over the state it is given. Every authoritative value
 * (turn, delay, wind, forecast) is read from `state` — never computed
 * here. Missing fields render as their empty state (gauge 0/calm, delay
 * 0, timer at the window start, empty item bar, empty strip); a present
 * field is rendered exactly as given.
 *
 * @param {object} state - { mobile, shot, angle, tick, turn, delay,
 *   wind: { force, angle }, item, forecast: [active, next, next, next] }
 */
export function createHud(state = {}) {
  const {
    mobile,
    shot = "S1",
    angle = 0,
    tick = 0,
    turn = 0,
    delay = 0,
    wind = { force: 0, angle: 0 },
    item = null,
    forecast = null,
  } = state;

  const row = resolveMobile(mobile);
  const signedWind = signedWindForce(wind);
  const hasShield = Number.isInteger(row.shield) && row.shield > 0;
  const shieldValue = state.shield ?? 0;
  const remainingTicks = Math.max(0, TURN_WINDOW_TICKS - tick);
  const warn = isTimeWarningTick(tick);
  const entries = Array.isArray(forecast) ? forecast : null;

  // The component instances are created ONCE, at factory time, with the
  // state bound; render() only draws them. Re-rendering the same HUD
  // therefore reproduces the same id namespace — no duplicate ids.
  const aim = createAimWidget({ mobile, shot, angle });
  const windBar = createValueBar({ kind: "wind", value: signedWind });
  const hpBarComp = createValueBar({ kind: "hp", value: state.hp ?? row.hp, max: row.hp });
  const shieldBarComp = hasShield
    ? createValueBar({ kind: "shield", value: shieldValue, max: row.shield })
    : null;
  const itemSlot =
    item !== null && item !== undefined ? createItemSlot({ item }) : null;

  const instance = createInstance("hud");
  const tokens = deepFreeze({
    text: "accent.neutral",
    absent: "fill.mid",
  });

  return deepFreeze({
    family: "hud",
    namespace: instance.namespace,
    rootId: instance.rootId,
    registry: HUD_ELEMENTS,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, {
        "data-family": "hud",
        "data-turn": String(turn),
        "data-tick": String(tick),
      });

      // -- wind gauge (signed force + direction; the audio-off path) --
      const windGauge = makeElement(target, "div", instance.id("windGauge"));
      setAttrs(windGauge, {
        "data-element": "windGauge",
        "data-force": String(wind?.force ?? 0),
        "data-direction": windDirection(wind),
      });
      windGauge.appendChild(windBar.render(doc));
      root.appendChild(windGauge);

      // -- delay readout (the authoritative value, itemTerm included) --
      const delayReadout = makeElement(
        target,
        "div",
        instance.id("delayReadout"),
        String(delay),
      );
      setAttrs(delayReadout, {
        "data-element": "delayReadout",
        "data-delay": String(delay),
      });
      setTokenStyle(delayReadout, "color", tokens.text);
      root.appendChild(delayReadout);

      // -- HP bar (max from the mobile's own row) --
      const hpBar = makeElement(target, "div", instance.id("hpBar"));
      setAttrs(hpBar, { "data-element": "hpBar" });
      hpBar.appendChild(hpBarComp.render(doc));
      root.appendChild(hpBar);

      // -- shield bar (max from the mobile's own row; empty when the
      //      row carries no shield — 12 of 16 rows do not) --
      const shieldBar = makeElement(target, "div", instance.id("shieldBar"));
      setAttrs(shieldBar, {
        "data-element": "shieldBar",
        "data-shield": hasShield ? "present" : "absent",
      });
      if (hasShield) {
        shieldBar.appendChild(shieldBarComp.render(doc));
      } else {
        shieldBar.textContent = "—";
        setTokenStyle(shieldBar, "color", tokens.absent);
      }
      root.appendChild(shieldBar);

      // -- turn timer (counts ticks, warns at exactly 400) --
      const turnTimer = makeElement(
        target,
        "div",
        instance.id("turnTimer"),
        String(remainingTicks),
      );
      setAttrs(turnTimer, {
        "data-element": "turnTimer",
        "data-turn": String(turn),
        "data-tick": String(tick),
        "data-remaining-ticks": String(remainingTicks),
        "data-remaining-seconds": String(remainingTicks / TICK_HZ),
        "data-warning": String(warn),
      });
      setTokenStyle(turnTimer, "color", tokens.text);
      root.appendChild(turnTimer);

      // -- item bar (icon + delay cost; empty with no item) --
      const itemBar = makeElement(target, "div", instance.id("itemBar"));
      setAttrs(itemBar, {
        "data-element": "itemBar",
        "data-empty": String(item === null || item === undefined),
      });
      if (itemSlot) {
        itemBar.appendChild(itemSlot.render(doc));
      }
      root.appendChild(itemBar);

      // -- forecast strip (exactly the entries given: active + 3) --
      const strip = makeElement(target, "div", instance.id("forecastStrip"));
      setAttrs(strip, {
        "data-element": "forecastStrip",
        "data-empty": String(entries === null),
        "data-length": String(entries ? entries.length : 0),
      });
      if (entries) {
        entries.forEach((effectId, index) => {
          const effect = weatherEffect(effectId);
          const entry = makeElement(
            target,
            "span",
            instance.id(`forecast${index}`),
            effect.ourName,
          );
          setAttrs(entry, {
            "data-forecast-entry": String(index),
            "data-active": String(index === 0),
            "data-effect-id": effect.id,
          });
          setTokenStyle(entry, "color", tokens.text);
          strip.appendChild(entry);
        });
      }
      root.appendChild(strip);

      // -- aim widget (clamp + true-angle band, exact) --
      const aimWrap = makeElement(target, "div", instance.id("aimWidget"));
      setAttrs(aimWrap, { "data-element": "aimWidget" });
      aimWrap.appendChild(aim.render(doc));
      root.appendChild(aimWrap);

      return root;
    },
  });
}