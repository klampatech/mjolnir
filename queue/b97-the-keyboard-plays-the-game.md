# B97 — the keyboard plays the game

**Lane:** art · **Tier:** 2 · **Depends on:** —
**Scorecard:** `queue/scorecards/b97-the-keyboard-plays-the-game-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle in Discord `#mjolnir`.

## The gap

The game **advertises eight key bindings** — aim left, aim right, power up,
power down, fire, chat, help, pause. They are configurable in Settings
(`art/src/ui/preferences.js`'s `controls`), the Help overlay lists them
(the playtest matrix's row 3 asserts "Help lists 8 key bindings"), and
B77's row 5 claims *"the angle and the power can be set by keyboard as well
as by pointer"*.

**None of them do anything.**

There is no global key handler anywhere in the client — the only
`keydown` listeners are on focused elements: the aim track's `←`/`→`, the
power track's `↑`/`↓` (B77), `Escape` on the overlays, and the text inputs'
own keys. So the bindings only work **after you have clicked the widget**,
and `fire`, `chat`, `help` and `pause` are decorative.

Kyle: *"do we have keyboard controls planned? currently it's all mouse and
the UI is in rough shape."* The honest answer is that they were planned,
surfaced, and never wired.

## What must be true

1. **The eight bindings act, from anywhere.** Aim left/right, power up/down,
   fire, chat, help and pause work **without clicking first**. The keys are
   read from the player's own settings, so a rebind takes effect at once.

2. **A whole match can be played with the keyboard alone** — title to
   results: every screen's primary action is reachable (Tab/Enter/Space in
   the menus, Escape to go back) and the battle's verbs are the bindings.
   A probe that sends **no mouse events at all** plays a turn and the shot
   resolves on the server.

3. **Typing is never a command.** A key pressed in the chat box, the name
   field or any other text input is a letter, not a shot — a typed "f"
   does not fire.

4. **Modified keys are never commands.** Ctrl/⌘/Alt combinations and the
   browser's own shortcuts are left alone.

5. **The Help list and the Settings are the truth.** What the Help overlay
   lists is what the game does — one source of truth for the bindings, read
   by the dispatcher, the settings screen and the help screen alike.

6. **The keys are discoverable.** The battle's controls show their key
   hints (the design's own hint style), so a player learns them without
   opening Help — and Help itself is reachable by its own binding from
   anywhere.

7. **The mouse still works.** Every existing pointer path keeps working,
   and the existing mouse playtest stays green.

8. **The gate is green.**

## Out of scope

- remapping the bindings (Settings already does that);
- the battle's layout (B57/B67);
- the full-screen frame (B94).

## Note

The dispatcher belongs in the UI layer (`client/ui/`), reading the settings
the screens already receive — the screens get an `onIntent` handler, so the
fire binding can go out through the same channel the Fire button uses. If
the dispatcher needs a hook the shell (`client/app.js`) owns, change it
minimally and say so in the PR body — `client/app.js` is the **logic**
lane's file.
