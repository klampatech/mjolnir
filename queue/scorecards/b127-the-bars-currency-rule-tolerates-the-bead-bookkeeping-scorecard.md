# B127 — the bar's currency rule tolerates the bead bookkeeping — scorecard

bead: B127

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `report_current()` tolerates a difference confined to the bead bookkeeping (`queue/`, `docs/PLAN.md`, `progress.txt`, `ops/`) and to the reports themselves (`docs/playtest/`) — so a bead's own bookkeeping cannot stale the reports that prove the bar is met | PASS | `ops/watchdog/mjolnir-bar-watch.sh` — `report_current()` now diffs with `':(exclude)docs/playtest' ':(exclude)queue' ':(exclude)docs/PLAN.md' ':(exclude)progress.txt' ':(exclude)ops'`. Measured on 2026-12-31 against the real state: the reports are at `eebba4a9` / `c7e9089` and the deployed build at `89af635`; the only difference was `queue/scorecards/b114-the-bar-notification-names-what-to-look-at-scorecard.md` (3 lines), and the bar watcher went from "not met" to firing |
| 2 | the rule still **rejects** a difference that touches the game, the spec, the tables, a probe or a generator — it keeps failing closed on an unknown path | PASS | the pathspec excludes only the five inert paths; `client/`, `server/`, `shared/`, `art/`, `audio/`, `scripts/`, `tests/`, `tools/`, `docs/thors-hammer-1to1/` and `package.json` are all still compared, and anything else invalidates. `tests/b78-bar-watch.test.mjs` B127.2 drives the real watcher against a fixture repo whose `client/app.js` changed after the report was measured, and asserts the bar does NOT fire |
| 3 | both directions are proved by BEHAVIOUR — the real watcher, in a fixture git repo, with a bookkeeping commit and with a game commit | PASS | `tests/b78-bar-watch.test.mjs` B127.1 (a `queue/scorecards/` commit after the report ⇒ the bar fires) and B127.2 (a `client/` commit after the report ⇒ the bar stays silent). Both run `ops/watchdog/mjolnir-bar-watch.sh` itself against a real fixture git repo with a bare `origin`, a fixture `BUILD_SHA` and fixture reports — not a re-implementation of the rule |
| 4 | everything else the bar refuses is unchanged, and the notification still fires exactly once on the transition | PASS | the rest of `tests/b78-bar-watch.test.mjs` is untouched and green: a missing report, a FALSE proposition, a VIOLATION cell, a stale host, a report missing its design rows, and a non-derived bead range all still refuse, and the "fires once on the transition" case still fires once |

**Merge sha:** —
**Verdict:** —
