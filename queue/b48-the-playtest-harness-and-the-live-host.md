# B48 — the playtest harness and the live host

**Lane:** infra · **Tier:** 2 · **Depends on:** B28
**Scorecard:** `queue/scorecards/b48-the-playtest-harness-and-the-live-host-scorecard.md`

## Goal

Kyle's loop for this project is: *play it, tell me what it looks like.*
Right now that costs a human three things — finding the URL, hard-
refreshing past the cache, and guessing whether the build is the merged
one.

This bead makes the playtest **one command** and makes the live host
**trustworthy**: it runs the game, plays a shot, proves the frame, and
says so.

## What to build

1. **`scripts/playtest.sh` — the one command.**
   `./scripts/playtest.sh` must:
   - start the host on a free port (or reuse the live one) and wait for
     `/health`;
   - open a real browser, walk the whole path — title → Play → ready room
     → Mark ready → battle → aim → FIRE — and assert each step;
   - write the screenshots to `docs/playtest/` (title, room, battle,
     after-shot) so they can be looked at, and commit them **only** if
     Kyle asks (they are evidence, not assets);
   - print a one-line verdict: the URL, the turn before and after the
     shot, and the console error count;
   - exit non-zero if any step fails.

2. **The live host is supervised.** The tailnet host
   (`http://100.95.111.112:8899/`) must come back by itself after a
   crash or a reboot, and it must serve the CURRENT `main` — the merge
   gate and the host must not drift apart. A systemd user unit, or the
   m5 guardian pattern, whichever fits this box.

3. **A health watch.** A script-only job that hits `/health` and the
   static routes (`/`, `/shared/protocol.js`, `/art/src/palette.js`,
   `/styles.css`) and stays SILENT unless something is wrong. A dead host
   that nobody notices is the worst failure mode this project has.

4. **A render budget.** A measurement the art lane can use: the frame
   time of a live battle over 120 frames, in a real browser, reported as
   a median and a p95. B46 is adding parallax, haze and motion; it needs
   a number to hold itself to, and so does the next bead after it.

## Acceptance criteria — every one must PASS

1. **`./scripts/playtest.sh` runs the whole path in a real browser** and
   prints a verdict; it exits non-zero when a step fails (a test asserts
   the non-zero path by pointing it at a dead port)
2. **the harness asserts the shot was the server's**: the turn advances
   and the client computed nothing durable
3. **the host is supervised**: kill the process and it is back inside a
   minute (a test asserts the unit is enabled and the restart policy is
   set)
4. **the host serves the current main**: the health watch asserts the
   running build's SHA matches `origin/main`'s, and it reports a MISMATCH
   loudly
5. **the static routes answer**: `/`, `/shared/protocol.js`,
   `/art/src/palette.js` and `/styles.css` are 200, and the private
   paths (`/server/server.js`, `/queue/`, `/tools/`) are 404
6. **the health watch is silent when everything is fine**: a test runs it
   and asserts an empty stdout
7. **the render budget is measured**: a script reports the median and the
   p95 frame time of a live battle over 120 frames
8. **the gate is green**

## Files (the ownership boundary)

- `scripts/playtest.sh`, `scripts/health-check.sh`
- `deploy/` — the host's unit
- `tests/` — the assertions

## Out of scope

- The art, the HUD, the rules. This bead is the harness and the host.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>
