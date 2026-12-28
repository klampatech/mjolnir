# Scorecard — Bead 00j — Thor's Hammer 1:1 scoping spec + transcribed tables

Agent: pi / craterkings-agent lane. **PR not opened yet** — bead queued
2026-12-27 on Kyle's re-scope request ("I want the original ruleset 1:1 …
should we just start fresh?"). Work not started.

## Acceptance criteria

- [ ] `docs/thors-hammer-1to1/spec.md` exists and every rule line carries a
      provenance tag **and** a `fact | adaptation | oracle-measured` verdict.
- [ ] `tables/mobiles.json` has one row per mobile with all eight fields
      (`baseDelay`, `perSecond`, S1/S2/SS shot costs, per-shot angle limits,
      `forceMax`, `gravity`), and `tests/thors-hammer-tables.mjs` asserts the
      internal invariants: angle limits ordered (min ≤ max), shot costs
      strictly increasing S1 < S2 < SS, `perSecond` ∈ {10, 12}, gravity in the
      original's range.
- [ ] The two independent sources are **cross-checked** (the decomp's
      `FILEFORMATS.md`/`CONSTANTS.md` and the Godot rewrite's `docs/sdd/`), and
      every disagreement is listed in `spec.md` with the reason for the choice.
- [ ] `tables/items.json` and `tables/weather.json` exist, with delay + effect
      per item and effect per weather.
- [ ] `unknowns.md` names a concrete measurement method for **each** of the nine
      open items, and marks the 2001 closed beta **out of scope, no artefact**.
- [ ] `legal-stance.md` exists, containing the archetype rename map
      (`gbMobile` → our own names) and the reference-image policy (UI screens
      and terrain yes; mobile art no — send the stat table).
- [ ] **No gameplay change**: `git diff --stat` vs the bead's base shows **no**
      change under `shared/`, `client/`, `server/`; full gate on `:3811` still
      green — fuzz 5184 ✅ · gameplay 64 ✅ · interactions 105 ✅ · razor ✅ ·
      tells-dedupe 34 ✅ · abilities 19/19 ✅ · weapon-contract 251/251 ✅ ·
      perfect-shot 24/24 ✅ · smoke ✅ · chat-hud 4/4 ✅ · playthrough-ws CLEAN ✅ ·
      matrix 122/122 ✅ · flow 5/5 ×3 ✅. **Never weaken an assertion to make a
      suite pass.**
- [ ] PR opened with the agent identity; merge sha recorded and **read back**;
      `HANDOFF.md` updated; the next bead written into the queue.

## Where the spec already exists (do not re-derive)

`docs/gunbound-original-mechanics.md` — §2 aiming · §3 power · §4 turn system ·
§5 delay model (core) · §6 ballistics · §7 delta vs Crater Kings (8 rows) ·
§8 conflicts resolved · §9 nine unresolved items. Provenance tags:
`[BINARY]` / `[REWRITE]` / `[PERIOD]` / `[MODERN]` / `[INFER]`.

## The three facts that shape this bead

1. **Items affect DELAY, not shot power** (doc §5.4). Carrying an item changes
   your turn order. Crater Kings' items are *fired projectiles* — the original's
   item model (buy with cash, use for an effect, pay in tempo) does not exist
   in CK at all. This is a new system, not a re-tune.
2. **The oracle is available** — `jglim/gunbound-launcher` + `jglim/gunbound-server`
   = the original client with a local server emulator. The nine §9 unknowns are
   *measurable* by playing it; none of them has to be guessed.
3. **Gravity, aim limits, force max and shot costs are per mobile** in the
   original (90–98 gravity, per-shot angle clamps, true/false bands). CK has one
   global gravity and no clamps. That is the "it doesn't FEEL like the
   original" complaint, and it is a transcription job — not a redesign.

## Decisions taken

- **Inert.** Documents and data only; nothing under `shared/`, `client/` or
  `server/` changes, so the output is copyable into whichever repo this lands
  in.
- **A standalone spec, not "Crater Kings v2"** — written as if the project has
  no history, because it may not.
- **The original client is the oracle**; community wikis are `[MODERN]` context
  only and never authority.
- **Two sources, disagreements recorded** — the decomp and the Godot rewrite
  are independent, so where they differ the difference is the finding.
- **No reference art for the mobiles** — UI screens and terrain shots yes; for
  the mobiles send the **stat tables**.
- **Sources are read, not ported.** `colemancda/GunBound-Decomp` is **C and C++,
  not Rust**; `guichafy/gunbound-recomp` is **Godot/GDScript**. Constants yes,
  code no, assets never.
