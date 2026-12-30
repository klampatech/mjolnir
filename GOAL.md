# GOAL — Mjölnir

*A brief for the next session. Read this before touching anything.*

---

## 1. The goal, in one paragraph

Build a **browser-native, zero-friction, server-hosted artillery game** whose
**ruleset is a faithful reconstruction of Thor's Hammer** (Softnyx; Korean open
beta **28 May 2002**, international release 2003) — its aim and power model, its
**delay economy** and turn ordering, wind, weather, items, terrain destruction,
the three shot types and the super shot — with **100 % original art, audio,
code, character names, item names, map designs and interface**, modernised from
2002 interaction standards to 2026. Open a URL and play: no install, no
launcher, no account, no download.

**This is not a clone of a game. It is a new game built to the original's
rules**, with the original's own client as the test oracle.

### Non-goals (do not drift into these)

- Not a port, decompilation, or reimplementation of the original's **code**.
- Not a reproduction of the original's **assets, names, screens or content**.
- Not the Crater Kings Worms-fusion. That project stays in its own repo, on its
  own terms. **Nothing crosses over except the engineering listed in §7.**
- Not a commercial product. Non-commercial, no monetisation, no advertising.

---

## 2. The name — flagged, decided, and what to do about it

The project is **Mjölnir**. `~/Development/mjolnir`, repo slug `mjolnir`.

**The concern, recorded so nobody rediscovers it:** Mjölnir is the **Norse name
for Thor's hammer**, and *Thor's Hammer* is **the original game's own
subtitle** — the Korean/international branding of the game whose assets and
decompilation are the reference here ("GunBound Thor's Hammer"). So the name is
one translation away from theirs.

- **Legal exposure: low.** Mjölnir is an ancient public-domain Norse word used
  by thousands of marks (Warhammer, Marvel, …); it is a *weakly distinctive*
  mark and is not confusingly similar to "Thor's Hammer" as a mark. The real
  trademark risk in this project is **art and presentation**, not the title.
- **Optics: weaker.** A reader comparing the two games sees "Thor's Hammer"
  clone → "Mjölnir" and concludes the name was lifted. That undoes the
  distinctness story we are deliberately building.
- **Mitigation, already decided:** the title is fine; the **art direction must
  not be a Thor/Norse-thunder theme.** A hammer-of-Thor silhouette, lightning
  bolt logo, or a Norse HUD would make the two titles read as one project.
  Everything visual is our own (§6).

**Alternates, if the title is ever revisited** (same energy, no pointer to the
original): *Donar* (the Norse name for Thor himself, not the hammer), *Höldr*,
*Skald*, *Stormbreak*, *Thunderheft*. Nothing here is trademarked by Softnyx
and all are weak-but-clear marks.

---

## 3. What "1:1" means — the scope, itemised

**1:1 means the ruleset.** It does **not** mean the content.

| Area | 1:1 target | Where the truth lives |
|---|---|---|
| Aim | integer degrees; **per-mobile, per-shot** min/max clamps; **true/false angle bands** | `characterdata.dat` via the decomp |
| Power | 0–100 % UI → native integer `1 … 10·forceMax` | decomp |
| Gravity | **per mobile** (90–98), 8.8 fixed point, 20 Hz | `characterdata.dat` |
| Wind | force 0–25, oscillating ±1 per turn, 8-bit fixed point | `DrawWindGauge` |
| Turn order | re-sorted **ascending by accumulated delay** every turn | `SortTurnOrderByDelay` |
| Delay | `delay = (base + ((400 − clock)/20) × perSecond + shotCost + itemTerm) × 10`, `perSecond` ∈ {10, 12} | `ComputeTurnDelay` |
| Turn window | ~20 s | inferred (period docs) |
| Movement | **stamina only — no delay term** | decomp |
| Items | cash-bought consumables, **used** for an effect; **carrying one changes your delay** (your place in the turn order) | `itemdata.dat` delay column |
| Shot types | S1 / S2 / SS per mobile with their own costs, aim limits and effects | `characterdata.dat` `[30]/[31]/[32]` |
| Player list | absolute delay for you, **relative** for everyone else | the renderer (`"%5d"` vs `"%+5d"`) |
| Destruction | side-view terrain carved by blasts | see §7 |

**The single most important mechanic Crater Kings lacks:** the **time-spent
penalty** — 10 delay per second (12 for the slow mobile) — so *hesitating
costs you your place in the turn order*. That texture is what makes Thor's
Hammer's turns tense, and it is the reason power, items and even walking are
all tempo decisions.

**What "1:1" excludes:** the 2001 closed beta (a different, tank-style game;
**no artefact survives**), OpenBound/Season-2 content, avatars-as-purchasables
unless we decide to build our own cosmetic system, and the original's
economy/season structure.

---

## 4. The nine unknowns, and the oracle that settles them

The decompilation does **not** settle all of it. Nine open items, each of which
must be **measured against the original client**, not guessed:

1. Death / fall / damage / sudden-death rules — never recovered by any audit.
2. Sudden-death, gold and item-lock event rules.
3. The exact `itemTerm` arithmetic (per-item delay *values* are solid; how they
   combine with slot state is not).
4. True-angle band boundaries per mobile × shot type (the aim-limit pairs are
   traced; the band split is not).
5. Whether an item's quantity modulates its own delay.
6. The turn countdown length and the timeout-pass cost.
7. The SS lock duration (the faithful rewrite's "four of your own turns" is its
   choice, not the original's).
8. Delay tie-breaks when two players are equal.
9. The 2001 closed beta — **no artefact; excluded from scope.**

**The oracle:** `jglim/gunbound-launcher` + `jglim/gunbound-server` — the
original client with a local server emulator. Play it, measure it, encode it.

**This is the project's core testing philosophy:** the suite asserts **against
the original**, not against a spec we wrote. A rule we cannot trace is a rule
we must measure; a rule we measured is a fact; a rule we chose is an
**adaptation** and must be labelled as one in the spec.

---

## 5. The sources (all public)

- **`github.com/colemancda/GunBound-Decomp`** — the decompilation. **C and C++
  trees, not Rust.** `CONSTANTS.md`, `FILEFORMATS.md` (the `characterdata.dat` /
  `itemdata.dat` field map), `PROTOCOL.md`, `STRINGS.md`, `docs/screens/` (one
  document per game screen), `docs/widgets.md`, `docs/localized-strings.md`.
  Its original assets are **gitignored and SHA-256 pinned** — they are not
  included, and must not be.
- **`github.com/guichafy/gunbound-recomp`** — the **Godot 4.7.2 / GDScript**
  fidelity rewrite. `docs/sdd/AIMING_0_12.md`, `CLASSIC_BALLISTICS_0_20.md`,
  `PORTE.md`, `DECISIONS.md`. It grades every rule as evidence vs documented
  adaptation — a ready-made methodology to copy. It ships as a *study
  prototype* with the trademark acknowledged; that is the posture to copy.
- **`github.com/jglim/gunbound-launcher`**, **`github.com/jglim/gunbound-server`**
  — the oracle.
- `strategywiki.org/wiki/Gunbound/Mobiles`, `gunboundclassic.net` —
  community sources, **context only, never authority**.
- `github.com/WickedPeanuts/OpenBound` — a C#/MonoGame remake; a naming and
  scope precedent (it does not reuse the original's title).

**Reading is fine; shipping is not.** Use these to recover *constants and
rules*. Never port their code into this project, never ship the original's
asset files, and never market this project as the original or as a GunBound
client.

---

## 6. The art and UI plan

**Kyle will supply reference screenshots from the original.** How to use them:

- **UI screens, HUD layout, the room/lobby screens, terrain and map shots:
  use them.** Layout and interaction are what we are modernising; taking the
  *arrangement* and re-drawing it in our own visual language is the plan.
- **Mobile/character art: do not use them as reference.** Send the **stat
  tables** instead. Reproducing a mobile's *look* is the copyright risk;
  reproducing its *stats* is a fact. Our 16 characters are original
  designs that occupy the same 16 stat roles.
- **Original audio: do not sample or reuse.** Ours from scratch.

**Style is ours to choose** — one decision, made once, and it must not be a
Thor/Norse-thunder theme (§2). A single coherent style bible before any asset
production starts.

**2002 → 2026 UI/UX, concretely:** the original's screens are dense and
keyboard/mouse-shaped. Modernise the *affordances* — legible typography,
touch-friendly controls, real responsive layout, clear turn-state feedback, a
turn-order strip that shows the delay economy, an item tray that shows what
each item costs you in **tempo** (not just cash), a power meter that teaches
the 1–10·forceMax native scale, and a first-run tutorial that teaches the
delay economy. Keep the *rules* 1:1; change the *presentation*.

---

## 7. What to import from Crater Kings, and what to rewrite

Crater Kings (repo `klampatech/craterkings`, worktree
`~/Development/craterkings-agent`) is a **server-authoritative** artillery game
built over ~130 beads. Its engineering is worth importing; its content is not.

**Import (one clean commit, "import: engine + harness from Crater Kings"):**

- the authoritative-sim shape (`shared/sim.js`): server owns the world, clients
  send actions and render state — the architecture that makes the renderer
  swappable and the match deterministic;
- the **terrain model**: a cell grid carved by circles (`solidAt` / `carveCircle`);
- the deterministic test harness — in-process fuzz (5184 cases), the matrix
  suite, the playthrough-ws guard, the 2-client e2e;
- the renderer scaffolding and the lobby/room/shop/match flow;
- the bot-AI shape and the lane's operating manual.

**Rewrite (this is where the work is):**

- **the rules** — §3, row by row, with the per-mobile tables transcribed;
- **the content** — 16 stat roles, the item set with real effects, the weather
  set, map designs, item names, character names;
- **the UI** — §6;
- **the art** — §6.

**Do not import a git history.** A history fork drags the fusion's commits into
this project's log and muddies the distinctness story. One import commit, one
clean tree.

---

## 8. Architecture that must survive

- **Server-authoritative.** The server owns the world; clients send actions
  and render state. This is what made Crater Kings' renderer replaceable and
  its suites deterministic — keep it.
- **The renderer is swappable.** Canvas 2D is the default and the fallback;
  a `?renderer=three` path may exist behind a flag. Never make the fancy path
  the default, and never let the 2D path change behaviour when the 3D path
  exists.
- **The sim must be renderer-agnostic and deterministic.** No rendering logic
  in the sim; the same seed and the same action sequence must produce the same
  world, always.
- **The 8-bit fixed-point arithmetic is the point.** The original's physics is
  8.8 fixed point at 20 Hz. Reproduce it as fixed point, or the feel drifts.
- **Tests assert against the original**, not against our reading of it (§4).

---

## 9. Where the work lives

```
mjolnir/
├── GOAL.md                     ← this file
├── README.md
├── docs/thors-hammer-1to1/    ← the spec + tables (bead 00j output)
│   ├── spec.md                 one line per rule: value, provenance, verdict
│   ├── tables/mobiles.json     per mobile: baseDelay, perSecond, shot costs,
│   │                           per-shot angle limits, forceMax, gravity
│   ├── tables/items.json       per item: delay value, effect, slot rules
│   ├── tables/weather.json     per weather: effect
│   ├── unknowns.md             the nine + the measurement method for each
│   ├── legal-stance.md         ours / fact / trademark-renamed, per line
│   └── reference/              the Crater Kings study (copied in, see §10)
├── queue/                      ← the bead queue (mirrors Crater Kings' format)
├── server/  shared/  client/   ← imported engine, then rewritten
└── test/                       ← imported harness, then rewritten
```

**First bead — already written: `queue/00j-thors-hammer-one-to-one-spec.md`
(+ `.scorecard.md`).** It is deliberately **inert**: documents and data only,
no change under `shared/`, `client/` or `server/`, so its output can be
copied into whatever repo this ends up in. It produces exactly the §9 tree
above.

**Bead format** (inherit from Crater Kings): one markdown file per bead, plus a
`.scorecard.md` whose checkboxes are the contract. **The scorecard is the
signal — a merged PR is not a closed bead.** A bead is closed only when every
acceptance criterion is ticked.

---

## 10. Provenance of the copied study

`docs/thors-hammer-1to1/reference/gunbound-original-mechanics.md` is copied
from Crater Kings (`docs/gunbound-original-mechanics.md`, PR #22). It is **our
own work product**, written from the same public sources listed in §5. It
carries the provenance taxonomy this project uses throughout:

`[BINARY]` (read out of the shipped client) · `[REWRITE]` (from an independent
fidelity implementation) · `[PERIOD]` (contemporary documentation) ·
`[MODERN]` (current wiki/fan site — context, not authority) · `[INFER]`
(reasoning across sources) · plus our own `[ORACLE-MEASURED]` for anything we
measured by playing the original.

---

## 11. Setting up the lane (the next session's checklist)

This project has **no agent lane yet**. Standing one up is a separate, explicit
step — do it deliberately, not by copying Crater Kings' wiring blindly.

1. **A repo + remote.** Create the GitHub repo, set the branch rules, and make
   the agent's PR identity the GitHub App so your approvals count.
2. **The merge gate.** The `gh` wrapper on this box only lets the agent merge
   for repos in its allowlist (`MERGE_AFTER_CI_REPOS` + a per-repo
   `LOCAL_CI_GREEN_DIRS` marker, keyed to the PR's exact head sha). Add this
   repo, or the lane cannot merge its own PRs. **Do not work around the
   wrapper** — the sanctioned route is the allowlist entry plus a green marker.
   (Note: Crater Kings is *not* allowlisted and its lane merges through the
   API path — that is the gap this project should not inherit.)
3. **A brief** for the agent: the goal (§1), the legal rules of engagement
   (§5), the process constraints (no `pkill`, bounded commands, the scorecard
   contract), and the working directories.
4. **A queue** and the scorecard contract, plus a watchdog that escalates
   **once** per fault, not every minute.
5. **The process lessons from Crater Kings** — do not rediscover them. The
   `craterkings-agent-lane` skill holds the hard-won ones: the **hung tool
   call** (a command that never terminates — bound every command), the
   **repetition loop** (a merged PR that changed nothing new), **a blocked
   bead reported once**, **stuck-idle sessions: continue first, rotate
   second**, and the **scorecard as the contract**. Copy those into this
   project's own skill; the Crater Kings skill stays where it is.
6. **Model.** The Mac mini's Qwen4 router serves
   `imprintlabs/swift-qwen4-35b-a3b` at a **1,048,576**-token context, and the
   client context windows (pi, qwen-code, codex) are set to **1048576**, not
   1000000. **Known fault as of 2026-12-28:** the serving-health cron reports
   the Mac mini has fallen back to the stale `qwen/qwen4-35b-a3b` at
   **131,072** tokens — the duplicate-resident regression, where the keeper's
   eviction does not hold. Fix it before standing the lane up, or the lane
   runs on a 131k window and blows the context ceiling. The health script is
   `~/.hermes/scripts/qwen4-serving-health.sh` (silent when healthy).

---

## 12. The bar for "done"

1. A rule-by-rule spec where every line is **fact**, **adaptation** or
   **oracle-measured**, with the nine unknowns closed by measurement.
2. The tables transcribed and cross-checked against **two independent sources**,
   with every disagreement recorded.
3. A suite that asserts against the original client, not against our reading.
4. Original art, audio, code, names, maps and UI — nothing traced from the
   original's assets.
5. A browser build that opens a URL and plays: server-authoritative, no
   install, no account, and a `?renderer=three` path behind a flag with canvas
   2D as the default and fallback.
6. A legal-stance document that a reader can check line by line.
7. Nothing in the repo that says "GunBound" where it means "the original".

---

## 12a. Kyle's definition of done — the play bar (2026-12-28)

*Added after Kyle played the build. This is the bar the work is aimed at,
and it is stated in his words so nobody has to guess.*

> *"for definition of done i'm expecting the game to play and navigate
> basically 1:1 to gunbound, but have our art style. For the art style in
> game, i assume we have more refinement planned for the background /
> silhouette part? like lighting, parallax, more layers, subtle
> animations, depth of field, stuff to really bring it to life with our
> simple palette. For the UI in game, i'd expect it again, to be more or
> less laid out like gunbounds. As for the UI menus out of the game, just
> get something functional and i'll do a pass on it after we have the
> game working."*

Read as three separate bars:

| Bar | What it means | Beads |
|---|---|---|
| **PLAY & NAVIGATE 1:1** | the path through the game is the original's path — title, lobby, room, battle, results — and every piece of information the original shows during a turn is reachable in ours | B47 |
| **IN-GAME UI, THE ORIGINAL'S LAYOUT** | the battle frame's panels sit where the original puts them; the artwork is ours | B45 |
| **THE SCENE COMES ALIVE** | parallax, more layers, atmospheric depth, consistent key light, subtle motion — all inside the SAME fifteen-colour palette | B46 |
| **OUT-OF-GAME MENUS: FUNCTIONAL** | the title, store, settings, help, credits and account screens only have to WORK; Kyle does his own pass on them later | — |

**What "1:1" does NOT mean here:** not the original's code, assets, names
or pixels — it means the *behaviour and the arrangement* (legal-stance
§2, §5). The layout is referenceable; the artwork is ours.

**The hand-over bar (Kyle, same day):** *"can you set a cron notification
for once the game reaches my definition of done for a play test? Before
you hand it to me, you better have tested every scenario of it and
ensured it's 100%. It also includes online multiplayer with the
authoritative server and rooms (match making can come layer)."*

So the bar now also carries:

| Add | What it means | Bead |
|---|---|---|
| **ONLINE MULTIPLAYER** | two real players in one room on one authoritative server, taking turns, each seeing the other's shot; matchmaking (quick match, pairing, ranking) comes later | B49 |
| **THE SWEEP** | before it reaches Kyle, every scenario is green in a real browser — all three engines — with the pixels examined, not just the DOM | B50 |

The notification fires when B45, B46, B47, B49 and B50 are all closed. It
does not fire on a claim: the scorecards are the evidence.

### The frame and the feel (Kyle, 2026-12-29)

*Added the same day, after Kyle played the deployed build and sent a
screenshot of it. These are part of the bar, in his words.*

> *"Also file a bead for the loop to fix this to be a normal full screen
> with the background and game window. right now it's an awkward window shape
> depending on the screen. Also i had an idea for the gradient colors to
> slowly transitition in a loop. Also on the character select screen, when
> you pick a character, the background color changes to match their
> signature accent color (like you can see in the design mock). Make sure we
> add those to the DoD."*

| Bar | What it means | Beads |
|---|---|---|
| **THE GAME IS A FULL SCREEN** | the page IS the game: the background fills the window, the frame scales to fit it, no dead space and no scrollbars at any window size, and the picture is crisp at any zoom | B94 |
| **THE GRADIENT IS ALIVE** | the background gradient's **colours** transition slowly in a loop — not just a gradient that rotates | B95 |
| **THE CHARACTER SET RESPONDS** | picking a character tints the background with that character's signature accent colour | B96 |
| **THE KEYBOARD PLAYS** | the eight key bindings the game advertises actually play the game, from anywhere, with no click first | B97 |

**And the roster is part of the bar**: the sixteen characters land 1:1 from
the pack (`B89`), the six level themes paint the scene (`B90`), the shot is
the server's and leaves the muzzle (`B91`), every mobile fires its own
animated projectile (`B92`), the playtest matrix carries the projectile row
(`B93`), and the characters draw their own legs, wheels, treads and barrel
rather than only their drop shadow (`B98` — the fix for B89's pixels).

⇒ **The bar watcher's bead list is this list.** `ops/watchdog/mjolnir-bar-watch.sh`
carries every gameplay bead — `b68` … `b98` — and the notification fires
only when all of them are closed AND the two playtest reports are clean
against the deployed build. **Edit the repo copy, then
`bash scripts/sync-watchdog.sh`** — the gate checks the deployed copy for
drift, byte for byte.

---

## 13. The one-paragraph version, for anyone who skims

Thor’s Hammer’s rules, faithfully reconstructed from its public decompilation and
measured against its own client, re-implemented as an original browser game:
our code, our art, our names, our UI, our maps — modernised, frictionless, and
legally our own.
