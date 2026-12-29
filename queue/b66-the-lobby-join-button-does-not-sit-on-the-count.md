# B66 — the lobby's Join button does not sit on the count

**Lane:** art · **Tier:** 2 · **Depends on:** B55 (the out-of-match screens)
**Scorecard:** `queue/scorecards/b66-the-lobby-join-button-does-not-sit-on-the-count-scorecard.md`
**Filed by:** Evo, after looking at the live frame the B55 probe captures.

## The gap

The lobby's room card carries two things in the same place: the room's
**count** (`3/4 Waiting`, `8/8 Playing`) on the right of the card's second
line, and a **Join** button. The button is drawn **on top of the count**:

```
Hollow welcome
Solo, Hollow        3/4 Waiting
                       Join     ← the button covers the count
```

In the live frame the yellow `Join` button sits over the right-hand third of
the count text, so `3/4 Waiting` reads as `3/4 Waiting` with the tail
behind the button — and on the "playing" cards it covers the state entirely.

The **mockup** does not have this: the design's room card carries the name,
the mode line and the state, and the card's *action* lives in the action
block under the friends panel (`Quick join`). The Join button on the card is
ours, and it was put there without moving the count.

## What must be true

1. The room card shows its **name**, its **mode line** and its **count**
   (`3/4 Waiting`, `8/8 Playing`), all fully readable — no text under a
   button.
2. If the card keeps a **Join** control, the count and the control occupy
   **different places**, and neither is clipped or overlapped.
3. A playing room's card is **dimmed and locked** (B55's criterion 5) and
   its state is still readable through the dim.
4. A screenshot of the live lobby shows every card's count clear.

## Out of scope

- The lobby's layout and the action block (B55, done).
- The room list's data (the server's).
- The battle frame (B67).

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app@users.noreply.github.com>
