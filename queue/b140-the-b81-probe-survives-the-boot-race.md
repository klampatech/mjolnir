# B140 — the B81 probe survives the boot race

**Lane:** art · **Tier:** 2 · **Depends on:** B81
**Scorecard:** `queue/scorecards/b140-the-b81-probe-survives-the-boot-race-scorecard.md`
**Filed by:** Evo, 2027-01-01, from a red full-suite run on `main`.

## The flake

`node --test tests/` fails **one** test — `not ok 485 - B81.4 a real browser:
a hit in a live match drops the roster's rendered HP to the server's value
(bar fraction, whole-number text, server delay)`.

It is **intermittent and pre-existing**, and it has bitten the gate
**13 times** across the CI log history:

| date | CI logs |
|---|---|
| 2026-12-31 | `pr-277-8bf40cf`, `pr-285-3675bf7`, `pr-286-714fa40`, `pr-290-8e14b4e`, `pr-303-0a355cc`, `pr-303-b3ba73e` |
| 2027-01-01 | `pr-305-6e712bd`, `pr-316-d1f537b`, `pr-321-82b316d`, `pr-328-f2f972e` |

The same test **passes in isolation** (`node --test
tests/b81-roster-server-hp.test.mjs` → 4 pass, 0 fail) while the full suite
fails, and it passes on a clean re-run of the full suite. The repo's gate is
fail-closed, so an intermittently red `main` blocks every lane's merge —
13 times so far, and 33 more for `B117.6`.

## The cause — an UNGUARDED DEREFERENCE in the probe's predicates

This is the **second, separate** flake source the repo's own notes name, and
`tests/browser/b81_probe.py` still carries it. Playwright's
`page.wait_for_function` **retries** a predicate that returns `false`, but a
predicate that **throws** aborts the call at once. Proven directly against a
page with no `window.__mjolnir`:

```
unguarded: Error: Page.wait_for_function: TypeError: Cannot read properties
           of undefined (reading 'shell')     <- raised immediately
guarded:   TimeoutError                       <- retried, then timed out
```

⇒ **Every predicate that reads `window.__mjolnir.shell` / `.flow` /
`.messages` must null-check it first.** `wait_connected()` in the same file
already does it correctly (`"() => window.__mjolnir && window.__mjolnir.shell
&& ..."`), so the file knows the rule — the other call sites do not.

Measured in `tests/browser/b81_probe.py`: **11 `wait_for_function` calls, 5
of which dereference `window.__mjolnir` with no null-check** —
`b81_probe.py:220`, `:228`, `:286`, `:301`, `:310`. Compare
`tests/browser/b117_probe.py`, where B128 already applied this fix: 19 calls,
**10** of them guarded.

⇒ **The boot is slow enough to expose it.** B112 added a **second**
`await import()` to `client/boot.js`, so the page is loaded for longer before
the client is booted. `window.__mjolnir` is undefined for that window — and
`b81_probe.py` opens **two** browser contexts, so one page's boot can lag
while the other is already live.

⇒ **This is the probe's bug, not the game's.** The roster renders the
server's HP; the measurement is what raced. Nothing about the game's
behaviour changes.

## The criteria

1. **Every** `wait_for_function` predicate in `tests/browser/b81_probe.py` that
   reads `window.__mjolnir` **null-checks it first** — the same guard
   `wait_connected()` already uses. No predicate may raise a `TypeError` out
   of `wait_for_function`.
2. The failure mode is **proved by BEHAVIOUR** — a probe run against a page
   whose `window.__mjolnir` is not yet defined still waits and then proceeds,
   rather than aborting with a `TypeError`.
3. `tests/browser/b81_probe.py` completes **five consecutive times** on the
   current build in a real browser, with no `TypeError` from a predicate.
4. The repo's full suite is **green at the PR's head sha** — this bead does
   not weaken any assertion to get there.

⇒ **This bead is NOT a bar item.** The bar's definition of done is the two
generated reports (the conformance matrix at zero violations and the browser
playtest matrix at zero false propositions), the deployed sha and the closed
gameplay beads. A race in the harness's own suite does not change whether the
game plays like the original, so it must not reopen a met bar — it must
simply be fixed, because an intermittently red `main` blocks every lane's
merge.

⇒ **The same guard is owed to the other two probes.**
`tests/browser/playtest_matrix.py` carries 14 `wait_for_function` calls with
9 guarded refs, so it has the same class of exposure. This bead fixes
`b81_probe.py`; the shared helper is the right place for the rest, and
**B128 already proved the pattern** in `b117_probe.py`.
