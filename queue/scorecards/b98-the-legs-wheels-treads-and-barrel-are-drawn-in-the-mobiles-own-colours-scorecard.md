# B98 scorecard — the legs, wheels, treads and barrel are drawn in the mobile's own colours

**Bead:** `queue/b98-the-legs-wheels-treads-and-barrel-are-drawn-in-the-mobiles-own-colours.md`
bead: B98
**Lane:** art · **Depends on:** B89

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the mobile draws its own legs, wheels, treads and barrel in their own fills — `fill.near` for the shapes, the character's signature accent for the bands — exactly as the roster sheet renders them | PASS | `tests/b98-mobile-parts.test.mjs` B98.1: for all sixteen, the live `mobile-part` / `mobile-barrel` / `mobile-body` commands carry the near-black `#140806` or the character's own accent and NEVER the level's shadow colour; the barrel carries the accent band. The same shapes come from the pack's own data (`art/pack/roster-2026-12-29/svg/<id>.svg` → `art/mobiles/*.json`), so the game renders exactly what the roster sheet renders. |
| 2 | the drop shadow stays a hard-edged monochrome copy of the legs, wheels, treads, barrel and hull (never the accents, never the flash) in the level's shadow colour, offset +2.5 / −2.5 in screen space, behind the mobile, covering none of it | PASS | B98.2: for all sixteen, the shadow's path set carries EVERY shape of the mobility, the barrel AND the hull (the hull copy was missing before — that is why the shadow did not follow the overall shape); every shadow command is monochrome in the level's shadow colour; B36 still pins the +2.5/−2.5 screen-space offset, the mirroring and the absence of blur/filters. B98.3: no shadow command carries the accent, and the last shadow command comes before the first live one — the character is painted ON TOP. |
| 3 | the barrel reads as a barrel: near-black with the slim signature-coloured band at the muzzle, aimed at the player's real aim, behind the hull, and it recoils 9 units on the shot | PASS | B98.1 (the barrel carries the accent band and the near-black); the barrel rides `barrelChain` — the aim angle, the recoil (`{ t: [-recoil, 0] }`) and the kick — in both the shadow copy and the live copy, and it is emitted BEFORE the hull, so it sits behind the hull (the pack's layer order). |
| 4 | the wheels spin, the legs walk and the treads dash — visibly, in the mobile's own copy as well as the shadow's | PASS | B98.4: with the mobile moving, the live copy's dashed tread carries a crawling `dashOffset` while the shadow's dash stands still, and the live part and its shadow ride the SAME chain — so the legs swing together. Both copies come from the same `walkMobility` walk. |
| 5 | a test asserts the mobile's own box contains the pack's near-black in the mobility and barrel regions (not only the shadow colour), and that the shadow colour appears only as a thin offset fringe | PASS | `tests/browser/b98_probe.py` measures the LIVE canvas for all sixteen (eight matches, two characters each): the near-black in the barrel's region (24–699 px), the near-black in the mobility's region (117–1 401 px), the signature accent on the character (467–892 px) and the level's shadow colour still on the canvas (399–500 px). Zero failures. |
| 6 | a committed screenshot of the live battle frame zoomed on a mobile, side by side with the same mobile from the roster sheet, matching — and the verdict recorded in `docs/playtest/screenshot-verdicts.md` in that file's format | PASS | `docs/playtest/mobiles/contact-sheet.png` (all sixteen, 2× zoom) + sixteen single-character crops, captured by `tests/browser/b98_probe.py`; examined with the Read tool — every character shows its own near-black hull, barrel and legs with its signature accent, and the gold drop shadow up-and-right of the whole silhouette. Verdict recorded in `docs/playtest/screenshot-verdicts.md` ("The characters in their own colours — added by B98"). |
| 7 | the gate is green | PASS | `./scripts/gate.sh` green; the unit suite 589/589 (B36, B46.4, B58.4, B69.4, B87, B89 all still green). |

**Findings (measured, 2026-12-29):** in the committed battle frame's mobile
box (160 × 120 px) there are 1 511 pixels of the level's shadow gold
(`#FFD774`, the scene-tinted `#ffd978`) and **zero** pixels of the pack's
near-black `#140806` outside the hull — the gold is the shadow copy of the
treads and the barrel standing in for parts that are never drawn.
B89's rows 2, 4 and 11 are contradicted by its own screenshot.

**Kyle's detail (2026-12-29, verbatim):** *"the drop shadow color is being
used in place of the barrel and legs actual black and accent colors. If
you look at the design mock again, you'll see the drop shadow follows the
characters overall shape. Make sure we get that detail correct (again just
double check the design mock for each character for accuracy)"* — both halves
are fixed: the character is drawn in its own colours (row 1) and the shadow
follows the whole silhouette, hull included (row 2), checked one character
at a time against the pack's own SVG (rows 1, 5, 6).

**PR:** 239
**Merge sha:** cb31547
**Verdict:** closed — merged; the gate green; the characters are drawn in
their own colours and the drop shadow follows the whole silhouette.
