# B01 — the repo skeleton and the package manifest

**Lane:** infra · **Tier:** 1 · **Depends on:** B00
**Scorecard:** `queue/scorecards/b01-the-repo-skeleton-and-the-package-manifest-scorecard.md`

## Goal

The directory skeleton PLAN.md §2 specifies, plus `package.json` with no framework and no build step — `node --test tests/` only, zero dependencies — plus a static file server script for dev. The manifest is the promise that the game starts without an install; the skeleton is the promise that everyone puts their files in the same place.

## Files (the ownership boundary)

- `package.json`
- `shared/`
- `server/`
- `client/`
- `art/`
- `audio/`
- `tools/` (only the README placeholder — the existing `tools/*.py` stay)
- `scripts/serve.mjs`
- `.gitignore`

## The target layout (PLAN.md §2, verbatim)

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
│   ├── weather.js             wind + weather events
│   ├── items.js               the item set
│   └── protocol.js            the wire messages (ours, not the original's)
├── server/
│   ├── server.js              the authoritative game server
│   ├── room.js                rooms, teams, ready, item lock
│   ├── accounts.js            OAuth, accounts, cosmetics, stats, gold
│   └── db.js                  persistence
├── client/
│   ├── index.html
│   ├── app.js                 bootstrap
│   ├── net.js                 the websocket client
│   ├── render/
│   │   ├── canvas2d.js        THE default renderer
│   │   ├── terrain.js
│   │   ├── parallax.js        the five layers
│   │   ├── particles.js
│   │   └── lighting.js        the key light
│   └── ui/
│       ├── hud.js
│       ├── aim.js             the aim widget
│       ├── room.js            the room screen
│       └── account.js         sign-in, cosmetics, stats
├── art/
│   ├── palette.json           the style bible's palette, as data
│   ├── mobiles/               our 16 designs
│   ├── terrain/               tiles and silhouettes
│   ├── ui/                    the UI kit
│   └── icons/                 the item icons
├── audio/
├── docs/
│   ├── style-bible.md
│   ├── PLAN.md
│   └── thors-hammer-1to1/     the spec, the tables, the unknowns, legal
├── tests/                     node --test tests/
├── tools/                     decode-original-data.py, emit-tables.py
└── queue/
    ├── STANDING-RULES.md
    └── scorecards/
```

## Acceptance criteria — every one must PASS

1. `package.json` parses as JSON and declares **zero dependencies and zero devDependencies** — asserted by reading the file back and counting the keys, not by eyeballing it. `npm ls --omit=dev --depth=0` reports no packages and `node_modules/` does not exist.
2. `package.json` has `"type": "module"` and a `test` script whose command is exactly `node --test tests/`. Running `npm test` exits 0. (No build step, no bundler, no `postinstall`.)
3. **every directory in the PLAN.md §2 layout exists** — `shared/ server/ client/ client/render/ client/ui/ art/ art/mobiles/ art/terrain/ art/ui/ art/icons/ audio/ tools/` — asserted by a script that reads the layout out of `docs/PLAN.md` and checks the filesystem, so the layout is machine-checked against the plan rather than against a copy of the plan.
4. `shared/` contains the nine named modules from the layout (`data.js delay.js aim.js ballistics.js terrain.js damage.js weather.js items.js protocol.js`) — empty placeholder files with a one-line header each are fine and expected; the **names** are what is checked.
5. `scripts/serve.mjs` starts a static file server over `client/` and serves `client/index.html` with HTTP 200 and a `text/html` content type; a request for a path outside the served root returns 404 and does **not** read the filesystem. Asserted by starting it on an ephemeral port and reading the response back.
6. `.gitignore` excludes **anything under a `refs/` path**, at any depth — proved by `git check-ignore -v` on `refs/x.bin`, `a/refs/y.bin` and `refs/nested/deep/z.bin`, all of which must match a `refs/` rule. This is the legal rule (STANDING-RULES §The law): the reference material lives outside the repo and is never committed.
7. `.gitignore` keeps the existing exclusions (`node_modules/`, `*.log`, `.DS_Store`, `__pycache__/`, `test/tmp/`, `.env`) — none of them may be dropped, and `.env` must still be ignored (secrets never in the repo).
8. `tools/` keeps its two existing scripts (`decode-original-data.py`, `emit-tables.py`) and gains a `README.md` explaining what each one does, what it reads from outside the repo, and that it vendors no original asset. **The two `.py` files are not modified** by this bead.
9. the gate is still green after the skeleton lands: `./scripts/gate.sh` exits 0 and the layout stage of B00 now also confirms the new directories exist.

## Verify

```bash
node -e "const p=require('./package.json');console.log(Object.keys(p.dependencies||{}).length, Object.keys(p.devDependencies||{}).length, p.type, p.scripts.test)"
npm test
node scripts/serve.mjs --port 0 & sleep 1; curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:8080/index.html
git check-ignore -v refs/x.bin a/refs/y.bin refs/nested/deep/z.bin
./scripts/gate.sh
```

## Notes

- **The `.gitignore` `refs/` rule is a legal control, not a preference.** `docs/thors-hammer-1to1/legal-stance.md` §3 says "The repo's `.gitignore` excludes anything under a `refs/` path" and §6.1 makes it absolute: no original assets in the repo, ever. The reference material actually lives at `~/Development/mjolnir-refs/` — outside the repo — so the rule is a belt-and-braces guard against someone copying it in. Use a pattern that matches at any depth (`**/refs/**` plus `refs/`), and check it with `git check-ignore`, not by reading the file.
- **`package.json` must have no dependencies.** This is a rule, not a preference: "A game that needs `npm install` to start is a game that does not start" (PLAN.md §2, STANDING-RULES §Code conventions). `node --test tests/` and a static file server are the whole toolchain. Do not add `ws`, `express`, `vite`, or a test framework — the websocket and the server are written against `node:http` and `node:net` when B19/B20 land.
- The skeleton files are **placeholders with names**. `shared/*.js` are owned by the logic lane (B10–B18) and `client/render/` + `client/ui/` by the art lane (B02–B07, B24–B27); this bead creates the paths and nothing else. A placeholder file with a header comment saying "owned by B1x" is correct here; writing logic is not.
- **Two directories in the layout carry real content already and must not be disturbed**: `docs/thors-hammer-1to1/` (the spec, the tables, the unknowns, the legal stance) and `queue/` (this queue). The layout check must not require them to be empty.
- `art/palette.json` is listed in the layout and is owned by **B02** ("the palette as data"). Create the `art/` tree; leave `palette.json` to B02 unless the layout check demands its presence — if it does, create it with the style bible's palette only if B02's data is available, otherwise the layout check should treat it as B02-owned.
- The repo currently has a stale empty `test/` (singular) directory next to `tests/`. Remove it here — the layout says `tests/` and PLAN.md §7's command is `node --test tests/`. Note the removal in the PR body; nothing imports it.
- The static server is **dev-only**. The public host and its reverse proxy are B28; this script is the "open a URL and play" dev convenience.

## Standing rules — never deviate

- NEVER push to main. Branch (`feat/<bead-id>-<slug>`), commit, PR, stop. Never merge.
- Git identity: `set -a; . ~/.hermes/git-identity.env; set +a` before committing.
- The authoritative gate is `./scripts/gate.sh`. Hosted CI never goes green on this account — a red hosted run is NOT a regression.
- Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason. A ticked scorecard is a claim.
- A visual acceptance criterion is written as MANUAL — this box has no GPU. Never claim a render you never saw.
- One bead per iteration. If a bead needs more than one sitting, stop and split it in the PR body rather than half-implementing it.
- Never ask the user a question in chat. Write the assumption into the PR body instead.
- The law: no original assets, no original code, no original names in the game. See `docs/thors-hammer-1to1/legal-stance.md`.
- The full rules: `queue/STANDING-RULES.md`.

## When you are done

1. `./scripts/gate.sh` is green.
2. Commit with `feat: <bead id> - <title>` on a branch named `feat/<bead id>-<slug>`.
3. Update the scorecard: every row PASS, or the row you could not meet marked FAIL with the reason.
4. Open the PR (app token, REST — the commands are in the standing rules) and report the URL.
5. Append what you learned to `progress.txt` under the `## Codebase Patterns` heading if you found a reusable pattern.
