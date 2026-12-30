# B112 scorecard — the Warden's rules

**Bead:** `queue/b112-the-wardens-rules.md`
bead: B112
**Lane:** logic · **Depends on:** B101, B111

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | **the designer's four answers are recorded** (trigger, damage, crater radius, duration and friendly fire) and the rules implement exactly those values — a bead with no answer here stays open |  |  |
| 2 | the server decides the target, the first ground the beam meets, the damage and the crater; the client receives an event and plays it back |  |  |
| 3 | the beam's hit point is where it meets the terrain, computed from the heightmap |  |  |
| 4 | the strike is deterministic — the same shot in the same match state gives the same target, hit point, damage and crater (no clock, no global random source) |  |  |
| 5 | the damage is applied through the game's own damage path (`shared/damage.js`), not a second formula — a mobile killed by the Warden dies by the same rules |  |  |
| 6 | the crater is carved through the game's own carve (`carveCrater`), so the terrain stays a heightmap |  |  |
| 7 | the rule is cited in `spec.md` with a `Prov` and a `Verdict` — an adaptation where the original's rule is unknown |  |  |
| 8 | the client's playback is the event: the event carries the target, the hit point and the duration, and the client computes nothing |  |  |
| 9 | the conformance matrix still reports zero violations with the new rule in it |  |  |
| 10 | the gate is green |  |  |

**Findings (measured, 2026-12-30):** the repo has the Warden's NAME
(`legal-stance.md` §4), the weather event (`shared/weather.js`: `{ id:
"warden", ourName: "Warden", protocolBit: 17 }`) and — after B111 — the
picture. It has no rule: the server never decides a target, a hit, a
damage number or a crater, and there is no event on the wire.

**The four open decisions** (the designer's handoff: *"ask the designer;
do not invent"*):

1. **When does the Warden strike?** The mockup follows every shot, on the
   designer's recollection of the original. *Proposed:* after every shot
   that leaves the muzzle.
2. **How much damage?** The mockup shows no number. *Proposed:* a fixed
   damage per strike, scaled by the mobile's remaining HP so it can kill.
3. **How big is the crater?** The mockup shows **42 px**. *Proposed:*
   42 px, converted into the game's own crater units.
4. **How long, and can it hit its own team?** *Proposed:* the strike
   resolves within one turn; the Warden hits any mobile in the blast,
   including the shooter's own team.

**Decisions taken:** a proposal is not a decision. The lane waits for the
designer's answer rather than shipping the proposal as law; the rules
live in `shared/` and the spec's provenance table records the four values
as the designer's words, with an adaptation verdict where the original's
rule is unknown.

**PR:** —
**Merge sha:** —
**Verdict:** —
