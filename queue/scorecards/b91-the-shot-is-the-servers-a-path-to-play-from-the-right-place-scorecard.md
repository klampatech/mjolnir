# B91 scorecard — the shot is the server's: a path to play, from the right place

**Bead:** `queue/b91-the-shot-is-the-servers-a-path-to-play-from-the-right-place.md`
bead: B91
**Lane:** logic · **Depends on:** B89

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the shot outcome carries the server's flight path, and the client's drawn arc and projectile both come from it — the arc matches the path's endpoints and curvature |  |  |
| 2 | the launch origin is measured from the reference material and recorded in `docs/thors-hammer-1to1/spec.md` as a rule row with its `Prov` and `Verdict` |  |  |
| 3 | the launch point follows that verdict: the muzzle if the original launches from the muzzle, the tank's reference point if it does not — and the sim moves only in the first case |  |  |
| 4 | the simulation stays deterministic and server-authoritative: no clock and no randomness in `shared/`, and the client's animation is a playback of the server's path |  |  |
| 5 | `docs/playtest/conformance.json` is regenerated and its violations stay at zero against the current build's sha; if moving the launch point made it worse, the row is a FAIL with the reason and the launch point did not move |  |  |
| 6 | the renderer's muzzle point and the server's launch point are the same computation for all sixteen mobiles at three aims |  |  |
| 7 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
