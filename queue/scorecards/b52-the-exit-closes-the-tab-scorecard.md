# B52 scorecard — the-exit-closes-the-tab

**Bead:** `queue/b52-the-exit-closes-the-tab.md`
bead: B52
**Lane:** art · **Filed by:** B50 (the playtest sweep)

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | clicking Exit closes the tab cleanly (window.close / documented hosted exit) with zero console errors | PASS | `client/boot.js` registers `onExit`: it closes the socket cleanly (`net.close()`), calls `window.close()` (the close path for a script-opened window), and — because Chromium/WebKit refuse a script-close on a hosted tab the player opened — renders the documented exit notice (`data-panel="exit-notice"`, `data-exited="true"`, `role="status"`, "You have exited / You can close this tab now.") with the client disconnected. `tests/b52-exit-closes-the-tab.test.mjs` B52.1 runs the real booted client in headless Chromium (`tests/browser/b52_probe.py`, fails closed if Chromium cannot launch): a real pointer click on Exit called `window.close()` once, the tab stayed open (hosted build), the title re-rendered `data-exited="true"` with the exact i18n heading and body of `title.exitedTitle`/`title.exitedBody`, and the client disconnected cleanly (socket closed, `net.closing` true, no connection-lost overlay), with zero console errors, zero page errors and no failed asset requests. |
| 2 | the exit control stays keyboard-reachable (B40's menu invariant) | PASS | B40's invariant holds in `client/ui/title.js`: every menu item is a `<button>` from `makeButton` with `tabindex="0"` and Enter/Space activation, and `TITLE_MENU` still carries `exit`. B52.1's probe walks the real booted client's tab order from the top: 10 Tab presses land on Exit (`tagName BUTTON`, `tabindex 0`, label "Exit"), and pressing Enter activates it to the same clean exit outcome (notice shown, `window.close()` called once, socket closed, zero console errors). B52.2 asserts the notice copy exists in every language (en, es) and Exit remains a title menu item. |
| 3 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN, 446/446 unit tests (incl. the new B52 real-browser probe), tables 36/36, 96 spec rows with Prov/Verdict, 56 layout paths, watchdog drift, law, syntax. |

**The gap being closed:** the title `exit` menu item emits `onExit` with no registered handler (`client/boot.js`), so Exit does nothing (B50 #6).

**Gate:** `./scripts/gate.sh` — GATE GREEN (446/446 tests)
**PR:** #163
**Merge sha:** `ed8586dd1ad91c9b461f84d12a67577a9fdbc56b`
**Verdict:** PASS — all 3 criteria met.

## Decisions taken

- **Hosted exit is a documented notice, not a fake close.** The brief accepts
  "a `window.close()` path, or the documented exit behaviour for a hosted build".
  `onExit` now closes the network socket, then calls `window.close()`; when a
  script-opened window is closed the tab closes there (Firefox and any
  `window.open`ed build). Chromium and WebKit refuse a script-close on a tab the
  player opened (measured directly in Playwright: the tab stays open), so the
  client re-renders the title with a `role="status"` notice ("You have exited /
  You can close this tab now.", in both `en` and `es` i18n dictionaries) and
  the disconnected state. That is the documented exit behaviour for a hosted
  build; the player closes the tab themselves. No console errors are produced
  (the browsers log only a warning for the refused close, never an error).
- **The exit state lives in `boot.js`, like B61's credits state.** `titleExited`
  is passed to the title screen as `serverExtras.exited` and triggers the
  title re-render (`titleExitedChanged`), mirroring `titleCreditsOpen`; leaving
  the title resets it. `client/ui/title.js` reads `options.exited` and renders
  the notice panel; the menu stays rendered so the control remains in the DOM.
- **The browser proof drives the real booted client with a real pointer and a
  real keyboard.** `tests/browser/b52_probe.py` loads the booted client in
  headless Chromium twice (pointer click; Tab walk + Enter), intercepts the
  outcome as either "closed" or the documented notice, and fails closed when
  Chromium cannot launch. Both paths are accepted by the assertion so the test
  is honest in script-opened windows and hosted tabs alike.
- **B50's matrix is left as recorded.** The B50 three-engine sweep is not
  re-run by B52; the row-6 behaviour is re-proved against the live build by
  B52.1's dedicated Chromium probe. B50's row-6 assertion still expects
  `page.is_closed()`; the sweeper (infra lane) can accept the documented notice
  when it re-runs.
- **The merge sha is recorded in a follow-up docs commit**
  (`chore/b52-record-merge-sha` branch, its own PR), the repo's established
  mechanism — never a push to main.