# B18 scorecard — the item set

**Bead:** `queue/b18-the-item-set.md`
bead: B18
**Lane:** logic · **Tier:** 2 · **Depends on:** B11, B15
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the twelve items exist under our names and are loaded from the data module: a test asserts the exported set contains exactly Volley, Displace, Salvo, Toll, Windfall, Surge, Relay, Veer, Empower, Sparkfall, Undertow and Cipher, that each maps to the original's item it replaces, and that no exported name is an original name | ☐ | |
| 2 | **items affect delay, not shot power**: a test asserts that a mobile carrying any of the twelve items gets the item's delay value added to its accumulated delay (via `shared/delay.js`), and that the *power* the mobile can fire with — the `P` value from `shared/ballistics.js` — is bit-identical with and without every item | ☐ | |
| 3 | the item delay values are the table's: a test asserts each item's delay equals `tables/items.json` exactly, including the 600 for Volley, the 0 for Toll, the 280 for Cipher and the 300 for Surge | ☐ | |
| 4 | the original's own text is respected where it disagrees with the usual retelling: a test asserts Surge grants +25 % of max energy and +5 % healing, Empower grants +33 % cannonball power for the turn, Toll spends 8 % energy for +33 % damage, and Undertow grants +25 % damage to buried enemies | ☐ | |
| 5 | Cipher is a no-op and says so: a test asserts using Cipher changes nothing in the state it is given, that the module exports a flag marking it as having no known effect, and that the module's source carries a TODO that names `unknowns.md` | ☐ | |
| 6 | the effects are structured, not hard-coded into the turn loop: a test asserts every item except Cipher exposes a declared effect kind, and that applying an item produces a state change described by that kind | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
