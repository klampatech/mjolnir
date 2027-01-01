// shared/warden.js
//
// Owned by: B112 — the Warden's rules.
//
// The Warden is a weather effect (`warden` in shared/weather.js, protocol
// bit 17). Its rule is the original's own rule, read from the record and
// written up in docs/thors-hammer-1to1/reference/warden-the-satellite.md
// with the rule rows in spec.md §8.5:
//
//   1. Trigger: a projectile that hits the land or a player inside the map
//      makes the satellite fire a laser at the point of impact. A shot
//      that leaves the map without hitting anything does not.
//   2. Damage: the satellite's power level rises with the damage the laser
//      itself has delivered, through six levels (thresholds 0-200, 201-700,
//      701-1800, 1801-3900, 3901-6800, 6801+). The level sets the damage
//      per hit: 100 / 160 / 220 / 300 / 400 / 550 (the April 2004
//      Authoritative Study). The August 2004 FAQ gives 150 / 175 / 200 /
//      250 / 275 / 300: both are period sources and the disagreement is
//      RECORDED, not resolved (WARDEN_RULES.alternateDamageLadder).
//   3. Crater: the beam digs through the land in the way of the beam,
//      through the game's own carveCrater; the hole's 42 px radius is ours
//      (the designer's mock-up; no source documents the original's size).
//   4. Duration and friendly fire: the effect lasts the number of players
//      at the start of the game. The beam hits whatever is in the way,
//      including the shooter's own team and the shooter. The beam's 0.45 s
//      visible duration is ours (the mock-up).
//
// The geometry the server needs is here as pure, deterministic functions:
// the beam starts at the satellite's design position (the idle centre,
// 640,135), descends toward the impact point and stops at the first living
// mobile within the hit radius or the first solid terrain cell. Every
// mobile in the beam corridor (including friendlies and the shooter) takes
// the level's damage. No clock, no random source, no renderer import.
//
// The simulation is DETERMINISTIC and RENDERER-AGNOSTIC: it must stay
// importable in plain node, with no DOM, no canvas and no network.
// See tests/README.md, 'The layout rule'.

/** The single labelled constants block for the Warden's rule. */
export const WARDEN_RULES = Object.freeze({
  provenance:
    "mixed: the four answers period/adaptation (spec.md §8.5); hole size and beam duration ours",
  // The satellite's design idle centre (the Warden scene module); the beam
  // leaves the spike tip on the client and the server marches from this
  // deterministic origin — both ends use the server's hitPoint.
  origin: Object.freeze({ x: 640, y: 135 }),
  // The six levels: thresholds and per-hit damage from the April 2004
  // Authoritative Study (spec.md §8.5, period / adaptation).
  levels: Object.freeze([
    Object.freeze({ level: 1, minDamage: 0, maxDamage: 200, damage: 100 }),
    Object.freeze({ level: 2, minDamage: 201, maxDamage: 700, damage: 160 }),
    Object.freeze({ level: 3, minDamage: 701, maxDamage: 1800, damage: 220 }),
    Object.freeze({ level: 4, minDamage: 1801, maxDamage: 3900, damage: 300 }),
    Object.freeze({ level: 5, minDamage: 3901, maxDamage: 6800, damage: 400 }),
    Object.freeze({ level: 6, minDamage: 6801, maxDamage: null, damage: 550 }),
  ]),
  // The recorded disagreement: the August 2004 Gunbound FAQ 1.1 gives a
  // different per-hit ladder for the same thresholds. Both are recorded;
  // this is the second source, kept beside the ladder we implement.
  alternateDamageLadder: Object.freeze([150, 175, 200, 250, 275, 300]),
  disagreement:
    "authoritative-study-2004-04 (100/160/220/300/400/550) vs gunbound-faq-1.1-2004-08 (150/175/200/250/275/300); both period; not resolved",
  // The hole's size and the beam's visible duration are ours (the
  // designer's mock-up): no source documents the original's numbers.
  holeRadiusPx: 42,
  beamDurationSeconds: 0.45,
  // The beam's hit radius: ours, using the game's measured blast radius
  // (25 px) so the beam and the blast agree on what "in the way" means.
  hitRadiusPx: 25,
  // The effect's duration is the player count at the start of the game
  // (spec.md §8.5, period / adaptation).
  effectDuration: "players-at-start",
  maxLevel: 6,
});

export const WARDEN_LEVELS = WARDEN_RULES.levels;
export const WARDEN_DAMAGE_LADDER = Object.freeze(
  WARDEN_LEVELS.map((row) => row.damage),
);
export const WARDEN_ALTERNATE_DAMAGE_LADDER = WARDEN_RULES.alternateDamageLadder;
export const WARDEN_HOLE_RADIUS_PX = WARDEN_RULES.holeRadiusPx;
export const WARDEN_BEAM_DURATION_SECONDS = WARDEN_RULES.beamDurationSeconds;
export const WARDEN_HIT_RADIUS_PX = WARDEN_RULES.hitRadiusPx;
export const WARDEN_ORIGIN = WARDEN_RULES.origin;

/** The power level for a total of damage the laser itself has delivered. */
export function wardenLevelFor(damageDelivered) {
  if (typeof damageDelivered !== "number" || !Number.isFinite(damageDelivered) || damageDelivered < 0) {
    throw new RangeError(
      `warden: damageDelivered must be a finite non-negative number (got ${JSON.stringify(damageDelivered)})`,
    );
  }
  for (const row of WARDEN_LEVELS) {
    if (row.maxDamage === null || damageDelivered <= row.maxDamage) {
      return row.level;
    }
  }
  return WARDEN_LEVELS[WARDEN_LEVELS.length - 1].level;
}

/** The damage one laser hit deals at a level (1..6). */
export function wardenDamageForLevel(level) {
  if (!Number.isInteger(level) || level < 1 || level > WARDEN_RULES.maxLevel) {
    throw new RangeError(
      `warden: level must be an integer 1..${WARDEN_RULES.maxLevel} (got ${JSON.stringify(level)})`,
    );
  }
  return WARDEN_LEVELS[level - 1].damage;
}

/** The effect lasts the number of players at the start of the game. */
export function wardenEffectDurationTurns(playersAtStart) {
  if (!Number.isInteger(playersAtStart) || playersAtStart < 1) {
    throw new RangeError(
      `warden: playersAtStart must be a positive integer (got ${JSON.stringify(playersAtStart)})`,
    );
  }
  return playersAtStart;
}

/** Fresh match Warden state: level 1, no damage recorded, inactive. */
export function createWardenState({ playersAtStart = 0 } = {}) {
  return {
    active: false,
    level: 1,
    damageDelivered: 0,
    playersAtStart: Number.isInteger(playersAtStart) && playersAtStart > 0 ? playersAtStart : 0,
    turnsRemaining: 0,
  };
}

/** Record damage the laser itself delivered and raise the level from it. */
export function recordWardenDamage(state, appliedDamage) {
  if (!state || typeof state !== "object") {
    throw new TypeError("warden: state must be a Warden state object");
  }
  if (typeof appliedDamage !== "number" || !Number.isFinite(appliedDamage) || appliedDamage < 0) {
    throw new RangeError(
      `warden: appliedDamage must be a finite non-negative number (got ${JSON.stringify(appliedDamage)})`,
    );
  }
  state.damageDelivered += appliedDamage;
  state.level = wardenLevelFor(state.damageDelivered);
  return state;
}

/**
 * The trigger: an active Warden fires at the point of impact when the shot
 * hit the land or a player inside the map. A shot that left the map hit
 * nothing and fires nothing.
 */
export function wardenTrigger({ landing, active = true } = {}) {
  if (!active) return null;
  if (!landing || typeof landing !== "object" || Array.isArray(landing)) return null;
  if (landing.outOfBounds === true) return null;
  if (
    typeof landing.x !== "number" ||
    !Number.isFinite(landing.x) ||
    typeof landing.y !== "number" ||
    !Number.isFinite(landing.y)
  ) {
    return null;
  }
  return Object.freeze({
    target: Object.freeze({ x: landing.x, y: landing.y }),
  });
}

/** Distance from a point to a segment (deterministic, pure). */
export function distancePointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function terrainAt(terrain, x, y) {
  const cell = terrain.cellSize;
  const col = Math.floor(x / cell);
  const row = Math.floor(y / cell);
  if (col < 0 || col >= terrain.cols || row < 0 || row >= terrain.rows) {
    return { solid: true, col, row };
  }
  return { solid: row >= terrain.heights[col], col, row };
}

/**
 * March the beam from its origin to the target. The first thing the beam
 * meets stops it: a living mobile within the hit radius, or a solid
 * terrain cell. Returns the hit point and what stopped it.
 */
export function findWardenHitPoint({
  origin = WARDEN_ORIGIN,
  target,
  terrain,
  combatants = [],
  hitRadiusPx = WARDEN_HIT_RADIUS_PX,
} = {}) {
  if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) {
    throw new TypeError("warden: target must be a finite {x, y}");
  }
  if (!terrain || !Array.isArray(terrain.heights)) {
    throw new TypeError("warden: terrain must be a heightmap");
  }
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const length = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(length / 0.5));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = origin.x + dx * t;
    const y = origin.y + dy * t;
    for (const c of combatants) {
      if (!c || c.alive === false) continue;
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
      if (Math.hypot(c.x - x, c.y - y) <= hitRadiusPx) {
        return Object.freeze({
          hitPoint: Object.freeze({ x, y }),
          stoppedBy: "mobile",
          mobileIds: Object.freeze([c.id]),
          ground: null,
        });
      }
    }
    const ground = terrainAt(terrain, x, y);
    if (ground.solid) {
      return Object.freeze({
        hitPoint: Object.freeze({ x, y }),
        stoppedBy: "ground",
        mobileIds: Object.freeze([]),
        ground: Object.freeze(ground),
      });
    }
  }
  const end = Object.freeze({ x: target.x, y: target.y });
  const ground = terrainAt(terrain, target.x, target.y);
  return Object.freeze({
    hitPoint: end,
    stoppedBy: "ground",
    mobileIds: Object.freeze([]),
    ground: Object.freeze(ground),
  });
}

/** Every living mobile whose body is inside the beam corridor. */
export function wardenBeamHitIds({
  origin = WARDEN_ORIGIN,
  hitPoint,
  combatants = [],
  hitRadiusPx = WARDEN_HIT_RADIUS_PX,
} = {}) {
  if (!hitPoint || !Number.isFinite(hitPoint.x) || !Number.isFinite(hitPoint.y)) {
    throw new TypeError("warden: hitPoint must be a finite {x, y}");
  }
  const ids = [];
  for (const c of combatants) {
    if (!c || c.alive === false) continue;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
    const d = distancePointToSegment(
      c.x,
      c.y,
      origin.x,
      origin.y,
      hitPoint.x,
      hitPoint.y,
    );
    if (d <= hitRadiusPx) ids.push(c.id);
  }
  return ids;
}

/**
 * Plan one Warden strike (pure): the target is the shot's point of impact,
 * the hit point is the first thing the beam meets, the damage is the
 * level's ladder value, and the hole (when the beam reaches the ground) is
 * a carveCrater crater of 42 px radius at the hit point. The seed is passed
 * in by the server — no clock and no global random source.
 */
export function planWardenStrike({
  target,
  terrain,
  combatants = [],
  origin = WARDEN_ORIGIN,
  level = 1,
  seed = 0,
  hitRadiusPx = WARDEN_HIT_RADIUS_PX,
  holeRadiusPx = WARDEN_HOLE_RADIUS_PX,
  beamDurationSeconds = WARDEN_BEAM_DURATION_SECONDS,
} = {}) {
  if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) {
    throw new TypeError("warden: target must be a finite {x, y}");
  }
  if (!terrain || !Array.isArray(terrain.heights)) {
    throw new TypeError("warden: terrain must be a heightmap");
  }
  const damage = wardenDamageForLevel(level);
  const encounter = findWardenHitPoint({
    origin,
    target,
    terrain,
    combatants,
    hitRadiusPx,
  });
  const hitIds = wardenBeamHitIds({
    origin,
    hitPoint: encounter.hitPoint,
    combatants,
    hitRadiusPx,
  });
  const cell = terrain.cellSize;
  const crater =
    encounter.stoppedBy === "ground"
      ? Object.freeze({
          col: Math.floor(encounter.hitPoint.x / cell),
          row: Math.floor(encounter.hitPoint.y / cell),
          radius: holeRadiusPx / cell,
          seed,
        })
      : null;
  return Object.freeze({
    target: Object.freeze({ x: target.x, y: target.y }),
    hitPoint: encounter.hitPoint,
    stoppedBy: encounter.stoppedBy,
    hitIds: Object.freeze(hitIds),
    damage,
    level,
    duration: beamDurationSeconds,
    crater,
  });
}

export default WARDEN_RULES;
