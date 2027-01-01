# B127 — the bar's currency rule tolerates the bead bookkeeping

**Lane:** infra · **Tier:** 1 · **Depends on:** B114
**Scorecard:** `queue/scorecards/b127-the-bars-currency-rule-tolerates-the-bead-bookkeeping-scorecard.md`
**Filed by:** Evo, 2026-12-31, from the state of the bar on `main`.

## The gap

The bar is met on every count the bar measures — every gameplay bead's
scorecard is terminal, the conformance matrix has **0 VIOLATION** cells
(1991 cells, 1953 pass, 38 not established) and the browser playtest matrix
has **0 FALSE** propositions (45 propositions, 43 TRUE, 2 not established) —
and the bar watcher still says the bar is not met.

`report_current()` is the reason, and it is a **false positive**:

```bash
git diff --quiet "$rsha" "$DEPLOYED" -- . ':(exclude)docs/playtest'
```

The rule tolerates the commit that publishes the report itself, because
committing `docs/playtest/*` advances HEAD without changing the code the
report measured. It does **not** tolerate the rest of the bookkeeping — and
the bookkeeping is what the LAST step of closing a bead writes.

**A bead's scorecard records its merge sha in a commit made AFTER the
reports were measured.** So on 2026-12-31:

- the reports were measured at `eebba4a9` (conformance) and `c7e9089`
  (playtest);
- B114's scorecard merge sha was recorded in `a65c09c` —
  `docs: record B114's PR and merge sha in its scorecard`;
- the ONLY difference between the report's sha and the deployed build
  (`89af635`) is that scorecard's three lines.

A three-line change to a markdown table cannot change what the conformance
simulation or the browser playtest measured — but the rule reads it as
"the code changed", so both reports are STALE and the bar is not met.

⇒ **This makes the bar structurally unfireable, not merely stuck.** Every
bead closure writes bookkeeping after the reports, so the reports can never
be current at the same time as a closed bead. Two further merge-sha PRs
are open right now — `#284` for B124 and `#286` for B112 — and each would
invalidate the reports again. Regenerating the reports does not fix it:
the next bead closure would stale them once more.

## The fix

`report_current()` must tolerate the paths that **cannot** affect a
measurement, and keep failing closed for everything else. The tolerated
paths are exactly the ones neither generator reads:

| path | what it is | read by a generator? |
|---|---|---|
| `docs/playtest/` | the reports themselves | no |
| `queue/` | the bead briefs and their scorecards | no |
| `docs/PLAN.md` | the bead index | no |
| `progress.txt` | the lanes' progress log | no |
| `ops/` | the loop's own machinery — the watchdogs, the local CI | no |

`tests/browser/playtest_matrix.py` reads the running game, and
`scripts/conformance-report.mjs` reads `docs/thors-hammer-1to1/spec.md` and
`docs/thors-hammer-1to1/tables/`. Nothing else. So a change to the game,
the spec, the tables, a probe or a generator still stales the report, and
the rule still **fails CLOSED** on an unknown path — which is the posture
the rest of this repo takes (an unknown Tone window keeps the Mac mini off
limits, because "the window is open" is the answer that lets a lane talk to
someone else's GPU).

⇒ **The bar's meaning does not change.** A report is still current only if
the code it measured is unchanged. What changes is that the bead
bookkeeping stops counting as "the code" — because it never was.

## The criteria

1. `report_current()` tolerates a difference confined to the paths above,
   so a bead's own bookkeeping cannot stale the reports that prove the bar
   is met.
2. It still **rejects** a difference that touches the game, the spec, the
   tables, a probe or a generator — the rule keeps failing closed.
3. Both directions are proved by **BEHAVIOUR**: the real watcher, run
   against a fixture git repo, once with a bookkeeping commit and once with
   a game commit.
4. Everything else the bar refuses is unchanged: a missing report, a FALSE
   proposition, a VIOLATION cell, a stale host and a report missing its
   design rows all still refuse, and the notification still fires exactly
   once on the transition.
