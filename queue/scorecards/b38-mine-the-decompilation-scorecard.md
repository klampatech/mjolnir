# B38 scorecard — mine the decompilation

**Bead:** `queue/b38-mine-the-decompilation.md`
bead: B38
**Lane:** logic · **Tier:** 1 · **Depends on:** B03
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | U5 is answered: the test asserts the delay arithmetic, quoted from the decompilation, and states plainly **whether** an item's quantity modulates its own delay | ☐ | |
| 2 | U3 is answered: the `itemTerm` arithmetic is quoted from the decompilation with the exact expression and its file | ☐ | |
| 3 | U6 is answered: the turn window's exact semantics are stated — the `400` constant read against the client's tick rate, and the timeout-pass cost quoted | ☐ | |
| 4 | U1's client half is answered: the damage constants, the fall/drown rule and the death condition are quoted from the decompilation | ☐ | |
| 5 | U2 is answered **honestly**: either an original server binary is located and decompiled — in which case the values are facts, with the binary's hash recorded — or the rows are labelled **adaptation** with the emulator named as the source, and the spec says so in those words | ☐ | |
| 6 | every value is **single-source labelled**: the evidence column names the artefact it came from (the decompiled file, the data file, the capture), and says whether a second source agrees. A second source is welcome and recorded; it is not required, and its absence is not a reason to call the row open | ☐ | |
| 7 | the rows are marked `measured` in `spec.md` with the route named, and the spec checker passes — every row keeps a valid `Prov` and `Verdict` | ☐ | |
| 8 | every number written into a table or doc is traceable to a capture file in the same commit, and every referenced capture file exists on disk | ☐ | |
| 9 | the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
