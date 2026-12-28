# Mjölnir

**Thor’s Hammer's rules, faithfully reconstructed — as an original browser game.**

A server-authoritative, zero-install artillery game whose ruleset is a faithful
reconstruction of **Thor's Hammer** (Softnyx, Korean open beta 28 May 2002;
international 2003) — the aim and power model, the delay economy and turn
ordering, wind, weather, items, terrain destruction, the three shot types and
the super shot — with **original art, audio, code, names, maps and interface**,
modernised from 2002 interaction standards to 2026.

Open a URL and play. No install, no launcher, no account, no download.

> **Read [`GOAL.md`](GOAL.md) first.** It is the brief for the next session:
> the goal, the scope of "1:1", the nine rules no decompilation can settle, the
> legal rules of engagement, the art and UI plan, what to import from
> Crater Kings and what to rewrite, and the checklist for standing up the
> agent lane.

## Status

| | |
|---|---|
| Spec + transcribed tables | **bead `00j`** — `queue/00j-thors-hammer-one-to-one-spec.md` |
| Engine import | not started |
| Rules implementation | not started |
| Art & UI | not started — style bible first |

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
