# B60 scorecard — help-close-does-not-return-to-the-title

**Bead:** `queue/b60-help-close-does-not-return-to-the-title.md`
bead: B60
**Lane:** art · **Filed by:** B50 (the playtest sweep)

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | title → Help lists the key bindings and close returns to the title | PASS | `client/boot.js` `onClose` now closes an open overlay, otherwise moves the flow to `title` (Help opened from the title is a screen with no overlay, so the old `flow.closeOverlay()` was a no-op). `tests/b60-help-close.test.mjs` B60.1 verifies in the booted client: Help lists all 8 `KEY_BINDING_ACTIONS` with their keys and a close control, and both the close button and Escape return to `screen: "title"`, `overlay: null` with the title mounted. |
| 2 | the browser row is checked in a real headless browser | PASS | `tests/browser/b60_probe.py` loads the real booted client at 1280×720 in headless Chromium, clicks the title's Help menu item (real pointer), checks the Help screen's `data-binding-count`/bindings/close control, closes via the close button, re-opens Help, closes via Escape, and asserts the title screen is mounted each time with zero console/page errors and no failed assets. The probe exits non-zero with no JSON when Chromium cannot launch; it never skips. |
| 3 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN, 433/433 unit tests (incl. the new B60 real-browser probe), tables 36/36, 96 spec rows with Prov/Verdict, 56 layout paths, watchdog drift, law, syntax. |

**Gate:** `./scripts/gate.sh` — GATE GREEN (433/433 tests)
**PR:** #151
**Merge sha:** `4fee746d965a95f2817fbe70bd586580861e202d`
**Verdict:** PASS — all 3 criteria met.

## Decisions taken

- **The fix is the general close semantics in `client/boot.js`, not a Help special case.** `help.js` still calls `options.onClose` for both the close control and Escape; boot's `onClose` now mirrors `onBack`: if an overlay is open it closes the overlay (so Help opened over a battle still returns to the battle), otherwise it goes to the title (so Help opened from the title leaves the screen). `client/ui/help.js` is unchanged.
- **The browser proof drives the real booted client, not a mounted screen.** The probe opens the app, waits for the connected title screen, and uses the real Help menu item that B59 made reachable; it checks both the close button and Escape so either path is covered.
- **B50's matrix is left as recorded.** The B50 three-engine sweep is not re-run by B60 (B50's brief declares these beads as its dependencies); the row-4 behaviour is re-proved against the live build by B60.1's dedicated probe.
- **The merge sha is recorded in a follow-up docs commit** (`chore/b60-record-merge-sha` branch, its own PR), the repo's established mechanism — never a push to main.
