# B56 — the shop, the results and the settings, in the new design

**Lane:** art · **Tier:** 2 · **Depends on:** B54, B40, B47
**Scorecard:** `queue/scorecards/b56-the-shop-results-and-settings-scorecard.md`

## Goal

The last three of Kyle's designed screens: the **avatar shop**, the **match
results** and the **settings**.

The design of record is `docs/design/2026-12-29-ui-mockups.md`; the exact
markup is in `docs/design/mockups/`. **Translate it; do not re-imagine it.**

## The standing decision still applies

`GOAL.md` §6 and B45: **the in-game UI is the priority; the out-of-game menus
only have to WORK.** That decision is not overturned — it is *cheaper* now,
because the design already exists. Following the mockup is not extra art
hours; inventing beyond it would be. So:

- **Follow the mockup exactly.** Where it shows something, build that.
- **Do not add anything it does not show.** No extra tabs, no extra panels,
  no extra polish. If a screen needs something the mockup does not draw,
  use what it has today, in the design's language.
- B57 (the battle frame) is where the art hours go next.

## The three screens

### 1. The avatar shop

The **preview panel** on the left (384 × 604) with `Your look`, the mobile
preview and `Back to lobby`; the **category tabs** across the top of the
right half (`Head`, `Body`, `Eyes`, `Flag`, `Pets`); six **item cards** in a
3 × 2 grid, each 270 × 220: the name (Rowdies 20), the price (`1200 gold`),
a stat (`Attack +3`), and a **primary** `Buy`. The title bar reads
`Avatar shop` with `4,210 gold, 30 pearls` on the right.

*Spec notes:* The preview updates when an item is tried on. **Confirm first,
then coin sound.** The item names, prices and stats in the mockup are sample
data — the real ones come from the server's catalogue.

### 2. The match results

One panel (800 × 580) centred: the headline `Red team wins` in `sun` at
Rowdies 700 48 px, a table with `Player` on the left and
`Damage, GP, gold` on the right and a row per player, then the **commit**
`Play again` and the **primary** `Return to lobby`.

*Spec notes:* **Play again returns to the ready room.** The rows count up in
turn (proposed — optional; if it is cheap, do it, if it is not, do not).

### 3. The settings

Three panels (400 × 510 each): **Sound** with three sliders (`Music`,
`Effects`, `Ambience`), **Display** with four checkboxes (`Fullscreen`,
`Animated backgrounds`, `Reduce motion`, `Large text`), and **Controls**
with the key bindings (`Aim` → `Up, Down`; `Move` → `Left, Right`;
`Charge shot` → `Hold Space`; `Switch shot` → `Tab`; `Use item` → `1 to 6`).
`Back` at the bottom-left, the **commit** `Save changes` at the bottom-right.

*Spec notes:* Sliders apply live. **Reduce motion stops all loops** — B54
built the mechanism; this bead wires the toggle to it. Sample key bindings;
rebinding is not mocked.

## The acceptance bar

Three screens that look like the mockup, that still work exactly as they did,
and that cost no more than the translation.

## Acceptance criteria — every one must PASS

1. **the shop is the design's**: the preview panel on the left, the category
   tabs, and six item cards in a 3 × 2 grid at 270 × 220 — a screenshot and a
   test assert the grid's shape, each card's name, price and stat, and the
   primary `Buy`
2. **the preview updates when an item is tried on**: a test equips an item
   and asserts the preview changes; and the **buy flow confirms first** — a
   test asserts a confirmation step happens before the purchase is sent
3. **the shop's data is the server's**: the catalogue, the prices, the gold
   balance and the pearls are the server's payload; the client computes no
   price and no balance, and a test wraps `sendIntent` and asserts nothing
   durable is computed locally
4. **the results screen is the design's**: the centred 800 × 580 panel, the
   `sun` headline, the `Player` / `Damage, GP, gold` table and a row per
   player — and it reads the **server's** result payload, never a locally
   computed guess (B40's criterion 4 still holds, unchanged)
5. **`Play again` returns to the ready room**, and `Return to lobby` returns
   to the lobby — a test asserts both transitions in the flow
6. **the settings screen is the design's**: three panels, the three sound
   sliders, the four display checkboxes and the five key bindings, with
   `Back` and the commit `Save changes` — a screenshot and a test assert the
   three panels' positions (x = 24 / 440 / 856) and each control's label
7. **the settings still work**: the language switch still swaps the strings,
   the settings still persist across a reload, and the sound mute and the
   volume still write through the settings store — B40's criterion 6 still
   passes, unchanged
8. **Reduce motion stops the loops**: with the toggle on, no ambient loop
   runs — a test asserts the same mechanism B54 built is what stops them
9. **no sample copy ships**: no screen shows `Straw captain hat`, `Shell
   helmet`, `Red sash`, `Leaf cape`, `Spyglass`, `Parrot pet` — the shop's
   real catalogue comes from the server
10. **the layout holds at 1280 × 720 and 1920 × 1080** and no screen scrolls
    horizontally
11. **the gate is green**

## Files (the ownership boundary)

- `client/ui/store.js`, `client/ui/results.js`, `client/ui/settings.js`
- `client/ui/account.js` — only if the shop's preview lives there
- `tests/` — this bead's own tests

**Not this bead's:** the battle frame (B57); `client/ui/roomList.js`,
`client/ui/readyRoom.js`, `client/ui/title.js` (B55); `client/render/`;
`server/`; `shared/`; any measured rule.

## Out of scope

- The catalogue's own contents — the server's, from B22.
- The audio suggestions in the design — they are suggestions.
- Any change to the rules, the physics or the server.
- The gold and pearl **economy** — this bead renders what the server says.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app@users.noreply.github.com>
