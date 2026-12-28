# B06 scorecard — the 12 item icons

**Bead:** `queue/b06-the-12-item-icons.md`
bead: B06
**Lane:** art · **Tier:** 2 · **Depends on:** B02
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | there are exactly **12** icons, one per item, and a unit test asserts the name set is exactly {Volley, Displace, Salvo, Toll, Windfall, Surge, Relay, Veer, Empower, Sparkfall, Undertow, Cipher} — the `ourName` column of legal-stance §4.2, in the original's slot order 0–11 so the join key survives the rename. | ☐ | |
| 2 | the original's item names appear **nowhere** in the icon tree: a test scans `art/icons/` and `art/src/icons/` for the strings `Dual`, `Teleport`, `Dual+`, `Blood`, `Energy up 1`, `Energy up 2`, `Team Teleport`, `Change Wind`, `Power up`, `Thunder`, `Bunge shot` and asserts zero hits. Item 11's original name is the literal string `1`, so the test also asserts no icon is *named* `1`. | ☐ | |
| 3 | each icon is **vector path data**, never a raster: a test scans `art/icons/` and asserts there is no file with a raster extension (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`) and no binary blob (style-bible §8 — the art pipeline produces vector paths). | ☐ | |
| 4 | each icon **reads at 24 px**: a test asserts each icon's path bounding box fits within 24 × 24 px at the slot scale with a non-zero, non-trivial extent, and that the icon declares its own scale (`slotPx: 24`) so a renderer never has to guess. | ☐ | |
| 5 | each icon is **distinct**: a test asserts all 12 normalised path hashes are pairwise different, so no two items can be confused in the bar. | ☐ | |
| 6 | each icon is **flat value-plane art** consistent with the silhouette language: a test asserts each icon declares a fill token from `art/palette.json` (never a literal hex) and that no icon contains an embedded colour. | ☐ | |
| 7 | each icon is **linked to its item row**: a test asserts every icon's item index matches the row in `docs/thors-hammer-1to1/tables/items.json` — the icon is bound to the authoritative item table, so an icon can never drift onto the wrong item. | ☐ | |
| 8 | the icon semantics **match the item effects** (legal-stance §4.2) — a test asserts each icon carries a `glyph` field naming its effect family (`duplicate`, `move`, `energy`, `damage`, `wind`, `reload`) consistent with its row's effect text, so the icon set is at least internally coherent with the rules it represents. | ☐ | |
| 9 | **no original art, not even as a reference**: a test asserts no file under `art/icons/` was produced from an external image — the icons are authored vector sources carrying the `source: 'original'` marker, and the test asserts every source file carries that marker. There is no traced coordinate set in the tree. | ☐ | |
| 10 | MANUAL — each of the 12 icons reads at 24 px in an item slot, reads differently from the other 11, and none of them resembles the original's icons. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
