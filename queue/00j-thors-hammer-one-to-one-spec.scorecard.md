# Scorecard — Bead 00j — Thor's Hammer 1:1 scoping spec + transcribed tables

Agent: Evo. **PR #1 open** — https://github.com/klampatech/mjolnir/pull/1
(branch `feat/00j-verified-original-tables`). Work started 2026-12-28.
**Bead is NOT closed**: the PR has not been merged, and Kyle has not
approved it.

## Status — 2026-12-28 (evening)

**Landed in PR #1 (open, awaiting Kyle's merge):**

- `tables/mobiles.json` — 16 mobiles, decoded from the original's own
  `characterdata.dat`, with the aim bands, the true-angle bands, and the
  protocol tank index.
- `tables/items.json` — 12 items: delay, icon id, effect.
- `tables/weather.json` — the original's weather, wind and stage hazards,
  with a **provenance class per section**.
- `tools/decode-original-data.py` — verifies both SHA-256 hashes before
  decoding; ships no original asset and no third-party code.
- `tools/emit-tables.py` — regenerates the tables.
- `tests/thors-hammer-tables.mjs` — **36/36 checks pass.**
- `reference/original-data-decode.md` — the method, the field map, and the
  findings that correct the study.
- `reference/weather-and-wind.md` — what the original proves about weather,
  and what a remake supplies.
- **`spec.md`** — the rules spec. One row per rule, with its value, its
  provenance and its verdict. Thirteen sections.
- **`unknowns.md`** — the nine open items, each with its measurement route
  and the bar for closing it.
- **`legal-stance.md`** — the law, and the complete rename map (16 mobiles,
  12 items, 11 maps, 7 weather effects).
- **`docs/style-bible.md`** — the one art decision, made once.
- **`docs/PLAN.md`** — the plan, the roadmap, the lanes, the bead index.
- **`queue/STANDING-RULES.md`** — the rules every bead obeys.
- `progress.txt` — the loop's institutional memory.

**Every deliverable this bead asked for now exists.** What remains is
**Kyle's merge**.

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

### A third correction, found after the bead was written

3. **The weather model is not the original's.** The faithful rewrite's
   `scripts/weather.gd` opens by naming OpenBound's `MatchMetadata.cs`,
   `WeatherHandler.cs` and `Map.cs` as its sources, and that project's own
   ADR-132 says OpenBound is out of scope as a rule source, so inherited
   rules remain active **as adaptation**. Every weather number is therefore
   labelled `adaptation` except the ones the original itself proves — and
   the original's protocol proves **more than the remake does**: it names
   Moon and Eclipse, which the remake's ten do not contain, and it shows
   Item Lock is a room feature, not weather.

## Acceptance criteria

- [x] `docs/thors-hammer-1to1/spec.md` exists and every rule line carries a
      provenance tag **and** a `fact | adaptation | oracle-measured` verdict.
      *(Done. The verdicts are `fact` / `adaptation` / `measured` / `ours`,
      and the provenance tags are `data` / `asm` / `proto` / `port` /
      `remake` / `period` / `ours` — a finer ladder than the bead's four
      verdicts, because the sources turned out to differ more than
      expected.)*
- [x] `tables/mobiles.json` has one row per mobile with all eight fields
      (`baseDelay`, `perSecond`, S1/S2/SS shot costs, per-shot angle limits,
      `forceMax`, `gravity`), and `tests/thors-hammer-tables.mjs` asserts the
      internal invariants: angle limits ordered (min ≤ max), shot costs
      strictly increasing S1 < S2 < SS, `perSecond` ∈ {10, 12}, gravity in the
      original's range.
- [x] The two independent sources are **cross-checked**, and every
      disagreement is listed in `spec.md` with the reason for the choice.
      *(Cross-checked against the original's data file. Four disagreements
      recorded in `reference/original-data-decode.md`, and carried into
      `spec.md`: Nak's rear-facing band, the record-index ↔ catalogue-order
      permutation, the tail-three protocol indices, and the item text
      percentages.)*
- [x] `tables/items.json` and `tables/weather.json` exist, with delay + effect
      per item and effect per weather. *(Both done. `weather.json` carries a
      provenance class per section, because weather is NOT backed by the
      original's data file the way mobiles and items are — see
      `reference/weather-and-wind.md`.)*
- [x] `unknowns.md` names a concrete measurement method for **each** of the nine
      open items, and marks the 2001 closed beta **out of scope, no artefact**.
      *(Done. Two items are now CLOSED — U4, the true-angle bands, by the
      data file; and U8, the delay tie-breaks, by the decompilation: a
      selection sort with a strict `<`, so equal delays keep the existing
      order. U6 is half-closed: the turn window is 400 ticks = 20 s.)*
- [x] `legal-stance.md` exists, containing the archetype rename map
      (`gbMobile` → our own names) and the reference-image policy (UI screens
      and terrain yes; mobile art no — send the stat table).
- [x] **No gameplay change**: nothing under `shared/`, `client/` or `server/`
      changes — there is none yet in this repo. The table invariants are
      green: **36/36** (`node tests/thors-hammer-tables.mjs`). **Never weaken
      an assertion to make a suite pass.**
- [ ] PR opened with the agent identity; merge sha recorded and **read back**;
      `HANDOFF.md` updated; the next bead written into the queue.
      *(PR #1 opened, author `evo-bot-app[bot]`, push actor `evo-bot-app[bot]`.
      Merge sha pending — **this is the only thing blocking the bead.** The
      next beads ARE written into the queue: 29 of them, across three lanes,
      indexed in `docs/PLAN.md` §9.)*

## Where the spec already exists (do not re-derive)

`docs/gunbound-original-mechanics.md` — §2 aiming · §3 power · §4 turn system ·
§5 delay model (core) · §6 ballistics · §7 delta vs Crater Kings (8 rows) ·
§8 conflicts resolved · §9 nine unresolved items. Provenance tags:
`[BINARY]` / `[REWRITE]` / `[PERIOD]` / `[MODERN]` / `[INFER]`.

**Do not use it as the spec.** It is superseded by
`docs/thors-hammer-1to1/spec.md`, which corrects it on five points and
grades its evidence properly.

## The three facts that shape this bead

1. **Items affect DELAY, not shot power** (doc §5.4). Carrying an item changes
   your turn order. Crater Kings' items are *fired projectiles* — the original's
   item model (buy with cash, use for an effect, pay in tempo) does not exist
   in CK at all. This is a new system, not a re-tune.
2. **The oracle is available** — `jglim/gunbound-launcher` + `jglim/gunbound-server`
   = the original client with a local server emulator. The nine §9 unknowns are
   *measurable* by playing it; none of them has to be guessed.
   *(Correction: the server emulator is a broker, not a rules engine. It will
   NOT give us the delay or damage rules. The oracle needs the client running
   — bead B30.)*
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
- **Kyle's calls, 2026-12-28** — thin vertical slice first; exactly 1:1,
  measured however we can; **silhouette art** in the Donkey Kong Country
  lineage; **all 16** characters; Kyle hosts a public server with OAuth
  accounts, tailnet-only for dev.
