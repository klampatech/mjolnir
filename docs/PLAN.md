# Mjölnir — plan and roadmap

*2026-12-28. The authority for what gets built, in what order, and by
which lane.*

---

## 1. The goal

A server-authoritative, zero-install **browser artillery game** whose
**ruleset** is a faithful reconstruction of Thor's Hammer's — the delay
economy, per-mobile shot costs, aim clamps, true-angle bands, wind, weather,
items and terrain destruction — with **100 % original art, audio, code,
names, maps and UI**.

**Definition of done for v1:** two players, in a browser, with no install,
play a complete match of the reconstructed ruleset against each other or
against a bot, on a public server, with accounts that carry avatar
cosmetics, stats and gold.

**Kyle's decisions, 2026-12-28:**

| Decision | Answer |
|---|---|
| First milestone | a thin vertical slice, not a full roster — prove the delay economy feels right before spending art budget on 16 characters |
| Fidelity | exactly 1:1; **measure it however we can** |
| Art | silhouette art in the Donkey Kong Country silhouette lineage; the craft goes into background animation, parallax, particles and lighting |
| Roster | **all 16** |
| Hosting | Kyle hosts; everyone connects via browser; accounts with OAuth for avatar cosmetics, stats and gold; **tailnet-only for dev** |

---

## 2. Architecture

Fixed, and every bead cites it. Nobody re-derives the map.

```
mjolnir/
├── package.json               node --test tests/, no framework, no build step
├── scripts/gate.sh            THE gate: fmt, lint, test, spec layout, table invariants
├── shared/                    the authoritative simulation — deterministic, renderer-agnostic
│   ├── data.js                the generated tables (mobiles, items, weather)
│   ├── delay.js               the delay economy
│   ├── aim.js                 aim clamp + true-angle band
│   ├── ballistics.js          the 20 Hz fixed-point integrator
│   ├── terrain.js             the terrain grid + crater carving
│   ├── damage.js              blast and impact damage
│   ├── wind.js                the wind (B16)
│   ├── weather.js             the weather events (B17)
│   ├── warden.js              the Warden's rules (B112)
│   ├── items.js               the item set
│   ├── turn.js                the turn loop (B20)
│   └── protocol.js            the wire messages (ours, not the original's)
├── server/
│   ├── server.js              the authoritative game server
│   ├── room.js                rooms, teams, ready, item lock
│   ├── accounts.js            OAuth, accounts, cosmetics, stats, gold
│   ├── auth/                  OAuth adapters (B21)
│   │   ├── github.js
│   │   ├── google.js
│   │   └── index.js
│   ├── meta.js                cosmetics, stats and gold (B22)
│   └── db.js                  persistence
├── client/
│   ├── index.html
│   ├── app.js                 shell state + view logic (B23)
│   ├── boot.js                the boot sequence (B23)
│   ├── net.js                 the websocket client
│   ├── render/
│   │   ├── canvas2d.js        THE default renderer
│   │   ├── terrain.js
│   │   ├── parallax.js        the five layers
│   │   ├── particles.js
│   │   └── lighting.js        the key light
│   ├── styles.css             the UI kit's stylesheet (B54)
│   ├── fonts/                 Rowdies + Figtree, woff2, with their OFL licences (B54)
│   └── ui/
│       ├── hud.js
│       ├── aim.js             the aim widget
│       ├── room.js            the room screen
│       └── account.js         sign-in, cosmetics, stats
├── art/
│   ├── palette.json           the style bible's palette, as data
│   ├── mobiles/               our 16 designs
│   ├── pack/                  the silhouette pack — the art's source (B89)
│   │   └── roster-2026-12-29/  the sixteen SVGs, the mobile data, the themes
│   ├── terrain/               tiles and silhouettes
│   ├── src/themes/            the six generated level themes (B90)
│   ├── src/scenes/            the six level scenes + the Warden (B104-B124)
│   ├── ui/                    the UI kit
│   └── icons/                 the item icons
├── audio/
├── docs/
│   ├── style-bible.md
│   ├── PLAN.md
│   ├── design/                the new UI design of record (B54-B58)
│   │   ├── 2026-12-29-ui-mockups.md
│   │   └── mockups/           Kyle's mockups, unpacked
│   └── thors-hammer-1to1/     the spec, the tables, the unknowns, legal
├── tests/                     node --test tests/
├── tools/                     decode-original-data.py, emit-tables.py
└── queue/
    ├── STANDING-RULES.md
    └── scorecards/
```

**Rules that never bend** (`GOAL.md` §8):

- **Server-authoritative.** The client renders; the server decides.
- **Canvas 2D is the default and the fallback.** `?renderer=three` may exist
  behind a flag and must never change the 2D path's behaviour.
- **The simulation is deterministic and renderer-agnostic.** Same inputs,
  same outputs, every time. The art never feeds back into the rules.
- **No build step, no framework.** `node --test tests/` and a static file server.
  A game that needs `npm install` to start is a game that does not start.

---

## 3. The lanes

Three lanes. The watchdog loop runs one agent per lane.

| Lane | Owns | Touches |
|---|---|---|
| **logic** | `shared/`, `server/server.js`, `server/room.js`, `server/db.js`, `client/net.js`, `client/app.js`, `tests/` | the rules, the protocol, the turn loop |
| **art** | `art/`, `audio/`, `client/render/`, `client/ui/` | the pictures, the sound, the feel |
| **infra** | `package.json`, `scripts/`, `server/accounts.js`, deploy, CI, the queue itself | the harness, the accounts, the plumbing |

**One owner per module and per DOM id.** Cross-module dependencies use a
namespace import plus feature detection, or a guarded dynamic import.

### Account DOM contract (B21 → B27)

`client/ui/account.js` owns these DOM ids; B27 styles the account screen
around them without renaming them:

| Id | Module | Meaning |
|---|---|---|
| `account` | B27 host | the root element passed to `renderAccount(root, ...)` |
| `account-signed-in` | B21 | section rendered when a session exists |
| `account-name` | B21 | the player's own display name, shown as-is |
| `account-avatar` | B21 | avatar element; `data-cosmetic` holds `avatarCosmetic` |
| `account-sign-in` | B21 | sign-in control rendered when there is no session |
| `account-cosmetics` | B22 | owned cosmetic selections container |
| `account-cosmetic-banner` | B22 | the owned banner name (id in `data-cosmetic-id`) |
| `account-cosmetic-palette` | B22 | the owned palette name (id in `data-cosmetic-id`) |
| `account-cosmetic-silhouette-frame` | B22 | the owned silhouette frame name (id in `data-cosmetic-id`) |
| `account-stats` | B22 | per-mobile stats list; one row per our mobile name |
| `account-stat-<mobile>` | B22 | a stat row (`data-mobile`, `data-shots-fired`, `data-damage-dealt`, `data-wins`) |
| `account-gold` | B22 | the earned gold balance as a plain integer (no currency symbol) |

Account endpoints: `GET /api/auth/:provider/start`,
`GET /api/auth/:provider/callback`, `GET /api/me`, `POST /api/logout`.
The browser only ever receives the allow-listed fields `id`, `provider`,
`ourName`, `avatarCosmetic`, `createdAt`.

**Meta layer (B22).** `server/meta.js` owns the cosmetic catalogue
(categories `banner`, `palette`, `silhouetteFrame`, our ids and names), the
per-mobile stats keyed by our 16 mobile names, and the gold award rule —
**ours, not reconstructed**: a win earns 25, a loss earns 8, a draw earns 0
(`unknowns.md` U2 leaves open whether the original had gold at all).
`getMeta(store, accountId)` returns the server payload the account screen
renders: `{ avatar, ownedCosmetics, stats, gold }`. The meta layer is
cuttable (PLAN.md §10): `shared/` never imports it.

---

## 4. Why the lanes can run in parallel

The art lane is not blocked on the logic lane, because everything the art
needs is already fixed:

| The art needs | Fixed by |
|---|---|
| the palette, the value structure, the layer count, the light model | `docs/style-bible.md` ✅ |
| the 16 stat roles and their silhouettes (including which two are rear-facing) | `tables/mobiles.json` + `legal-stance.md` ✅ |
| our names for mobiles, items, maps and effects | `legal-stance.md` §4 ✅ |
| the physics constants the art must not contradict (20 Hz, 3° angle quantum, wind 0–26) | `spec.md` §5, §8 ✅ |

**So the art lane starts in phase 1 and runs the whole way through.** The
logic lane cannot start until the harness exists — see §6.

---

## 5. The phases

| Phase | Name | Lane | Beads | Exit |
|---|---|---|---|---|
| **P0** | Foundation | infra | B00–B01 | the gate runs and is green on an empty repo |
| **P1** | Art foundations | art | B02–B07 | the palette, the 16 silhouettes, the UI kit, the icons, the audio |
| **P2** | The simulation | logic | B10–B15 | a headless match runs from the tables alone |
| **P3** | The server | logic | B19–B20 | two browsers play a real match |
| **P4** | The client | art + logic | B23–B27 | the match is watchable and good-looking |
| **P5** | Wind, weather, items | logic | B16–B18 | the full ruleset is live |
| **P6** | Accounts and meta | infra | B21–B22 | sign-in, cosmetics, stats, gold |
| **P7** | Oracle and unknowns | logic | B30–B31 | the open unknowns are closed or labelled adaptations |
| **P8** | Ship | infra | B28 | the public host is up, the tailnet is the dev host |

### The bar is the playtest (2026-12-29)

**The old bar — "B45, B46, B47, B49 and B50 are closed" — was wrong.** It fired on a
game that could not be played: a flat-line battlefield, a turn that hung on
timeout, no movement, no weather, no teams. **A ticked scorecard is a claim;
a playtest is the proof.**

The bar now needs **all** of:

- the simulation conformance matrix (`docs/playtest/conformance-matrix.md`) at
  **zero violations**;
- the browser playtest matrix (`docs/playtest/playtest-matrix.md`) at **zero
  false propositions**;
- both reports computed against the **deployed** build's sha, and the deployed
  build proven to be current main by the drift alarm's own check
  (`scripts/health-check.sh`);
- every gameplay verb measured true end to end: aim, power, fire, all three
  shot types (S1/S2/SS), movement, item use, the turn timeout, the team choice
  and the weather;
- every gameplay bead closed — **B68–B88**.

Enforced by `ops/watchdog/mjolnir-bar-watch.sh` (canonical in the repo, synced
to `~/.hermes/scripts/` by `scripts/sync-watchdog.sh` and checked by the gate's
drift stage). It fires **once, on the transition**, and its notification names
the deployed SHA, the URL, and what was played and by which harness. The
criteria are proved by `tests/b78-bar-watch.test.mjs`.

**P1 and P2 overlap deliberately** — that is the parallel work. P7 can also
run early and in parallel: the oracle work does not touch the game.

---

## 6. Back pressure comes first

**Ralph's rule, and it is not optional:** *a loop over a codebase with no
test harness has no back pressure at all.* The loop's contract is "run the
quality checks, do not commit if they fail" — and without a harness that
contract silently degrades to "commit whatever".

So:

- **B00 — the harness** is the first bead, and it belongs to the infra lane.
- The logic lane's first bead (B10) depends on B00.
- **B01** wires `scripts/gate.sh` to run the table invariants, the unit
  suite and the spec-layout check. The gate is the only authority on
  "done".

**The gate must be fast.** A gate that takes minutes turns the loop into a
token pump. Target: under 30 seconds.

---

## 7. The gates

| Gate | What it proves |
|---|---|
| `node --test tests/` | the pure logic is correct |
| `node tests/thors-hammer-tables.mjs` | the tables still match their invariants |
| `scripts/gate.sh` | fmt + lint + the above + the spec layout — **the authority** |
| a browser smoke check | the app boots to the room screen and a match starts |

**Hosted CI never goes green on this account.** A red hosted run is **not** a
regression, and it is never a reason to skip the local gate.

**Visual criteria are MANUAL** unless the box can actually render. This box
has no GPU; a render it never saw is never claimed as verified.

---

## 8. The watchdog loop contract

The loop is started by Kyle once everything is in place. It picks up beads
from `queue/`.

**Per iteration, one lane, one bead:**

1. Read `queue/STANDING-RULES.md` and the bead file.
2. Pick the highest-priority bead for **your lane** whose dependencies are
   all closed and whose scorecard is untouched.
3. Work it. One bead per iteration.
4. Run the gate.
5. Update the scorecard — every row PASS, or the row you could not meet
   marked FAIL **with the reason**.
6. Commit `feat: <bead id> - <title>` on `feat/<bead id>-<slug>`.
7. Push, open the PR with the app token, report the URL. **Never merge.**
8. Append what you learned to `progress.txt` under `## Codebase Patterns`.

**The scorecard is the contract, and a ticked scorecard is a claim.** Never
tick a criterion whose PR is still open. A merged PR is not a closed bead.

**A criterion that only proves the code exists is a weak gate.** Assert the
runtime surface: the value the user sees, against the authoritative source.

**Never merge a PR Kyle has not approved.** He approves in Discord.

---

## 9. The bead index

Bead ids are stable. `B0x` = infrastructure, `B1x`/`B2x` = logic, `B2x`–`B27`
and `B4x`–`B5x` = art, `B3x` = research, `B5x`+ = the new UI design.

**The id is the QUEUE ORDER, and the lanes work it in id order** (the
watchdog's picker sorts the briefs by filename and takes the first
non-terminal bead of its lane). So an id can be **renumbered** to put work
in front of other work — which is what happened on 2026-12-30: the six
scene beads and the Warden (then B105–B111) moved to **B118–B124** so the
shooting controls (B115–B117) come **first** in the art lane's queue,
because Kyle felt the controls' absence while playing. A renumbering is a
schedule change, not a new bead, and it carries its reason in the commit
that does it.

| Id | Title | Lane | Tier | Depends on |
|---|---|---|---|---|
| B00 | the test harness and the gate | infra | 1 | — |
| B01 | the repo skeleton and the package manifest | infra | 1 | B00 |
| B02 | the palette as data, and the art pipeline | art | 1 | B01 |
| B03 | the 16 mobile silhouettes | art | 1 | B02 |
| B04 | the terrain and map silhouettes | art | 2 | B02 |
| B05 | the UI kit | art | 2 | B02 |
| B06 | the 12 item icons | art | 2 | B02 |
| B07 | the audio pass | art | 3 | B03 |
| B10 | the simulation's data module | logic | 1 | B00, B01 |
| B11 | the delay economy | logic | 1 | B10 |
| B12 | aiming: the clamp and the true-angle band | logic | 1 | B10 |
| B13 | the ballistics | logic | 1 | B10 |
| B14 | the terrain grid and crater carving | logic | 2 | B10, B13 |
| B15 | damage, death and victory | logic | 3 | B14, B11 |
| B16 | the wind | logic | 2 | B10, B13 |
| B17 | the weather events | logic | 3 | B16 |
| B18 | the item set | logic | 2 | B11, B15 |
| B19 | the wire protocol | logic | 2 | B10 |
| B20 | the room and the turn loop | logic | 2 | B11, B12, B19 |
| B21 | accounts and OAuth | infra | 2 | B01 |
| B22 | cosmetics, stats and gold | infra | 3 | B21 |
| B23 | the client shell and the network layer | logic | 2 | B19, B20 |
| B24 | the 2D renderer: terrain, parallax, lighting | art | 2 | B04, B23 |
| B25 | the particle system | art | 2 | B24 |
| B26 | the HUD and the aim widget | art | 2 | B05, B23 |
| B27 | the room and account screens | art | 3 | B05, B21, B23 |
| B28 | the public host and the tailnet dev host | infra | 4 | B23, B26 |
| B30 | the oracle: run the original client | infra | 2 | B01 |
| B31 | close the remaining unknowns | logic | 3 | B30 |
| B32 | the browser build loads | infra | 3 | B01 |
| B33 | a match plays in a browser | logic | 3 | B32 |
| B34 | the renderer drops position and lit side | art | 2 | B24 |
| B35 | the accent becomes a detail of the model | art | 2 | B03, B34 |
| B36 | the lighting separates the shapes | art | 2 | B35, B24 |
| B37 | the credential is solved; the client runs | infra | 1 | B30 |
| B38 | mine the decompilation | logic | 1 | B03 |
| B39 | the original server binary | infra | 1 | B38 |
| B40 | the complete UI | art | 3 | B26, B27, B28 |
| B41 | the client logs in | infra | 1 | B37 |
| B42 | the target ruleset is pinned | logic | 1 | B03 |
| B43 | a human can take a turn | art | 2 | B26, B27, B40 |
| B44 | the delay must not underflow | logic | 2 | B11 |
| B45 | the battle frame reads like Thor's Hammer | art | 2 | B03, B24, B26, B36, B43 |
| B46 | the scene comes alive | art | 2 | B24, B25, B36 |
| B47 | the game plays and navigates 1:1 | art | 2 | B40, B43 |
| B48 | the playtest harness and the live host | infra | 2 | B28 |
| B49 | online multiplayer | logic | 2 | B19, B44 |
| B50 | the playtest sweep | infra | 2 | B45, B46, B47, B49, B52, B53, B59-B67 |
| B51 | the match declares a winner | logic | 2 | B20, B49 |
| B52 | the exit closes the tab | art | 2 | B40 |
| B53 | the client recovers on server restart | logic | 2 | B23 |
| B54 | the UI design system | art | 2 | B02, B05, B45 |
| B55 | the out-of-match screens | art | 2 | B54, B27, B40, B47 |
| B56 | the shop, the results and the settings | art | 2 | B54, B40, B47 |
| B57 | the battle HUD in the new design | art | 2 | B54, B45, B26, B47 |
| B58 | the battle scene in the new design | art | 2 | B54, B24, B34, B35, B36, B46 |
| B59 | the title menu overflows its panel | art | 2 | B55 |
| B60 | help close does not return to the title | art | 2 | B40, B47 |
| B61 | credits never opens | art | 2 | B40, B55 |
| B62 | the live power is a percent, not native P | logic | 2 | B13, B49 |
| B63 | the wind never changes between turns | logic | 2 | B16, B49 |
| B64 | the live room issues no items | logic | 2 | B18, B22, B49 |
| B65 | the ready room overlaps and clips at 1280x720 | art | 2 | B55 |
| B66 | the lobby's Join button does not sit on the count | art | 2 | B55 |
| B67 | the battle HUD's panels do not collide | art | 2 | B57 |
| B68 | the battlefield is a level | logic | 2 | B42, B46 |
| B69 | the battlefield is drawn, not a slab | art | 2 | B58, B68 |
| B70 | the turn window expires and the turn passes | logic | 2 | B43 |
| B71 | you can move | logic | 2 | B43, B16 |
| B72 | the weather happens | logic | 2 | B16, B43 |
| B73 | the room lets you pick a team | art | 2 | B40, B55 |
| B74 | the player list is the original's list | art | 2 | B45, B57 |
| B75 | a shot that leaves the map carves no crater | logic | 2 | B43, B51 |
| B76 | the battle HUD has no empties and no doubled labels | art | 2 | B57, B67 |
| B77 | the aim control is playable | art | 2 | B57 |
| B78 | the definition of done is the playtest | infra | 2 | B50, B68-B77 |
| B79 | firing charges the shooter's delay | logic | 2 | B11, B44, B43 |
| B80 | the shot-type buttons do nothing | art | 2 | B57, B43 |
| B81 | the roster shows the table HP, not the real HP | art | 2 | B74, B51 |
| B82 | the turn timer never counts down | art | 2 | B57, B70 |
| B83 | the damage formula is not the spec's | logic | 2 | B51, B46 |
| B84 | falling into a crater does not kill | logic | 2 | B51, B68 |
| B85 | the super shot has no lock | logic | 2 | B43, B11 |
| B86 | the stage hazards are in the table and not in the game | logic | 2 | B48 |
| B87 | the spawn slot table's y is stale | logic | 2 | closed (merged) |
| B88 | the mobiles are unreadable | art | 2 | B69 |
| B89 | the 16 character designs land 1:1 | art | 2 | closed (merged) |
| B90 | the six level themes paint the scene | art | 2 | closed (merged) |
| B91 | the shot is the server's: a path to play, from the right place | logic | 2 | closed (merged) |
| B92 | every mobile fires its own animated projectile | art | 2 | closed (merged) |
| B93 | the playtest matrix covers the roster's projectiles | infra | 2 | closed (merged) |
| B94 | the game is a full screen | art | 2 | closed (merged) |
| B95 | the gradient's colours transition in a loop | art | 2 | closed (merged) |
| B96 | the character select tints the background | art | 2 | closed (merged) |
| B97 | the keyboard plays the game | art | 2 | closed (merged) |
| B98 | the legs, wheels, treads and barrel are drawn in the mobile's own colours | art | 2 | — |
| B99 | the mobile's feet land on the surface | art | 2 | — |
| B100 | the gravity-90 count: the spec says two, the table says three | logic | 2 | closed (merged) |
| B101 | the shot leaves the way the barrel points | logic | 1 | — |
| B102 | the ground tilts the shot | logic | 2 | closed (merged) |
| B103 | the mobile tilts with the ground | art | 2 | B99, B102 |
| B104 | the scenes' baked layers and their depth | art | 2 | B99 |
| B112 | the Warden's rules | logic | 2 | closed (merged) |
| B113 | the matrices carry the new design | infra | 2 | closed (merged) |
| B114 | the bar notification names what to look at | infra | 2 | closed (merged) |
| B115 | the power charges while you hold, and the release fires | art | 2 | B77, B82 |
| B116 | the in-match keys are the original's | art | 2 | B97, B115 |
| B117 | the shooting mode is a setting, and you change it mid-battle | art | 2 | B115, B116 |
| B118 | the sunset dock scene | art | 2 | B104 |
| B119 | the moonlit jungle scene | art | 2 | B104 |
| B120 | the glacier scene | art | 2 | B104 |
| B121 | the lava cavern scene | art | 2 | B104 |
| B122 | the toxic swamp scene | art | 2 | B104 |
| B123 | the neon dusk scene | art | 2 | B104 |
| B124 | the Warden | art | 2 | B104 |
| B125 | the playtest harness measures the game, not its assumptions | infra | 2 | closed (merged) |
| B126 | the battle HUD's controls do not print on top of the turn timer | art | 2 | closed (merged) |
| B127 | the bar's currency rule tolerates the bead bookkeeping | infra | 1 | closed (merged) |
| B128 | the B117 probe reads the power track across a re-render | art | 2 | closed (merged) |
| B129 | the client knows which player it is, and the controls are live only on your turn | logic | 2 | closed (merged) |
| B130 | the in-game menu covers the game screen — no HUD behind the settings | art | 2 | closed (merged) |
| B131 | the in-game screen fills the window — no gradient padding, and it scales | art | 2 | closed (merged) |
| B132 | the mobile animates while it moves — legs, treads and wheels | art | 2 | closed (merged) |
| B133 | the angle readout is coloured by the optimal band | art | 2 | closed |
| B134 | the character select's background tint is the mobile's own accent colour | art | 2 | closed |
| B135 | the levels carry the mock's animation, particles and lighting | art | 2 | closed |
| B136 | the in-game UI reads as icons, and the power gauge is styled to the aesthetic | art | 2 | closed |
| B137 | a real two-browser match proves the whole flow | infra | 2 | closed (merged) |
| B138 | the matrices carry a row for each of Kyle's new bars | infra | 2 | closed (merged) |
| B139 | the camera pans with the mouse, as the mockup does | art | 2 | closed (merged) |
| B140 | the B81 probe survives the boot race | art | 2 | closed (merged) |
| B141 | the haze does not wash the sky | art | 2 | closed (merged) |
| B142 | the B137 probe survives the turn swap | infra | 2 | closed (merged) |
| B143 | the lane's log says which harness it runs on | infra | 2 | closed (merged) |
| B144 | each level has its own sun | art | 2 | closed (merged) |
| B145 | the mock-up is the design of record | art | 2 | closed (merged) |
| B146 | the mock-up and the game are compared | infra | 2 | open |
| B147 | the five new palettes | art | 2 | closed (merged) |
| B148 | eleven maps, eleven themes | infra | 2 | closed (merged) |
| B149 | the levels have their own particles | art | 2 | closed (merged) |
| B150 | Hollow is the moonlit jungle | art | 2 | closed (merged) |
| B151 | Harbour Town is the sunset dock | art | 2 | closed (merged) |
| B152 | Serenity is the glacier | art | 2 | closed (merged) |
| B153 | Skyline is the neon dusk | art | 2 | closed (merged) |
| B154 | Hero's Shore is the rosewreck shore | art | 2 | closed (merged) |
| B155 | Deeproot is the toxic swamp | art | 2 | closed (merged) |
| B156 | Wyrmspire is the lava cavern | art | 2 | open |
| B157 | Warmtower is the terracotta noon | art | 2 | open |
| B158 | Practice Slope is the windmill meadow | art | 2 | open |
| B159 | Starfall is the starfall crater | art | 2 | open |
| B160 | Ironshaft is the iron headframe | art | 2 | open |
| B161 | the ground is the level's own | art | 2 | closed (merged) |
| B162 | the watchdog sync never installs a branch's copy | infra | 2 | open |
| B163 | the loop says when it stops moving | infra | 2 | closed (merged) |
| B164 | the rotation must leave the stale session behind | infra | 2 | closed (merged) |
| B165 | the tools must not inherit a foreign Python's site-packages | infra | 1 | closed (merged) |
| B166 | the gate runs on GitHub Actions | infra | 2 | closed (merged) |
| B167 | the levels are the mock-up's own code | art | 1 | open |

**B94–B97 are Kyle's 2026-12-29 bars** (GOAL.md §12a, *"the frame and the
feel"*): the game is a full screen instead of a card floating in a page
(B94), the background gradient's colours transition in a loop instead of
only rotating (B95), the character select tints the background with the
picked mobile's signature colour (B96), and the eight key bindings the game
advertises actually play it (B97). All four are in the bar watcher's bead
list, so the definition of done is the playtest — these included.

**B98 is the fix for B89's pixels.** B89 landed the pack, but the battle
renderer emitted the mobility layer and the barrel **only as the drop
shadow** — so the characters arrived with no legs, wheels, treads or gun,
just a cream shadow standing in for them. The art data was right (the
roster sheet renders it correctly); the canvas renderer was wrong. B98
draws them in the mobile's own colours.

**B100 settled the conformance matrix's last violation**: the reference
decides the count — three mobiles have gravity 90 (Sable, Zephyr, Wyrm) —
so §4 row 6 now says three and the matrix reports zero violations.

**B101–B112 are the level-scene bar** (the designer's handoff of
2026-12-30, `docs/design/2026-12-30-level-scenes.md`). The designer sent
six level mock-ups, a ground-tilt rule and a Warden; the repo had none of
them. The bar is *"implement the level designs as close to the mocks as
possible"*, and it is split the way the work is:

- **B101 — the shot leaves the way the barrel points.** A **bug**, found
  while the handoff was being prepared and reproduced against `main`: the
  server mirrors the muzzle for a left-facing mobile and then passes the
  aim straight to the ballistics, so a right-side player's shell flies the
  wrong way. It lands first because the ground tilt (B102) sits on top of
  it.
- **B102/B103 — the ground tilt.** The shared tilt and the server's launch
  (logic), then the renderer drawing the mobile rotated on that ground
  (art).
- **B104 — the scenes' baked layers and their depth.** The system the six
  scenes are built on: depth of field as a **bake** (draw small, scale up
  — never a canvas filter), the backlight haze, the ground's rim line, the
  surface props that vanish when their column is carved, and the front
  frame's fade.
- **B118–B123 — the six scenes**, one bead and one PR each, in the
  designer's order: sunset dock, moonlit jungle, glacier, lava cavern,
  toxic swamp, neon dusk.
- **B124/B112 — the Warden.** The picture and its playback (art), then the
  rules (logic). **B112's four decisions are answered from the original's
  own record** — the 2004 guides for the original's "Thor" plus the
  decompilation (`docs/thors-hammer-1to1/reference/warden-the-satellite.md`,
  `spec.md` §8.5): the trigger, the six-level damage ladder, the hole in
  the land, the duration and the friendly fire. The designer's answer was
  *"you should be able to answer 1-4 from the original gunbound: thors
  hammer rules — let's start there"* — so that is where it starts.

All twelve are in the bar watcher's bead list, so the definition of done
is the playtest — these included.

**B99 is the other half of B89's pixels**: B89 moved the art into the
pack's own coordinate space and the renderer now subtracts the pack's
ground anchor, so the treads' bottom lands on the placement's y. B87's
criterion 3 was reopened because the placement's y was 12 px above the
surface (`MOBILE_GROUND_OFFSET`); its 2026-12-30 fix removed the offset
so the placement's y IS the surface row, and the treads now land on the
surface. B99's pixel-evidence verdict remains the art lane's to record.

**B89–B93 are the roster pack** (Kyle's silhouette pack, 2026-12-29, in
`art/pack/roster-2026-12-29/`). The pack is the art's design of record: the
sixteen silhouettes, their rig, the six level themes and the per-level drop
shadow. B89 lands the characters 1:1, B90 paints the levels from the themes,
B91 gives the shot a path to play and a measured launch origin, B92 gives
every mobile its own animated projectile, and B93 folds the projectile play
test into the matrix.

**B54–B58 are the new UI design** (Kyle's mockups, 2026-12-29). The design of
record is [`docs/design/2026-12-29-ui-mockups.md`](design/2026-12-29-ui-mockups.md);
the mockups themselves are in `docs/design/mockups/`. B54 builds the system
(the palette, the type, the cut-paper panel, the menu background, the inverted
drop shadow) and is closed; B55 (the out-of-match screens) is closed; B56 (the
shop, results and settings) is closed; B57 (the battle HUD) is closed; B58
(the battle scene) is closed — B54–B58 are all closed.

**B59 is closed too** (2026-12-29): the title menu's nav was forced into a
column by stale stylesheet rules inside its 780×84 cut-paper panel; it is now
one horizontal row with all six items (Play, Store, Settings, Help, Credits,
Exit) inside the panel, hit-testable and clickable by a real pointer at
1280×720, and `docs/playtest/title.png` was regenerated and re-examined YES.
Help's close (B60), Credits' re-render (B61) and Exit (B52) remain filed.

**B60 is closed too** (2026-12-29): Help opened from the title is a screen, so
its close control and Escape now return to the title (`boot.js` `onClose`
closes an overlay when one is open, otherwise goes to `title`), verified in
the real booted client in headless Chromium.

**B61 is closed too** (2026-12-29): the Credits state lives in `boot.js` and is
passed to the title screen as `creditsOpen`; the title re-renders on the toggle,
so title → Credits opens the 520×380 panel with its content and its close
control returns to the title, verified in the real booted client in headless
Chromium. Exit (B52) remains filed.

**B52 is closed too** (2026-12-29): the title's Exit item now has an `onExit`
handler in `boot.js` — it disconnects the client, calls `window.close()` (the
path that closes a script-opened window), and when the browser refuses to let a
hosted tab close itself (Chromium/WebKit) re-renders the title with the
documented exit notice ("You have exited / You can close this tab now.",
`data-panel="exit-notice"`), with zero console errors; the Exit control stays
keyboard-reachable (10 Tab presses + Enter), verified in the real booted client
in headless Chromium.

**B66 is closed too** (2026-12-29): the lobby's room-card `Join` control is
no longer absolutely positioned over the count — it is the last flex child of
the card's summary/count row, so the name, mode line and count (`3/4 Waiting`,
`8/8 Playing`, …) are fully readable with the Join control in its own place;
playing cards stay dimmed and locked with their state readable through the
dim. `docs/playtest/lobby.png` was regenerated and re-examined YES, verified
in headless Chromium.

**B67 is closed too** (2026-12-29): the battle HUD's panels no longer collide —
the power panel's heading, readout, segmented bar, spread scale and controls
sit in non-overlapping rows, the wind panel puts the force bar, direction and
dial on one line clear of its text, and the chat line shows the legible
`No chat yet` placeholder; all 46 live HUD text rects are pairwise disjoint,
inside their panels and hit-test to their own text, with the panels still on
B57's design boxes. `docs/playtest/battle.png` was regenerated and re-examined
YES (matrix row 31 is now PASS: all four screenshots YES; 17/31 rows PASS).

**B65 is closed too** (2026-12-29): the ready room now lands as a true 1280×720
stage (1280 px `#room-mount`, zero shell padding/gap while mounted), the old
room-engine `::before` labels are hidden, teams/team change moved into the
turn-time panel, and the map/mobile lists and items strip fit with no
overlaps or clips at 1280×720; `docs/playtest/room.png` was regenerated and
re-examined YES, so B50's screenshot row 31 is now PASS (title and room both
YES). The B50 sweep itself is still awaiting a re-run; Exit (B52) and the
logic beads B63/B64 remain filed.

**B69 is closed too** (2026-12-29): the battlefield is now a drawn landscape rather
than a slab — a far ridge (`fill.far`), mid ridge (`fill.mid`), near-black body
(`fill.near`) and two strata bands all follow the terrain heightmap, the surface line
follows the profile and a carved crater, and the mobiles are drawn at 2.5× with a
64 px minimum body height and the gold rim copy on the sunlit side. The live-battle
screenshot `docs/playtest/battle.png` was regenerated and examined; B69's browser
probe measures the surface line against the profile and the depth-layer pixels.

**B73 is closed too** (2026-12-29): the ready room now offers a Cinder/Tide
team control with the player's own team selected, the `Team Cinder vs Team
Tide` line names the real teams, and the server's `room:team` decides every
change; the client sends a deterministic balance intent so two players can no
longer default to the same team, the ready room re-renders on server state,
and the battle name plate and results screen both show each player's team
(resolved from the last server `turn:state`; no server files edited). Verified
by B73.1–B73.5 including two real clients in headless Chromium.

**B74 is closed too** (2026-12-29): the player list is now the original's
list — one compact row per player (portrait silhouette, name, team plate, HP
bar, five delay cells) with your own delay an ABSOLUTE number and every
other player's a SIGNED RELATIVE value against it, coloured cool-signal
ahead / warm-ember behind, and the acting row marked `now`; the roster is
compacted so eight rows fit the turn-order panel's padded content box.
Verified by B74.1–B74.6 including the two live clients and an eight-player
mount in headless Chromium; `docs/playtest/battle.png` was regenerated and
re-examined.

**B47 is closed too** (2026-12-29): its criterion 7 (a live match reaches the
results screen) was re-proven in headless Chromium after B51 landed the
server's `result` event, and `boot.js` now passes that payload into the
mounted results screen.

**B53 (the client recovers on server restart) is closed** (2026-12-29): the
network layer now signals a post-join close as a named `CONNECTION_LOST` error
instead of returning silently, and the booted client reports `disconnected`
and opens a visible danger notice overlay ("Connection to the server was
lost. The match cannot continue.") — never freezing on stale state claiming
`connected`. Honest failure is chosen over reconnection because a server
restart discards the in-memory match; the notice module is preloaded so it
mounts even when the dead host also served the page. Proved in real headless
Chromium by `tests/b53-server-restart.test.mjs` (two clients in a live battle,
host killed and restarted, zero console errors/unhandled rejections).

**B64 (live items) is closed** (2026-12-29): the server issues every live
player an `Empower` starter item in `turn:state` (`item` + `items`), the HUD
renders it with a selectable item button, and using it on a shot applies
`shared/items.js`'s effect (delay term + power bonus) server-side and consumes
it (proved in real Chromium by `tests/b64-live-items.test.mjs`).

**B63 (the live wind) is closed** (2026-12-29): `server/server.js` owns a
seeded per-turn wind through `shared/wind.js` (`initialWind` at match start,
`advanceWind` each turn), transmits it in `turn:state.wind`, and passes it to
`createProjectile`; the HUD renders the server's wind verbatim (proved live in
Chromium by B43.2/B45.5 and by `tests/b63-wind.test.mjs`).

**B62 (the live power adapter) is closed** (2026-12-29): `server/server.js`
`resolveShot` converts the UI 0..100 percent through
`nativePower(percent, forceMaxFor(typeId))` before `createProjectile`, so a
live Bastion shot crosses the spawn gap and lands in the opponent's blast
radius (proved in a real headless Chromium probe: hit drops HP, miss deals
no damage). The B47 Sable plan and B51's self-splash tests were re-expressed
in percent under the adapter.

**B50 (the playtest sweep) is closed** (2026-12-29): after B52, B53, B56 and
B59–B67 landed, the probe was re-expressed against the fixed build (every
old-defect assertion became a real assertion: live hit/miss under B62,
per-turn wind under B63, Empower item use under B64, honest restart notice
under B53, hosted-tab exit notice under B52, and the B47 match plan in UI
percent). All 28 per-engine rows are PASS in Chromium, WebKit and Firefox and
all **31/31 matrix rows PASS** (`./scripts/playtest.sh` exits 0); the four
evidence screenshots were re-captured and re-examined YES — title, room,
battle (B67 fixed the HUD text collisions) and results — and `lobby.png` is
YES after B66 (PR #166), with B67 landed as PR #168. The hand-over bar fires.

**B68 (the battlefield is a level) is closed** (2026-12-29): every map's
terrain is generated in `shared/terrain.js` from its seed (`generateHeights`),
carried on `MAPS` as a non-flat, deterministic, distinct profile, used by the
server through `createTerrainForMap(mapId)` and by the renderer through
`buildRenderState`/the terrain frame; spawn placements stand on the generated
surface (`surfaceYAtColumn`), and craters remove the ground below them. Proved
by `tests/b68-battlefield-level.test.mjs`; the B45/B47 real-browser probes were
re-expressed for the level. Gate green 458/458.

**B70 (the turn window expires and the turn passes) is closed** (2026-12-29):
`Room.expireTurn()` pops the queue head, marks its turn consumed with the U6
`0xffffffff` sentinel (the per-round `consumed` flag B44 established, so the
HUD cell stays a sane number) and charges no additive delay; `GameServer.tick()`
passes the turn on the 400-tick expiry, advances turn and wind, emits no shot
and returns `turn:order` + `turn:state`; `createHostServer` runs the 20 Hz turn
clock (unref'd, cleared on close) and broadcasts the pass to both clients.
Proved by `tests/b70-turn-expiry.test.mjs` (server's own tick to expiry, live
host clock + two real WebSocket clients, client shell/HUD active-player check,
no shot, match continues, round-last tie). Gate green 488/488.

**B71 (you can move) is closed** (2026-12-29): `shared/movement.js` holds the
explicit adaptation constants (20 px step, 10 stamina, 100 budget per mobile,
10 px max climb, `spec.md` §11); `shared/protocol.js` adds the c2s `turn:move`
intent (eleventh message); `server/server.js` validates turns/edges/solid
ground/stamina in `moveIsLegal`, applies moves to the combatant position and
stamina without touching delay/order/turn, carries `x`/`y`/`stamina`/
`maxStamina` on `turn:state`, and launches shots from the moved position;
`client/app.js` renders the server's position and exposes `moveIntent`, and
`client/ui/hud.js` shows the stamina budget/readout. Proved by
`tests/b71-you-can-move.test.mjs`. Gate green 492/492.

**B72 (the weather happens) is closed** (2026-12-29): `server/server.js` now
owns the weather round through `shared/weather.js` — `startMatch()` seeds
round 1 from a per-match `weatherSeed`, `advanceTurn()` advances it once per
turn so a new round begins every `ROUND_LENGTH_TURNS` (2) turns with a
`FORECAST_LENGTH` (4) forecast, the forecast promotes its second entry to
active and appends a fresh weighted draw, `turn:state` carries the real
`weatherMask` and the forecast on each player row, and Nightsong's 8%-of-maxHp
heal takes effect when active. Per-map weights (`weatherWeightsForMap`) decide
the roll and the sequence is deterministic for a given seed. Proved by
`tests/b72-the-weather.test.mjs` (including a live headless-Chromium probe
`tests/browser/b72_probe.py` that reads the mounted forecast strip).

**B75 (a shot that leaves the map carves no crater) is closed** (2026-12-29):
`server/server.js` `resolveShot()` marks a trajectory that exits the world as
`landing.outOfBounds: true` with its raw exit point, sets `crater: null`, skips
the carve and the blast damage, and emits no `crater` event; in-bounds shots
still carve at the surface cell they hit (`outOfBounds: false`). Proved by
`tests/b75-shot-leaves-the-map.test.mjs` (off-map shot out to x > 1280 next to
an opponent deals no damage and leaves the terrain untouched; in-bounds shot
carves at its hit column/row); B49's live probe was updated to expect no
crater for the off-map shot.

**B78 (the definition of done is the playtest) is closed** (2026-12-29): the
bar watcher is now canonical in the repo at `ops/watchdog/mjolnir-bar-watch.sh`
(synced to `~/.hermes/scripts/` and drift-checked by the gate). It fires only
when the simulation conformance matrix (`docs/playtest/conformance-matrix.md`
and `conformance.json`) reports zero VIOLATION cells, the browser playtest
matrix (`docs/playtest/playtest-matrix.md` and `playtest.json`) reports zero
FALSE propositions, every gameplay verb is measured true (`playtest.json`
now carries the `verbs` map), both reports were computed against the deployed
tree, the deployed build equals `origin/main` and `scripts/health-check.sh`
(the drift alarm's own check) passes silently, and every gameplay bead is
closed. The notification carries the full deployed SHA and URL and says what
was played and by which harness; it is delivered once on the transition and
re-fires after a regression and re-meet. Proved by
`tests/b78-bar-watch.test.mjs` against fixture repositories, reports and a
live fixture host. Gate green.
**B79 (firing charges the shooter's delay) is closed** (2026-12-29):
`shared/delay.js` now computes the spec's `10 x (base + ((400 - timer)/20) x
perSecond + shotCost + itemTerm)` (`DELAY_SCALE`, whole-second timer term,
`delayIncrement`, saturating `addDelay`); cells start at `10 x baseDelay` and
`Room.applyShotDelay` ADDS the shot cost (timer seconds from `windowTick`), so
the shooter falls down the ascending order and a duel alternates;
`turn:state` displays the cell at the roster's /10 scale. The spec's §2 table
records the base reconciliation (table `baseDelay` 480-550, presets displayed,
cell stored x10). Proved by `tests/b79-firing-charges-the-shooters-delay.test.mjs`.

**B80 (the shot-type buttons do nothing) is closed** (2026-12-29): the battle
HUD's shot-type buttons are wired — clicking or keyboard-activating S1/S2/SS
calls `onShotSelect`, `client/boot.js` updates the selected shot and clamps
the aim into the selected shot's clamp, the HUD re-renders so the aim widget's
`data-shot`, clamp, true-angle band and false-angle penalty follow, and the
next Fire intent carries the selected shot to the server. Each button shows
the active mobile's table delay cost (bound from `shotDelayCost` in boot),
carries the selected state (`data-active`/`aria-pressed`) and is reachable by
Enter/Space. Proved by `tests/b80-shot-type-buttons.test.mjs` and the live
headless-Chromium probe `tests/browser/b80_probe.py` (each of the three
buttons clicked in a live match; the server-resolved shot follows). Gate green
522/522.

**B81 (the roster shows the table HP, not the real HP) is closed** (2026-12-29):
the battle HUD's roster now binds the server's fractional HP instead of
falling back to the mobile's table HP: `data-hp` carries the exact server HP,
the text (`aria-label`/`data-hp-display`) shows a whole number and the bar
uses the exact `hp / hpMax` fraction. The roster's delay is the server's
`turn:state` delay (non-zero). `client/app.js` `applyServerMessage` also
applies `battle:damage` damage hits to the shell players so the roster moves
on the damage frame as well as every `turn:state`. Proved by
`tests/b81-roster-server-hp.test.mjs` and the live headless-Chromium probe
`tests/browser/b81_probe.py` (a real hit drops both clients' rosters to the
server's HP). Gate green 526/526.

**B82 (the turn timer never counts down) is closed** (2026-12-29): the client
now runs the turn timer — `client/boot.js` advances a local tick by `TICK_HZ`
once per second while the battle is mounted and resets it to 0 whenever the
server's `turn:state` names a new turn or active slot; the HUD renders the
whole-second countdown (0:20 → 0:00) and a low-time warning state during the
final 5 seconds before expiry (the spec's tick-400 `data-warning` stays
exact). Proved by `tests/b82-turn-timer.test.mjs` and the live headless-Chromium
probe `tests/browser/b82_probe.py` (two clients watch the countdown decrease,
then reset on the new turn after a shot). Gate green 528/528.

**B83 (the damage formula is not the spec's) is closed** (2026-12-29):
`shared/damage.js` now implements spec.md §10 row 3's measured blast formula —
radius 25, components 20 and `20 / max(1, projectile+0xfe5)` (integer
division, summed per slot), strict `dx² + dy² < radius²` hit test, flag scale
`(radius × 7) / 10`, radius bump `radius / 5 + radius`; `projectileFieldFor`
and `directHitDamage` expose the per-mobile × shot direct-hit value and the
conformance matrix's §10 damage-formula cells report zero violations. Proved
by `tests/b83-damage-formula.test.mjs` (including the 16 × 3 table-driven
test); B62's hit shot and B47's flow fixture were re-expressed for the 25 px
measured radius.

**B84 (falling into a crater does not kill) is closed** (2026-12-29):
`shared/damage.js` now implements the spec's measured fall/drown rule (instant
dead state, no fall-damage number: `fallDamage()` is 0, `isOutOfWorld` and
`killByFall` carry the state), and `server/server.js` drops every living
combatant to the new surface after a crater carve (`fall` events in
`battle:damage`), kills outright with no damage number/score when the last
ground under its column is gone (`heights[col] >= rows`), and retires the dead
slot from the turn order; `client/boot.js` animates the fall over 20 frames
with `client/app.js` render overrides. Proved by
`tests/b84-fall-death.test.mjs` (including two live WebSocket clients) and
`tests/browser/b84_probe.py` in headless Chromium. The conformance matrix's
§10 row 6 cell now PASSes.

**B85 (the super shot has no lock) is closed** (2026-12-29):
`shared/damage.js` adds the measured-adaptation super-shot lock
(`SUPER_SHOT_LOCK_OWN_TURNS = 4`, `canFireShotWithSuperShotLock`,
`spendOwnTurnForSuperShotLock`, `isSuperShotLocked`); `server/server.js`
refuses `SS` while locked, arms 4 own turns after an SS, counts down on each
of the shooter's own shots or own timeout passes, and broadcasts `ssLock` on
every `turn:state` player row; `client/boot.js` stamps the lock onto the
roster rows and SS button for both clients. Proved by
`tests/b85-super-shot-lock.test.mjs` and the live two-client probe
`tests/browser/b85_probe.py`; the conformance matrix's §6 row-3 cell now
PASSes.
**B88 (the mobiles are unreadable) is closed** (2026-12-29): the nine weak
barrel shapes in `art/mobiles/*.json` were reshaped and rebuilt so every
mobile's hull and barrel are distinguishable (bore protrudes ≥ 7.5 px and is
≥ 25 px thick at the 2.5× draw scale); B69's 2.5× size (75–107 px tall) and
the sunlit rim copy stay, and the HUD's mobile name plate is now attached to
the active mobile (boot passes `mobileAnchor`; the plate sits 6 px above the
mobile with an ember stem). Proved by `tests/b88-mobiles-readable.test.mjs`
and the live headless-Chromium probe `tests/browser/b88_probe.py` (101/107 px
mobiles, measured barrels/rim/contrast, attached plate); `battle.png` was
regenerated and re-examined. Gate green 533/533.

**B86 (the stage hazards are in the table and not in the game) is closed**
(2026-12-29): `shared/stage.js` reads `weather.stageHazards` and exposes the
three hazard types (eight deterministic spawn slots each per map) and the
eight feature toggles; the Return toggle swaps two players on the matching
return pads (with a two-endpoint `return` event in `battle:damage`) and the
Wind toggle off keeps the stage calm, both asserted by
`tests/b86-stage-hazards.test.mjs` B86.2. `shared/protocol.js` adds the
twelfth message `room:stage` (`both`, `mapId` + `toggles`); the server
validates it before the match starts, rebuilds the chosen map's terrain and
broadcasts the authoritative stage, state and terrain; `client/boot.js`
mounts the stage screen (hazards + seven changeable toggles + the 11 map
buttons) inside the ready room's stage panel before the match starts.
Proved by B86.1–B86.5 and the live two-client headless-Chromium probe
`tests/browser/b86_probe.py`; the conformance matrix's §8.2 cells all PASS
(rows 1, 3, 4 and 8). Gate green 558/558.


**B87 (the spawn slot table's y is stale) is closed** (2026-12-29; row 3
re-closed 2026-12-30): `shared/terrain.js` regenerates each spawn slot's
`y` from the map's profile at the slot's lowest ground (the largest height
row in its `x_min..x_max` columns) and `assignSpawnPositions()` carries
`slot.y` verbatim instead of re-reading the surface at the placement's x,
so a placement's `y` equals its slot's `y` for every map, mode and player
count and the feet cell is solid terrain (`isSolid`) at every reachable x.
After B89 moved the renderer to the pack's ground anchor, `MOBILE_GROUND_OFFSET`
was removed: `surfaceYAtColumn` returns the surface row (`heights[col] * 10`)
and the placement's y IS that row, so the pack's treads land on the
surface (B99's simulation branch). Proved by `tests/b87-spawn-slots.test.mjs`
B87.1–B87.4; the conformance matrix's §9 row 7 cells are all PASS for
the eleven maps (1914 cells, 1876 PASS, 0 VIOLATION, 38 NOT ESTABLISHED).
Gate green 620/620.


**B94 (the game is a full screen) is closed** (2026-12-30): the page IS the
game. `client/stage.js` fits the fixed 1280 × 720 design stage to the
viewport (contain, centred, `fitStage`) via a CSS transform on `#stage`,
so the canvas, the ready room, the HUD and the menus share one scaled
coordinate space; `client/index.html`/`client/styles.css` make `html`,
`body`, `#app` fill the window with no scrollbar or card; the screen's
menu background is hoisted to a viewport-level `#menu-backdrop`
(`adoptMenuBackground`), its gradient square grows to the viewport diagonal
(`backdropBounds`), and its loops freeze during a battle so the canvas keeps
the frame budget; the canvas backing store is `cssWidth × devicePixelRatio`
(`backingStoreSize`) and re-rasterised on resize and on a dpr/zoom change,
with `client/render/canvas2d.js` drawing the 1280 × 720 design through that
scale; the `Fullscreen` setting is wired to the browser's Fullscreen API
(`client/fullscreen.js`, `client/ui/settings.js`) with the checkbox
following the browser's real state. Proved by
`tests/b94-full-screen.test.mjs` and the fail-closed headless-Chromium probe
`tests/browser/b94_probe.py` (geometry, background pixels, backing store at
dpr 1 and dpr 2, ready-room and HUD design boxes scaled at 1280×720,
1440×900, 1920×1080 and 1280×1600, and the live fullscreen toggle); the
four screenshots are committed (`docs/playtest/b94-*.png`) and examined in
`screenshot-verdicts.md`. B45/B46's probes now measure the design frame at
1280 × 720 (the fitted sizes are B94's own probe). Gate green 584/584.


**B95 (the gradient's colours transition in a loop) is closed**
(2026-12-30): the menu background's gradient colours now drift stop by stop
and loop. `art/src/ui/menuBackground.js` adds a second static gradient layer
(`data-layer="gradient-shift"`) carrying the next palette set
(plum/clay/dusk) at the design's same 160deg and 20/52/80 positions; it
cross-fades over the base gradient (dusk/plum/clay) via the CSS keyframes
`mjolnir-gradient-colours` (opacity 0 → 1 → 0 at 0/50/100 %, ease-in-out,
32 s, named `--mjolnir-motion-gradient-colours` / `MOTION_TIMINGS.gradientColours`),
in step with the existing 48 s rotation. Every menu — title, credits,
server select, lobby, ready room, shop, settings, results and help — renders
the one `createMenuBackground` system; reduced motion (media query and the
in-game setting) and `.is-still` hold the base colours (shift animation none,
opacity 0). CSS-driven only; B94's battle backdrop freeze also stops the
shift layer. Proved by `tests/b95-gradient-colours.test.mjs` and the
fail-closed `tests/browser/b95_probe.py` in chromium, webkit and firefox
(running CSSAnimation, background pixel colour change between two moments
mean Δ 16.9 / max Δ 34.0, seamless wrap Δ ≤ 0.67, reduced motion still at
the base set); `docs/playtest/b95-colours-a.png` / `b95-colours-b.png` are
committed and examined in `screenshot-verdicts.md`. Gate green.

**B96 (the character select tints the background) is closed** (2026-12-30):
picking a mobile in the ready room tints the menu background with that
mobile's own `accent.mobile.<id>` token, read from the art data
(`mobile.accentToken`) and resolved from the palette — no second colour copy
in the UI. `art/src/ui/menuBackground.js` adds a `[data-layer="tint"]` layer
(`background-color: var(--mjolnir-tint-color); opacity: var(--mjolnir-tint-strength)`,
transparent by default) with a CSS transition on the named 0.3 s timing
(`--mjolnir-motion-tint`, `MOTION_TIMINGS.tint`); `client/ui/readyRoom.js`
sets those two custom properties from the LOCAL player's server typeId
(strength 0.32) and adds the design's Random choice (emits the actually
chosen typeId, whose reply then drives the tint). `client/stage.js` carries
the tint properties onto the persistent hoisted background so the transition
animates across re-renders. Panels, text and buttons keep their palette
colours; WCAG AA 4.5:1 is asserted for the text on the tinted panels across
all 16 accents, gradient stops and pattern ink. Proved by
`tests/b96-tint-background.test.mjs` and the fail-closed browser probe
`tests/browser/b96_probe.py` (computed tint colour equals the picked mobile's
accent on two independent clients; 9 intermediate computed colours over the
0.3 s ease; Random tints with the actual pick; panel styles unchanged; the
screenshot pair differs mean Δ 34.2). `docs/playtest/b96-ready-room-a.png` /
`b96-ready-room-b.png` committed and examined in `screenshot-verdicts.md`.
Gate green.

**B40 (the complete UI) is re-closed** (2026-12-30): its MANUAL criterion 3
was reopened on 2026-12-28 against the B40-band title frame (five flat sky
bands and three flat ridge rectangles). That frame was replaced by B43 and
then rebuilt by B55 on the 2026-12-29 design of record (style-bible §0), so
the title screen now shows one smooth dusk→plum→clay gradient with the
drifting next colour set and hammer watermark tile, two shaped near-black
character silhouettes flanking the panel with their hard lit drop-shadow
copies, the whole six-item menu, and the accent used once (Play); the
interface's sun/coral action buttons are the two action accents §0
authorises. `docs/playtest/title.png` was regenerated from the live client
in headless Chromium and re-judged PASS in `screenshot-verdicts.md`; `B40.3`
now pins the smooth gradient, drift and tile layers, zero flat sky bands and
the silhouettes' design boxes, alongside the B43/B59 browser pixel and
pointer probes. No human visual judgment is claimed. Gate green.

**B97 (the keyboard plays the game) is closed** (2026-12-30): the eight
advertised bindings — aim left/right, power up/down, fire, chat, help and
pause — act from anywhere without clicking first. `client/ui/keyboard.js` is
the global dispatcher: it reads the one binding list (`CONTROL_DEFS` /
`bindingList` in `art/src/ui/preferences.js`) fresh on every keydown so a
rebind takes effect at once, ignores text-entry targets (input / textarea /
select / contenteditable / textbox), Ctrl/⌘/Alt chords and already-claimed
events (event.defaultPrevented). `client/boot.js` wires it through guarded
dynamic imports: arrows/power mutate the local aim then re-sync and redraw;
Enter builds the same `turn:shot` intent through `validateAim` +
`createMessage` and sends it through `battleHandlers.onFire`; chat opens the
chat overlay and focuses its input; help opens the Help screen from the
title and the overlay elsewhere; Escape closes any overlay, opens pause in
battle, and goes back on menus. The Settings Controls panel now renders and
edits the same eight bindings from `bindingList` (B56's
unit/probe/browser assertions and design doc §8.8 updated in-commit), and
Help reads the passed settings. The battle controls show their key hints
from the same list (controls-row buttons carry aria-keyshortcuts + `<kbd>`
hints; an aim/power/fire hint strip sits in the free gap between the top
panels). Overlay Escape handlers preventDefault so the dispatcher never
double-handles. Proved by `tests/b97-keyboard-plays-game.test.mjs` and the
fail-closed `tests/browser/b97_probe.py`, which sends NO pointer events:
Tab/Enter/Space walk title → Help → Settings → Play → Ready → battle,
arrows aim, Enter fires and the server resolves the shot, a typed "f" in the
name field/chat box does not fire, Ctrl/⌘/Alt do nothing, Help opens over
the battle without leaving it, Escape closes/pauses correctly, and rebinding
fire→F / aimLeft→J acts at once with Help showing the new keys. The existing
pointer playtests stay green. Gate green.

**B99 (the mobile's feet land on the surface) is closed** (2026-12-30):
B87.3's preferred branch had already landed on main via the logic lane
(PR #244): `MOBILE_GROUND_OFFSET` is removed from `shared/terrain.js`, so
`surfaceYAtColumn` returns `heights[col] * 10` and the renderer's pack
ground anchor (105, 128) lands the bottom of the treads on the placement's
y — the surface row. B99 verifies it for all 16 mobiles × 11 maps × 4
modes in `tests/b99-mobiles-feet.test.mjs` B99.1, corrects the stale B99
comment in `client/render/canvas2d.js`, and proves the live pixels with the
fail-closed `tests/browser/b99_probe.py`: on a live two-client match both
mobiles have gap 0 (Bastion 430=430, Sweep 460=460), near-black tread pixels
sit at the surface line rows (`surfaceY-1`/`-2`: 135/138 and 73/75 px), and
the drop shadow sits behind (362/434 px). `docs/playtest/b99-feet.png`
(810×555 3× crop around Bastion) is committed and its verdict recorded in
`screenshot-verdicts.md`. No human visual judgment is claimed. Gate green.

**B104 (the scenes' baked layers and their depth) is closed** (2026-12-30):
the scene system B118–B124 are built on has landed. `art/src/scenes/` now
holds the six level scene descriptors (`sunset-dock`, `moonlit-jungle`,
`glacier`, `lava-cavern`, `toxic-swamp`, `neon-dusk`), the Warden slot and
the prop recipe/anchoring helper; `sceneFor(id)` resolves a scene by its id
and `client/render/canvas2d.js` carries the resolved scene in the frame.
Depth of field is a **bake**, not a filter: `client/render/bake.js` draws
the far and front layers at 1/3 (587×240) and the middle static part at
1/2 (880×360), caches them per theme id, and `init()` upscales each once
per theme into a 1760×720 layer cache (240 px left offset) and blits it
1:1; at time 0 the static stack is composited into background and
front-frame 1280×720 caches so the per-frame cost is one opaque blit + the
playfield + one alpha blit (16.7 ms in headless Chromium; animated frames
use the layer caches). No `ctx.filter`/blur appears in the renderer. The backlight
haze is a gradient in the theme's **sun** colour, y 340→620, alpha 0→0.28
(Glacier 0.13), drawn between the middle layer and the playfield; the
ground's rim line is a 2 px alpha-0.4 stroke in the theme's **shadow**
colour along the heightmap surface (drawn under the key-light lit rim so
B36/B69 stay intact) and follows a crater; surface props are anchored to a
terrain column with that column's height and drop when a crater changes
it, and no scenery is solid. The front frame fades to 25 % while a shot is
above mid-height (y < 360), near the sides (x < 180 or x > 1100), or the
Warden is firing, otherwise stays opaque; Reduce motion (the setting and
the media query) freezes ambient loops and camera drift while shots still
play. Proved by `tests/b104-baked-layers-depth.test.mjs` (10/10) and the
green gate.

**B103 (the mobile tilts with the ground) is closed** (2026-12-30): the
battle renderer rotates every mobile's whole rig — mobility, barrel, body,
accents, seam and shadow — about the pack's ground anchor `(105,128)` by
the shared B102 `groundTiltRadians(heights, x)` (the same heightmap and
function the server launches with). `client/render/canvas2d.js` emits a
`worldTilt` transform on each rig command, applied after `at` and before
the facing mirror so the world tilt is never negated by facing (the anchor
is the pack viewBox's mirror-invariant centre). The drop shadow's offset
stays `+2.5,−2.5` in screen space (outer `at`) in the theme's shadow
colour; the barrel's aim is in the player's frame and composes with the
tilt so the drawn barrel's world angle equals the server's reported launch
angle for both facings; the tilt is recomputed from the current heightmap
and x after a walk, a crater and a fall; and the transformed ground anchor
/ ground line stay on the surface row on a slope. Proved by
`tests/b103-mobile-tilts-with-the-ground.test.mjs` (7/7) and the green
gate; B36/B45.5/B46.4/B58.4/B69.4/B89 stay green and untweaked.

**B115 (the power charges while you hold, and the release fires) is closed**
(2026-12-30): the shot's power is now charged, not clicked. `client/ui/aim.js`
exports the one named rate `CHARGE_RATE = 50` %/s (20 ms per percent,
`chargePowerAfter`), creates the 16 ms charge loop anchored at
`holdStartMs`, and `endHold()` fires at the power the bar displayed on that
frame (the last-ticked value, never a clock re-read); the bar carries the
original's 25 / 50 / 75 % section marks and the yellow (`accent.neutral`)
last-power slit, which moves to each fired power. The "click a spot on the
power track" gesture (`pointerToPower` and the track's pointer listeners) is
gone. `client/ui/hud.js` passes the hold anchor and exposes the live aim
widget; `client/boot.js` anchors a hold on the Fire button (pointerdown) and
the fire key (keydown, repeat ignored), and releases on the matching
keyup/pointerup (`fireRelease` in `client/ui/keyboard.js`) so the intent's
power is the bar's displayed power; the turn clock is untouched. The server
still owns the shot: `turn:shot` carries the charged percent, the existing
`nativePower` clamp holds over-maximum (150 %) to native max and negative
powers to native P 1, and the server resolves the shot. Every browser probe
that set a power by clicking/dragging the track now charges with the shot
key (controlled clock to `power * 20 ms`), including the new
`tests/browser/b115_probe.py` (real browser: smooth cap, timer running,
frame-value release at a known power, slit, pointer Fire hold/release).
Proved by `tests/b115-power-charges.test.mjs` (7/7) and the green gate.

**B116 (the in-match keys are the original's) is closed** (2026-12-30): the
in-battle defaults are now the original's — **Space** charges and shoots
(B115's hold/release), **↑/↓** move the angle by 1° (ours; clamped by the
mobile's clamp, true-angle band shown), **←/→** face the mobile and move it
within the movement bar (server-owned `turn:move`; the direction also sets
the server's facing and `turn:state` carries it so the rendered mobile and
the launched shell agree), **F1–F6** use the six item slots through the
existing `onItemSelect` path, and **Esc** opens the battle option menu/pause
overlay (B117 builds the full option menu). Chat (T), help (H) and pause
(Esc) stay ours. The two ours-only bindings (`aimLeft`/`aimRight`,
`powerUp`/`powerDown`) are removed; the one rebindable `CONTROL_DEFS` list
now has 14 actions read by Help, Settings and the dispatcher, and
`KEY_BINDING_ACTIONS` is derived from it. F11 is left to the browser and
labelled in Help and spec.md §4.1; a declined keyup (`fireRelease` outside
battle) no longer preventDefaults Space on a focused button. Proved by
`tests/b116-original-keys.test.mjs` (4/4) and the updated keyboard-only
`tests/browser/b97_probe.py` / B97 tests; the green gate.

**B117 (the shooting mode is a setting, and you change it mid-battle) is
closed** (2026-12-30): the battle's pause overlay is now the original's
**option menu** (`data-role="option-menu"`, `overlay === "pause"`), opened
by Esc or the new top-left Options button (`data-role="open-options"` at
24,112). It carries the shooting mode (Slice / Sniper / Dragshot, persisted
in the settings store, default Slice), the mouse's aim speed (1..10,
default 10 = the existing 1:1 pointer mapping), the music/effect volumes,
the background toggle and a gated quit (`QUIT_RULES`: unlocks at turn 3 —
ours — and costs 100 gold per teammate, shown and gated; no wallet ledger
in the match protocol). The mode is visible in the battle
(`data-role="shooting-mode"` + `data-shooting-mode` on the aim widget):
**Slice** is B115's hold/charge/release; **Sniper** adds the grey
(`scene.weatheredLight`) slider mark dragged along the clamp track to
centre the aim while the power still charges; **Dragshot** draws the power
with press-drag-right on the power track (release fires; a full drag fires
by itself at 100 %; Space does not charge). Changing the mode (or opening
the overlay) ends a charge in progress via `cancelHold`, and `releaseHold`
requires an active hold anchor. The server is untouched — the mode never
reaches it; the `turn:shot` intent still carries only the angle and power.
Proved by `tests/b117-shooting-modes.test.mjs` (6/6), the real-browser
`tests/browser/b117_probe.py` and the green gate.

**B118 (the sunset dock scene) is closed** (2026-12-31): the Sunset dock —
the harbor at golden hour, one of the designer's six levels — is now a real
scene (`art/src/scenes/sunset-dock.js`, selected by theme: Hollow and
Hero's Shore): a far layer (low ridge and three harbour cranes — mast, jib
and two guy cables), the middle static layer (quay wall, three moored boats
with masts, sails and awnings, and a piling frame with a hanging cargo
crate), a live layer on named `MOTION_TIMINGS` loops (seven turning sun
rays, a shimmering band of 34 reflection dashes on the water, the swinging
cargo crate and its cable, five crossing gulls and slow drifting motes —
sunRays 41.89 s, dockReflection 3.14 s, crateSwing 6.98 s, gullsCross
42.86 s, gullFlap 1.26 s, lanternSway 4.83 s, dockMotes 116.67 s), the
front frame (overhead cables, right-edge mast with rungs, left netting) and
two lanterns whose glow is a radial gradient fill. The renderer draws any
scene carrying `buildFar` through `sceneWithArt` and carries no hex
literal (B90's rule holds); the props (`piling-lamp` ×3, `mooring-post` ×3)
sit on terrain columns and vanish when carved (B104); Reduce motion freezes
every dock loop while the shot still flies and the front frame still fades.
Proved by `tests/b118-sunset-dock-scene.test.mjs` (9/9) and the real-browser
`tests/browser/b118_probe.py` (fail-closed) — silhouette-against-sky
contrast 3.55:1 ≥ 2.5, the 1280×720 capture and side-by-side mockup
committed — and the green gate.

**B119 (the moonlit jungle scene) is closed** (2026-12-31): the Moonlit
jungle — the moonlit canopy with the half-buried stone idol, one of the
designer's six levels — is now a real scene (`art/src/scenes/moonlit-jungle.js`,
selected by theme: Harbour Town): a far layer (low ridge and a band of tree
crowns in `theme.hills`), the middle static layer (three great trunks with
branches, the canopy leaf band, the half-buried idol with its moss and
undergrowth flecks), a live layer on named `MOTION_TIMINGS` loops (the
idol's eyes wake and dim — a pulsing `theme.shadow` glow over each eye bar,
11 swaying vines, the pair of eyes blinking in the brush, 34 drifting,
pulsing fireflies above the ground line and below shot brightness —
idolGlow 8.98 s, vineSway 7.85 s, eyeBlink 7 s, fireflyPulse 4.19 s), and
the front frame (six oversized fern fronds in all four corners). The
renderer carries no hex literal for the level (B90's rule holds) and stays
scene-generic (`sceneWithArt`); the props are six grass tufts on terrain
columns that vanish when carved (B104); Reduce motion freezes every jungle
loop while the shot still flies and the front frame still fades. Proved by
`tests/b119-moonlit-jungle-scene.test.mjs` (9/9) and the real-browser
`tests/browser/b119_probe.py` (fail-closed) — the 1280×720 capture and the
side-by-side with `level-2.png` committed — and the green gate (B117.6's
pre-existing live-browser timeout decided and recorded in the scorecard).

**B03 and B10 can start on the same day.** That is the parallel work Kyle
asked for.

**B112 (the Warden's rules) is closed** (2026-12-31): the Warden is now
the `warden` weather effect's rule, decided on the server and played back
by the client. `shared/warden.js` carries the original's four answers with
the recorded disagreement intact: a shot that hits the land or a player
inside the map fires at the point of impact (a shot leaving the map does
not); the satellite's level rises from the damage its own beam has dealt
(shell damage does not count) through the six thresholds 0–200 / 201–700 /
701–1800 / 1801–3900 / 3901–6800 / 6801+, with the Authoritative Study's
100/160/220/300/400/550 per hit (the FAQ's 150/175/200/250/275/300 stays
recorded beside it); the beam reaches whatever is in the way — team-mates
and the shooter included — stops at the first mobile or solid ground,
carves a 42 px hole through `carveCrater`, and lasts the player count at
match start; its level is shown next to the satellite in the sky. The
server emits the `warden` event (the B124 playback contract `{target,
hitPoint, duration}` plus level/damage/hits), applies damage through
`shared/damage.js`, and the client plays the event back after the shell's
flight. Proved by `tests/b112-wardens-rules.test.mjs` (12/12), the
conformance matrix's Warden family (20/20 PASS, zero violations) and the
green gate.

**B124 (the Warden) is closed** (2026-12-31): the Warden — the designer's
sky satellite, a winged hex core with a downward spike, one chassis at
1.25 dressed for all six themes (dock sails/lamps, jungle horns/vines,
glacier crystals, lava furnace pods/chains, swamp dripping tanks, neon
antennae/spinning halo) — is now `art/src/scenes/warden.js`, drawn on the
playfield at parallax 1 (never behind the terrain) in the theme's generated
`wardenBeam` colour. Its idle (y ≈ 135, x drifts 410 → 870, small scanning
tilt) runs on named motion timings; its strike plays the server's event
contract (`target`, `hitPoint`, `duration`) through a 0.9 s turn with a
dotted sight line and charge, then a `duration` beam (design 0.45 s) whose
spike follows the beam while hanging dressings stay gravity-down. The old
decorative `SATELLITE` / `SATELLITE_BEAM` are gone from `stage-art.js` and
the far layer; the front frame fades to 25 % while the Warden fires; Reduce
motion freezes the idle and ambient loops while the strike still plays.
Proved by `tests/b124-warden.test.mjs` (10/10) and the fail-closed
headless-Chromium `tests/browser/b124_probe.py` with the committed strike
capture and six-dressing contact sheet — and the green gate. B112 owns the
server's Warden rules.

**B123 (the neon dusk scene) is closed** (2026-12-31): the Neon dusk — the
rooftops against a striped retro sun, one of the designer's six levels — is
now a real scene (`art/src/scenes/neon-dusk.js`, selected by theme: Skyline
and Starfall): a far horizon ridge in `theme.hills` behind the skyline of
28 towers with 13 aerials (`scene.neonTower`), the middle static layer of 14
nearer rooftops with steps, the monorail track, the ring mast and six street
posts, a live layer on named `MOTION_TIMINGS` loops (110 windows switching on
and off while dimmed to 55 %, the four-car monorail crossing, the neon ring
stuttering with its painted glow, the falling star, 28 pink air motes —
windowSwitch 15.71 s, monorailCross 13.68 s, neonRing 5 s with 0.12 s
stutter, starFall 4 s with 0.7 s span, neonMotes 77.78 s), the front frame
(four sagging cables, fire-escape landings, street lamp) and the props
(2 aerials, 10 short rails on terrain columns that vanish when carved).
The renderer stays scene-generic and carries no hex literal; the six new
scene tokens go to `art/palette.json`; the scenery's fully-saturated pixels
stay below the players' accents (1,725 visible vs 8,878 on a full 4v4
frame); the star reads 4.11:1 against the sky in the real browser; Reduce
motion freezes every loop while the shot still flies and the front frame
still fades. Proved by `tests/b123-neon-dusk-scene.test.mjs` (9/9) and the
real-browser `tests/browser/b123_probe.py` (fail-closed) — the 1280×720
capture and side-by-side mockup committed — and the green gate.

**B129 (the client knows which player it is) is closed** (2026-12-31): the
server now addresses each client's copy of `turn:state` with `you` — the
player id its `room:join` assigned — and the client reads its identity from
that field instead of the old join-order/slot guess. The aim widget and the
Fire button are live only while the server's active slot is the client's own
player slot: off-turn the aim is inert to pointer, arrow keys and drag, Fire
is `disabled` and plainly marked "Not your turn", and the aim widget carries
a visible "Your turn"/"Not your turn" marker; the turn-order roster marks the
local player's row `data-self="true"` with a visible "you" tag. Proved by
`tests/b129-local-player.test.mjs` (6/6, including the fail-closed real
two-browser `tests/browser/b129_probe.py`: two contexts in one match, the
non-active client's controls are inert, the active client aims and fires and
the server resolves 45°/33 %, then the roles swap on the next turn) and the
green gate. B137 (infra, depends on B129) carries the full-match two-browser
proof end to end.

**B137 (a real two-browser match proves the whole flow) is closed**
(2026-12-31): `tests/browser/b137_probe.py` drives two independent Chromium
contexts into one room — each picks a different mobile with a real click,
both ready and the match starts — then plays the whole flow with real input:
both players aim with the pointer and fire a Space charge/release, an item
(Empower) is used and consumed, the off-turn client is inert to real
pointer/keyboard/Fire input and the roles swap, a turn times out on its own
(the real 20 s window, 0:20 → 0:01, 0 intents, 0 shots), the moon panel and
weather forecast strip are read against the server's forecast/mask, and the
match reaches a result (a fall out of the world → `last-standing` winner,
scores, gold, rule; both results screens carry it). Every shot reads the
server's `battle:damage` frames — landing, flight path, damage hits, crater
frames, the shared-`carveCrater` terrain heights, falls — and asserts the two
clients agree. `--runs 3` plays three consecutive matches with the identical
12-shot sequence (committed at `docs/playtest/b137-two-browser-match.json`);
a failure names the failed step. The bar's playtest matrix carries the
measured **P46** row (46 propositions — 44 TRUE, 0 FALSE, 2 NOT ESTABLISHED).
Proved by `tests/b137-two-browser-match.test.mjs` (4/4, including a live
probe run and the fail-closed step-naming check) and the green gate.

**B138 (the matrices carry a row for each of Kyle's new bars) is closed**
(2027-01-01): the browser playtest matrix gained **P47–P55** (phase 8b,
`phase_interface`) — the walk animation (b132), the in-game menu covering the
game screen (b130), the in-game screen filling the window at five sizes
(b131), the angle readout's band colour (b133), the character-select tint
(b134), the six level scenes' parallax/animated backgrounds (P52) and their
particles and lighting with Reduce motion (P53) (b135), the icon HUD and
power gauge (b136), and the two-browser turn ownership (b129) — each measured
by the bead's own real-browser probe; the regenerated report is 55
propositions — 53 TRUE, 0 FALSE, 2 NOT ESTABLISHED (P46 is now required and
named by the bar too), and P10's overlap check now uses rendered text rects
(Range.getClientRects). The conformance matrix gained three **Interface**
families — the angle readout's band colour (96 cells), the character-select
tint (19) and the battle frame's geometry (20) — citing six new §12.1 spec
rows with Prov/Verdict `ours`: 2126 cells, 2088 PASS, 0 VIOLATION, 38 NOT
ESTABLISHED. The bar watcher derives its notification from P46–P55 and the
three families, pinned by `tests/b78-bar-watch.test.mjs` B78.6/B78.10 and
`tests/b138-matrices-carry-new-bars.test.mjs`.

**B146 (the mock-up and the game are compared) is closed**
(2027-01-02): `tests/browser/b146_compare.py` renders the committed
mock-up at `#level-N` under `prefers-reduced-motion: reduce` (emulated
before navigation, screenshot before canvas read, deterministic `still`
frame) and the real game at that level's map, both at 1280x720, and
compares them against the eleven committed reference frames
`docs/design/mockups/2027-01-01-level-mockups/level-N.png`: the full
11-column identity matrix (own mock-up strictly nearest), the mean
per-channel frame distance against the calibrated threshold (18.44,
calibrated from level 7 Wyrmspire's measured 18.4373 and below the nearest
wrong-level 18.77), and the sky-band row medians read off both images. Each
comparison writes a 2560x720 side-by-side PNG to `docs/playtest/` and prints
the numbers; a red comparison names the level and how far off it is, and a
missing Chromium exits non-zero with no JSON. The harness is in the gate via
`tests/b146-mock-vs-game.test.mjs` (green calibrated level 7 + landed level
1 + red level 8 + fail-closed launch); the level beads add their level to
`enabledLevels` and must meet the calibrated threshold.

**B150 (Hollow is the moonlit jungle) is closed**
(2027-01-02): `art/src/scenes/moonlit-jungle.js` now ports the revised
2027-01-01 mock-up level #1 (object L[1] with the V2 Hollow override): the
deep teal ridge and low bushes, three rooted trees, the canopy band, the
three temple steps and carved head with vines down its cheeks, the idol's
waking eyes, swaying vines, blinking brush eyes, the mock-up's 34 pulsing
fireflies, the six oversized fern fronds in all four corners, the sun at
[330, 190, 70], and the five-blade grass-tuft props on every third column
(42 columns, each vanishing when its column is carved). The mock-up's
radial glows are painted as concentric discs (B58), the sky halo as ten
and eight discs and the sun-backed night backdrop as one `scene.jungleBackdrop`
token under the global amber haze. The B146 harness enables level 1 and
measures its frame distance **17.7492** against the calibrated 18.44, own
mock-up nearest with margin 15.27; the side-by-side is committed at
`docs/playtest/b146-level-1-vs-mockup.png`. Proved by
`tests/b150-hollow-is-the-moonlit-jungle.test.mjs` (6/6), B119's updated
scene suite and the B146 harness row; the B90/B141 sky probes sample the
revised canopy's clear column (x=750) and B90 samples the three sky rows
below the canopy.

**B151 (Harbour Town is the sunset dock) is closed**
(2027-01-02): `art/src/scenes/sunset-dock.js` now ports the revised
2027-01-01 mock-up level #2 (object L[0] with the V2 Harbour Town override
and the −55 px hero lift): the low ridge and two depths of cranes, the
varied boats (one sailing boat, two working boats), the lighthouse with
its lit lamp room, the real crane jib with head-block/stays/rungs, the
30-dash gold reflection, swinging crate and five gulls, the two overhead
ropes, piling mast and swaying lanterns (no netting, no sun rays), the
warm gold 40-mote air, the sun at [900, 520, 75], and 70 pilings-with-a-lamp
/ short mooring posts on their own columns. The lantern glow is painted as
three translucent discs and the front-frame renderer keeps a command's own
alpha; the lower-sky/quay/ink tokens compensate the global amber haze and
the scene layers carry the committed reference frame's camera-pan offsets.
The B146 harness enables level 2 and measures its frame distance
**17.6148** against the calibrated 18.44, own mock-up nearest with margin
36.21; the side-by-side is committed at
`docs/playtest/b146-level-2-vs-mockup.png`. Proved by
`tests/b151-harbour-town-is-the-sunset-dock.test.mjs` (6/6), B118's updated
scene suite and the B146 harness row.

**B152 (Serenity is the glacier) is closed**
(2027-01-02): `art/src/scenes/glacier.js` now ports the revised
2027-01-01 mock-up level #3 (object L[2] with the V2 Serenity override and
the −105 px hero lift): the pale ridge and painted sky halo, the ice-shelf
ridge and berg with the whale frozen INSIDE it at α .5, its eye, two
highlights and two quadratic crack lines, three dark ice spikes, the three
rolling aurora ribbons painted as 160 wash columns each, the 1.5 s glint
sweep over the whale, the two corner overhangs with 13 icicles each
(longest at the edges) and broken corner walls, the 18 shard props on the
i%7 == 0 grid, the two-depth snow air and the sun at [1040, 170, 42]. The
layers carry the reference frame's camera-pan offsets and Serenity's
terrain uses the repo's real generated map profile (`art/terrain/maps/
serenity.json`), which had been left behind in `shared/terrain.js`; the
B148.6 Serenity hash follows that real profile while the other ten maps
are unchanged. The B146 harness enables level 3 and measures its frame
distance **16.4236** against the calibrated 18.44, own mock-up nearest
with margin 27.30; the side-by-side is committed at
`docs/playtest/b146-level-3-vs-mockup.png`. Proved by
`tests/b152-serenity-is-the-glacier.test.mjs` (6/6), B120's updated scene
suite and the B146 harness row; the B141/B90 sky probes check glacier's
clear y=20 row because the revised aurora/berg cover the old x=400 rows.

**B153 (Skyline is the neon dusk) is closed**
(2027-01-02): `art/src/scenes/neon-dusk.js` now ports the revised
2027-01-01 mock-up level #4 (object L[5] with the V3 Skyline live wrapper):
the 28-tower far skyline with 13 aerials, the painted sun halo, the 14
nearer rooftop blocks with steps, the rooftop billboard replacing the
floating ring (posts, board, stuttering pink circle and cyan zigzag), the
skyline washes, the 110 switching windows (dimmed 55%), the four-car
monorail, the falling star, the four sagging front cables and right
mast/street lamp, the 21 aerial props on the i%6 == 0 grid, the 28 pink
air motes and the sun at [640, 470, 130]. The layers carry the reference
frame's camera-pan offsets and Skyline's terrain uses the repo's real
generated map profile (`art/terrain/maps/skyline.js`); the B148.6 Skyline
hash follows it while the other ten maps stay unchanged. The B146 harness
enables level 4 and measures its frame distance **17.4582** against the
calibrated 18.44, own mock-up nearest with margin 16.42; the side-by-side
is committed at `docs/playtest/b146-level-4-vs-mockup.png`. Proved by
`tests/b153-skyline-is-the-neon-dusk.test.mjs` (6/6), B123's updated scene
suite and the B146 harness row; the B141/B90 probes sample neon-dusk at
x=1270 clear of the painted sun halo.

**B154 (Hero's Shore is the rosewreck shore) is closed**
(2027-01-02): `art/src/scenes/rosewreck-shore.js` ports the 2027-01-01
mock-up level #5 (object L[6]): the rose hills ridge and sea-teal
headland with the painted sun halo, the sea-teal band and wrecked sailing
ship (hull, seven bare ribs, keel, leaning mast), five rows of rolling
foam crests, the two leaning palms framing both sides, the 16 shard props
on the i%8 == 0 grid, the 25 pale-rose air motes and the sun at
[620, 480, 80]. The layers carry the reference frame's camera-pan offsets
and Hero's Shore's terrain uses the repo's real generated map profile;
the B148.6 Hero's Shore hash follows it while the other ten maps stay
unchanged. The B146 harness enables level 5: frame distance **16.2412**
against 18.44, own mock-up nearest with margin 35.28, side-by-side at
`docs/playtest/b146-level-5-vs-mockup.png`; the auxiliary sky-band row
y=140 is the mock's always-drawn Warden and is recorded expected-false.
Proved by `tests/b154-heros-shore-is-the-rosewreck-shore.test.mjs` (6/6)
and the B146 harness row.

**B155 (Deeproot is the toxic swamp) is closed**
(2027-01-02): `art/src/scenes/toxic-swamp.js` ports the 2027-01-01
mock-up level #6 (object L[4] with the V2 Deeproot override): the moss
ridge and drowned trunks with the painted sun halo, the two lantern
mangroves with the boughs and three hanging lantern pods, the stilted
tank with the outflow pipe draining it, the 29 canopy dots, the static
pour and pool glow, the 27 fog glows at three depths behind the terrain,
the twisted roots-and-reeds front frame leaving the top centre open, the
32 bent-reed props on the i%4 == 0 grid, the 30 acid-green air motes and
the sun at [880, 230, 60]. The layers carry the reference frame's
camera-pan offsets and Deeproot's terrain uses the repo's real generated
map profile; the B148.6 Deeproot hash follows it while the other ten maps
stay unchanged. The B146 harness enables level 6: frame distance
**12.1355** against 18.44, own mock-up nearest with margin 25.68,
side-by-side at `docs/playtest/b146-level-6-vs-mockup.png`. Proved by
`tests/b155-deeproot-is-the-toxic-swamp.test.mjs` (6/6) and the B146
harness row.

**B162 (the watchdog sync never installs a branch's copy) is closed**
(2027-01-02): `scripts/sync-watchdog.sh` now resolves its canonical source
once before touching the deployed path — `origin/main` when it resolves,
else only a local repo with no `origin` remote that is on `main` — and
refuses loudly (naming the branch) rather than installing a branch's
`ops/watchdog/` copy when `origin/main` cannot be resolved. `--check` shares
the same preflight and source, install creates the destination directory and
fails closed on an install error, and the gate's watchdog drift stage is
unchanged. Proved by the hermetic fixture tests `tests/b162-watchdog-sync.test.mjs`.

---

## 10. What is deliberately last

- **The bot.** It is not in the index. A bot is the cheapest way to test a
  ruleset and it should exist before P8 — but it is a bead to add, not a
  pillar. Add it when P3 lands and the turn loop is proven.
- **The 3D renderer.** `?renderer=three` is a may, not a must. Canvas 2D is
  the product. If time runs short, the 3D renderer is cut, not the art.
- **Gold and cosmetics economy.** P6 is a whole phase and it is the most
  cuttable. The game is playable without it.