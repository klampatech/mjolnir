# B27 scorecard — the room and account screens

**Bead:** `queue/b27-the-room-and-account-screens.md`
bead: B27
**Lane:** art · **Tier:** 3 · **Depends on:** B05, B21, B23
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the room screen has all seven features: **roster (up to 8), teams, tank select, team change, item lock toggle, ready state, map picker**. A unit test asserts the room's feature registry contains exactly those seven and that each is present in the rendered output — asserted on the rendered surface, not on the existence of a function. | ☐ | |
| 2 | the **roster holds up to 8 players** (spec.md §1: "A match is played by up to 8 players"): a test asserts the roster renders 8 rows and refuses a 9th — a roster that grows past 8 shows the player the game cannot honour. | ☐ | |
| 3 | **teams** work: a test asserts each roster row shows its team, that a player can be moved between teams, and that a team change is reflected in the rendered roster immediately. | ☐ | |
| 4 | **tank select** offers the 16 mobiles and uses **our** names and **our** silhouettes (legal-stance §4.1; the art is B03): a test asserts the select lists exactly the 16 our names, one per `typeId`, and that the selected mobile's silhouette asset is resolved by `typeId` — never by name lookup against the original's names. | ☐ | |
| 5 | **team change** is implemented: a test asserts the change action emits the correct protocol message to the server, that the local UI does not assume success, and that the roster re-renders from the server's authoritative reply. | ☐ | |
| 6 | the **ITEM LOCK toggle is a match-setup toggle, not a weather event** (spec.md §1: "Item lock is a **match setup toggle**, not a weather event" — and §8.1's correction, "**Item Lock is a room feature, not weather**"): a test asserts the toggle emits a **match-setup** message and asserts that **no weather message is ever emitted** by the item-lock control — the toggle may not touch the weather bitmask. | ☐ | |
| 7 | the **ready state** works: a test asserts the local player can toggle ready, that the ready state is reflected per player in the roster, and that the match only becomes startable when every player is ready. | ☐ | |
| 8 | the **map picker** lists the **11 map names** and only ours (legal-stance §4.3): Hollow, Harbour Town, Serenity, Skyline, Hero's Shore, Deeproot, Wyrmspire, Warmtower, Practice Slope, Starfall, Ironshaft. A test asserts the picker's names are exactly that set and that the original's names (CAVE, MIRAMO TOWN, NIRVANA, METROPOLIS, SEA OF HERO, ADIUMROOT, DRAGON, COZYTOWER, DUMMY SLOPE, STARDUST, META MINE) appear nowhere. | ☐ | |
| 9 | the **account screens** cover sign-in, cosmetics, stats and gold (spec.md §11): a test asserts the account module's screen registry contains exactly those four and that sign-in offers **GitHub and Google** (spec.md §11's OAuth pair). | ☐ | |
| 10 | the account screens show **our** content and never the original's: a test asserts the cosmetics list, the stats labels and the gold label resolve to our own identifiers, and that a scan of the two modules finds no original mobile, item, map or effect name. | ☐ | |
| 11 | the account screens are **read-only against the server**: a test asserts the account module never mutates local authoritative state and that cosmetics, stats and gold are rendered from the server's payload. | ☐ | |
| 12 | **one owner per DOM id** (PLAN.md §3): a test asserts every DOM id the room and the account screens create is unique and namespaced to its module, and that re-rendering does not create duplicate ids. | ☐ | |
| 13 | the screens are **keyboard-reachable and labelled**: a test asserts every interactive control has an accessible name and is focusable, and that no control conveys its state by colour alone (the style's colour scarcity rule makes colour-only state a real hazard, style-bible §2). | ☐ | |
| 14 | MANUAL — the room screen reads as one screen a player can scan in two seconds (who is here, which team, who is ready, which map), and the account screens read as our own UI with the silhouette kit. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
