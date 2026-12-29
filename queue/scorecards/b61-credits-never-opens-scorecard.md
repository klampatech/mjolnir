# B61 scorecard — credits-never-opens

**Bead:** `queue/b61-credits-never-opens.md`
bead: B61
**Lane:** art · **Filed by:** B50 (the playtest sweep)

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | title → Credits opens the credits panel and its close returns to the title | PASS | `client/ui/title.js` takes the initial state from `options.creditsOpen` and emits `onCredits` on open / `onCreditsClose` on close; `client/boot.js` holds `titleCreditsOpen`, re-renders the title when it toggles (passing `creditsOpen` into the screen) and resets it when leaving the title. `tests/b61-credits.test.mjs` B61.1 drives the real booted client in headless Chromium (`tests/browser/b61_probe.py`, fails closed when Chromium cannot launch): a real pointer click on Credits opens the 520×380 `[data-credits="true"]` panel with the `title.credits` heading and `title.creditsBody` copy, the title root is replaced (`data-credits-open="true"` — the screen received the state and re-rendered), and a real pointer click on `[data-action="credits-close"]` dismisses the panel with another root re-render and stays on the title screen. Zero console/page errors, no failed assets. B61.2 covers the option/state contract and callbacks. |
| 2 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN, 437/437 unit tests (incl. the new B61 real-browser probe and unit contract), tables 36/36, 96 spec rows with Prov/Verdict, 56 layout paths, watchdog drift, law, syntax. |

**Gate:** `./scripts/gate.sh` — GATE GREEN (437/437 tests)
**PR:** #153
**Merge sha:** `73ba25e9b80f512e70cb6510679cc5a2c1193adc`
**Verdict:** PASS — all criteria met.

## Decisions taken

- **Credits is title-screen state owned in `boot.js`, not a flow screen.** The title keeps its internal `creditsOpen` for standalone module renders (B40/B59 tests still pass) but now initializes it from `options.creditsOpen` and emits `onCredits`/`onCreditsClose`; boot stores `titleCreditsOpen`, passes it into `mountInto` as `serverExtras.creditsOpen`, and re-renders the title when the value changes while on the title screen (clearing it when the flow leaves the title). This is the "title re-renders on the credits toggle (the screen receives the state)" requirement.
- **Both the open and close are observed as re-renders in the real browser.** The probe records the pre-click title root and asserts the root is replaced on open and replaced again on close, so a screen that merely mutated internal state without receiving state from boot would fail.
- **B50's matrix is left as recorded.** The three-engine sweep is not re-run by B61 (B50 declares these beads as dependencies); the row-5 behaviour is proved live by B61.1's dedicated browser probe.
- **The merge sha is recorded in a follow-up docs commit** (`chore/b61-record-merge-sha` branch, its own PR), the repo's established mechanism — never a push to main.
