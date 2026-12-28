# Bead 00j — Thor's Hammer 1:1 scoping spec + transcribed tables (no gameplay change)

**Goal:** produce the **clean spec** for a 1:1 Thor's Hammer ruleset, written as a
standalone artifact, with the per-mobile / per-item / per-weather tables
transcribed from the decompilation and every line provenance-tagged.

**Kyle, 2026-12-27:** *"I want the original ruleset / gameplay 1:1 (items, weather,
wind, destruction, EVERYTHING). I'll hand you reference images and you remake
the assets in a style we choose. Should we start fresh with a new project?"*

**This bead is deliberately inert: it changes no gameplay.** It produces
documents and data files only. That way the output is valuable whether the
project continues in this repo or moves to a new one — the tables and the spec
are copied across unchanged.

## What already exists (do NOT re-derive)

- **`docs/gunbound-original-mechanics.md`** is the study, already written, with
  provenance tags `[BINARY]` / `[REWRITE]` / `[PERIOD]` / `[MODERN]` / `[INFER]`.
  It covers aiming (§2), power (§3), turn system (§4), the **delay model
  (§5)**, ballistics (§6), the **delta vs Crater Kings (§7)**, community
  conflicts resolved (§8) and **nine unresolved items (§9)**.
- **§7 is the delta list** — 8 rows: gravity (per-mobile 90–98, not one global),
  wind (0–25 force, ±1/turn, 8-bit fixed), aim (integer degrees, per-mobile
  per-shot clamp, true/false bands), power (0–100 % → native 1…10·forceMax),
  turn order (re-sorted by accumulated delay), delay terms (base + seconds×(10|12)
  + shotCost + itemTerm), turn window (~20 s), movement cost (stamina only),
  player list (absolute for you, relative for others).
- **§5.4: items affect DELAY, not shot power.** Carrying an item changes your
  turn order. Crater Kings' items are *fired projectiles* — a different model.
- **§9's nine unknowns** are the hard floor of "1:1": death / fall / damage /
  sudden-death rules, sudden-death+gold+item-lock events, the exact `itemTerm`
  arithmetic, true-angle band boundaries, item-quantity delay modulation, the
  turn countdown + timeout-pass cost, the SS lock duration, delay tie-breaks,
  and the 2001 closed-beta build (no artefact survives — exclude it).
- **The oracle exists:** `jglim/gunbound-launcher` + `jglim/gunbound-server`
  (the original client with a local server emulator). Anything the artefacts do
  not settle is **measured by playing the original**, not guessed.

## Deliverables — all under `docs/thors-hammer-1to1/`

1. **`spec.md`** — one line per rule: the rule, its value, its provenance, and
   whether it is **fact**, **our adaptation**, or **oracle-measured**. No prose
   essays; this is the new project's spec, not a narrative.
2. **`tables/mobiles.json`** — per mobile: `baseDelay`, `perSecond`, shot costs
   S1/S2/SS, per-shot angle limits (min/max), `forceMax`, `gravity`. Transcribed
   from `characterdata.dat` via the decomp's `FILEFORMATS.md` +
   `CONSTANTS.md`, cross-checked against the Godot rewrite's `docs/sdd/`
   (`AIMING_0_12.md`, `CLASSIC_BALLISTICS_0_20.md`). **Record every
   disagreement between the two sources; do not silently pick one.**
3. **`tables/items.json`** — per item: delay value, effect, and the slot rules.
4. **`tables/weather.json`** — the original's weather set and each effect.
5. **`unknowns.md`** — the nine open items, each with the **measurement method**
   against the oracle and the acceptance for calling it resolved.
6. **`legal-stance.md`** — per line: ours / a fact / a trademark we deliberately
   renamed. Includes the archetype rename map (`gbMobile` → our names) so the
   join key survives the rename, and the reference-image policy: **UI screens
   and terrain shots yes; mobile art no — send the stat table instead.**

## Sources (all public)

- `github.com/colemancda/GunBound-Decomp` — **C and C++ trees, not Rust**;
  `CONSTANTS.md`, `FILEFORMATS.md`, `PROTOCOL.md`, `docs/screens/` (one doc per
  screen), `docs/widgets.md`. Its `orig/` assets are gitignored + SHA-256
  pinned: **read the constants, never port the code, never ship the assets.**
- `github.com/guichafy/gunbound-recomp` — **Godot 4.7.2 / GDScript** fidelity
  rewrite; `docs/sdd/` grades every rule as evidence vs adaptation. Ships as a
  *study prototype* with the trademark acknowledged — that is the posture to copy.
- `github.com/jglim/gunbound-launcher` + `github.com/jglim/gunbound-server` —
  the oracle.
- `strategywiki.org/wiki/Gunbound/Mobiles` and `gunboundclassic.net` —
  `[MODERN]`, context only.

## Acceptance criteria

- [ ] `docs/thors-hammer-1to1/spec.md` exists and every rule line carries a
      provenance tag **and** a `fact | adaptation | oracle-measured` verdict.
- [ ] `tables/mobiles.json` has one row per mobile with all eight fields, and
      `tests/thors-hammer-tables.mjs` asserts the internal invariants: angle
      limits ordered (min ≤ max), shot costs strictly increasing
      S1 < S2 < SS, `perSecond` in {10, 12}, gravity in the original's range.
- [ ] The two independent sources are **cross-checked**, and every
      disagreement is listed in `spec.md` with the reason for the choice.
- [ ] `unknowns.md` names a concrete measurement method for **each** of the nine
      open items, and marks the 2001 closed beta as **out of scope, no
      artefact**.
- [ ] `legal-stance.md` exists and contains the archetype rename map and the
      reference-image policy.
- [ ] **No gameplay change**: `git diff --stat` against the bead's base shows
      **no** change under `shared/`, `client/` or `server/`, and the full gate
      on `:3811` is still green — fuzz 5184 ✅ · gameplay 64 ✅ · interactions
      105 ✅ · razor ✅ · tells-dedupe 34 ✅ · abilities 19/19 ✅ ·
      weapon-contract 251/251 ✅ · perfect-shot 24/24 ✅ · smoke ✅ · chat-hud
      4/4 ✅ · playthrough-ws CLEAN ✅ · matrix 122/122 ✅ · flow 5/5 ×3 ✅.
- [ ] PR opened with the agent identity; merge sha recorded and read back;
      `HANDOFF.md` updated; the next bead written into the queue.

## Decisions taken

- **Inert.** Documents and data only — no rule, no constant, no file under
  `shared/`, `client/` or `server/` changes. The tables must be copyable into
  whatever repo this ends up in.
- **A standalone spec, not "Crater Kings v2".** Write it as if the project has
  no history, because it may not.
- **The original client is the oracle.** Where the artefacts are silent, the
  measurement plan against `jglim` is the answer — not a guess and not a
  community wiki.
- **Two sources, disagreements recorded.** The decomp and the Godot rewrite are
  independent; where they differ, the difference is the finding.
- **No reference art for the mobiles.** Send UI screens, terrain and map shots;
  for the mobiles send the **stat tables**.
