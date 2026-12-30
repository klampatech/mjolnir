# B96 — the character select tints the background

**Lane:** art · **Tier:** 2 · **Depends on:** B89
**Scorecard:** `queue/scorecards/b96-the-character-select-tints-the-background-scorecard.md`
**Filed by:** Evo, 2026-12-29, from Kyle in Discord `#mjolnir`.

## The gap

The ready room's mobile panel (`client/ui/readyRoom.js`'s tank select) is a
four-column grid of the sixteen mobiles. You pick one; it is sent to the
server; the room shows it. **The background does not react to the pick.**

Kyle: *"on the character select screen, when you pick a character, the
background color changes to match their signature accent color (like you can
see in the design mock)."*

Now that the roster carries its own colours (B89's `accent.mobile.<id>`
tokens — Bastion `#ff3b3b`, Sable `#c264ff`, …), the room can answer the
pick with that character's colour. It is the cheapest, best-looking feedback
the screen could have, and it costs one CSS custom property.

## What must be true

1. **Picking a mobile tints the background with that mobile's own colour.**
   The room's background takes the picked character's signature accent —
   read from the art data, never a second copy of the colours in the UI
   code.

2. **It is a background treatment, not a repaint.** The panels, the text and
   the buttons keep the palette's colours and stay readable: the text on
   the tinted background measures **WCAG AA (4.5:1)**, and a test asserts
   it. The panels' own fills stay as the design draws them.

3. **"Random" tints with the random pick's colour** — the one actually
   chosen, not a neutral.

4. **The tint eases in** (a few hundred milliseconds, the design's own
   motion language) rather than snapping, and it eases out when the pick
   changes again.

5. **It is the local player's pick.** Your pick tints your background; the
   other player's pick is shown on their card, not on your screen.

6. **The evidence is the pixels.** A committed screenshot of the ready room
   with one mobile picked, and another with a different one — the two
   backgrounds are visibly different — plus a test that picks a mobile and
   asserts the background's computed colour is that mobile's colour. The
   gate is green.

## Out of scope

- the gradient's own transition (B95 owns that);
- the frame's size (B94 owns that);
- the characters themselves (B89 owns those).

## Note

The room's background is the menu background (design §5.6) with B95's
transition on it. The tint and the transition are two things: the
transition moves the gradient's colours over time, the tint moves them
toward the picked character. They must compose — a tint applied while the
transition runs must still be the character's colour family.
