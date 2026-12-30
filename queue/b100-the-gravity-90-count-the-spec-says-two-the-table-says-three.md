# B100 — the gravity-90 count: the spec says two, the table says three

**Lane:** logic · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b100-the-gravity-90-count-the-spec-says-two-the-table-says-three-scorecard.md`
**Filed by:** Evo, 2026-12-29, while reading the conformance matrix's last
violation.

## The gap

The conformance matrix has exactly **one** violation left, and it is not a
code defect — it is a disagreement between two of our own documents:

- **`docs/thors-hammer-1to1/spec.md` §4 row 6** says: *"Two mobiles have
  gravity 90 | Lightning, Dragon"*.
- **`docs/thors-hammer-1to1/tables/mobiles.json`** (the transcribed table)
  gives gravity 90 to **three** of the sixteen: **Sable, Zephyr, Wyrm**.

The matrix's cell (`scripts/conformance-report.mjs`) asserts `g90.length ===
2` and reports the discrepancy:

> *the transcribed table gives a different number of gravity-90 mobiles than
> the spec row states* — observed: `3 (Sable, Zephyr, Wyrm)`.

**Exactly one of the two is wrong**, and the only way to know which is to
read the reference material — which lives outside this repo on purpose
(*"Third-party reference material lives OUTSIDE the repo"*), and is not on
this host.

## What must be true

1. **The count is settled against the reference.** Open the reference's
   mobile table and count the gravity-90 rows there. The reference decides
   it — not our table and not our spec.

2. **Whichever of the two is wrong is corrected, and the other follows.**
   - If the reference has **two**, one of Sable / Zephyr / Wyrm has the
     wrong gravity in `docs/thors-hammer-1to1/tables/mobiles.json` **and** in
     the generated `art/mobiles/*.json` — fix the table, regenerate, and
     re-run the conformance report. The delay cells follow from the table,
     so any pinned trajectory that used the wrong gravity must be re-tuned
     (the same sweep B91 had to do for the muzzle origin).
   - If the reference has **three**, the spec row is wrong: amend
     `docs/thors-hammer-1to1/spec.md` §4 row 6 to say three, and name
     **our** mobiles (the spec's other rows name the reference's names —
     "Lightning, Dragon" — which is also a naming slip worth fixing while
     you are there).

3. **The spec's rule text is quoted correctly either way**, and the row
   keeps its `Prov` and `Verdict` columns: `data` / `fact`.

4. **The conformance matrix reports ZERO violations** for §4 row 6, and
   `node scripts/conformance-report.mjs` says so in its own output.

5. **The gate is green**, and `docs/playtest/conformance.json` is
   regenerated and committed.

## Out of scope

- the delay scale (fixed: the matrix's expectations now carry the
  documented ×10 — 109 violations → 1);
- the gravity-90 mobiles' other stats (their bands, force, and so on are
  the table's own business — change only gravity).

## Note

The matrix's `g90.length === 2` assertion must NOT be weakened to
`>= 2` to make it pass — that is how a document stops being evidence. If
the reference says three, the **spec** changes; if it says two, the
**table** changes.
