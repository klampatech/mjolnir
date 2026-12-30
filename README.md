# Mjölnir

**Thor’s Hammer's rules, faithfully reconstructed — as an original browser game.**

A server-authoritative, zero-install artillery game whose ruleset is a faithful
reconstruction of **Thor's Hammer** (Softnyx, Korean open beta 28 May 2002;
international 2003) — the aim and power model, the delay economy and turn
ordering, wind, weather, items, terrain destruction, the three shot types and
the super shot — with **original art, audio, code, names, maps and interface**,
modernised from 2002 interaction standards to 2026.

Open a URL and play. No install, no launcher, no download.

> **Read [`GOAL.md`](GOAL.md) first.** It is the brief for the next session:
> the goal, the scope of "1:1", the nine rules no decompilation can settle, the
> legal rules of engagement, the art and UI plan, what to import from
> Crater Kings and what to rewrite, and the checklist for standing up the
> agent lane.

## Status

| | |
|---|---|
| **Spec + tables + unknowns + law** | **done** — bead `00j`, [PR #1](https://github.com/klampatech/mjolnir/pull/1) |
| **Art direction** | **decided** — [`docs/style-bible.md`](docs/style-bible.md) (the technique) and [`docs/design/2026-12-29-ui-mockups.md`](docs/design/2026-12-29-ui-mockups.md) (the interface, 2026-12-29) |
| **Plan, roadmap, 91 beads** | **written** — [`docs/PLAN.md`](docs/PLAN.md) |
| Engine | **built** — server, room, protocol, turn loop, ballistics, terrain, rendering, UI, audio |
| Rules implementation | **built** — 97 spec rows, the gate's own suite |
| Art & UI | **built, and being replaced** — the UI kit, the HUD, the aim widget, the room and account screens and the twelve item icons are done; **the sixteen mobiles are being re-landed from Kyle's silhouette pack** (`art/pack/roster-2026-12-29/`, `B89`–`B93`: the characters 1:1, the six level themes, the per-level drop shadow, and one animated projectile per mobile) |
| **Playable in a browser** | **partly** — a human aims, fires and the server resolves the shot (`B43`), the navigation bar is 1:1 (`B47`) and the match declares a winner (`B51`); the battlefield is a drawn landscape (`B68`, `B69`), the turn window expires (`B70`), and movement, weather, teams and the original's player list are in (`B71`–`B74`). The playtest sweep then found and fixed a batch of gameplay bugs that no scorecard had claimed (`B79`–`B88`). **Still open:** the super-shot lock (`B85`), the stage hazards (`B86`), the spawn table (`B87`), and the roster pass (`B89`–`B93`) |
| **The new UI design** | **done** — `B54`–`B58`: the design system, the menus, the shop/results/settings, the battle HUD and the battle scene |
| **The playtest harness** | **two layers** — a simulation conformance matrix over every mobile x shot x angle x power x wind x weather (`docs/playtest/conformance-matrix.md`, 1880 cells) and a browser harness that plays real matches through the real UI and decides 32 propositions (`docs/playtest/playtest-matrix.md`) |
| **The definition of done** | **the playtest, not the scorecard** — the bar fires only when the conformance matrix has zero violations, the browser playtest has zero false propositions, both are computed against the deployed build, and every gameplay bead (`B68`–`B98`) is closed — including the roster pack (`B89`–`B93`) and Kyle's frame-and-feel bars (`B94`–`B97`: the game is a full screen, the gradient's colours transition, the character select tints the background, the keyboard plays) |
| **Fidelity to the original** | **in progress** — the client is runnable (`B37`), the decompilation is being mined (`B38`), the original server binary is being sought (`B39`) |

## Where things are

| | |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | the architecture, the three lanes, the phases, the bead index |
| [`docs/style-bible.md`](docs/style-bible.md) | the one art decision: silhouette, in the Donkey Kong Country lineage |
| [`art/pack/roster-2026-12-29/`](art/pack/roster-2026-12-29/) | **the roster pack — the art's design of record**: the sixteen silhouettes, the rig, the six level themes, and the reference mock |
| [`docs/design/2026-12-29-ui-mockups.md`](docs/design/2026-12-29-ui-mockups.md) | **the interface design of record** — the palette, the type, the cut-paper panels, and each screen's box map |
| [`docs/thors-hammer-1to1/spec.md`](docs/thors-hammer-1to1/spec.md) | the rules spec — one row per rule, with provenance and a verdict |
| [`docs/thors-hammer-1to1/unknowns.md`](docs/thors-hammer-1to1/unknowns.md) | the nine unknowns and their measurement routes — four closed, five still open (U1, U2, U3, U5, U6) |
| [`docs/thors-hammer-1to1/legal-stance.md`](docs/thors-hammer-1to1/legal-stance.md) | the law, and the complete rename map |
| `docs/thors-hammer-1to1/tables/` | the 16 mobiles, 12 items, the weather set — all regenerable |
| [`queue/`](queue/) | the beads, and [`queue/STANDING-RULES.md`](queue/STANDING-RULES.md) |
| `progress.txt` | the loop's institutional memory |

## Ground rules

- **Our code, our art, our names.** The original's assets, data files and
  client are **reference material only**: read the constants, measure the
  behaviour, never port the code or ship the assets.
- **The original client is the oracle.** A rule we cannot trace is a rule we
  must measure by playing it; a rule we measured is a fact; a rule we chose is
  an **adaptation** and is labelled as one.
- **Server-authoritative.** The server owns the world; clients send actions and
  render state.
- **Canvas 2D is the default and the fallback.** A `?renderer=three` path may
  exist behind a flag; it never becomes the default and never changes the 2D
  path's behaviour.

## Reference material

- [`docs/thors-hammer-1to1/reference/gunbound-original-mechanics.md`](docs/thors-hammer-1to1/reference/gunbound-original-mechanics.md)
  — the study: aiming, power, turn system, the delay model, ballistics, and the
  nine items no artefact settles. Provenance-tagged line by line.
- `github.com/colemancda/GunBound-Decomp` — the decompilation (**C and C++**).
- `github.com/guichafy/gunbound-recomp` — the **Godot** fidelity rewrite; its
  `docs/sdd/` grades every rule as evidence vs adaptation.
- `github.com/jglim/gunbound-launcher` + `jglim/gunbound-server` — the oracle:
  the original client with a local server emulator.
