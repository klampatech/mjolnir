# B43 — a human can take a turn: the HUD, the aim widget, and the title screen's sky

**Lane:** art · **Tier:** 2 · **Depends on:** B26, B27, B40
**Scorecard:** `queue/scorecards/b43-a-human-can-take-a-turn-scorecard.md`

## Goal

**The game loads, two clients connect, the server runs the match, and the
canvas renders a scene.** Measured in a real browser on 2026-12-28:
headless Chromium, zero console errors, zero page errors, zero failed
requests, two clients on the websocket, terrain, ridges, mobiles and a
projectile trail in the frame.

**Three things stand between that and a game a person can play:**

1. **The title screen's composition.** The sky is five flat colour bands
   and the ridges are three flat rectangles. It reads as a bar chart, not
   as the style bible's thesis — near-black silhouettes, lit, against a
   deep sky. B40's MANUAL criterion was ticked without anyone looking at
   the frame; it is reopened with the reason.
2. **The in-battle HUD is not in the frame.** The battle screen embeds
   one, but what the player sees is the canvas alone: no turn, no delay,
   no wind, no HP, no item slots, no roster.
3. **There is no aiming interaction.** The aim widget exists and is
   tested, but it is not mounted, so a person cannot take a turn by hand.
   The server decides shots in the probe; a player cannot.

## Files (the ownership boundary)

- `client/ui/` (the screens, the HUD, the aim widget)
- `art/src/` (the sky, the ridges, the silhouettes)
- `client/boot.js` (the mounting)

## Acceptance criteria — every one must PASS

1. **the title screen reads as the thesis**: a screenshot of the mounted
   title screen shows near-black silhouettes with a lit rim standing
   against a deep sky — shaped, not rectangles — with the accent used once
   and nothing else saturated (MANUAL, judged on a real screenshot, not on
   the DOM)
2. **the sky has depth**: the layers are separated by value AND by
   atmospheric perspective, and the horizon carries the key light's colour
   (B36's rule: lighting separates, the splash identifies)
3. **the in-battle HUD is on the frame**: a screenshot of a live battle
   shows the turn, the delay, the wind with its direction, the HP, the
   item slots and the roster — all from the SERVER's state, none computed
   in the client
4. **a person can aim and fire**: the aim widget is mounted, the pointer
   drives the angle and the power, and the shot is sent to the server
   through the client's own path — the server still decides the outcome
5. **the shot is the server's**: a test fires through the client's own aim
   widget and asserts the server's crater and HP reach the client, and
   that the client did not compute them durably
6. **the whole path is asserted in a real browser**: the test opens the
   page in headless Chromium, mounts the HUD, aims, fires, and asserts the
   canvas changed — and it FAILS if the browser cannot launch
7. the gate is green

**Gate:** `./scripts/gate.sh` — and any new test file must be part of the
suite the gate runs.
