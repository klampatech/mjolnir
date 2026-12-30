# B97 scorecard — the keyboard plays the game

**Bead:** `queue/b97-the-keyboard-plays-the-game.md`
bead: B97
**Lane:** art · **Depends on:** —

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the eight advertised bindings — aim left/right, power up/down, fire, chat, help, pause — act from anywhere, without clicking first, and a rebind takes effect at once | PASS | `client/ui/keyboard.js` is the global window keydown dispatcher; it reads the player's settings fresh on every keydown (`loadSettings` / store reload), matches all eight `CONTROL_DEFS` actions and calls the shell's handlers without requiring focus or a prior click. `client/boot.js` wires: arrows/power mutate the local aim + re-sync/redraw; Enter sends the same `turn:shot` intent through `battleHandlers.onFire`; chat opens the chat overlay (and focuses its input); help opens Help (screen from title, overlay elsewhere); Escape closes overlays / opens pause in battle / goes back on menus. Unit B97.1 dispatches all eight, proves the handler's preventDefault, and proves a rebind written to the same storage acts immediately (Enter released, F fires, J aims). Browser B97.2 (no pointer events) presses the keys on the page with nothing focused and observes each effect; after rewriting the stored settings it presses J (aim -1) and F (shot sent + server turn advanced) without reload. |
| 2 | a whole match is playable with the keyboard alone: a real-browser probe that sends NO mouse events plays a turn and the shot resolves on the server | PASS | `tests/browser/b97_probe.py` never calls `page.mouse` or `.click(` (asserted by reading the probe source in B97.2). It Tab/Enter-walks title → Play (focus `data-menu-item="play"`), Tab/Space-walks ready room → Ready, uses the arrow bindings to change aim (32→33→32) and power (60→61→60), presses Enter and captures the outbound `turn:shot` intent — matching the aimed angle/power — and the server's `battle:damage` shot event (`typeId 0, S1, 32°, 60%`), with the turn advancing 0→1 and shotResults 0→1. Help/Settings are reached by keyboard (H; Tab/Enter), Escape returns; the results screen's controls are standard focusable buttons. |
| 3 | a key pressed in a text input is a letter, not a command — a typed f does not fire | PASS | Dispatcher `isTypingTarget` rejects INPUT, TEXTAREA, SELECT, OPTION, contenteditable and textbox/searchbox/combobox roles (unit B97.3, including a rebound fire=F and a typed "f" in an INPUT; a typed Enter too). Browser B97.2: typing `f` in the title Player ID field leaves the value `f` and the flow on title; opening the chat overlay with T focuses its input and typing `fh` leaves the value `fh` with zero `turn:shot` intents and the server turn unchanged. |
| 4 | Ctrl/⌘/Alt combinations and the browser's own shortcuts are left alone | PASS | Dispatcher ignores any event with ctrlKey, metaKey or altKey (`isModifiedEvent`), and ignores events already claimed by another handler (`event.defaultPrevented`). Unit B97.4 checks Ctrl/⌘/Alt × Enter/ArrowLeft/h/Escape and a claimed event: no dispatch, no preventDefault. Browser B97.2 presses Control+Enter, Meta+Enter, Alt+Enter, Control+h and Alt+t in battle: zero intents sent, flow stays battle with no overlay, turn unchanged. |
| 5 | one source of truth for the bindings: what the Help overlay lists is what the game does, and the settings screen and the dispatcher read the same list | PASS | `art/src/ui/preferences.js`'s `CONTROL_DEFS` / `bindingList` is the list: `keyboard.js` matches `CONTROL_DEFS`/reads settings; `help.js` renders `bindingList(settings)`; `settings.js`'s Controls panel now renders and edits all eight `bindingList(settings)` entries (rows `data-control-action`/`data-key`, inputs `data-setting="controls.<action>"`) — the old static five design hints are gone and B56's unit/probe/browser assertions + design doc §8.8 are updated in-commit. Unit B97.5 renders Help and Settings from one rebound store and asserts all three agree on every key/action; editing the Settings fire input writes the store Help and the dispatcher then read. Browser B97.2: Help and Settings each list the same eight defaults; after rebinding, Help lists fire F and aimLeft J. |
| 6 | the battle's controls show their key hints, and Help is reachable by its own binding from anywhere | PASS | `client/ui/battle.js` renders `<kbd data-role="key-hint" data-binding=...>` hints from the same binding list inside the Help/Pause/Chat control buttons (with `aria-keyshortcuts` and titles) and an aim/power/fire hint strip (`[data-role="battle-key-hints"]`) in the free gap between the moon and wind panels. Unit B97.6 checks all eight hints with a rebound settings object; browser B97.2 sees all eight visible, inside the canvas. Help is reachable by H from the title (opens the Help screen; Escape back) and from battle (opens the help overlay without leaving the battle; Escape closes it without opening pause). |
| 7 | every existing pointer path still works and the existing mouse playtest stays green | PASS | No pointer handler changed: the aim widget's pointer drags/clicks, HUD Fire/Skip/shot/item buttons, menu/mobile/map/ready buttons and overlays keep their existing listeners; the overlay Escape handlers only gained a preventDefault before the same close/resume callback, and the dispatcher skips events another handler already claimed. The existing pointer browser tests (B43/B45/B47/B50/B59/B65/B67/B77/B80 etc.) stay green in the gate at the PR head. |
| 8 | the gate is green | PASS | `./scripts/gate.sh` GATE GREEN at the PR head (B97 code commit + merged main): unit suite 627/627 pass, 0 fail (incl. `tests/b97-keyboard-plays-game.test.mjs` 7 tests); table invariants 36/36; spec layout; every bead has a scorecard; watchdog drift; the law; tracked-script syntax. |

**Decisions taken**

- **The dispatcher lives in `client/ui/keyboard.js`**, reading the settings
  list on every keydown; `client/boot.js` loads it and
  `art/src/ui/preferences.js` through guarded dynamic `import()` calls so the
  shell's art-lane boundary (client-shell test) holds. Fire builds the exact
  `turn:shot` message the Fire button builds (`validateAim` +
  `createMessage`) and sends it through `battleHandlers.onFire`.
- **Text inputs and modified chords are never commands**: input / textarea /
  select / contenteditable / textbox-like roles are skipped, Ctrl/⌘/Alt
  events are ignored, and `event.defaultPrevented` events are not dispatched
  twice (so focused widget arrow keys, focused button Enter/Space and overlay
  Escape keep their single handler). Overlay Escape handlers gained
  `preventDefault()` so the global Escape cannot see the overlay already
  closed and open pause instead.
- **The Settings Controls panel now shows and edits the eight real
  bindings** from `bindingList(settings)` instead of the B56 mockup's static
  five example hints — the B97 brief's "Help list and the Settings are the
  truth" requires it. B56's unit/probe/browser assertions and the design doc
  §8.8 were updated in the same commit; the design five-row controls
  (Aim/Move/Charge shot/Switch shot/Use item) did not correspond to any
  binding the game advertises.
- **Battle key hints sit in the free gap between the Moon and Wind panels**
  (x 252–528, y 24): the wider exact key names overlapped the Timer panel
  when tried at x 760, top 50. Controls buttons carry the Help/Pause/Chat
  hints; the strip carries Aim/Power/Fire.
- **Escape's meaning by state**: any overlay → close it; battle with no
  overlay → open Pause; other non-title screens → go back (readyRoom/store/
  results → lobby, settings/help/menus → title); title → nothing.
- **Chat opens the overlay and focuses its input** after the screen mounts,
  so the binding is immediately usable by keyboard; typing inside is text.
- **B97.2 probe is pointer-free by construction** (asserted against the
  probe source) and fail-closed on browser-launch failure (B97.2b).

**PR:** [#248](https://github.com/klampatech/mjolnir/pull/248)
**Merge sha:** 61a73f9fe6167baca81ba72c05e6a48879d40755
**Verdict:** closed — merged; gate green at the PR head (627/627 tests).
