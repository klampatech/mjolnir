# B27 — the room and account screens

**Lane:** art · **Tier:** 3 · **Depends on:** B05, B21, B23
**Scorecard:** `queue/scorecards/b27-the-room-and-account-screens-scorecard.md`

## Goal

**The room screen:** the roster (up to 8), teams, tank select, team change,
the **ITEM LOCK toggle**, ready state, and the map picker.

**The account screens:** sign-in, cosmetics, stats, gold.

The item lock is the easy thing to get wrong: spec.md §1 is explicit that
"Item lock is a **match setup toggle**, not a weather event" — the original's
own protocol distinguishes them, and our screen must too. The account
screens are the game's meta layer (spec.md §11): OAuth sign-in, avatar
cosmetics, stats and gold, all ours.

## Files (the ownership boundary)

- `client/ui/room.js`
- `client/ui/account.js`

## Acceptance criteria — every one must PASS

1. the room screen has all seven features: **roster (up to 8), teams, tank
   select, team change, item lock toggle, ready state, map picker**. A unit
   test asserts the room's feature registry contains exactly those seven and
   that each is present in the rendered output — asserted on the rendered
   surface, not on the existence of a function.
2. the **roster holds up to 8 players** (spec.md §1: "A match is played by up
   to 8 players"): a test asserts the roster renders 8 rows and refuses a
   9th — a roster that grows past 8 shows the player the game cannot honour.
3. **teams** work: a test asserts each roster row shows its team, that a
   player can be moved between teams, and that a team change is reflected in
   the rendered roster immediately.
4. **tank select** offers the 16 mobiles and uses **our** names and
   **our** silhouettes (legal-stance §4.1; the art is B03): a test asserts
   the select lists exactly the 16 our names, one per `typeId`, and that the
   selected mobile's silhouette asset is resolved by `typeId` — never by
   name lookup against the original's names.
5. **team change** is implemented: a test asserts the change action emits
   the correct protocol message to the server, that the local UI does not
   assume success, and that the roster re-renders from the server's
   authoritative reply.
6. the **ITEM LOCK toggle is a match-setup toggle, not a weather event**
   (spec.md §1: "Item lock is a **match setup toggle**, not a weather
   event" — and §8.1's correction, "**Item Lock is a room feature, not
   weather**"): a test asserts the toggle emits a **match-setup** message
   and asserts that **no weather message is ever emitted** by the item-lock
   control — the toggle may not touch the weather bitmask.
7. the **ready state** works: a test asserts the local player can toggle
   ready, that the ready state is reflected per player in the roster, and
   that the match only becomes startable when every player is ready.
8. the **map picker** lists the **11 map names** and only ours (legal-stance
   §4.3): Hollow, Harbour Town, Serenity, Skyline, Hero's Shore, Deeproot,
   Wyrmspire, Warmtower, Practice Slope, Starfall, Ironshaft. A test
   asserts the picker's names are exactly that set and that the original's
   names (CAVE, MIRAMO TOWN, NIRVANA, METROPOLIS, SEA OF HERO, ADIUMROOT,
   DRAGON, COZYTOWER, DUMMY SLOPE, STARDUST, META MINE) appear nowhere.
9. the **account screens** cover sign-in, cosmetics, stats and gold
   (spec.md §11): a test asserts the account module's screen registry
   contains exactly those four and that sign-in offers **GitHub and Google**
   (spec.md §11's OAuth pair).
10. the account screens show **our** content and never the original's: a
    test asserts the cosmetics list, the stats labels and the gold label
    resolve to our own identifiers, and that a scan of the two modules finds
    no original mobile, item, map or effect name.
11. the account screens are **read-only against the server**: a test asserts
    the account module never mutates local authoritative state and that
    cosmetics, stats and gold are rendered from the server's payload.
12. **one owner per DOM id** (PLAN.md §3): a test asserts every DOM id the
    room and the account screens create is unique and namespaced to its
    module, and that re-rendering does not create duplicate ids.
13. the screens are **keyboard-reachable and labelled**: a test asserts every
    interactive control has an accessible name and is focusable, and that no
    control conveys its state by colour alone (the style's colour scarcity
    rule makes colour-only state a real hazard, style-bible §2).
14. MANUAL — the room screen reads as one screen a player can scan in two
    seconds (who is here, which team, who is ready, which map), and the
    account screens read as our own UI with the silhouette kit. **This box
    has no GPU; the render was not seen here and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Spec.md §1 is this bead's spine: "A match is played by up to 8 players";
  "Teams are chosen in the room before the match"; "Tank select, team change,
  item lock and ready are room features"; "Item lock is a **match setup
  toggle**, not a weather event". Criterion 6 is the last one, and it is the
  one most likely to be quietly wrong — the original's protocol sends a
  weather bitmask on login, and an item lock added to that mask would be a
  weather event by accident.
- Spec.md §8.1 documents the correction explicitly: "**Item Lock is a room
  feature, not weather.**" A room feature means it is negotiated in the
  room and applied when the match is set up.
- Legal-stance §4.3's map names, §4.1's mobile names and §4.4's effect
  names are the only names the game ever shows (legal-stance §4: "The game
  only ever shows `ourName`").
- Spec.md §11: the account layer is **ours** — "Accounts with an OAuth
  sign-in | GitHub + Google | ours", "Accounts carry avatar cosmetics, stats
  and gold | ours", "Gold is earned from matches | ours", and "Non-commercial"
  (legal-stance §1). So the account screens carry no purchase flow and no
  cash value — criterion 11 plus the absence of a checkout surface.
- B05 owns the components; B27 owns the screens that arrange them. One
  owner per module (PLAN.md §3).
- The room screen is where a player spends the most time before the first
  shot, and the only screen where two players see the same state at once —
  so its state comes from the server (B20's room object, B23's net layer),
  and the local UI renders what it is told.
- The map picker's names are ours, but the map *layouts* are B04's redrawn
  art; this screen only picks.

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
