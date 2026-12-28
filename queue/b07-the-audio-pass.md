# B07 — the audio pass

**Lane:** art · **Tier:** 3 · **Depends on:** B03
**Scorecard:** `queue/scorecards/b07-the-audio-pass-scorecard.md`

## Goal

Original audio only — synthesised by us or recorded by us. The set:

- the shot launch
- the impact
- the terrain carve
- the **wind**, whose intensity tracks the wind force 0–26 (spec.md §8.3)
- the UI
- the weather per event — **Beacon, Cyclone, Arc, Gale, Warden, Nightsong,
  Umbra** (legal-stance §4.4)
- the **turn warning at the 400-tick mark** (spec.md §1)

The hard product constraint: **the game must be playable with audio OFF.**
The wind is a real gameplay signal, but a player who cannot hear it must not
lose information — so every audio cue has a visual counterpart, and the
wind's information is carried by the HUD gauge (B26) as well as by the
sound.

## Files (the ownership boundary)

- `audio/`
- `art/src/audio/`

## Acceptance criteria — every one must PASS

1. the sound set is complete: a unit test asserts the audio registry exposes
   exactly the cue families — `shotLaunch`, `impact`, `terrainCarve`,
   `wind`, `ui`, one per weather event (**Beacon, Cyclone, Arc, Gale,
   Warden, Nightsong, Umbra** — legal-stance §4.4), and `turnWarning`.
2. **the turn warning fires at exactly the 400-tick mark** (spec.md §1: "The
   turn window is 400 ticks = 20 s at 20 Hz"; "A time warning fires at 400
   ticks"). A test drives the audio clock to 399 ticks and asserts the
   warning has **not** fired, then to 400 and asserts it has fired exactly
   once.
3. the **wind's intensity tracks the wind force**: a test asserts the wind
   cue's gain and playback rate are monotonic non-decreasing functions of the
   force over the full range 0–26 (spec.md §8.3), that force 0 is silent,
   and that force 26 is the loudest value the wind bus produces.
4. the wind is **continuous, not a per-turn sample**: a test asserts the
   wind bed is driven by a per-tick update with a smoothed force, so the
   per-turn oscillation and per-turn disturbance (spec.md §8.3: the
   `[-1,0,+1,0,+1,0,-1,0]` cycle **and** the force −2..+1 disturbance skipped
   half the time) are audible as motion rather than as steps. The test
   asserts the smoothing is applied to both perturbations.
5. **the game is playable with audio off**: a test asserts every cue in the
   registry declares a non-audio counterpart (a HUD element, a visual flash,
   an icon change) and that the cue registry has a `muted` mode in which
   nothing is scheduled and no state changes — the mute path must not throw
   and must not alter gameplay. The wind's information is available from the
   HUD gauge regardless (B26 owns the gauge; B07 owns the declaration).
6. the weather cues are named with **our** names and the original's are
   absent: a test scans `audio/` and `art/src/audio/` for `Force`, `Tornado`,
   `Lightning`, `Wind`, `Thor`, `Moon`, `Eclipse` as *cue names* and asserts
   zero hits; the registry's weather entries are exactly Beacon, Cyclone,
   Arc, Gale, Warden, Nightsong, Umbra. **"Thor" is renamed deliberately** —
   keeping it would put a Norse deity in a game whose art direction is
   explicitly not Norse (legal-stance §4.4, style-bible §7).
7. the audio is **ours and regenerable**: a test asserts every file in
   `audio/` is produced by the synthesis script in `art/src/audio/` (or is a
   recording we made, listed with its provenance), that re-running the
   synthesis reproduces the shipped files byte-for-byte (SHA-256), and that
   **no file in `audio/` is derived from the original's assets** — there is
   nothing in the original to derive from, and none of our files may be
   copied in from anywhere (legal-stance §6.1).
8. the audio is **not a build step**: the synthesis runs under plain `node`,
   the game loads the resulting files at runtime, and the test asserts no
   `package.json` dependency and no bundler is required to produce them
   (PLAN.md §2: "no build step, no framework").
9. the mixer is **bounded and deterministic**: a test asserts the number of
   simultaneously playing voices is capped, that repeated triggers of the
   same cue cannot exceed the cap, and that the audio clock is driven by the
   simulation tick rather than by wall-clock time — so the audio never
   influences the sim (style-bible §8: the art never feeds back into the
   rules).
10. MANUAL — the set is listenable and cohesive, the wind reads as wind and
    rises with the force, the turn warning is audible and not startling, and
    the weather cues are distinguishable from each other. **This box has no
    audio device; the sound was not heard here and is not claimed.**

## Verify

```bash
./scripts/gate.sh
node --test tests/
```

## Notes

- Spec.md §8.3 gives the wind's numbers: initial force 0–25, re-rolled by a
  weather event 0–26, wire range 0–34, per-turn oscillation clamped to
  0–26 with the cycle `[-1,0,+1,0,+1,0,-1,0]`, **and** a per-turn
  disturbance of force −2..+1 and angle −3..+2° that is *skipped half the
  time*. "Two perturbations, not one." Criterion 4 exists because a wind bed
  driven only by the oscillation is subtly wrong every other turn.
- Spec.md §1 gives the 400-tick turn window and the warning at 400 ticks.
  Criterion 2 pins the boundary — at 399 it must be silent.
- Legal-stance §4.4 is the rename map for the weather set. Criterion 6 is
  the automated version of "Thor is renamed deliberately."
- Style-bible §7: no Norse anything. Style-bible §5: the wind's job in the
  mix is the same as its job on screen — it is information, so it tracks the
  number exactly.
- The audio-off requirement is the product's own: "the game must be
  playable with audio OFF — the wind is a real gameplay signal but a player
  who cannot hear must not lose information." Criterion 5 makes that a
  structural property of the registry (every cue declares a counterpart),
  not an intention.
- Style-bible §8: "the art never feeds back into the rules." Criterion 9's
  last clause is that, applied to the audio clock.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
