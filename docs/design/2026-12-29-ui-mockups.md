# The new UI design — 2026-12-29

**Status:** Kyle's design, received as a set of mockups and a style guide.
**Authority:** this document and `docs/design/mockups/` are the design of
record for Mjölnir's interface. Where they disagree with
`docs/style-bible.md`, they win on **look** and the style bible wins on
**technique** (silhouette first, light is painted, slow and cozy).

**What changed:** the interface was re-drawn from the ground up. The palette
is warm and beachy instead of the old purple-and-amber dusk, the panels are
cut-paper shapes with torn edges instead of rounded rectangles, the type is
a chunky display face for titles and buttons, and every menu sits on its own
scene — a dusk gradient with a drifting icon pattern.

**What did not change:** the *rules*, and the DOM contract the rest of the
game is built on. This is a reskin of the screens, not a rewrite of them.

---

## 1. Kyle's words

> "A turn-based artillery game with a cut-paper silhouette look: warm, beachy
> and cozy. Light picks characters out of the dark. Menus are calm and
> consistent; each battle stage has its own scene."

## 2. The principles

| Principle | Rule |
|---|---|
| **Silhouette first** | Flat near-black shapes that read by outline. **One red accent per character.** |
| **Light is painted** | Hard-edged rims from a clear source. **No soft glows or spotlight blobs.** |
| **Slow and cozy** | Ambient motion stays gentle and never competes with play. |

## 3. The palette

Every colour in the design. These become the tokens in `art/palette.json`
(B54) and the CSS custom properties in `client/styles.css`.

| Token | Hex | Role | Where it appears |
|---|---|---|---|
| `night` | `#1c0d10` | silhouettes | panel fills at 93 %, the mobile bodies, the dark ink |
| `sand` | `#ffe6c4` | text | every label, every heading, the watermark pattern |
| `sun` | `#f7bb3d` | primary action | the primary buttons, the "N waiting" counters, the power bar |
| `coral` | `#c4161c` | commit action | "Log in", "Ready", "Play again", "Save changes" |
| `rim` | `#ffd56a` | character light | the key rim on every silhouette; the inverted drop shadow |
| `ember` | `#ee7a2a` | panel edge | the 3 px torn edge along the top of every panel |
| `dusk` | `#3b3462` | menu gradient | the gradient's first stop (20 %) |
| `plum` | `#8a3440` | menu gradient | the gradient's middle stop (52 %) |
| `clay` | `#c65a26` | menu gradient | the gradient's last stop (80 %) |
| `sky` | `#625d8c` | stage 1 | the first stage's sky |
| `teamRed` | `#8f1d1a` | name plate | the red team's name plate |
| `teamViolet` | `#453e70` | name plate | the violet team's name plate |

Colours the mockups use that are **not** in the style guide's list, and their
roles — these are part of the design and must be named as tokens too:

| Hex | Role | Where |
|---|---|---|
| `#5a2a24` | rule | the 1 px divider under a list row |
| `#4a201e` @ 94 % | hover | the room card's fill on hover |
| `#2b161a` | panel edge (dark) | the dark edge on a light panel |
| `#6b3a34` | muted rule | the divider on a dark surface |
| `#8a3222` | deep rule | the divider under a card header |
| `#e8232b` | live / hot | the live indicator on a full server |
| `#c4553f` | warm mid | the firelit edge in the battle scene |
| `#a92d1c` | ember deep | the shadowed side of the ember |
| `#ff5a4d` | alert | the alert accent in the battle HUD |
| `#14181d` | battle ink | the battle HUD's own ink |
| `#eef3f6` | battle paper | the battle HUD's own paper |
| `#08222b` | battle deep | the battle HUD's deep ground |
| `#7ee7ff` | battle signal | the battle HUD's signal colour (the aim marker) |
| `#ffffff` | white mark | the white mark on the angle arc |

**The accent budget still holds.** The design's `sun` is the primary action
colour and `coral` is the commit colour — two saturated accents, and the
scene keeps to one. `art/palette.json`'s `rules.scarceAccent` stays at 3.

## 4. The type

| | Family | Where |
|---|---|---|
| Display | **Rowdies** 700 | titles, section heads, buttons |
| Body | **Figtree** 500 | body, labels, chat, values |

Sizes, as they appear in the mockups:

| Size | Use |
|---|---|
| 110 px | the Mjölnir wordmark on the log-in screen |
| 72 / 56 / 48 px | the wordmark on the narrower variants; the results headline is 48 px |
| 30 px | the panel title ("Game rooms", "Choose a server", "Avatar shop", "Settings") |
| 24 px | section heads inside a panel ("Sound", "Display", "Controls", "Turn order") |
| 20 px | buttons, and the card headline ("Rookies welcome") |
| 16 px | body copy and labels — Figtree's default |
| 13–15 px | dense rows, chat lines, secondary values |
| 11–14 px | name plates and counters |

The two families ship as woff2 subsets in `client/fonts/`, with their OFL
licences. The `@font-face` rules are B54's job.

## 5. The components

### 5.1 The panel — a cut-paper shape

Every panel is a torn-paper rectangle:

```css
background: rgba(28, 13, 16, 0.93);        /* night at 93 % */
color: #ffe6c4;                            /* sand */
border-top: 3px solid #ee7a2a;              /* ember */
clip-path: polygon(
  0 6px, 30% 0, 72% 5px, 100% 0, calc(100% - 5px) 55%,
  100% 100%, 62% calc(100% - 5px), 24% 100%,
  0 calc(100% - 4px), 4px 45%);
padding: 12px 18px;
```

The torn edge is the **same polygon on every panel** — it is the language, not
a per-panel decoration. The top edge carries the ember rule; the rest of the
outline is the paper's own cut.

### 5.2 The buttons — three kinds

| Kind | Fill | Text | Use |
|---|---|---|---|
| **Primary** | `sun` `#f7bb3d` | night `#1c0d10` | the screen's main action ("Create account", "Join", "Buy", "Back") |
| **Commit** | `coral` `#c4161c` | sand `#ffe6c4` | the action that commits something real ("Log in", "Ready", "Play again", "Save changes") |
| **Secondary** | night panel fill | sand | the quiet ones ("Prev", "Next", "Leave room") |

Buttons are cut-paper shapes too — the same torn polygon, shorter. They
**lift on hover** (0.2 s).

### 5.3 The rows

A list row inside a panel: a name on the left, a value on the right, a 1 px
`#5a2a24` rule under it, 6 px of vertical padding, 12 px of gap between the
two halves. A value that is a state (`3/4 Waiting`, `8/8 Playing`) is `sun`.
A value that is a presence (`In lobby`, `In game`, `In shop`) is `sun`.

### 5.4 The name plate

The player's name on their slot: the team colour as the plate (`teamRed`
`#8f1d1a`, `teamViolet` `#453e70`), the name in `sand`.

### 5.5 The inverted drop shadow — the signature

> "A warm gold (`#ffd56a`) copy of the silhouette sits behind the black shape,
> offset about 3 % up toward the light. Hard edge, no blur. Mirror it when a
> character faces the other way. Applies to every in-game character."

This is the same trick as B35's accent and B36's rim, in the new palette: a
**rim-coloured copy of the shape, offset 3 % toward the light, hard-edged**.
It is the rule that makes a flat black shape read against a dark sky.

### 5.6 The menu background — one system, six icons

Every menu screen sits on:

1. a **dusk gradient** — `linear-gradient(160deg, #3b3462 20%, #8a3440 52%, #c65a26 80%)`,
   on a 1520 × 1520 square rotated and oversized (`left: -120px; top: -400px`),
   rotating slowly;
2. an **icon pattern** — a repeating 160 × 160 SVG tile in `sand` at 5 % / 16 %
   opacity, streaming diagonally on a 12 s loop.

**B95:** the gradient's *colours* drift too: the stops morph from the base
set (dusk / plum / clay) to the next set (plum / clay / dusk) and back on a
32 s loop, keeping the 20 % / 52 % / 80 % stop positions and the 160deg
geometry as one CSS-driven cross-fade (no seam at the wrap).

**B96:** the ready room tints this background with the local player's picked
mobile signature accent (`accent.mobile.<id>`): a 32 % tint layer over the
scene that eases in/out over 0.3 s. The panels keep their fills and the text
on the tinted background stays WCAG AA (>= 4.5:1).

The icon is per screen:

| Screen | Icon |
|---|---|
| Log in | hammer |
| Server select | globe |
| Lobby | chat bubble |
| Ready room | flag |
| Avatar shop | hat |
| Match results | trophy |
| Settings | gear |

**The battle stage does not use this background.** It has its own scene
(§9).

## 6. Motion

| Where | What | Duration |
|---|---|---|
| Scenery | palm sway | 7 s |
| | ship bob | 6 s |
| | water glint | 5 s |
| | fireflies | 8 s |
| Menus | watermark drift (diagonal) | 12 s |
| | gradient rotation | 48 s |
| | gradient colour drift (B95) | 32 s |
| | character select background tint (B96) | 0.3 s |
| Play and UI | mobile idle bob | 2.8 s |
| | aim arc | 1.6 s |
| | satellite hover | 4 s |
| | satellite beam | 4 s |
| | Ready button breathe | 3 s |
| | hover lift | 0.2 s |

**Reduced motion stops every loop.** The settings screen has a *Reduce motion*
toggle; when it is on, no ambient loop runs and nothing animates.

## 7. The audio (suggested, not a spec)

- Menus: mellow ukulele and marimba, with surf underneath. A soft wooden
  click on buttons.
- Battle: surf ambience per level, low drums on your turn, cannon and impact
  SFX.
- Ready: a horn on match start.

This is a suggestion in the mockup. **It is not in scope for the UI beads**;
the existing audio pass (B07) stands until a bead says otherwise.

---

## 8. The screens

Each screen's box map is in **pixels at 1280 × 720** (the mockups' canvas).
The reference markup with every colour, clip-path, gradient and absolute
position is in `docs/design/mockups/<slug>.html` — **that file is the
design.** Read it before you build; the table below is the index into it.

### 8.1 Log in — `01-log-in`

**Boxes:** the gradient square; the centred panel; the wordmark.

- The **Mjölnir wordmark** is Rowdies 700 at 110 px, centred above the panel.
- The **panel** holds: `Player ID` (label) + a sand-filled input;
  `Password` (label) + a sand-filled input; a **commit** button `Log in`;
  a **primary** button `Create account`.
- Two mobile silhouettes flank the panel, each with the rim-coloured copy
  behind it (§5.5).

Spec notes: *Enter also submits. Show errors under the field.*

### 8.2 Server select — `02-server-select`

**Boxes:** title bar at (24, 18) 1232 × 64; six server cards at
(190, 130), (650, 130), (190, 300), (650, 300), (190, 470), (650, 470), each
440 × 150.

- The **title bar** reads `Choose a server`, with `Signed in as Kiko` on the
  right.
- A **server card** holds: the server name (Rowdies 20), a subtitle
  (`Beginners`, `Open to all`, `Avatar off`, `Guild battles`), a population
  bar with its percentage (`42% full`), and a **primary** `Join` button.

Spec notes: *Population bar is live data. Full servers disable Join.*
*Hover lifts the button. Opens that lobby.*

### 8.3 Lobby — `05-lobby`

**Boxes:** title bar at (24, 18) 1232 × 64; six room cards in two columns at
(24, 96), (444, 96), (24, 218), (444, 218), (24, 340), (444, 340), each
406 × 110; the **friends panel** at (876, 96) 380 × 354; the **chat panel** at
(24, 470) 826 × 230.

- The **title bar** reads `Game rooms`, with `Coconut Cove, 4,210 gold` on the
  right.
- A **room card** holds: the room name (Rowdies 20), a line
  (`Solo, Driftwood Isle`), and a state (`3/4 Waiting`, `8/8 Playing`) in
  `sun` on the right.
- The **friends panel** holds `Friends online` and a row per friend: the name
  and a presence (`In lobby`, `In game`, `In shop`).
- Under the friends panel, in order: `Create room` (**commit**), `Quick join`
  (**primary**), `Avatar shop` (**primary**), `Settings` (**primary**),
  `Exit` (secondary), then `Prev` / `Next`.
- The **chat panel** holds `Lobby chat`, a log of lines
  (`PalmReader: anyone for 4v4?`), and a sand-filled input.

Spec notes: *Click to join; playing rooms are dimmed and locked. Friends:
live presence, click a name to invite. Navigation: `Create room` opens a
dialog (not mocked). Chat: new lines slide in (proposed).*

### 8.4 Ready room — `06-ready-room`

**Boxes:** title bar at (24, 18) 1232 × 64; **eight player slots** in a
4 × 2 grid at (24, 96), (236, 96), (448, 96), (660, 96) and the same x at
y = 292, each 200 × 184; the **stage panel** at (876, 96) 380 × 200; the
**mobile + items panel** at (876, 308) 380 × 200; the **chat panel** at
(24, 494) 600 × 206; the **turn-time panel** at (636, 494) 224 × 206; the
**items strip** at (24, 586) 600 × 114.

- The **title bar** reads `Room 14: Rookies welcome`, with
  `Team red vs team violet` on the right.
- A **player slot** holds the mobile silhouette, the name plate (the team
  colour), the player's name, and a state (`Ready`, or `Open` / `Waiting`).
- The **stage panel** holds `Stage: Driftwood Isle` and a stage thumbnail.
- The **mobile + items panel** holds `Your mobile` and four mobile choices.
- The **chat panel** holds `Chat` and the log.
- The **turn-time panel** holds `Turn time` and `20 seconds`.
- The **items strip** holds `Items, 6 slots` and six item slots
  (`Dual`, `Teleport`, `Bandage`, `Gust`, `Blast`, `Empty`).
- The **commit** button `Ready` and the secondary `Leave room` sit under the
  mobile + items panel.

Spec notes: *Select to equip; 6 item slots. Ready breathes on a 3 s loop.*

### 8.5 Battle HUD — `09-battle-hud`

**Boxes:** three top panels — (24, 16) 220 × 90, (540, 16) 200 × 90,
(1100, 16) 156 × 90; the **mobile label** at (270, 180) 130 × 48; the
**chat line** at (360, 478) 330 × 48; the bottom row — (24, 536) 250 × 166
(turn order), (286, 536) 160 × 166 (the angle gauge), (458, 536) 610 × 166
(power and items).

- The **left top panel** is the moon: `Moon disk` and `Shifts in 2 turns`.
- The **middle top panel** is the wind: `Wind 14` and `Blowing east, up 10°`.
- The **right top panel** is the turn timer: `0:17`.
- The **turn order** panel holds `Turn order`, then a row per player: the
  name, `now` for the shooter, and the delay cells.
- The **angle gauge** is an arc with a needle reading `52°`.
- The **power panel** holds `Power`, a segmented bar labelled
  `0 · 100 · 200 · 300 · 400`, the **shot type** buttons `1`, `2`, `SS`, the
  **item** buttons (`Dual`, `Tele`, `Heal`, `Gust`, `Blast`), and `Skip`.

**B97:** the battle controls show their key hints from the binding list
(Help/Pause/Chat on the controls row, Aim/Power/Fire in the free gap between
the top panels), so the keys are discoverable without opening Help.

Spec notes:

1. **Level background** — placeholder stage, unique per level. Palm sways,
   water glints, ship bobs, fireflies.
2. **Mobiles** — placeholder mobile art. Final art keeps the gold rim on the
   sunset side; 2.8 s idle bob.
3. **Satellite** — Thor hovers, 4 s loop. Beam strike effect to be designed.
4. **Trajectory** — dashes flow along the arc. The mock shows the full arc;
   decide how much players see.
5. **HUD** — angle: Up/Down. Hold Space to charge; the white mark is the last
   shot.
6. **Wind and moon** — update between turns.

### 8.6 Avatar shop — `10-avatar-shop`

**Boxes:** title bar at (24, 18) 1232 × 64; the **preview panel** at
(24, 96) 384 × 604 with the preview at (44, 150) 344 × 450 and `Back to
lobby` under it; six **item cards** at (424, 160), (706, 160), (988, 160),
(424, 396), (706, 396), (988, 396), each 270 × 220; a row of **category
tabs** above them (`Head`, `Body`, `Eyes`, `Flag`, `Pets`).

- The **title bar** reads `Avatar shop`, with `4,210 gold, 30 pearls` on the
  right.
- The **preview panel** holds `Your look` and the mobile preview.
- An **item card** holds the name (Rowdies 20), the price (`1200 gold`), a
  stat (`Attack +3`), and a **primary** `Buy` button.

Spec notes: *Confirm first, then coin sound.* The preview updates when an
item is tried on.

### 8.7 Match results — `13-match-results`

**Boxes:** the gradient square; one panel at (240, 70) 800 × 580.

- The **headline** is `Red team wins` at Rowdies 700, 48 px, in `sun`.
- A **table**: `Player` on the left, `Damage, GP, gold` on the right, then a
  row per player (`Kiko` / `1,240, +12, +560`).
- The **commit** button `Play again` and the **primary** button
  `Return to lobby` at the bottom.

Spec notes: *Play again returns to the ready room.* Fanfare sting; the rows
count up in turn (proposed).

### 8.8 Settings — `14-settings`

**Boxes:** title bar at (24, 18) 1232 × 64; three panels at (24, 96),
(440, 96), (856, 96), each 400 × 510; `Back` at the bottom-left and
`Save changes` at the bottom-right.

- The **Sound** panel holds three sliders: `Music`, `Effects`, `Ambience`.
- The **Display** panel holds four checkboxes: `Fullscreen`,
  `Animated backgrounds`, `Reduce motion`, `Large text`.
- The **Controls** panel holds the eight advertised key bindings from the one
  preferences list (B97): Aim left → `ArrowLeft`, Aim right → `ArrowRight`,
  Power up → `ArrowUp`, Power down → `ArrowDown`, Fire → `Enter`, Chat → `T`,
  Help → `H`, Pause → `Escape` — each editable in place, so the Settings
  screen, the Help screen and the keyboard dispatcher read the same list.

Spec notes: *Sliders apply live. Reduce motion stops all loops. Sample key
bindings; rebinding not mocked.*

---

## 9. The battle scene is its own thing

The menu background (§5.6) is for menus. The battle stage has **its own
scene**: a stage sky, terrain, parallax layers, and the level's own
ambience. The stage 1 sky is `#625d8c`. The mobiles carry the rim-coloured
copy behind them (§5.5).

The battle HUD's own ink is a separate, colder set (`#14181d`, `#eef3f6`,
`#08222b`, `#7ee7ff`) — the instruments read as instruments against the
scene.

## 10. The contract — what this design may NOT change

The reskin is a **look** change. These are load-bearing and must survive
every screen:

- **Every DOM id, every `data-*` attribute, every screen namespace.** The
  registry, the kit's `createInstance()`, the flow graph and every test that
  pins them (B40's 13-screen list, B47's flow walk) stay as they are. A
  screen may be **added** — and then the test that pins the list is updated
  in the same commit — but no id may be renamed, moved or removed.
- **Every value comes from the server.** The HUD, the turn order, the delay
  cells, the HP, the results, the population bars, the gold. A screen that
  renders a locally computed guess instead of the server's value is wrong,
  however good it looks.
- **No rule moves.** No measured value changes.
- **The palette is data.** Colours resolve from `art/palette.json`; no
  screen hard-codes a hex. `tests/b40-complete-ui.test.mjs` B40.9 scans for
  literals and must still find none.
- **One accent per character**, and the scene's accent budget stays at 3.

## 11. Sample copy — replace it with ours

The mockups are sample data. Where the design shows a name, a room, a server
or a mobile, **use ours**, so the screen does not ship someone else's prose:

| In the mockup | Ours |
|---|---|
| `Shellback`, `Driftlog`, `Coconaut` (mobile choices) | our 16: `cairn`, `marshal`, `backdraft`, `vanguard`, `antipode`, `bastion`, `zephyr`, `sweep`, `sable`, `hoarfrost`, `carapace`, `lance`, `vesper`, `maw`, `thicket`, `wyrm` |
| `Thor Lv 2` (the battle HUD's level label) | one of our own level names. **`Thor` does not ship** — the project's whole legal posture is that this is not *Thor's Hammer* (`GOAL.md` §2) |
| `Thor shots only` (a room name in the lobby) | one of our own room names |
| `Coconut Cove`, `Tide Pool`, `Ember Reef`, `Wreck Bay`, `Vine Canopy`, `Moonrise` (servers) | our own server names |
| `Driftwood Isle`, `Skull Rocks`, `Low Tide`, `Vine Gap`, `Twin Peaks`, `Wreck Bay` (stages) | our own map names |
| `Kiko`, `Mako`, `Tiki`, `PalmReader`, `Barnacle`, `Reefer` (players) | sample players are fine — but the chat line about `Mako: gg, rematch` is fine too |

## 12. Open question for Kyle — the hammer watermark

The log-in screen's watermark is a **hammer** (the mockup's own note: *"Icon:
hammer."*). `docs/style-bible.md` §7 says **"No hammers, no lightning-bolt
logos, no runes, no Norse HUD"** — a standing decision, and `GOAL.md` §2
gives the reason: the art direction must not read as *Thor's Hammer*.

The mockup's hammer is a generic construction hammer, not a Norse one, and it
is Kyle's own artwork — so nothing is at risk legally. But it does sit
against a rule the project set deliberately.

**Until Kyle says otherwise, implement the watermark as the mockup has it** —
the newest word from the designer wins over a standing rule — and **raise it
with him** (it is raised here, 2026-12-29). The cheap alternative, if he
prefers it: swap the log-in watermark for another of the seven menu icons
(a globe, a wave, a sun) and leave the rule untouched.

## 13. Where the reference files are

```
docs/design/mockups/
├── README.md                 what these are
├── _shared-bundle.css        the bundle's shared CSS (the design tool's own)
├── <slug>.css                that screen's own CSS
├── <slug>.html               that screen's MARKUP — the design, exactly
├── <slug>.txt                that screen's text, plainly
└── …
```

Slugs: `00-style-guide`, `01-log-in`, `02-server-select`, `03-log-in-spec`,
`04-server-select-spec`, `05-lobby`, `06-ready-room`, `07-lobby-spec`,
`08-ready-room-spec`, `09-battle-hud`, `10-avatar-shop`,
`11-battle-hud-spec`, `12-avatar-shop-spec`, `13-match-results`,
`14-settings`, `15-match-results-spec`, `16-settings-spec`.

The `*-spec` pages are the same screen with a notes column; their notes are
transcribed into §8 above.
