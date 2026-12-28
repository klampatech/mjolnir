# B01 scorecard — the repo skeleton and the package manifest

**Bead:** `queue/b01-the-repo-skeleton-and-the-package-manifest.md`
**Lane:** infra · **Tier:** 1 · **Depends on:** B00
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `package.json` parses as JSON and declares zero dependencies and zero devDependencies — asserted by reading the file back and counting the keys; `npm ls --omit=dev --depth=0` reports no packages and `node_modules/` does not exist | ☐ | |
| 2 | `package.json` has `"type": "module"` and a `test` script whose command is exactly `node --test tests/`; running `npm test` exits 0 | ☐ | |
| 3 | every directory in the PLAN.md §2 layout exists — asserted by a script that reads the layout out of `docs/PLAN.md` and checks the filesystem | ☐ | |
| 4 | `shared/` contains the nine named modules from the layout (`data.js delay.js aim.js ballistics.js terrain.js damage.js weather.js items.js protocol.js`) | ☐ | |
| 5 | `scripts/serve.mjs` serves `client/index.html` with HTTP 200 and a `text/html` content type; a request for a path outside the served root returns 404 and does not read the filesystem | ☐ | |
| 6 | `.gitignore` excludes anything under a `refs/` path, at any depth — `git check-ignore -v` matches `refs/x.bin`, `a/refs/y.bin` and `refs/nested/deep/z.bin` | ☐ | |
| 7 | `.gitignore` keeps the existing exclusions (`node_modules/`, `*.log`, `.DS_Store`, `__pycache__/`, `test/tmp/`, `.env`) | ☐ | |
| 8 | `tools/` keeps `decode-original-data.py` and `emit-tables.py` unmodified and gains a `README.md`; the two `.py` files are not modified by this bead | ☐ | |
| 9 | `./scripts/gate.sh` exits 0 after the skeleton lands, and the layout stage of B00 now also confirms the new directories exist | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
