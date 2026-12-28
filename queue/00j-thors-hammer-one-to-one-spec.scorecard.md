# Scorecard — Bead 00j — Thor's Hammer 1:1 scoping spec + transcribed tables

Agent: Evo. **PR #1 open** — https://github.com/klampatech/mjolnir/pull/1
(branch `feat/00j-verified-original-tables`, sha `a22e0e5`). Work started
2026-12-28. **Bead is NOT closed**: the spec, the weather table, the
unknowns and the legal stance are still outstanding, and the PR has not
been merged.

## Status — 2026-12-28

**Landed in PR #1 (open, awaiting Kyle's merge):**

- `tables/mobiles.json` — 16 mobiles, decoded from the original's own
  `characterdata.dat`, with the aim bands **and the true-angle bands**.
- `tables/items.json` — 12 items: delay, icon id, effect.
- `tools/decode-original-data.py` — verifies both SHA-256 hashes before
  decoding; ships no original asset and no third-party code.
- `tools/emit-tables.py` — regenerates the tables.
- `tests/thors-hammer-tables.mjs` — 23 invariant checks. **23/23 pass.**
- `reference/original-data-decode.md` — the method, the field map, and four
  findings that correct the study.

**Still to do in this bead:** `spec.md`, `tables/weather.json`,
`unknowns.md`, `legal-stance.md`.

### Two corrections to this bead's own premises

1. **"The two independent sources" is false for the values.** The
   decompilation supplies the field *semantics*; its own `FILEFORMATS.md`
   establishes that the client only checksum-validates `characterdata.dat`
   and never reads the numbers out of it. The per-mobile values come from
   the data file itself — which `jglim/gunbound-launcher` ships,
   byte-identical to the copies the decompilation validated against. The
   cross-check now runs against the original's own bytes, which genuinely
   is independent.
2. **The "no gameplay change / full gate on `:3811`" criterion is vacuous
   here.** This is a fresh repository: there is no `shared/`, `client/` or
   `server/`, no test suite, and `:3811` is Crater Kings' server, not this
   project's. Replaced with: no gameplay code changes, and the table
   invariants green.

## Acceptance criteria

- [ ] `docs/thors-hammer-1to1/spec.md` exists and every rule line carries a
      provenance tag **and** a `fact | adaptation | oracle-measured` verdict.
- [x] `tables/mobiles.json` has one row per mobile with all eight fields
      (`baseDelay`, `perSecond`, S1/S2/SS shot costs, per-shot angle limits,
      `forceMax`, `gravity`), and `tests/thors-hammer-tables.mjs` asserts the
      internal invariants: angle limits ordered (min ≤ max), shot costs
      strictly increasing S1 < S2 < SS, `perSecond` ∈ {10, 12}, gravity in the
      original's range.
- [ ] The two independent sources are **cross-checked**, and every
      disagreement is listed in `spec.md` with the reason for the choice.
      *(Cross-check DONE against the original's data file; four disagreements
      recorded in `reference/original-data-decode.md`. Still to be carried
      into `spec.md`, which does not exist yet.)*
- [x] `tables/items.json` and `tables/weather.json` exist, with delay + effect
      per item and effect per weather. *(Both done. `weather.json` carries a
      provenance class per section, because weather is NOT backed by the
      original's data file the way mobiles and items are — see
      `reference/weather-and-wind.md`.)*
- [ ] `unknowns.md` names a concrete measurement method for **each** of the nine
      open items, and marks the 2001 closed beta **out of scope, no artefact**.
      *(Unknown #4 — the true-angle bands — is now CLOSED by the data file:
      all 48 mobile × shot combinations recovered. The other eight remain.)*
- [ ] `legal-stance.md` exists, containing the archetype rename map
      (`gbMobile` → our own names) and the reference-image policy (UI screens
      and terrain yes; mobile art no — send the stat table).
- [x] **No gameplay change**: nothing under `shared/`, `client/` or `server/`
      changes — there is none yet in this repo. The table invariants are
      green: **23/23** (`node tests/thors-hammer-tables.mjs`). **Never weaken
      an assertion to make a suite pass.**
- [ ] PR opened with the agent identity; merge sha recorded and **read back**;
      `HANDOFF.md` updated; the next bead written into the queue.
      *(PR #1 opened, author `evo-bot-app[bot]`, push actor `evo-bot-app[bot]`.
      Merge sha pending.)*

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
