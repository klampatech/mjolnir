# tools/oracle — the measurement oracle (B30)

The oracle is the repeatable way to measure the open items in
`docs/thors-hammer-1to1/unknowns.md` against the **original** client and its
server emulator. It is a research tool, **not a build step**: `scripts/gate.sh`
never invokes it, because a commit must never be blocked on `wine`, on a
download, or on the original's presence.

## Legal boundary

The original's binaries, data files and source trees live **outside this
repository** at `~/Development/mjolnir-refs/` (override with
`MJOLNIR_REFS_DIR`). Nothing from that tree is copied into the repo, ever.
Captures record **values, hashes, commands and observations** — never an
original binary, asset or data file.

The pinned hashes the oracle checks before using the reference client:

| File | SHA-256 |
|---|---|
| `GunBound.gme` | `4af6283dfd151f5256b9bc0da8d07fff16384950c00da3b2baae825f5fc0fcde` |
| `characterdata.dat` | `b7278385d6ea60af3cdcbccbf6df15a74e857f196adbb87e5e99bea6a0feecaf` |

`oracle.sh doctor` verifies both.

## Usage

```bash
tools/oracle/oracle.sh --help      # exits 0, needs no original present
tools/oracle/oracle.sh --dry-run   # prints the plan, touches nothing, exits 0
tools/oracle/oracle.sh doctor      # checks tools + reference hashes
tools/oracle/oracle.sh attempt-r4  # try route R4 and write a JSON capture
```

Every path into the references is derived from `MJOLNIR_REFS_DIR`; the wine
prefix is outside the repo (`~/.cache/mjolnir-oracle-wine32` by default).
`attempt-r4` accepts `--output PATH` so a capture can be written to a chosen
file under `tools/oracle/captures/`.

## The capture format

Captures live in `tools/oracle/captures/` and are machine-readable JSON:

```json
{
  "schema": "mjolnir/oracle/capture/1",
  "id": "r4-wine-attempt-2026-12-28",
  "route": "R4",
  "date": "2026-12-28",
  "value": { "status": "...", "observed": "...", "reason": "..." },
  "artifact": { "name": "GunBound.gme", "path": "...", "sha256": "...", "copied_into_repo": false },
  "method": { "tool": "...", "command": "...", "route_table": "docs/thors-hammer-1to1/unknowns.md" }
}
```

Every capture carries the value, the artefact it came from, the method and
the date. No original file is embedded. Any number written into a table or
doc by the oracle is traceable to one of these captures in the same commit.

## Where things stand (2026-12-28)

- **R4 — dynamic client: B41 logged in (2026-12-28).** `wine` + `wine32:i386`
  and `xvfb` are installed (wine 10.0); the 32-bit GL stack
  (`libgl1:i386`, `libglx-mesa0:i386`, `libgl1-mesa-dri:i386`) lets DirectX 7
  initialise on llvmpipe. `tools/oracle/r4-harness.mjs` seeds
  `HKLM\Software\Softnyx\GunBound` (the hive the binary actually opens),
  sets Wine's `Drivers\Display=x11` with no virtual desktop, runs Xvfb at
  `800x600x16`, starts the world emulator, drives the World List with
  `xdotool`, and captures the `GunBound` window + server-side login evidence:
  stage `logged_in`, credential accepted (`Fresh login, routing to channel 1`).
  Capture: `captures/r4-client-logs-in-2026-12-28.json`. The earlier blocked
  attempts remain in `captures/r4-wine-attempt-2026-12-28.json` and
  `captures/r4-client-run-2026-12-28.json`.
- **R5 — emulator: not stood up.** Not attempted in this sitting; the
  fallback is a Unicorn/angr harness like the faithful rewrite's Grub oracle,
  which needs a Python venv outside the repo and the original functions.
- **R2 — static:** read for partial evidence (U3/U5 delay arithmetic, U6
  timeout branch, U2 server emulator bitmask) and recorded in
  `captures/r2-static-observations-2026-12-28.json`. No item is closed by R2
  alone: the evidence rule needs an agreeing second source or an R4
  observation, and R4 did not produce one. All six open items remain
  explicitly **still open** in `unknowns.md` with what was tried and why it
  did not close.
- **R1/R3 — data/protocol:** available and unchanged.

The oracle scripts are ours, written from scratch. Decompiled source is
**read**, never pasted into the repo: constants and behaviour are
re-expressed in our own words with provenance.
