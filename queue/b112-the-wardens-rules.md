# B112 — the Warden's rules

**Lane:** logic · **Tier:** 2 · **Depends on:** B101, B111
**Scorecard:** `queue/scorecards/b112-the-wardens-rules-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §6).

> **The four open decisions are ANSWERED — from the original's own rule.**
> The designer asked for exactly this: *"You should be able to answer 1-4
> from the original gunbound: thors hammer rules. That's how i want it to
> function. We can tweak it from there, but let's start there."*
>
> The write-up, with every source named and the one recorded disagreement:
> **`docs/thors-hammer-1to1/reference/warden-the-satellite.md`**. The rule
> rows, with `Prov` and `Verdict` on each: **`spec.md` §8.5**.

## The gap

**In the game the Warden is gameplay, not scenery.** The designer's rule:
*"have the server decide target, first ground hit, damage and crater. The
client only plays the event back."*

The repo has the name (`legal-stance.md` §4), the protocol bit
(`shared/weather.js`: `{ id: "warden", ourName: "Warden", protocolBit: 17 }`),
the per-map weights and the server's weather round (`_applyWeatherEffect`
is the hook) — and, after B111, the picture and the playback. It has **no
rule**: the server never decides a target, a hit, a damage number or a
crater for the Warden, and there is no event on the wire.

## The original's rule — the four answers

### 1. When does it strike?

> *"any projectile which hits the land or a player causes Thor to fire a
> laser at the point of impact"* (StrategyWiki, *GunBound Classic/Weather
> Effects* §5)

**A shot that hits the land or a player makes the satellite fire at the
point of impact.** A shot that leaves the map without hitting anything does
not. The designer's mock-up draws exactly this ("the mockup follows every
shot"), and the original's own client shows the satellite is a **battle-long
object** — spawned once when the battle enters (`asm`: the client's spawn
call is the battle's enter handler), not a per-shot event.

### 2. How much damage?

> *"As the Thor satellite delivers damage, that amount of damage is recorded
> as damage points. Only the damage specifically delivered by the Thor laser
> is recorded […] As Thor damage gets recorded, Thor's power level increases
> as well; up to level 6."* (the 2004 *Authoritative Study*)

**The satellite's power level rises with the damage the laser itself has
delivered**, through six levels, and the level sets the damage per hit. The
shell's own damage does **not** count towards the ladder.

| Level | Damage recorded | Damage per hit |
|---|---|---|
| 1 | 0–200 | 100+ |
| 2 | 201–700 | 160+ |
| 3 | 701–1800 | 220+ |
| 4 | 1801–3900 | 300+ |
| 5 | 3901–6800 | 400+ |
| 6 | 6801+ | 550+ |

**The recorded disagreement:** two period sources agree on the thresholds
and disagree on the per-hit damage — the *Authoritative Study* (April 2004)
gives the ladder above; the *Gunbound FAQ 1.1* (August 2004) gives
150+/175+/200+/250+/275+/300+. **Both are recorded and the disagreement is
not resolved.** We take the *Authoritative Study*'s ladder — the earlier
and more detailed account, with the same thresholds — and the row is
labelled `period` / `adaptation`.

### 3. How big is the crater?

> *"If there is land in the way of the laser, the laser will create a hole
> in the land."* (StrategyWiki, *Weather Effects* §5)

**The laser creates a hole in the land in the way of the beam** — it digs
down through the ground above the impact point. **The hole's size is not
documented by any source.** The designer's mock-up draws 42 px; that
number is ours (`ours` / `ours`) until it is measured.

### 4. How long, and can it hit its own team?

**Friendly fire: yes.** The laser hits **whatever is in the way** —
including a team-mate, and including the shooter. The original's own
community guides treat it as a hazard to watch for, not a bug: *"you might
dual on thor, and have the beams hit you instead. Ouch."* and *"it might
end up that someone else is in the way of Thor, so when you shoot, you
might do considerable damage to a teammate also."*

**Duration:** the *effect's* duration is **the number of players at the
start of the game** (6 in a 3v3) — StrategyWiki's general weather rule. The
beam's own visible duration (the mock-up's 0.45 s) is ours.

## What must be true

1. **The rule is the original's, with the provenance on the row.** The
   four answers above are implemented as specified, and `spec.md` §8.5
   carries them with their `Prov` and `Verdict` — `period` / `adaptation`
   for the period-documented rows, `ours` for the hole's size and the
   beam's visible duration. **The one recorded disagreement (the per-hit
   damage) is implemented as the *Authoritative Study*'s ladder, and the
   disagreement stays recorded** — it is not silently resolved.

2. **The Warden is the `warden` weather effect, not a permanent fixture.**
   The satellite is present while the effect is active, and the effect is
   drawn from the match's weather round (the per-map weights, the forecast,
   the round length — all already in `shared/weather.js`). The server's
   `_applyWeatherEffect` hook is where the rule runs.

3. **The server decides.** The target, the first thing the beam meets, the
   damage and the hole are the server's decisions, on the server's clock.
   The client receives an event and plays it back. **This is the original's
   shape too** (`asm`): the original's client draws the satellite as a
   256×256 quad from per-frame state the server sets (a visibility flag
   and an X/Y), and computes no damage, crater, timing or target of its
   own — so the rule belongs on the server here as well.

4. **The trigger is a hit, not a miss.** A projectile that lands on the
   terrain or on a player **inside the map** triggers the beam at that
   point. A shot that leaves the map without hitting anything does not.

5. **The beam hits whatever is in the way, including your own team.** A
   team-mate under the beam is hit; so is the shooter. A test fires a shot
   with a team-mate (and with the shooter) under the impact point and
   shows the damage land on them.

6. **The hole is carved by the game, not drawn.** The beam digs down
   through the land above the impact point, through the game's own carve
   (`carveCrater`), so the terrain stays a heightmap and the hole reads
   true against the ground.

7. **The power level is state, and it is the laser's own damage.** The
   match carries the Warden's level; it rises as the laser itself deals
   damage (the shell's damage does not count); the level sets the damage
   per hit. The level is **shown** next to the satellite in the sky — the
   original displayed it there.

8. **The damage is applied through the game's own damage path**
   (`shared/damage.js`), not a second formula. A mobile killed by the
   Warden dies by the same rules as one killed by a shell.

9. **The rules are deterministic.** The same shot in the same match state
   produces the same target, the same hit point, the same damage and the
   same hole. No clock and no global random source in `shared/` — the
   server seeds its PRNG and passes it in.

10. **The client's playback is the event.** The event carries the target,
    the hit point and the duration; the client draws exactly that and
    computes nothing (B111's criterion 5).

11. **The gate is green**, and the conformance matrix still reports zero
    violations with the new rule in it.

## Out of scope

- the Warden's **picture** (B111 — the chassis, the dressing, the beam
  colour, the sequence);
- the original's #16's tracer shots calling the laser (that is our
  rear-facing mobile's own weapon rule, and it is a different bead);
- the shot's own rules (B101, B102);
- the stage hazards and the other weather effects (B86, B17);
- anything outside the battle.

## Decisions taken

- **The Warden's rule comes from the original's own rule**, with the
  period sources named and the one disagreement recorded. Where the
  original is silent (the hole's size, the beam's visible duration) the
  designer's mock-up's numbers are used and labelled `ours`.
- **The Warden's level ladder is state on the match**, and the level's
  display is part of the rule (the original showed it in the sky) — so
  B111's picture and this bead's rules agree on one number.
- The trigger, the friendly fire and the hole are **the original's**, so
  they are not re-decided here: the designer asked for the original's
  behaviour, and this is it.

## The tweaks we may want later

The designer said it plainly: *"That's how i want it o function. We can
tweak it from there, but let's start there."* So the original's behaviour
is the baseline and these are the knobs, listed so a later decision has
somewhere to land:

| Knob | The original | Ours now | Who decides |
|---|---|---|---|
| the hole's size | undocumented — the original only says the laser creates a hole | 42 px (the mock-up) | the designer |
| the per-hit damage | two period sources disagree (100+/160+/… vs 150+/175+/…) | the *Authoritative Study*'s ladder | the designer |
| the beam's visible duration | undocumented | 0.45 s (the mock-up) | the designer |
| the effect's duration | the player count at the start of the game (6 in a 3v3) | the same | — |
| the trigger | a shot that hits the land or a player | the same | — |
| friendly fire | yes, and the shooter too | the same | — |

**Nothing above is open for the lane to decide.** Each is either the
original's rule (implemented as it stands) or a value the designer has
already given.
