# B81 scorecard — the roster shows the table HP, not the real HP

**Bead:** `queue/b81-the-roster-shows-the-table-hp-not-the-real-hp.md`
bead: B81
**Lane:** art · **Depends on:** B74, B51

Every row must be PASS, or FAIL with the reason. A ticked row is a claim to
verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the roster's HP is the SERVER's HP for that player — it moves the moment the player is hit | PASS | `client/ui/hud.js` binds the roster HP from the server player with `Number.isFinite(player.hp)` (exact value in `data-hp`, table HP only when the server sends none), and `client/boot.js` re-renders from the server's `turn:state`/`battle:damage` on every message. Proved by B81.1 (734.7 bound, not 1000), B81.3 (attack binds the hit's `hpAfter`) and B81.4 (live Chromium hit: both rosters' `data-hp` equals server `hpAfter`). |
| 2 | a fractional HP is displayed as a whole number for the text and as a fraction for the bar; the bar moves | PASS | Fractional HP: `fullText`/`aria-label`/`data-hp-display` use `Math.round(hp)` (whole number), while `data-fraction` and the fill width use the exact `hp / hpMax` fraction. Proved by B81.1 (734.7 → text HP 735, fraction 0.734700, fill 73.4700%; 512.25 → HP 512) and B81.4 (live hit 890.07 → text HP 890, exact fraction, rendered fill width shrinks below full). |
| 3 | the roster's delay is the SERVER's delay, not zero and not a table default | PASS | The roster delay is `Number.isFinite(player.delay) ? player.delay : null` from the server's `turn:state`; null renders the empty state, never the mobile's table default or zero. Proved by B81.2 (server delays 678/542 render verbatim, not 0, not table), B81.3 and B81.4 (live opening 520/480, post-shot server delays 770/730 on both clients). |
| 4 | the roster updates on every `turn:state` and on every `battle:damage` | PASS | `client/app.js` `applyServerMessage` sets `players` from `turn:state` and now also applies every `damage` hit's `hpAfter`/`shieldAfter`/`dead` onto the matching shell player inside `battle:damage`; boot re-syncs and re-renders the HUD on every server message. Proved by B81.3: applying `battle:damage` alone (before the following `turn:state`) already renders the hit HP, and a later `turn:state` updates it again. |
| 5 | a test takes a hit and asserts the roster's rendered HP falls to the server's value | PASS | `tests/b81-roster-server-hp.test.mjs` B81.4 runs `tests/browser/b81_probe.py` in headless Chromium (fail-closed if Chromium cannot launch) with two live clients: slot 0 fires a real hit at (25°, 60%) that deals fractional damage to slot 1; both rosters' `data-hp` fall to the server's `hpAfter`, `data-hp-display`/`aria-label` show the whole number, the bar fraction and rendered fill width follow, and the delay follows the server. |
| 6 | the gate is green | PASS | `./scripts/gate.sh` — GATE GREEN, 526/526 unit tests plus table invariants, spec layout, watchdog drift, law and syntax. |

**PR:** #204
**Merge sha:** 34e3afa8676dbdcca74496671821e2c45d48d783
**Verdict:** ☑ closed

## Decisions taken

- **Whole-number text uses `Math.round(hp)`; the exact server value stays in
  `data-hp` and the exact ratio in the bar.** A fractional hit like 890.0697
  displays as HP 890 in the row's text/`aria-label`/`data-hp-display`, while
  `data-hp` keeps the server's exact number so the roster is the server's HP
  (and the playtest's P32 comparison is exact). The bar's `data-fraction` and
  fill width use `hp / hpMax` directly.
- **No new visible HP number span is added inside the 250 px row.** The
  two-player full-health frame would then repeat an identical "1000" text node
  (breaking B76's no-duplicate-HUD-text invariant) and risk the tight row
  layout; the whole-number HP is carried in the row's accessible text
  (`aria-label`), `data-hp-display`, and the fake-DOM `textContent` full text.
- **`battle:damage` updates the shell players too**, using each damage hit's
  `hpAfter`/`shieldAfter`/`dead`, so the roster moves on the damage frame and
  the following `turn:state` remains the authority that overwrites it.
- **Generated `docs/playtest/battle.png` and `conformance.json` were reverted**
  after the gate run (B78 note); the full-health battle frame has no visible
  change, so no screenshot verdict was altered.
