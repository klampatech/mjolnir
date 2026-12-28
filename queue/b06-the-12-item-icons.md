# B06 — the 12 item icons

**Lane:** art · **Tier:** 2 · **Depends on:** B02
**Scorecard:** `queue/scorecards/b06-the-12-item-icons-scorecard.md`

## Goal

The 12 item icons, under our own names (legal-stance §4.2): **Volley,
Displace, Salvo, Toll, Windfall, Surge, Relay, Veer, Empower, Sparkfall,
Undertow, Cipher**. Each must read at 24 px in a slot.

The legal line is sharper here than anywhere else in the art lane:
legal-stance §5 says the reference-image policy does **not** accept artwork
of the items — "For those, send the stat tables instead". So the original's
icons are not merely unused, they are **not consulted**, not even as a
reference.

## Files (the ownership boundary)

- `art/icons/`
- `art/src/icons/`

## Acceptance criteria — every one must PASS

1. there are exactly **12** icons, one per item, and a unit test asserts the
   name set is exactly {Volley, Displace, Salvo, Toll, Windfall, Surge, Relay,
   Veer, Empower, Sparkfall, Undertow, Cipher} — the `ourName` column of
   legal-stance §4.2, in the original's slot order 0–11 so the join key
   survives the rename.
2. the original's item names appear **nowhere** in the icon tree: a test
   scans `art/icons/` and `art/src/icons/` for the strings `Dual`,
   `Teleport`, `Dual+`, `Blood`, `Energy up 1`, `Energy up 2`,
   `Team Teleport`, `Change Wind`, `Power up`, `Thunder`, `Bunge shot` and
   asserts zero hits. Item 11's original name is the literal string `1`, so
   the test also asserts no icon is *named* `1`.
3. each icon is **vector path data**, never a raster: a test scans
   `art/icons/` and asserts there is no file with a raster extension
   (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`) and no binary blob
   (style-bible §8 — the art pipeline produces vector paths).
4. each icon **reads at 24 px**: a test asserts each icon's path bounding
   box fits within 24 × 24 px at the slot scale with a non-zero, non-trivial
   extent, and that the icon declares its own scale (`slotPx: 24`) so a
   renderer never has to guess.
5. each icon is **distinct**: a test asserts all 12 normalised path hashes
   are pairwise different, so no two items can be confused in the bar.
6. each icon is **flat value-plane art** consistent with the silhouette
   language: a test asserts each icon declares a fill token from
   `art/palette.json` (never a literal hex) and that no icon contains an
   embedded colour.
7. each icon is **linked to its item row**: a test asserts every icon's item
   index matches the row in `docs/thors-hammer-1to1/tables/items.json` — the
   icon is bound to the authoritative item table, so an icon can never drift
   onto the wrong item.
8. the icon semantics **match the item effects** (legal-stance §4.2) — a
   test asserts each icon carries a `glyph` field naming its effect family
   (`duplicate`, `move`, `energy`, `damage`, `wind`, `reload`) consistent
   with its row's effect text, so the icon set is at least internally
   coherent with the rules it represents.
9. **no original art, not even as a reference**: a test asserts no file
   under `art/icons/` was produced from an external image — the icons are
   authored vector sources carrying the `source: 'original'` marker, and
   the test asserts every source file carries that marker. There is no
   traced coordinate set in the tree.
10. MANUAL — each of the 12 icons reads at 24 px in an item slot, reads
    differently from the other 11, and none of them resembles the
    original's icons. **This box has no GPU; the render was not seen here
    and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Legal-stance §5 is the governing constraint for this bead: item artwork is
  **not accepted as reference**. The stat table is the input; the icon is
  ours. Criterion 9 is that, automated.
- Legal-stance §4.2's table carries the effect each item has — duplicate
  shot, move the mobile, energy, damage for energy, wind reversal, power for
  the turn, lightning-strike landing, bonus damage to buried enemies. The
  icon set must be readable *as* those effects, because the icon is the only
  thing a player sees in the bar.
- Spec.md §2: "Items affect delay, not shot power." A player picks an item
  for its **timing**, so the icon's frame in the bar sits next to the
  delay cost (the UI kit's item slot, B05) — the two together are the
  decision.
- Item 11 is **Cipher**, whose original effect was never recovered
  (legal-stance §4.2; the open item is tracked in `unknowns.md`). The icon
  for Cipher is therefore a **neutral, unreadable-by-design** glyph, not an
  invented meaning — the bead must not fake a semantic we do not have. Its
  `glyph` family is `unknown`, and the test allows that only for index 11.
- Style-bible §8: vector, so the icons work in the Canvas 2D renderer and
  any future `?renderer=three` path without a redraw.
- Style-bible §2: an icon may carry one accent, never a field of saturated
  colour — twelve saturated icons in a bar would blow the frame's budget.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
