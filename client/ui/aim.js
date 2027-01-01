// client/ui/aim.js
//
// Owned by: B26 — the aim widget (interactive aim/power/fire added by B43;
// instrument rendering added by B45).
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
// B45: the gauges read as instruments — the angle is an ARC with the
// clamp and the true-angle band marked on it (plus the linear pointer
// track beneath it), the power is a SEGMENTED bar, and an in-band click
// is visibly different from an out-of-band one (the marker, the band
// state and the arc marker change colour and text).
//
// B43: the pointer drives the angle (on the clamp track, clamped to the
// mobile's clamp); Fire builds a turn:shot intent through emitAim ->
// shared/protocol.createMessage and hands it to the caller's onFire. The
// widget never computes an outcome.
//
// B117: the shooting MODE is a client setting (Slice/Sniper/Dragshot).
// Slice is B115's hold-to-charge; Sniper adds the grey slider mark that
// centres the aim (the power still charges while held); Dragshot replaces
// the charge with press-and-drag-right (release fires, a full drag fires by
// itself). The mouse's aim speed scales how fast the angle follows the
// pointer. The mode never reaches the server.
//
// B115: the power CHARGES while the shot control is held and the release
// fires at the power the bar shows (spec.md §4.1). The charge rate is one
// named constant, CHARGE_RATE (50 %/s — a full charge in two seconds), and
// the widget reads it here and nowhere else. The bar carries the original's
// section marks (25 %, 50 %, 75 %) and a slit at the previous shot's power.
// The "click a spot on the power track" gesture is gone: the power track is
// a display, and the charge is driven by the hold anchor (holdStartMs) the
// caller hands in.
//
// One owner per DOM id (PLAN.md §3): every id this module creates is
// namespaced `ui-aim-<n>-…` and belongs to this module alone.
//
// The presentation is deterministic and render-agnostic: plain DOM via
// the B05 helpers, no random source, no network. B115 adds the one
// sanctioned clock — the charge loop (16 ms, anchored at holdStartMs and
// driven by CHARGE_RATE) — and it lives in this module alone.

import {
  getAimClamp,
  getTrueAngleBand,
  hasNoFalseAnglePenalty,
  isFalseAngle,
  isRearFacing,
  penaltyFor,
  validateAim,
} from "../../shared/aim.js";
import { createMessage } from "../../shared/protocol.js";
import { resolve } from "../../art/src/palette.js";
import { motionDuration } from "../../art/src/ui/motion.js";
import {
  DEFAULT_MOUSE_SPEED,
  DEFAULT_SHOOTING_MODE,
  MOUSE_SPEED_RANGE,
  SHOOTING_MODE_LABELS,
  SHOOTING_MODES,
} from "../../art/src/ui/preferences.js";
import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/base.js";
import { UI_ICON_BY_ID } from "../../art/src/ui-icons/index.js";
import { renderIcon } from "./icon.js";

const FULL_RANGE = 180; // the aim axis is 0..180 degrees (spec.md §3)
export const POWER_RANGE = Object.freeze({ min: 0, max: 100 });

/**
 * B115: the charge rate — percent of power per second (spec.md §4.1,
 * `ours`: the original's rate is unrecovered). One named constant; the
 * widget's charge loop and every probe read it from here, never as a magic
 * number in a timer callback. 50 %/s is a full charge in two seconds.
 */
export const CHARGE_RATE = 50;

/** The integer power (0..100) after `ms` of charging at CHARGE_RATE. */
export function chargePowerAfter(ms) {
  if (!Number.isFinite(ms) || ms < 0) return POWER_RANGE.min;
  return Math.max(
    POWER_RANGE.min,
    Math.min(POWER_RANGE.max, Math.round((CHARGE_RATE * ms) / 1000)),
  );
}

/**
 * B117: how far the aim moves toward the pointer's mapped angle on a
 * pointer event for the given mouseSpeed (1..10). 10 is the existing 1:1
 * mapping (the default, so every pointer test is unchanged); lower speeds
 * follow the pointer more slowly (fraction speed/10 of the gap per event).
 */
export function pointerAngleWithSpeed(currentAngle, targetAngle, mouseSpeed) {
  const raw = Number(mouseSpeed);
  const speed = Number.isFinite(raw)
    ? Math.max(MOUSE_SPEED_RANGE.min, Math.min(MOUSE_SPEED_RANGE.max, Math.round(raw)))
    : DEFAULT_MOUSE_SPEED;
  if (speed >= MOUSE_SPEED_RANGE.max) return targetAngle;
  const alpha = speed / MOUSE_SPEED_RANGE.max;
  return Math.round(currentAngle + (targetAngle - currentAngle) * alpha);
}

const SVG_NS = "http://www.w3.org/2000/svg";
/** The arc instrument's local geometry (SVG user units = CSS px). */
export const ARC_GEOMETRY = Object.freeze({ width: 300, height: 96, cx: 150, cy: 86, radius: 72 });

function svgElement(doc, tag) {
  if (typeof doc.createElementNS === "function") {
    return doc.createElementNS(SVG_NS, tag);
  }
  return doc.createElement(tag);
}

/** The point on the upper semicircle for an aim angle (0 = left, 180 = right). */
export function arcPoint(angle, radius = ARC_GEOMETRY.radius) {
  const a = (Math.max(0, Math.min(FULL_RANGE, angle)) * Math.PI) / 180;
  return [
    ARC_GEOMETRY.cx - radius * Math.cos(a),
    ARC_GEOMETRY.cy - radius * Math.sin(a),
  ];
}

/** The SVG arc path spanning min..max degrees along the upper semicircle. */
export function arcPathFor(min, max, radius = ARC_GEOMETRY.radius) {
  const lo = Math.max(0, Math.min(FULL_RANGE, min));
  const hi = Math.max(0, Math.min(FULL_RANGE, max));
  const [x1, y1] = arcPoint(lo, radius);
  const [x2, y2] = arcPoint(hi, radius);
  const large = hi - lo > 180 ? 1 : 0;
  return `M${x1.toFixed(3)} ${y1.toFixed(3)} A${radius} ${radius} 0 ${large} 1 ${x2.toFixed(3)} ${y2.toFixed(3)}`;
}

function percent(value) {
  return `${((value / FULL_RANGE) * 100).toFixed(4)}%`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * The integer angle (inside the clamp) under a pointer's clientX on a
 * horizontal 0..180 aim track. Pure so tests can pin the mapping.
 */
export function pointerToAngle(clientX, rect, clampBand) {
  const min = clampBand?.min ?? 0;
  const max = clampBand?.max ?? FULL_RANGE;
  if (!rect || !(rect.width > 0) || typeof clientX !== "number") return min;
  const t = clamp((clientX - rect.left) / rect.width, 0, 1);
  return clamp(Math.round(t * FULL_RANGE), min, max);
}

/**
 * Build the outbound turn:shot intent from an aim through the shared
 * validation path (emitAim -> protocol.createMessage). Outbound only: it
 * returns a message and changes no state.
 */
export function createShotIntent(options = {}) {
  const { mobile, shot = "S1", angle, power = 60, itemId = null } = options;
  if (!Number.isInteger(power) || power < POWER_RANGE.min || power > POWER_RANGE.max) {
    throw new RangeError(
      `aim: power must be an integer ${POWER_RANGE.min}..${POWER_RANGE.max} (got ${JSON.stringify(power)})`,
    );
  }
  const accepted = emitAim({ mobile, shot, angle });
  return createMessage("turn:shot", {
    typeId: typeof mobile === "number" ? mobile : mobile?.typeId,
    shot,
    angle: accepted,
    power,
    itemId,
  });
}

/**
 * Create the aim widget for one mobile x shot at one aim angle and power.
 *
 * @param {object} options
 * @param {number|object} options.mobile - a mobile typeId or row
 * @param {"S1"|"S2"|"SS"} [options.shot] - the shot type
 * @param {number} [options.angle] - the current aim, integer degrees
 * @param {number} [options.power] - the current power, integer 0..100
 *   (also the last-power slit's mark when not charging)
 * @param {number|null} [options.holdStartMs] - B115: the absolute timestamp
 *   at which the shot control was pressed. Finite => the power charges from
 *   0 at CHARGE_RATE while held; null => the widget sits at `power`.
 * @param {Function} [options.onAimChange] - called with {angle, power}
 * @param {Function} [options.onFire] - called with the turn:shot intent
 * @param {Function} [options.onHoldStart] - B115: called when the Fire
 *   control is pressed (the caller anchors the hold).
 * @param {Function} [options.measure] - optional rect provider for tests:
 *   (kind: "angle"|"power") => {left, width}
 */
export function createAimWidget(options = {}) {
  const {
    mobile,
    shot = "S1",
    angle = 0,
    power = 60,
    holdStartMs = null,
    itemId = null,
    shootingMode = DEFAULT_SHOOTING_MODE,
    mouseSpeed = DEFAULT_MOUSE_SPEED,
    // B129: true only while the server's active slot is this client's own
    // player. A non-owner can neither move the aim nor fire.
    isMyTurn = true,
    onAimChange = null,
    onFire = null,
    onHoldStart = null,
    measure = null,
  } = options;

  // The bands come from the loaded table — never from a forged row and
  // never recomputed here. getAimClamp/getTrueAngleBand resolve through
  // shared/aim.js, which always reads the loaded table.
  const clampBand = getAimClamp(mobile, shot);
  const band = getTrueAngleBand(mobile, shot);
  const degenerate = hasNoFalseAnglePenalty(mobile, shot);
  const rearFacing = isRearFacing(mobile);
  const typeId =
    typeof mobile === "number" ? mobile : mobile?.typeId;

  if (!Number.isInteger(angle)) {
    throw new TypeError(
      `aim widget: angle must be an integer degree (got ${JSON.stringify(angle)})`,
    );
  }
  if (!Number.isInteger(power) || power < POWER_RANGE.min || power > POWER_RANGE.max) {
    throw new RangeError(
      `aim widget: power must be an integer ${POWER_RANGE.min}..${POWER_RANGE.max} (got ${JSON.stringify(power)})`,
    );
  }

  // B117: the shooting mode is one of the three; anything else is Slice.
  const mode = SHOOTING_MODES.includes(shootingMode) ? shootingMode : DEFAULT_SHOOTING_MODE;
  const myTurn = Boolean(isMyTurn);
  const rawSpeed = Number(mouseSpeed);
  const speed = Number.isFinite(rawSpeed)
    ? Math.max(MOUSE_SPEED_RANGE.min, Math.min(MOUSE_SPEED_RANGE.max, Math.round(rawSpeed)))
    : DEFAULT_MOUSE_SPEED;

  // B115: while the hold anchor is finite, the power charges from 0 at
  // CHARGE_RATE; the widget's own 16 ms loop updates the bar and the
  // readout (the display IS the value the release fires). B117: Slice and
  // Sniper charge on hold; Dragshot draws the power with the mouse instead.
  const charging = mode !== "dragshot" && Number.isFinite(holdStartMs);
  let currentAngle = angle;
  let currentPower = charging ? chargePowerAfter(Date.now() - holdStartMs) : power;
  // The slit marks the previous shot's power (the initial power until a
  // shot is fired), so the same shot can be repeated.
  let lastPower = power;
  let live = null;
  let chargeTimer = null;
  // B117 Dragshot drag state.
  let draggingPower = false;
  let dragStartX = 0;
  let dragWidth = 0;

  function stopCharge() {
    if (chargeTimer !== null) {
      clearInterval(chargeTimer);
      chargeTimer = null;
    }
  }

  function chargeTick() {
    // A remounted widget keeps charging from the SAME anchor; a detached
    // one stops (its replacement carries the anchor).
    if (live && live.root && live.root.isConnected === false) {
      stopCharge();
      return;
    }
    currentPower = chargePowerAfter(Date.now() - holdStartMs);
    refresh();
  }

  if (charging) {
    chargeTimer = setInterval(chargeTick, 16);
    if (typeof chargeTimer.unref === "function") chargeTimer.unref();
  }

  const instance = createInstance("aim");
  const tokens = deepFreeze({
    track: "fill.near",
    clamp: "accent.neutral",
    band: "accent.heal",
    marker: "accent.danger",
    inBand: "accent.heal",
    outside: "accent.danger",
    text: "accent.neutral",
  });

  function bandStateFor(a) {
    return isFalseAngle(mobile, shot, a) ? "outside true band" : "full damage";
  }

  function markerColorFor(a) {
    return !isFalseAngle(mobile, shot, a) ? tokens.inBand : tokens.outside;
  }

  function refresh(a = currentAngle, p = currentPower) {
    if (!live) return;
    const inBand = !isFalseAngle(mobile, shot, a);
    const penalty = penaltyFor(mobile, shot, a);
    const markerToken = markerColorFor(a);
    setAttrs(live.root, {
      "data-angle": String(a),
      "data-power": String(p),
      "data-in-band": String(inBand),
      "data-penalty": penalty,
      "data-state": inBand ? "in-band" : "out-of-band",
      "aria-label": `aim ${a} degrees, power ${p}`,
    });
    // B133: the readout shows the angle AND the true-angle band, and its
    // colour follows the band state — the band colour when the shot is
    // inside the true-angle band, the out-of-band colour when it is not.
    // Both the readout and the label derive from the same bandState()/
    // data-state source; there is no second source of truth.
    live.readout.textContent = `${a}° (${band.min}-${band.max})`;
    live.bandState.textContent = bandStateFor(a);
    setTokenStyle(live.readout, "color", markerToken);
    setTokenStyle(live.bandState, "color", markerToken);
    setAttrs(live.marker, {
      "data-angle": String(a),
      "data-left": percent(a),
    });
    setStyle(live.marker, "left", percent(a));
    setTokenStyle(live.marker, "backgroundColor", markerToken);
    // The arc marker follows the same angle on the instrument arc.
    const [mx, my] = arcPoint(a, ARC_GEOMETRY.radius - 3);
    const [ix, iy] = arcPoint(a, ARC_GEOMETRY.radius - 15);
    setAttrs(live.arcMarkerLine, {
      "data-role": "arc-marker",
      "data-angle": String(a),
      "x1": ix.toFixed(3),
      "y1": iy.toFixed(3),
      "x2": mx.toFixed(3),
      "y2": my.toFixed(3),
      "stroke": resolve(markerToken),
    });
    setAttrs(live.arcMarkerDot, {
      "data-angle": String(a),
      "cx": mx.toFixed(3),
      "cy": my.toFixed(3),
      "fill": resolve(markerToken),
    });
    // B76: the power readout shows just the number; the panel heading
    // carries the "Power" label, so the label is not printed twice.
    live.powerReadout.textContent = String(p);
    setAttrs(live.powerFill, {
      "data-role": "power-fill",
      "data-power": String(p),
      "data-width": `${p}%`,
    });
    setStyle(live.powerFill, "width", `${p}%`);
    setAttrs(live.powerMarker, {
      "data-role": "power-marker",
      "data-power": String(p),
      "data-left": `${p}%`,
    });
    setStyle(live.powerMarker, "left", `${p}%`);
    // B115: the section marks (25/50/75) and the last-power slit are
    // static — they do not move with the charge.
    // B117: the Sniper grey slider mark sits on the current aim.
    if (live.sniperMark) {
      setAttrs(live.sniperMark, {
        "data-role": "sniper-mark",
        "data-angle": String(a),
        "data-left": percent(a),
      });
      setStyle(live.sniperMark, "left", percent(a));
    }
  }

  function setAim(nextAngle, nextPower = currentPower) {
    // B129: the aim belongs to the player whose turn it is. Any other
    // client's pointer, key or drag is inert until the server's turn
    // reaches it.
    if (!myTurn) return { angle: currentAngle, power: currentPower };
    const a = clamp(Math.round(nextAngle), clampBand.min, clampBand.max);
    const p = clamp(Math.round(nextPower), POWER_RANGE.min, POWER_RANGE.max);
    if (a === currentAngle && p === currentPower) return { angle: a, power: p };
    currentAngle = a;
    currentPower = p;
    refresh(a, p);
    if (typeof onAimChange === "function") onAimChange({ angle: a, power: p });
    return { angle: a, power: p };
  }

  function fire() {
    if (!myTurn) return null;
    const message = createShotIntent({
      mobile,
      shot,
      angle: currentAngle,
      power: currentPower,
      itemId,
    });
    if (typeof onFire === "function") onFire(message);
    return message;
  }

  /**
   * B115: the release. The shot fires at the power the bar showed — the
   * widget's own last-ticked value, the frame's value — and the slit moves
   * to that power so the shot can be repeated. Returns the fired message.
   */
  function endHold() {
    stopCharge();
    draggingPower = false;
    if (!myTurn) return null;
    const message = fire();
    lastPower = currentPower;
    if (live) {
      setAttrs(live.powerSlit, {
        "data-role": "power-slit",
        "data-power": String(lastPower),
        "data-left": `${lastPower}%`,
      });
      setStyle(live.powerSlit, "left", `${lastPower}%`);
    }
    return message;
  }

  function rectFor(el, kind) {
    if (typeof measure === "function") {
      const measured = measure(kind);
      if (measured) return measured;
    }
    if (el && typeof el.getBoundingClientRect === "function") {
      const r = el.getBoundingClientRect();
      if (r && r.width > 0) return r;
    }
    return null;
  }

  function pointerAngle(event, el) {
    if (!myTurn) return;
    const rect = rectFor(el, "angle");
    if (!rect) return;
    const clientX = event?.clientX ?? event?.pageX;
    const target = pointerToAngle(clientX, rect, clampBand);
    setAim(pointerAngleWithSpeed(currentAngle, target, speed), currentPower);
  }

  function cancelHold() {
    stopCharge();
    draggingPower = false;
  }


  return deepFreeze({
    family: "aimWidget",
    namespace: instance.namespace,
    rootId: instance.rootId,
    typeId,
    shot,
    angle,
    power,
    itemId,
    clamp: clampBand,
    band,
    degenerate,
    inBand: !isFalseAngle(mobile, shot, angle),
    penalty: penaltyFor(mobile, shot, angle),
    rearFacing,
    shootingMode: mode,
    mouseSpeed: speed,
    isMyTurn: myTurn,
    getCurrent() {
      return { angle: currentAngle, power: currentPower };
    },
    setAim,
    fire,
    endHold,
    cancelHold,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "div", instance.rootId);
      setAttrs(root, {
        "data-family": "aimWidget",
        "data-shot": shot,
        "data-type-id": String(typeId),
        "data-clamp-min": String(clampBand.min),
        "data-clamp-max": String(clampBand.max),
        "data-band-min": String(band.min),
        "data-band-max": String(band.max),
        "data-angle": String(currentAngle),
        "data-power": String(currentPower),
        "data-item-id": itemId === null || itemId === undefined ? "" : String(itemId),
        "data-shooting-mode": mode,
        "data-mouse-speed": String(speed),
        "data-in-band": String(!isFalseAngle(mobile, shot, currentAngle)),
        "data-penalty": penaltyFor(mobile, shot, currentAngle),
        "data-state": !isFalseAngle(mobile, shot, currentAngle) ? "in-band" : "out-of-band",
        // B129: whether this widget belongs to the client whose turn it is.
        "data-is-my-turn": String(myTurn),
        "data-enabled": String(myTurn),
        // B77: the aim widget does not report itself as degenerate.
        "data-rear-facing": String(rearFacing),
        role: "group",
        "aria-label": myTurn
          ? `aim ${currentAngle} degrees, power ${currentPower}`
          : `not your turn — aim ${currentAngle} degrees, power ${currentPower}`,
      });

      // The readout: integer degrees AND the TRUE-ANGLE BAND (B133 —
      // the range shown is the band, never the aim clamp), coloured by
      // the band state (B133: band colour in band, out-of-band colour
      // outside it — same source as the label below).
      const readout = makeElement(
        target,
        "span",
        instance.id("readout"),
        `${currentAngle}° (${band.min}-${band.max})`,
      );
      setAttrs(readout, { "data-role": "angle" });
      setTokenStyle(readout, "color", markerColorFor(currentAngle));

      const bandState = makeElement(
        target,
        "span",
        instance.id("band-state"),
        bandStateFor(currentAngle),
      );
      setAttrs(bandState, { "data-role": "band-state" });
      setTokenStyle(bandState, "color", markerColorFor(currentAngle));

      // The angle ARC: the instrument the player reads. The clamp is
      // marked on the arc, the true-angle band is a wider bright arc on
      // top of it, and the pointer track spans the same 0..180 axis.
      const track = makeElement(target, "div", instance.id("track"));
      setAttrs(track, {
        "data-role": "clamp-track",
        // B136: the arrow bindings ride in the track's tooltip and
        // accessible name instead of a printed keycap.
        "aria-label": "Aim (arrow keys)",
        "aria-keyshortcuts": "ArrowUp ArrowDown ArrowLeft ArrowRight",
        title: "Aim (arrow keys)",
        "data-arc-min": "0",
        "data-arc-max": "180",
      });
      setTokenStyle(track, "backgroundColor", tokens.track);
      setStyle(track, "backgroundImage", "none");
      setStyle(track, "position", "relative");
      setStyle(track, "width", `${ARC_GEOMETRY.width}px`);
      setStyle(track, "height", `${ARC_GEOMETRY.height}px`);
      setStyle(track, "cursor", myTurn ? "pointer" : "not-allowed");
      setStyle(track, "touchAction", "none");
      if (!myTurn) setStyle(track, "opacity", "0.55");

      const arcSvg = svgElement(target, "svg");
      setAttrs(arcSvg, {
        viewBox: `0 0 ${ARC_GEOMETRY.width} ${ARC_GEOMETRY.height}`,
        role: "img",
        "aria-label": `angle arc ${clampBand.min} to ${clampBand.max} degrees, true band ${band.min} to ${band.max}`,
        "data-role": "angle-arc",
        "data-clamp-min": String(clampBand.min),
        "data-clamp-max": String(clampBand.max),
        "data-band-min": String(band.min),
        "data-band-max": String(band.max),
        "data-token": "fill.mid",
      });
      setStyle(arcSvg, "position", "absolute");
      setStyle(arcSvg, "left", "0");
      setStyle(arcSvg, "top", "0");
      setStyle(arcSvg, "width", `${ARC_GEOMETRY.width}px`);
      setStyle(arcSvg, "height", `${ARC_GEOMETRY.height}px`);

      const arcTrack = svgElement(target, "path");
      setAttrs(arcTrack, {
        d: arcPathFor(0, FULL_RANGE),
        fill: "none",
        stroke: resolve("fill.mid"),
        "stroke-width": "6",
        "stroke-linecap": "round",
        "data-role": "arc-track",
        class: "arc",
        "stroke-dasharray": "6 6",
        "data-motion-duration": motionDuration("aimArc"),
      });
      setStyle(arcTrack, "animationDuration", `var(--mjolnir-motion-aim-arc, ${motionDuration("aimArc")})`);
      arcSvg.appendChild(arcTrack);

      // The ticks every 30 degrees.
      for (let deg = 0; deg <= FULL_RANGE; deg += 30) {
        const [x1, y1] = arcPoint(deg, ARC_GEOMETRY.radius - 6);
        const [x2, y2] = arcPoint(deg, ARC_GEOMETRY.radius + 6);
        const tick = svgElement(target, "line");
        setAttrs(tick, {
          x1: x1.toFixed(3),
          y1: y1.toFixed(3),
          x2: x2.toFixed(3),
          y2: y2.toFixed(3),
          stroke: resolve("fill.mid"),
          "stroke-width": "1",
          "data-role": "arc-tick",
          "data-angle": String(deg),
        });
        arcSvg.appendChild(tick);
      }

      const clampArc = svgElement(target, "path");
      setAttrs(clampArc, {
        d: arcPathFor(clampBand.min, clampBand.max),
        fill: "none",
        stroke: resolve(tokens.clamp),
        "stroke-width": "5",
        "stroke-linecap": "round",
        "data-role": "arc-clamp",
        "data-min": String(clampBand.min),
        "data-max": String(clampBand.max),
      });
      arcSvg.appendChild(clampArc);

      const bandArc = svgElement(target, "path");
      setAttrs(bandArc, {
        d: arcPathFor(band.min, band.max),
        fill: "none",
        stroke: resolve(tokens.band),
        "stroke-width": "9",
        "stroke-linecap": "round",
        "data-role": "arc-band",
        "data-min": String(band.min),
        "data-max": String(band.max),
        "data-token": tokens.band,
      });
      arcSvg.appendChild(bandArc);

      const [amx, amy] = arcPoint(currentAngle, ARC_GEOMETRY.radius - 3);
      const [aix, aiy] = arcPoint(currentAngle, ARC_GEOMETRY.radius - 15);
      const arcMarkerLine = svgElement(target, "line");
      setAttrs(arcMarkerLine, {
        "data-role": "arc-marker",
        "data-angle": String(currentAngle),
        x1: aix.toFixed(3),
        y1: aiy.toFixed(3),
        x2: amx.toFixed(3),
        y2: amy.toFixed(3),
        stroke: resolve(markerColorFor(currentAngle)),
        "stroke-width": "2",
      });
      arcSvg.appendChild(arcMarkerLine);
      const arcMarkerDot = svgElement(target, "circle");
      setAttrs(arcMarkerDot, {
        "data-role": "arc-marker-dot",
        "data-angle": String(currentAngle),
        cx: amx.toFixed(3),
        cy: amy.toFixed(3),
        r: "4",
        fill: resolve(markerColorFor(currentAngle)),
      });
      arcSvg.appendChild(arcMarkerDot);
      track.appendChild(arcSvg);

      // The linear clamp/band strips under the arc (same exact values).
      const clampSegment = makeElement(target, "div", instance.id("clamp"));
      setAttrs(clampSegment, {
        "data-role": "clamp",
        "data-min": String(clampBand.min),
        "data-max": String(clampBand.max),
        "data-left": percent(clampBand.min),
        "data-width": percent(clampBand.max - clampBand.min),
      });
      setTokenStyle(clampSegment, "backgroundColor", tokens.clamp);
      setStyle(clampSegment, "position", "absolute");
      setStyle(clampSegment, "left", percent(clampBand.min));
      setStyle(clampSegment, "width", percent(clampBand.max - clampBand.min));
      setStyle(clampSegment, "top", "88px");
      setStyle(clampSegment, "height", "3px");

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
      setStyle(bandSegment, "top", "92px");
      setStyle(bandSegment, "height", "4px");

      // The current-aim marker on the linear strip, at the integer angle.
      const marker = makeElement(target, "div", instance.id("marker"));
      setAttrs(marker, {
        "data-role": "marker",
        "data-angle": String(currentAngle),
        "data-left": percent(currentAngle),
      });
      setTokenStyle(marker, "backgroundColor", markerColorFor(currentAngle));
      setStyle(marker, "position", "absolute");
      setStyle(marker, "left", percent(currentAngle));
      setStyle(marker, "top", "0");
      setStyle(marker, "width", "2px");
      setStyle(marker, "height", "18px");

      track.appendChild(clampSegment);
      track.appendChild(bandSegment);
      track.appendChild(marker);
      track.addEventListener("pointermove", (e) => pointerAngle(e, track));
      track.addEventListener("pointerdown", (e) => pointerAngle(e, track));
      track.addEventListener("click", (e) => pointerAngle(e, track));

      // B117: the Sniper mode's grey slider mark — dragged along the angle
      // track to centre the shot; it never sets the power (the power still
      // charges while the shot key is held).
      const sniperMark = makeElement(target, "div", instance.id("sniper-mark"));
      setAttrs(sniperMark, {
        "data-role": "sniper-mark",
        "data-angle": String(currentAngle),
        "data-left": percent(currentAngle),
        "data-visible": String(mode === "sniper"),
        "aria-hidden": String(mode !== "sniper"),
      });
      setTokenStyle(sniperMark, "backgroundColor", "scene.weatheredLight");
      setStyle(sniperMark, "position", "absolute");
      setStyle(sniperMark, "left", percent(currentAngle));
      setStyle(sniperMark, "top", "-2px");
      setStyle(sniperMark, "width", "4px");
      setStyle(sniperMark, "height", "18px");
      setStyle(sniperMark, "cursor", "ew-resize");
      setStyle(sniperMark, "display", mode === "sniper" ? "block" : "none");
      const sniperPointer = (event) => {
        if (event && typeof event.stopPropagation === "function") event.stopPropagation();
        pointerAngle(event, track);
      };
      sniperMark.addEventListener("pointerdown", sniperPointer);
      sniperMark.addEventListener("pointermove", sniperPointer);
      sniperMark.addEventListener("click", sniperPointer);
      track.appendChild(sniperMark);
      // B77: keyboard support — left/right arrows adjust the angle by 1 degree.
      track.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          setAim(Math.max(clampBand.min, currentAngle - 1), currentPower);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          setAim(Math.min(clampBand.max, currentAngle + 1), currentPower);
        }
      });

      // Power: 0..100, the original's bar — section marks at 25 %, 50 %
      // and 75 %, and a slit at the previous shot's power (B115). The
      // track is a DISPLAY: B115 removed the "click a spot on the track"
      // gesture — the power charges while the shot control is held.
      // B76: the readout shows just the number; the panel heading carries the label.
      const powerReadout = makeElement(
        target,
        "span",
        instance.id("power-readout"),
        String(currentPower),
      );
      setAttrs(powerReadout, { "data-role": "power-readout" });
      setTokenStyle(powerReadout, "color", tokens.text);

      // B136: the gauge is styled to the design's language — an inverted
      // drop shadow (a sun-coloured copy behind the track, offset 3 px)
      // and the named motion on the fill's width.
      const powerShadow = makeElement(target, "div", instance.id("power-shadow"));
      setAttrs(powerShadow, { "data-role": "power-shadow" });
      setTokenStyle(powerShadow, "backgroundColor", "design.sun");
      setStyle(powerShadow, "position", "absolute");
      setStyle(powerShadow, "left", "3px");
      setStyle(powerShadow, "top", "4px");
      setStyle(powerShadow, "width", `${ARC_GEOMETRY.width}px`);
      setStyle(powerShadow, "height", "28px");
      setStyle(powerShadow, "pointerEvents", "none");

      const powerTrack = makeElement(target, "div", instance.id("power-track"));
      setAttrs(powerTrack, {
        "data-role": "power-track",
        "data-min": String(POWER_RANGE.min),
        "data-max": String(POWER_RANGE.max),
        "data-marks": "3",
      });
      setTokenStyle(powerTrack, "backgroundColor", tokens.track);
      setStyle(powerTrack, "backgroundImage", "none");
      setStyle(powerTrack, "position", "relative");
      // B77: the power track is 28px tall so it can be grabbed with a finger.
      setStyle(powerTrack, "width", `${ARC_GEOMETRY.width}px`);
      setStyle(powerTrack, "height", "28px");
      setStyle(powerTrack, "cursor", "pointer");
      setStyle(powerTrack, "touchAction", "none");

      const powerFill = makeElement(target, "div", instance.id("power-fill"));
      setAttrs(powerFill, {
        "data-role": "power-fill",
        "data-power": String(currentPower),
        "data-width": `${currentPower}%`,
      });
      setTokenStyle(powerFill, "backgroundColor", tokens.band);
      setStyle(powerFill, "transition", "width var(--mjolnir-motion-power, 0.2s) ease");
      setStyle(powerFill, "position", "absolute");
      setStyle(powerFill, "left", "0");
      setStyle(powerFill, "top", "4px");
      setStyle(powerFill, "height", "10px");
      setStyle(powerFill, "width", `${currentPower}%`);
      powerTrack.appendChild(powerFill);

      // B115: the original's section marks — the V's at 25 %, 50 % and
      // 75 % — and the last-power slit (the original's yellow slit; here
      // the neutral accent, the bar's own reference mark).
      const powerMarks = [];
      for (const mark of [25, 50, 75]) {
        const section = makeElement(
          target,
          "div",
          instance.id(`power-section-${mark}`),
        );
        setAttrs(section, {
          "data-role": "power-section",
          "data-mark": String(mark),
          "data-left": `${mark}%`,
        });
        setTokenStyle(section, "backgroundColor", tokens.clamp);
        setStyle(section, "position", "absolute");
        setStyle(section, "left", `${mark}%`);
        setStyle(section, "top", "2px");
        setStyle(section, "width", "2px");
        setStyle(section, "height", "14px");
        powerMarks.push(section);
        powerTrack.appendChild(section);
      }

      const powerSlit = makeElement(target, "div", instance.id("power-slit"));
      setAttrs(powerSlit, {
        "data-role": "power-slit",
        "data-power": String(lastPower),
        "data-left": `${lastPower}%`,
      });
      setTokenStyle(powerSlit, "backgroundColor", tokens.clamp);
      setStyle(powerSlit, "position", "absolute");
      setStyle(powerSlit, "left", `${lastPower}%`);
      setStyle(powerSlit, "top", "0");
      setStyle(powerSlit, "width", "2px");
      setStyle(powerSlit, "height", "18px");
      powerTrack.appendChild(powerSlit);

      const powerMarker = makeElement(target, "div", instance.id("power-marker"));
      setAttrs(powerMarker, {
        "data-role": "power-marker",
        "data-power": String(currentPower),
        "data-left": `${currentPower}%`,
      });
      setTokenStyle(powerMarker, "backgroundColor", tokens.marker);
      setStyle(powerMarker, "position", "absolute");
      setStyle(powerMarker, "left", `${currentPower}%`);
      setStyle(powerMarker, "top", "0");
      setStyle(powerMarker, "width", "2px");
      setStyle(powerMarker, "height", "18px");
      powerTrack.appendChild(powerMarker);
      // B115: the track is a display — no pointer gesture sets the power;
      // the power charges while the shot control is held. The arrow keys
      // (B77's legacy step keys) still nudge the displayed power.
      // B77: keyboard support — up/down arrows adjust power by 1 percent.
      powerTrack.addEventListener("keydown", (event) => {
        if (event.key === "ArrowUp") {
          event.preventDefault();
          setAim(currentAngle, Math.min(POWER_RANGE.max, currentPower + 1));
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          setAim(currentAngle, Math.max(POWER_RANGE.min, currentPower - 1));
        }
      });
      // B117 Dragshot: press and drag right — the power follows the drag,
      // releasing fires, and dragging all the way to 100 % fires by itself
      // at full power. (Slice/Sniper keep the track a pure display.)
      if (mode === "dragshot") {
        const dragStart = (event) => {
          if (!myTurn) return;
          const rect = rectFor(powerTrack, "power");
          if (!rect || !(rect.width > 0)) return;
          if (event && typeof event.preventDefault === "function") event.preventDefault();
          draggingPower = true;
          dragStartX = event?.clientX ?? event?.pageX ?? 0;
          dragWidth = rect.width;
          if (
            event &&
            event.pointerId !== undefined &&
            typeof powerTrack.setPointerCapture === "function"
          ) {
            try {
              powerTrack.setPointerCapture(event.pointerId);
            } catch {
              /* a pointer capture the browser refuses is not fatal */
            }
          }
          setAim(currentAngle, POWER_RANGE.min);
        };
        const dragMove = (event) => {
          if (!draggingPower) return;
          const dx = (event?.clientX ?? event?.pageX ?? dragStartX) - dragStartX;
          const next = Math.max(
            POWER_RANGE.min,
            Math.min(POWER_RANGE.max, Math.round((dx / dragWidth) * POWER_RANGE.max)),
          );
          setAim(currentAngle, next);
          if (next >= POWER_RANGE.max) {
            // full drag: fires by itself at full power.
            endHold();
          }
        };
        const dragEnd = () => {
          if (!draggingPower) return;
          endHold();
        };
        powerTrack.addEventListener("pointerdown", dragStart);
        powerTrack.addEventListener("pointermove", dragMove);
        powerTrack.addEventListener("pointerup", dragEnd);
        powerTrack.addEventListener("pointercancel", dragEnd);
      }

      // B136: Fire is an icon, not a word — the glyph carries the drawn
      // burst and the accessible name / Space binding ride with it.
      const fireButton = makeElement(
        target,
        "button",
        instance.id("fire"),
        "",
      );
      fireButton.appendChild(renderIcon(UI_ICON_BY_ID.fire, target));
      setAttrs(fireButton, {
        type: "button",
        tabindex: "0",
        "data-role": "fire",
        // B129: the Fire button is live on your turn and disabled with a
        // plain "not your turn" mark on any other player's turn.
        "data-enabled": String(myTurn),
        "data-is-my-turn": String(myTurn),
        "data-state": myTurn ? "ready" : "not-your-turn",
        "aria-disabled": String(!myTurn),
        "aria-label": myTurn ? "Fire (Space)" : "Fire (not your turn)",
        disabled: myTurn ? undefined : "",
        title: myTurn ? "Fire (Space)" : "Not your turn",
      });
      setTokenStyle(fireButton, "backgroundColor", tokens.track);
      setTokenStyle(fireButton, "borderColor", tokens.clamp);
      setTokenStyle(fireButton, "color", tokens.text);
      setStyle(fireButton, "borderStyle", "solid");
      setStyle(fireButton, "borderWidth", "1px");
      setStyle(fireButton, "padding", "6px 16px");
      setStyle(fireButton, "cursor", myTurn ? "pointer" : "not-allowed");
      if (!myTurn) setStyle(fireButton, "opacity", "0.55");
      // B115: the Fire control is a HOLD control — press it and the
      // power charges, release it and the shot fires at the bar's value.
      // The press hands the anchor to the caller (onHoldStart); the
      // release fires through the caller's endHold. The global keyboard
      // dispatcher carries the fire key, so no per-button key handler.
      const activateHold = (event) => {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (!myTurn) return null;
        try {
          if (typeof onHoldStart === "function") onHoldStart();
        } catch (err) {
          // An invalid initial aim cannot be charged: send nothing.
          return null;
        }
        return null;
      };
      fireButton.addEventListener("pointerdown", activateHold);

      // B117: the selected shooting mode is visible during the battle.
      const modeLabel = makeElement(
        target,
        "span",
        instance.id("shooting-mode"),
        SHOOTING_MODE_LABELS[mode] ?? mode,
      );
      setAttrs(modeLabel, {
        "data-role": "shooting-mode",
        "data-mode": mode,
      });
      setTokenStyle(modeLabel, "color", "ui.battlePaper");
      setStyle(modeLabel, "fontSize", "10px");
      setStyle(modeLabel, "lineHeight", "1");

      // B129: the visible turn-ownership mark. "Your turn" when this client
      // owns the active slot; "Not your turn" otherwise, so the controls are
      // plainly marked as not yours (not merely silently inert).
      const turnOwner = makeElement(
        target,
        "span",
        instance.id("turn-owner"),
        myTurn ? "Your turn" : "Not your turn",
      );
      setAttrs(turnOwner, {
        "data-role": "turn-owner",
        "data-owner": myTurn ? "self" : "other",
        "data-is-my-turn": String(myTurn),
        "aria-live": "polite",
      });
      setTokenStyle(turnOwner, "color", myTurn ? tokens.inBand : tokens.outside);
      setStyle(turnOwner, "fontSize", "10px");
      setStyle(turnOwner, "fontWeight", "700");
      setStyle(turnOwner, "lineHeight", "1");

      root.appendChild(readout);
      root.appendChild(bandState);
      root.appendChild(track);
      root.appendChild(powerReadout);
      root.appendChild(powerShadow);
      root.appendChild(powerTrack);
      root.appendChild(modeLabel);
      root.appendChild(fireButton);
      root.appendChild(turnOwner);

      live = {
        root,
        readout,
        bandState,
        marker,
        arcMarkerLine,
        arcMarkerDot,
        powerReadout,
        powerFill,
        powerMarker,
        powerSlit,
        sniperMark,
      };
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
