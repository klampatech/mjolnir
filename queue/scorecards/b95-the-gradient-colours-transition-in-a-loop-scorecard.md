# B95 scorecard — the gradient's colours transition in a loop

**Bead:** `queue/b95-the-gradient-colours-transition-in-a-loop.md`
bead: B95
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the background gradient's colour stops morph into the next set and loop forever with no visible seam, and the stops keep their positions (20% / 52% / 80%) |  |  |
| 2 | the cycle is slow (tens of seconds) and no stop jumps — the eye reads a slow dawn, not a flicker |  |  |
| 3 | one system: the title, server select, lobby, ready room, shop, settings, results, help and credits all share the same transitioning background |  |  |
| 4 | `prefers-reduced-motion: reduce` and the settings' "Reduce motion" hold the gradient still at its base colours, and the `is-still` path still works |  |  |
| 5 | the transition is CSS-driven — registered custom properties or two stacked gradients cross-fading — not a per-frame JS loop, and the game's render budget is unchanged |  |  |
| 6 | a committed probe samples the background's colour at two moments and proves it changed, plus a committed screenshot pair of the same screen at two moments |  |  |
| 7 | the gate is green |  |  |

**PR:** —
**Merge sha:** —
**Verdict:** —
