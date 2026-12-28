# B05 scorecard — the UI kit

**Bead:** `queue/b05-the-ui-kit.md`
bead: B05
**Lane:** art · **Tier:** 2 · **Depends on:** B02
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the kit provides all seven component families: **button, panel, value bar (HP, shield, delay, wind), tooltip, item slot, roster list**. A unit test asserts the kit registry exposes exactly those families and that each is instantiable. | ☐ | |
| 2 | the value bar is a **flat value plane with a hairline separation**: a test asserts the bar renders as a filled plane plus a 1 px separator line, that it carries **no gradient and no inner shadow** (the style is flat value planes, style-bible §2), and that the fill fraction is derived from the value and the maximum, not hand-set. | ☐ | |
| 3 | the four value bars are **semantically distinct**: a test asserts each bar declares its unit and range (HP, shield, delay, wind) and that the wind bar is the only one that is **bidirectional** (it shows direction, and it shows a signed value), because wind is signed — the force is 0–26 but the direction is not (spec.md §8.3). | ☐ | |
| 4 | the **scarce-accent rule** is enforced by the kit, not by convention: the kit exposes an accent budget of **at most three** fully-saturated things in frame at once (style-bible §2), and a test asserts that requesting a fourth accent while three are active is refused (or demoted to a neutral token) rather than silently allowed. | ☐ | |
| 5 | every component owns **exactly one DOM id namespace**, and no two components claim the same id (PLAN.md §3: "One owner per module and per DOM id"). A test instantiates every component twice and asserts the ids stay unique and that each component's ids are namespaced to it. | ☐ | |
| 6 | the item slot renders an **item icon** plus its name and, when present, its delay cost — the delay cost is the item's whole point (spec.md §2: "Items affect delay, not shot power"). A test asserts the slot shows the item's delay value from `docs/thors-hammer-1to1/tables/items.json` and that the slot's text is built from our names only, never the original's. | ☐ | |
| 7 | the roster list renders **up to 8 players** (spec.md §1: "A match is played by up to 8 players") with each player's team and ready state; a test asserts the list handles 8 rows and that it names teams by our own identifiers. | ☐ | |
| 8 | the tooltip is **keyboard- and hover-reachable** and never the only carrier of a value: a test asserts every tooltip target exposes its value as text as well as in the tooltip body (the information is not lost when the tooltip cannot be shown). | ☐ | |
| 9 | the kit's colours resolve from `art/palette.json` (B02) and never from literals: a test asserts no hex literal appears in `art/src/ui/` and that every colour used is a palette token. | ☐ | |
| 10 | MANUAL — the kit reads as one coherent UI: flat value planes, hairline separations, one accent used sparingly, and legible at 1080p. **This box has no GPU; the render was not seen here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
