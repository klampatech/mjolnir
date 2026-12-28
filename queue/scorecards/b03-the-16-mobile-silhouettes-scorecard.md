# B03 scorecard — the 16 mobile silhouettes

**Bead:** `queue/b03-the-16-mobile-silhouettes.md`
bead: B03
**Lane:** art · **Tier:** 1 · **Depends on:** B02
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | there are exactly **16** mobile definitions, one per `typeId` 0–15, keyed to our names in legal-stance §4.1. A unit test asserts the name set is exactly {Bastion, Sable, Antipode, Thicket, Cairn, Sweep, Marshal, Zephyr, Lance, Vesper, Hoarfrost, Carapace, Maw, Wyrm, Vanguard, Backdraft} and that each `typeId` maps to the same pair as legal-stance §4.1 — the join key survives the rename, so a swapped `typeId` is a red gate, not a cosmetic bug. | ☐ | |
| 2 | every silhouette is a **distinct outline**: all 16 path hashes are pairwise different, and each mobile's shape differs from every other mobile's shape by more than a threshold in outline signature (the test compares normalised path data, not just the name). | ☐ | |
| 3 | every silhouette **fits the 40 px read**: a test asserts each mobile's path bounding box, scaled to 40 px tall, fits within 64 px wide and 48 px tall — so no mobile is a wide smear or a hairline at gameplay scale (style-bible §6, "unmistakable at 40 px tall"). | ☐ | |
| 4 | every mobile carries **exactly one accent detail**: a test asserts each mobile's asset declares exactly one accent-role sub-path (the focal point — a plume, a lens, a banner) and that its colour resolves to a palette accent token, never a literal hex. | ☐ | |
| 5 | the two rear-facing mobiles are **flagged and actually reversed**: a test asserts exactly two mobiles carry `facing: 'rear'`, that they are `typeId` 2 (Antipode) and 15 (Backdraft) per spec.md §3, and that their bore direction (the facing axis in the path data) points backwards relative to the other fourteen. The rear-facing flag must be a property of the data, not a comment. | ☐ | |
| 6 | **no Norse mythography** (style-bible §6 and §7, legal-stance §4.4): a test scans every mobile's name, metadata and path tags for a forbidden vocabulary set (hammer, mjolnir, thor, thunder, bolt, lightning, rune, valkyrie, winged helmet, mjölnir) and asserts **zero** hits. The mobile list contains no element tagged as a hammer, a bolt or a winged helmet. | ☐ | |
| 7 | the mobile art is **ours** (legal-stance §5 — mobile artwork is never referenced, not even as a reference): a test asserts there is no binary asset under `art/mobiles/` and that every source file carries the authorship header and a `source: 'original'` marker. No file under `art/mobiles/` may be derived from an external image. | ☐ | |
| 8 | every mobile renders in the `near` silhouette fill with the player's accent applied by the renderer, not baked into the path: a test asserts the fill token for all 16 is the palette's `near` fill and that no mobile asset contains an embedded colour. | ☐ | |
| 9 | the mobiles are **stat-linked**: each silhouette's metadata carries the stat role from legal-stance §4.1 (balanced, glass cannon, narrow super shot, heavy, widest aim, even bands, fast and light, most force, wide bands, most HP, 12-per-second, high force, light, widest aim band), and a test asserts the role strings are exactly the sixteen roles in §4.1. | ☐ | |
| 10 | MANUAL — each of the 16 reads as an unmistakable individual at 40 px tall, identifiable from its back, and the two rear-facing ones visibly face the other way. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
