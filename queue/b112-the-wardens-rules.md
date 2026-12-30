# B112 — the Warden's rules

**Lane:** logic · **Tier:** 2 · **Depends on:** B101, B111
**Scorecard:** `queue/scorecards/b112-the-wardens-rules-scorecard.md`
**Filed by:** Evo, 2026-12-30, from the designer's level-scene handoff
(`docs/design/2026-12-30-level-scenes.md` §6).

> **This bead is BLOCKED on four decisions from the designer.** The
> designer's handoff says: *"ask the designer; do not invent."* Criterion 1
> is the answer, and until it is answered this bead cannot be closed — and
> nothing here invents a damage number.

## The gap

**In the game the Warden is gameplay, not scenery.** The designer's rule:
*"have the server decide target, first ground hit, damage and crater. The
client only plays the event back."*

The repo has the name (`legal-stance.md` §4), the weather event
(`shared/weather.js`: `{ id: "warden", ourName: "Warden", protocolBit: 17 }`)
and — after B111 — the picture and the playback. It has **no rule**: the
server never decides a target, a hit, a damage number or a crater for the
Warden, and there is no event on the wire.

## The four open decisions

The designer's handoff lists them exactly. The **mockup's values** are
shown as the design's own illustration — they are the values the mockup
*draws*, not a rule:

| # | Question | The mockup shows | Proposed default (needs the designer's yes) |
|---|---|---|---|
| 1 | **When does the Warden strike?** | *"the mockup follows every shot, based on recollection of the original"* | the Warden strikes after **every shot that leaves the muzzle** — the mockup's behaviour |
| 2 | **How much damage?** | the mockup shows a beam and a crater, no number | a fixed damage per strike, scaled by the mobile's remaining HP so it can kill |
| 3 | **How big is the crater?** | **42 px** radius | 42 px, in the game's own crater units (the game's `CRATER_RADIUS` and the heightmap's cell size — the value is converted, not pasted) |
| 4 | **How long, and can it hit its own team?** | the mockup's beam lasts 0.45 s | the strike resolves in one turn's worth of time; **the Warden hits any mobile in the blast, including the shooter's own team** |

**A decision that is not answered is not invented.** If the designer's
answer differs from the proposal, the proposal is wrong and the answer is
the rule.

## What must be true

1. **The four decisions are answered and recorded.** The designer's
   answers are written into this brief (or the design note §6) and the
   rules implement exactly those values. A bead with no answer here cannot
   be closed, and the lane must not fill the gap with a plausible number.

2. **The server decides.** The target, the first ground the beam meets,
   the damage and the crater are the server's decisions, on the server's
   clock. The client receives an event and plays it back.

3. **The beam stops at the first ground it meets.** The strike's hit point
   is where the beam meets the terrain, computed from the heightmap — not
   where a client guessed.

4. **The strike is deterministic.** The same shot in the same match state
   produces the same target, the same hit point, the same damage and the
   same crater. No clock and no random source in `shared/` — the server
   seeds its PRNG and passes it in, like everything else.

5. **The damage is applied through the game's own damage path** — the
   same one a shell uses (`shared/damage.js`), not a second formula. A
   mobile killed by the Warden dies by the same rules as one killed by a
   shell.

6. **The crater is carved through the game's own carve** (`carveCrater`),
   so the terrain stays a heightmap and the crater reads true.

7. **The rules are cited.** The rule's provenance is recorded in
   `spec.md` with a `Prov` and a `Verdict` like every other row: an
   original's rule where one is known, an **adaptation** where the value
   is the remake's own. The Warden's four decisions are the designer's
   words, so their row says so.

8. **The client's playback is the event.** The event carries the target,
   the hit point and the duration; the client draws exactly that and
   computes nothing (B111's criterion 5).

9. **The gate is green**, and the conformance matrix still reports zero
   violations (the new rule is in the matrix).

## Out of scope

- the Warden's **picture** (B111 — the chassis, the dressing, the beam
  colour, the sequence);
- the shot's own rules (B101, B102);
- the stage hazards and the other weather events (B86, B17);
- the account, the store and anything outside the battle.

## Decisions taken

- The four answers are the designer's to give. This bead proposes the
  mockup's behaviour so the designer can answer "yes" and unblock the
  lane in one word — but a proposal is not a decision, and the lane waits
  for the answer rather than shipping the proposal as if it were law.
- The rules live in `shared/` (the simulation) with the server deciding
  when to apply them, and the Warden's row joins the spec's provenance
  table as an adaptation where the original's rule is unknown.
