# B07 scorecard — the audio pass

**Bead:** `queue/b07-the-audio-pass.md`
bead: B07
**Lane:** art · **Tier:** 3 · **Depends on:** B03
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the sound set is complete: a unit test asserts the audio registry exposes exactly the cue families — `shotLaunch`, `impact`, `terrainCarve`, `wind`, `ui`, one per weather event (**Beacon, Cyclone, Arc, Gale, Warden, Nightsong, Umbra** — legal-stance §4.4), and `turnWarning`. | ☐ | |
| 2 | **the turn warning fires at exactly the 400-tick mark** (spec.md §1: "The turn window is 400 ticks = 20 s at 20 Hz"; "A time warning fires at 400 ticks"). A test drives the audio clock to 399 ticks and asserts the warning has **not** fired, then to 400 and asserts it has fired exactly once. | ☐ | |
| 3 | the **wind's intensity tracks the wind force**: a test asserts the wind cue's gain and playback rate are monotonic non-decreasing functions of the force over the full range 0–26 (spec.md §8.3), that force 0 is silent, and that force 26 is the loudest value the wind bus produces. | ☐ | |
| 4 | the wind is **continuous, not a per-turn sample**: a test asserts the wind bed is driven by a per-tick update with a smoothed force, so the per-turn oscillation and per-turn disturbance (spec.md §8.3: the `[-1,0,+1,0,+1,0,-1,0]` cycle **and** the force −2..+1 disturbance skipped half the time) are audible as motion rather than as steps. The test asserts the smoothing is applied to both perturbations. | ☐ | |
| 5 | **the game is playable with audio off**: a test asserts every cue in the registry declares a non-audio counterpart (a HUD element, a visual flash, an icon change) and that the cue registry has a `muted` mode in which nothing is scheduled and no state changes — the mute path must not throw and must not alter gameplay. The wind's information is available from the HUD gauge regardless (B26 owns the gauge; B07 owns the declaration). | ☐ | |
| 6 | the weather cues are named with **our** names and the original's are absent: a test scans `audio/` and `art/src/audio/` for `Force`, `Tornado`, `Lightning`, `Wind`, `Thor`, `Moon`, `Eclipse` as *cue names* and asserts zero hits; the registry's weather entries are exactly Beacon, Cyclone, Arc, Gale, Warden, Nightsong, Umbra. **"Thor" is renamed deliberately** — keeping it would put a Norse deity in a game whose art direction is explicitly not Norse (legal-stance §4.4, style-bible §7). | ☐ | |
| 7 | the audio is **ours and regenerable**: a test asserts every file in `audio/` is produced by the synthesis script in `art/src/audio/` (or is a recording we made, listed with its provenance), that re-running the synthesis reproduces the shipped files byte-for-byte (SHA-256), and that **no file in `audio/` is derived from the original's assets** — there is nothing in the original to derive from, and none of our files may be copied in from anywhere (legal-stance §6.1). | ☐ | |
| 8 | the audio is **not a build step**: the synthesis runs under plain `node`, the game loads the resulting files at runtime, and the test asserts no `package.json` dependency and no bundler is required to produce them (PLAN.md §2: "no build step, no framework"). | ☐ | |
| 9 | the mixer is **bounded and deterministic**: a test asserts the number of simultaneously playing voices is capped, that repeated triggers of the same cue cannot exceed the cap, and that the audio clock is driven by the simulation tick rather than by wall-clock time — so the audio never influences the sim (style-bible §8: the art never feeds back into the rules). | ☐ | |
| 10 | MANUAL — the set is listenable and cohesive, the wind reads as wind and rises with the force, the turn warning is audible and not startling, and the weather cues are distinguishable from each other. **This box has no audio device; the sound was not heard here and is not claimed.** | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
