# B03 — the 16 mobile silhouettes

**Lane:** art · **Tier:** 1 · **Depends on:** B02
**Scorecard:** `queue/scorecards/b03-the-16-mobile-silhouettes-scorecard.md`

## Goal

Our 16 original mobile designs, one per stat role. The names and the stat
roles come from `docs/thors-hammer-1to1/legal-stance.md` §4.1 — Bastion,
Sable, Antipode, Thicket, Cairn, Sweep, Marshal, Zephyr, Lance, Vesper,
Hoarfrost, Carapace, Maw, Wyrm, Vanguard, Backdraft.

In a silhouette style **the outline is the character design**. So each
silhouette must be unmistakable at 40 px tall and identifiable from its back
(style-bible §6). Two of them — Antipode (`typeId` 2) and Backdraft
(`typeId` 15) — are **rear-facing** and must visibly face the other way: that
is a real tactical tell, not decoration (spec.md §3).

Each carries exactly **one accent detail** (style-bible §6), so the silhouette
has a focal point and the frame's scarce-accent budget (style-bible §2) is
not blown.

## Files (the ownership boundary)

- `art/mobiles/`
- `art/src/mobiles/`

## Acceptance criteria — every one must PASS

1. there are exactly **16** mobile definitions, one per `typeId` 0–15, keyed
   to our names in legal-stance §4.1. A unit test asserts the name set is
   exactly {Bastion, Sable, Antipode, Thicket, Cairn, Sweep, Marshal, Zephyr,
   Lance, Vesper, Hoarfrost, Carapace, Maw, Wyrm, Vanguard, Backdraft} and
   that each `typeId` maps to the same pair as legal-stance §4.1 — the join
   key survives the rename, so a swapped `typeId` is a red gate, not a
   cosmetic bug.
2. every silhouette is a **distinct outline**: all 16 path hashes are
   pairwise different, and each mobile's shape differs from every other
   mobile's shape by more than a threshold in outline signature (the test
   compares normalised path data, not just the name).
3. every silhouette **fits the 40 px read**: a test asserts each mobile's
   path bounding box, scaled to 40 px tall, fits within 64 px wide and 48 px
   tall — so no mobile is a wide smear or a hairline at gameplay scale
   (style-bible §6, "unmistakable at 40 px tall").
4. every mobile carries **exactly one accent detail**: a test asserts each
   mobile's asset declares exactly one accent-role sub-path (the focal point
   — a plume, a lens, a banner) and that its colour resolves to a palette
   accent token, never a literal hex.
5. the two rear-facing mobiles are **flagged and actually reversed**:
   a test asserts exactly two mobiles carry `facing: 'rear'`, that they are
   `typeId` 2 (Antipode) and 15 (Backdraft) per spec.md §3, and that their
   bore direction (the facing axis in the path data) points backwards
   relative to the other fourteen. The rear-facing flag must be a property of
   the data, not a comment.
6. **no Norse mythography** (style-bible §6 and §7, legal-stance §4.4):
   a test scans every mobile's name, metadata and path tags for a forbidden
   vocabulary set (hammer, mjolnir, thor, thunder, bolt, lightning, rune,
   valkyrie, winged helmet, mjölnir) and asserts **zero** hits. The mobile
   list contains no element tagged as a hammer, a bolt or a winged helmet.
7. the mobile art is **ours** (legal-stance §5 — mobile artwork is never
   referenced, not even as a reference): a test asserts there is no binary
   asset under `art/mobiles/` and that every source file carries the
   authorship header and a `source: 'original'` marker. No file under
   `art/mobiles/` may be derived from an external image.
8. every mobile renders in the `near` silhouette fill with the player's accent
   applied by the renderer, not baked into the path: a test asserts the
   fill token for all 16 is the palette's `near` fill and that no mobile
   asset contains an embedded colour.
9. the mobiles are **stat-linked**: each silhouette's metadata carries the
   stat role from legal-stance §4.1 (balanced, glass cannon, narrow super
   shot, heavy, widest aim, even bands, fast and light, most force, wide
   bands, most HP, 12-per-second, high force, light, widest aim band), and a
   test asserts the role strings are exactly the sixteen roles in §4.1.
10. MANUAL — each of the 16 reads as an unmistakable individual at 40 px
    tall, identifiable from its back, and the two rear-facing ones visibly
    face the other way. **This box has no GPU; the render was not seen here
    and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Style-bible §6 is the whole bead: distinct readable outline, readable at
  40 px, identifiable from its back, one accent detail, two rear-facing, no
  Norse. Criteria 2, 3, 4, 5 and 6 are that paragraph, one clause each.
- Spec.md §3: "**Two** mobiles are rear-facing and their bands are 130–170 —
  Nak, Aduka". Ours are Antipode (`typeId` 2) and Backdraft (`typeId` 15)
  per legal-stance §4.1, and the 130–170° band carries over unchanged. The
  art must not contradict the band: a rear-facing mobile is drawn facing away
  because that is what its band means.
- Legal-stance §5 is why criterion 7 exists: an image of a *character* tells
  you what it looks like, and that is the one thing we build ourselves. The
  reference material stays outside the repo, at `~/Development/mjolnir-refs/`.
- Style-bible §2 caps fully-saturated things at three per frame. One accent
  detail per mobile is how 16 mobiles coexist with two players and a
  projectile in flight without blowing the budget — criterion 4 protects it.
- The mobiles are silhouettes: **the outline carries the identity**, so no
  mobile may rely on an interior detail that only reads at large size.
- The stat roles are facts from the original's data (legal-stance §2: the
  rules are reconstructed, the art is ours). Metadata links the two; it does
  not import the original's appearance.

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
