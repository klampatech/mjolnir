# B112 scorecard — the Warden's rules

**Bead:** `queue/b112-the-wardens-rules.md`
bead: B112
**Lane:** logic · **Depends on:** B101, B124

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the four answers are implemented as the original's rule, and `spec.md` §8.5 carries each with its `Prov` and `Verdict` — `period`/`adaptation` for the period-documented rows, `ours` for the hole's size and the beam's visible duration |  |  |
| 2 | the per-hit damage uses the *Authoritative Study*'s ladder (100+/160+/220+/300+/400+/550+) and **the disagreement with the second period source stays recorded** in `reference/warden-the-satellite.md` and in the spec row — not silently resolved |  |  |
| 3 | the Warden is the `warden` weather effect — present while the effect is active, drawn from the match's weather round and the per-map weights; the rule runs in the server's `_applyWeatherEffect` hook |  |  |
| 4 | the server decides the target, the first thing the beam meets, the damage and the hole; the client receives an event and plays it back |  |  |
| 5 | the trigger is a hit: a projectile that lands on the terrain or on a player inside the map fires the beam at that point; a shot that leaves the map without hitting anything does not |  |  |
| 6 | the beam hits whatever is in the way, **including the shooter's own team and the shooter** — a test shows the damage landing on a team-mate and on the shooter |  |  |
| 7 | the hole is carved through the game's own carve (`carveCrater`), digging down through the land above the impact point, and the terrain stays a heightmap |  |  |
| 8 | the match carries the Warden's level; it rises as the laser itself deals damage (the shell's damage does not count); the level sets the damage per hit; the level is shown next to the satellite in the sky |  |  |
| 9 | the damage is applied through the game's own damage path (`shared/damage.js`) — a mobile killed by the Warden dies by the same rules as one killed by a shell |  |  |
| 10 | the strike is deterministic — the same shot in the same match state gives the same target, hit point, damage and hole (no clock, no global random source) |  |  |
| 11 | the client's playback is the event: the event carries the target, the hit point and the duration, and the client computes nothing |  |  |
| 12 | the conformance matrix still reports zero violations with the new rule in it, and the gate is green |  |  |

**Findings (measured, 2026-12-30):** the repo has the Warden's NAME
(`legal-stance.md` §4), the protocol bit (`shared/weather.js`: `{ id:
"warden", ourName: "Warden", protocolBit: 17 }`), the per-map weights and
the server's weather round — and no rule. The four decisions are answered
from the original's own record: the period *Authoritative Study*
(21 Apr 2004), the period *Gunbound FAQ 1.1* (12 Aug 2004) and
StrategyWiki's *GunBound Classic/Weather Effects*; the decompilation shows
the satellite is spawned once when the battle enters. Full write-up:
`docs/thors-hammer-1to1/reference/warden-the-satellite.md`.

**The four answers:**

1. **Trigger:** any projectile that hits the land or a player fires the
   laser at the point of impact; a shot that hits nothing does not.
2. **Damage:** the satellite's power level rises with the damage the laser
   itself has delivered, through six levels (thresholds 0–200, 201–700,
   701–1800, 1801–3900, 3901–6800, 6801+), and the level sets the damage
   per hit (100+/160+/220+/300+/400+/550+). The two period sources agree
   on the thresholds and **disagree on the per-hit damage** — both are
   recorded.
3. **Crater:** the laser creates a hole in the land in the way of the beam;
   the hole's **size** is undocumented, so 42 px (the mock-up) is `ours`.
4. **Duration and friendly fire:** the effect lasts the number of players
   at the start of the game (6 in a 3v3); the beam hits **whatever is in
   the way**, including a team-mate and the shooter.

**Decisions taken:** the rule is the original's, with the period sources
named and the disagreement left recorded; where the original is silent the
designer's mock-up's numbers are used and labelled `ours`; the Warden's
level is match state and is displayed in the sky, as the original did.

**PR:** —
**Merge sha:** —
**Verdict:** —
