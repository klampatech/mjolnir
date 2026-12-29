# B92 — every mobile fires its own animated projectile

**Lane:** art · **Tier:** 2 · **Depends on:** B89, B91
**Scorecard:** `queue/scorecards/b92-every-mobile-fires-its-own-animated-projectile-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle's silhouette pack (Discord `#mjolnir`).

## The gap

**There is no projectile in the game.** Not a plain one — none.

`client/render/canvas2d.js` draws each projectile as
`dotPath(p.x, p.y, 6)` — a six-pixel circle in the neutral accent — but
`client/app.js` builds `projectiles: []` and **never fills it**, because
the server resolves the whole flight in one tick and sends no path. So the
shot is a dashed arc that appears, then a crater. The style bible's rule
that *every projectile carries its own light* has never been exercised: there
is nothing in the air to light.

Kyle asked for this directly: *"make sure the projectiles fired from every
character are all animated and unique (and play tested)."* Sixteen
characters, sixteen different shells, each animated, each proven by playing
it — not by a unit test that says a symbol exists.

## What must be true

1. **Sixteen projectiles, one per mobile.** Each mobile's shell is its own
   design — its own shape, its own colour, its own size — carried in the
   art data beside that mobile (generated, never hand-edited). The shell is
   recognisably *that character's* shot: a reader who knows the roster can
   tell who fired from the shape alone.

2. **Every one is animated while it is in flight.** Each design has its own
   motion — spin, pulse, tumble, a trail — and the motion runs for the
   flight's length and stops when the shell lands or leaves the map. A
   shell that leaves the map is drawn until it leaves and then stops: no
   stuck shell, no crater in mid-air (B75's rule holds).

3. **It travels the server's path.** The shell's position at every moment
   is a point on the server's flight path (B91), not an interpolation the
   client invented. The trajectory arc and the shell agree.

4. **Every projectile carries its own light** (style-bible §5) — it is the
   brightest thing in the frame, and the near layer still fades to 25 %
   while it is in the air.

5. **The muzzle flash belongs to the shooter** (B89's flash), and the
   shell leaves where the flash is.

6. **It is PLAY TESTED, not asserted.** A probe (`tests/browser/b92_probe.py`
   or the name you prefer) plays a real match in a real browser, has each of
   the sixteen mobiles fire, and **proves from the pixels**:
   - each of the sixteen shells is actually drawn in its own frame;
   - the sixteen are **pairwise distinct** — no two crops are identical;
   - each one is **animated** — the crop changes over its flight;
   - the shell's path matches the server's path.
   The probe is fail-closed: an engine that cannot launch exits non-zero and
   writes no report; it never skips.

7. **The evidence is committed.** A contact sheet of all sixteen shells, and
   a committed screenshot of a shell in flight over the battlefield. The
   verdict is written into `docs/playtest/screenshot-verdicts.md` in the
   format the file already uses.

8. **The gate is green.**

## Out of scope

- the characters — B89 owns those;
- the level themes — B90 owns those;
- **the playtest matrix row.** `scripts/playtest.sh` and
  `tests/browser/b50_sweep_probe.py` belong to the infra lane — do not
  edit another lane's files. B93 (infra) folds this probe's result into
  the matrix.

## Note

A unit test that says "the renderer emits a projectile command" is a weak
gate: the shell may be drawn off-screen, at the wrong place, or not at all.
The pixels are the evidence, and a screenshot nobody looked at is not
evidence either.
