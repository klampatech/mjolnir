# tests/

**This directory is the project's back pressure.** The agent loop's contract
is "run the quality checks, do not commit if they fail" — and without a
harness that contract silently degrades to "commit whatever". Every bead's
acceptance criteria are written against what runs here.

## How to run

```bash
node --test tests/          # the suite
./scripts/gate.sh           # THE gate — tests + tables + spec layout + the law
./scripts/gate.sh --quick   # skip the slow checks
```

Node's built-in runner. **No npm install, no framework, no build step.** A
game that needs `npm install` to start is a game that does not start.

**`node --test tests/` resolves to `tests/index.js`**, which discovers and
imports every `*.test.mjs` under `tests/`. Node 22 no longer searches a
directory given to `--test` — it resolves the path and runs it as a file, so
without that entry point the command dies with `Cannot find module
.../tests`. The discovery is dynamic, and it **throws if it finds nothing**,
so a green gate that runs zero tests is impossible.

## The layout rule — what must stay importable without a DOM

Anything under `shared/` must be **importable in plain node, with no DOM, no
canvas and no network**. That is not a style preference; it is what makes
the simulation testable and deterministic.

| Put it here | Not here |
|---|---|
| `shared/` — the simulation, the rules, the data | `client/render/` — drawing |
| `server/` — rooms, the turn loop, the protocol | `client/ui/` — widgets |
| `tests/` — the suites | `art/` — the assets |

**The simulation never imports from `client/`.** The renderer reads the
simulation; the simulation knows nothing about the renderer. If `shared/`
ever needs a canvas, the architecture has been broken.

## The rules for a test in here

1. **Name it `<thing>.test.mjs`.** `node --test tests/ "tests/**/*.test.mjs"` only discovers files
   matching `*.test.mjs`, `*-test.mjs`, `*_test.mjs`, `test-*.mjs` or
   `test.mjs`.
2. **Assert the runtime surface, not the code's existence.** "The module
   exists" is a weak gate. Assert the *value* the user will see, against
   the authoritative source. A panel showing "9-Ball" beside a 16-ball rack
   is a silent wrong answer that a green suite never catches.
3. **Never weaken an assertion to make a suite pass.** A weakened invariant
   is a silent wrong answer. If a rule is genuinely wrong, fix the rule and
   say so in the PR body.
4. **A criterion the host cannot check is labelled MANUAL**, not claimed.
   This box has no GPU. Never claim a render you never saw.
5. **Deterministic, seeded, and no clock.** The simulation takes a seeded
   PRNG. No `Date.now()`, no `Math.random()` in `shared/`.
6. **Fast.** The gate runs this on every iteration. A suite that takes
   minutes is a suite that gets skipped.

## The one suite that must never go quiet

`tables.test.mjs` wraps `thors-hammer-tables.mjs`, which asserts the
internal invariants of the transcribed tables — the 16 mobiles, the 12 items
and the weather set. Those numbers are the project's foundation: every
downstream rule is built on them, and they were recovered from the
original's own data files. If an invariant is violated, **something upstream
is wrong**, and the fix is upstream.

## The law, as a test

The gate also checks that **no original asset, data file or client is
tracked in git**. Reference material lives outside the repository, at
`~/Development/mjolnir-refs/`. That check is not decorative: it is the
difference between a reconstruction and a copy. See
`docs/thors-hammer-1to1/legal-stance.md`.
