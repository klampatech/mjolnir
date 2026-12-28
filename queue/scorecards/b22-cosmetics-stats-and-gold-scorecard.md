# B22 scorecard — cosmetics, stats and gold

**Bead:** `queue/b22-cosmetics-stats-and-gold.md`
bead: B22
**Lane:** infra · **Tier:** 3 · **Depends on:** B21
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the catalogue in `server/meta.js` defines banners, palettes and silhouette frames, each with a stable unique id and a `category` of exactly one of those three; all three categories are represented | ☐ | |
| 2 | an avatar is exactly one cosmetic of each category — setting `{banner, palette, silhouetteFrame}` stores all three and reading it back returns the same three | ☐ | |
| 3 | an unknown cosmetic id is rejected and the previously set avatar survives the rejection unchanged | ☐ | |
| 4 | per-character stats are recorded per our mobile — a match result adds shots fired, damage dealt and wins to the account's row for the played mobile, and reading back shows the increment | ☐ | |
| 5 | stats are keyed by our names, not the original's — the key set is exactly the 16 `ourName` values of `docs/thors-hammer-1to1/tables/mobiles.json` mapped through the rename map | ☐ | |
| 6 | gold is earned from matches and is a whole number — the balance read back equals the sum of the awards, is an integer and is never negative | ☐ | |
| 7 | gold has no cash value and no purchase path — a scan of `server/` finds no payment, purchase, checkout, subscription, stripe or paypal token, and the only exported function that mutates a gold balance is the match-award one | ☐ | |
| 8 | `client/ui/account.js` renders the owned cosmetics, the per-character stats and the gold balance from the server payload, with no currency symbol, no price and no "buy" affordance — DOM-shape assertion machine-checkable; anything needing a real browser render is MANUAL | ☐ | |
| 9 | the meta layer is cuttable — `shared/` contains no import of `server/meta.js`, so the cut is a deletion of one module and one screen | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
