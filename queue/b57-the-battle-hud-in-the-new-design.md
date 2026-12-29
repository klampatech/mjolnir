# B57 — the battle HUD in the new design

**Lane:** art · **Tier:** 2 · **Depends on:** B54, B45, B26, B47
**Scorecard:** `queue/scorecards/b57-the-battle-hud-in-the-new-design-scorecard.md`

## Goal

The battle frame's **instruments**, in Kyle's new design: the moon, the wind
and the turn timer across the top; the turn order, the angle gauge and the
power panel along the bottom.

The design of record is `docs/design/2026-12-29-ui-mockups.md` §8.5; the
exact markup is `docs/design/mockups/09-battle-hud.html` and
`11-battle-hud-spec.html`. **Translate it; do not re-imagine it.**

**The battle scene itself — the beach, the palm, the sun — is B58.** This
bead is the instruments over whatever scene is running.

## The arrangement changes — read this before you start

B45 built the frame to the **original's** arrangement (the tank panel
bottom-left, the wind dial top-right, the turn order on the right, the aim
gauges along the bottom), because the project's decision was that the in-game
UI follows the original's architecture (`GOAL.md` §6, legal-stance §5).

**Kyle's design puts them somewhere else**, and his design is the newer word:

| Panel | B45 (the original's arrangement) | The design |
|---|---|---|
| moon | — | top-left, (24, 16) 220 × 90 |
| wind | top-right | **top-centre**, (540, 16) 200 × 90 |
| turn timer | — | top-right, (1100, 16) 156 × 90 |
| turn order | **right** | **bottom-left**, (24, 536) 250 × 166 |
| angle gauge | bottom-centre | bottom-centre-left, (286, 536) 160 × 166 |
| power + shots + items | bottom-centre | bottom-centre-right, (458, 536) 610 × 166 |
| chat line | — | (360, 478) 330 × 48 |

**Both** rules hold, and this is the whole craft of the bead:

1. **The arrangement is the design's.** The panels go where the design puts
   them.
2. **Every value the original showed is still shown.** B47's criterion 4
   requires that *every* piece of information the original shows during a
   turn is reachable in ours: the wind, the delay, the HP, the turn order,
   the items, the shot type, the chat. The design folds the tank panel's
   data into the turn order and the power panel — **the data moves, it does
   not disappear.**

### The tests that pin the old arrangement

`tests/b45-battle-frame.test.mjs` and `tests/browser/b45_probe.py` assert
the **old placements** ("tank low-left, wind high-right, order right, aim
bottom-centre within 2 px"). Those assertions are a closed bead's claim, and
the design supersedes the claim.

⇒ **Update them to the design's positions, and record the change.** Do not
weaken any *other* assertion in them (the sky's value separation, the rim
pixels, the accent pixels, the server-reads-verbatim proof, the in-band vs
out-of-band click proof). The placement assertions move; the proof
assertions do not. Say plainly in the scorecard which assertions moved and
why.

## The panels

- **Moon** — `Moon disk` and `Shifts in 2 turns`.
- **Wind** — `Wind 14` and `Blowing east, up 10°`.
- **Turn timer** — `0:17`, counting down.
- **Turn order** — `Turn order`, then a row per player in the server's
  `turnOrder`: the name, `now` for the shooter, the **delay cells**, and the
  player's **HP bar** (the original's turn order carries one; the design's
  turn-order panel is where ours goes).
- **Angle gauge** — an arc with a needle reading `52°`, the true-angle band
  marked, and the **white mark** for the last shot.
- **Power panel** — `Power`, a segmented bar labelled `0 · 100 · 200 · 300 ·
  400`, the shot type buttons `1`, `2`, `SS`, the item buttons (`Dual`,
  `Tele`, `Heal`, `Gust`, `Blast`), and `Skip`.
- **The chat line** — one line at (360, 478), the battle's chat.
- **The mobile label** — the shooter's name and level at (270, 180).

*Spec notes:* Angle: Up/Down. **Hold Space to charge**; the white mark is the
last shot. The wind and the moon update between turns. The trajectory's
dashes flow along the arc — the mock shows the full arc; how much of it a
player sees is the game's call.

## The acceptance bar

A player in a match sees the design's frame: warm cut-paper instruments over
the scene, the wind where the design puts it, and every number the server
sent.

## Acceptance criteria — every one must PASS

1. **the frame is the design's**: a screenshot of a live battle shows the
   moon panel at (24, 16) 220 × 90, the wind panel at (540, 16) 200 × 90,
   the timer at (1100, 16) 156 × 90, the turn order at (24, 536) 250 × 166,
   the angle gauge at (286, 536) 160 × 166 and the power panel at (458, 536)
   610 × 166 — the probe asserts each panel is visible and **inside the
   canvas**, and the positions within 2 px
2. **the old placement assertions are updated, not weakened**: B45's probe
   and test assert the design's positions, and every other assertion in them
   still holds — the scorecard names the assertions that moved
3. **every value is the server's**: the wind, the delay cells, the HP, the
   turn order, the shot type, the items and the timer are the server's
   values, and the client computes nothing durable — the existing proof
   (wrapping `sendIntent` and asserting the craters, the turn, the HP and
   the results are unchanged before the server's event commits) still passes
4. **the turn order carries the HP**: each row in the turn order shows the
   player's HP bar from the server's `turnOrder`, and a test asserts it
   changes when the server's HP changes
5. **the angle gauge is an instrument**: the arc shows the clamp arc, the
   true-angle band and the needle, and the existing proof still holds —
   clicking inside the band is visibly different from clicking outside it
6. **the power panel is an instrument**: the segmented bar reads the
   server's power, the shot type buttons carry the server's shot type, and
   the item buttons carry the server's items
7. **the moon and the wind update between turns**: a test asserts both
   change when the server's turn changes
8. **the chat line is the battle's chat**: it carries the server's lines and
   the chat still takes focus and Enter sends
9. **the instruments use the design's colours**: the battle ink set
   (`#14181d`, `#eef3f6`, `#08222b`, `#7ee7ff`) — and **no literal colour
   in `client/ui/*`** (B40's scan still finds zero)
10. **the design's motion**: the aim arc's 1.6 s loop and the hover lift's
    0.2 s, and nothing ambient competes with play
11. **the layout holds at 1280 × 720 and 1920 × 1080** and the HUD never
    overlaps the mobiles or the scene's focal point (B45's `overlaps`
    assertion still passes)
12. **the gate is green**

## Files (the ownership boundary)

- `client/ui/hud.js`, `client/ui/aim.js` — the instruments
- `client/ui/battle.js` — the HUD's mount over the canvas
- `tests/b45-battle-frame.test.mjs`, `tests/browser/b45_probe.py` — the
  placement assertions, updated
- `tests/` — this bead's own tests

**Not this bead's:** `client/render/` (the scene is B58); `server/`;
`shared/`; any measured rule.

## Out of scope

- The battle **scene** — the beach, the palm, the ship, the sun, the
  satellite: **B58**.
- The mobiles' final art — the design's "placeholder mobile art" note says
  the final art keeps the gold rim on the sunset side; B58's scene bead
  covers the rim's direction.
- Any change to the rules, the physics or the server.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app@users.noreply.github.com>
