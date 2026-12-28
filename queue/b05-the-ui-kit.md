# B05 — the UI kit

**Lane:** art · **Tier:** 2 · **Depends on:** B02
**Scorecard:** `queue/scorecards/b05-the-ui-kit-scorecard.md`

## Goal

The reusable UI components: buttons, panels, the value bars (HP, shield,
delay, wind), the tooltips, the item slots, the roster list. They are built
on the silhouette language — **flat value planes, hairline separations, the
scarce-accent rule** (style-bible §2).

The UI kit is art-lane work but it is the substrate B26 (the HUD and the aim
widget) and B27 (the room and account screens) build on, so it must be a
*kit* and not a set of one-off screens: every component is parameterised by
data, has one owning DOM id namespace, and can be instantiated more than
once.

## Files (the ownership boundary)

- `art/ui/`
- `art/src/ui/`

## Acceptance criteria — every one must PASS

1. the kit provides all seven component families: **button, panel, value bar
   (HP, shield, delay, wind), tooltip, item slot, roster list**. A unit test
   asserts the kit registry exposes exactly those families and that each is
   instantiable.
2. the value bar is a **flat value plane with a hairline separation**: a
   test asserts the bar renders as a filled plane plus a 1 px separator
   line, that it carries **no gradient and no inner shadow** (the style is
   flat value planes, style-bible §2), and that the fill fraction is derived
   from the value and the maximum, not hand-set.
3. the four value bars are **semantically distinct**: a test asserts each bar
   declares its unit and range (HP, shield, delay, wind) and that the wind
   bar is the only one that is **bidirectional** (it shows direction, and it
   shows a signed value), because wind is signed — the force is 0–26 but the
   direction is not (spec.md §8.3).
4. the **scarce-accent rule** is enforced by the kit, not by convention: the
   kit exposes an accent budget of **at most three** fully-saturated things
   in frame at once (style-bible §2), and a test asserts that requesting a
   fourth accent while three are active is refused (or demoted to a neutral
   token) rather than silently allowed.
5. every component owns **exactly one DOM id namespace**, and no two
   components claim the same id (PLAN.md §3: "One owner per module and per
   DOM id"). A test instantiates every component twice and asserts the ids
   stay unique and that each component's ids are namespaced to it.
6. the item slot renders an **item icon** plus its name and, when present,
   its delay cost — the delay cost is the item's whole point (spec.md §2:
   "Items affect delay, not shot power"). A test asserts the slot shows the
   item's delay value from `docs/thors-hammer-1to1/tables/items.json` and
   that the slot's text is built from our names only, never the original's.
7. the roster list renders **up to 8 players** (spec.md §1: "A match is
   played by up to 8 players") with each player's team and ready state; a
   test asserts the list handles 8 rows and that it names teams by our own
   identifiers.
8. the tooltip is **keyboard- and hover-reachable** and never the only
   carrier of a value: a test asserts every tooltip target exposes its
   value as text as well as in the tooltip body (the information is not lost
   when the tooltip cannot be shown).
9. the kit's colours resolve from `art/palette.json` (B02) and never from
   literals: a test asserts no hex literal appears in `art/src/ui/` and that
   every colour used is a palette token.
10. MANUAL — the kit reads as one coherent UI: flat value planes, hairline
    separations, one accent used sparingly, and legible at 1080p. **This box
    has no GPU; the render was not seen here and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Style-bible §2 is the kit's whole rulebook: the value structure (sky /
  far / mid / near / accent / projectile) and the scarce-accent rule. The UI
  is built from the same value planes as the world — a button is a `near`
  plane with a hairline, not a styled rectangle with a gradient.
- Style-bible §2's cap of three saturated things per frame is why criterion
  4 is a runtime budget and not a comment: the HUD in B26 shows two players,
  a projectile and a forecast — the budget has to be enforced somewhere real.
- Spec.md §8.3: the wind is 0–26 with a per-turn oscillation and a
  per-turn disturbance; the wind bar is the player's read of it. The bar is
  signed because a leftward wind and a rightward wind are different shots.
- Spec.md §2: "Items affect delay, not shot power." Criterion 6 puts the
  delay cost on the item slot, because that is the decision the item makes.
- Spec.md §1: up to 8 players. Criterion 7 sizes the roster list to that
  number, not to a guess.
- The kit is *ours*: our UI, our layout, our names (legal-stance §6.3). The
  reference-image policy accepts UI screenshots as **layout and interaction**
  reference only — never artwork (legal-stance §5) — so no UI asset in
  `art/ui/` may be traced from a reference screenshot.
- The kit must not depend on the renderer: it is used by B26/B27, which
  render into the DOM, and it must not import from `client/render/`.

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
