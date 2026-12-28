# B01 scorecard — the repo skeleton and the package manifest

**Bead:** `queue/b01-the-repo-skeleton-and-the-package-manifest.md`
bead: B01
**Lane:** infra · **Tier:** 1 · **Depends on:** B00
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `package.json` parses as JSON and declares zero dependencies and zero devDependencies — asserted by reading the file back and counting the keys; `npm ls --omit=dev --depth=0` reports no packages and `node_modules/` does not exist | PASS | PASS — `package.json` parses; `Object.keys(dependencies).length = 0`, `Object.keys(devDependencies).length = 0`. `node_modules/` does not exist. |
| 2 | `package.json` has `"type": "module"` and a `test` script whose command is exactly `node --test tests/`; running `npm test` exits 0 | PASS | PASS — `"type": "module"`; `scripts.test` is exactly `node --test tests/`; `npm test` exits 0. No build step, no bundler, no postinstall. |
| 3 | every directory in the PLAN.md §2 layout exists — asserted by a script that reads the layout out of `docs/PLAN.md` and checks the filesystem | PASS | PASS — `scripts/check-layout.mjs` reads the tree OUT OF PLAN.md §2 and checks the filesystem: `ok: 47 path(s) in the PLAN.md §2 layout exist (1 pending: art/palette.json)`. The one pending path is B02-owned and is reported, not failed. |
| 4 | `shared/` contains the nine named modules from the layout (`data.js delay.js aim.js ballistics.js terrain.js damage.js weather.js items.js protocol.js`) | PASS | PASS — `shared/` holds all nine named modules (data.js delay.js aim.js ballistics.js terrain.js damage.js weather.js items.js protocol.js), each a placeholder with its owning bead in the header. |
| 5 | `scripts/serve.mjs` serves `client/index.html` with HTTP 200 and a `text/html` content type; a request for a path outside the served root returns 404 and does not read the filesystem | PASS | PASS — `scripts/serve.mjs` on :8097 → `index.html` = 200 `text/html; charset=utf-8`; `app.js` = 200 `text/javascript`; `../package.json` = 404; `%2e%2e/package.json` = 404; `//etc/passwd` = 404. The traversal check runs on the RESOLVED path, so no filesystem read happens outside the root. |
| 6 | `.gitignore` excludes anything under a `refs/` path, at any depth — `git check-ignore -v` matches `refs/x.bin`, `a/refs/y.bin` and `refs/nested/deep/z.bin` | PASS | PASS — `git check-ignore -v` matches `refs/x.bin`, `a/refs/y.bin` and `refs/nested/deep/z.bin` all against `.gitignore:18:**/refs/`. The rule holds at any depth. |
| 7 | `.gitignore` keeps the existing exclusions (`node_modules/`, `*.log`, `.DS_Store`, `__pycache__/`, `test/tmp/`, `.env`) | PASS | PASS — all six original exclusions survive: node_modules/ *.log .DS_Store __pycache__/ test/tmp/ .env (each confirmed with `git check-ignore`). |
| 8 | `tools/` keeps `decode-original-data.py` and `emit-tables.py` unmodified and gains a `README.md`; the two `.py` files are not modified by this bead | PASS | PASS — `tools/` keeps `decode-original-data.py` and `emit-tables.py` unmodified and gains a README stating what each reads from outside the repo and that it vendors no original asset. |
| 9 | `./scripts/gate.sh` exits 0 after the skeleton lands, and the layout stage of B00 now also confirms the new directories exist | PASS | PASS — `./scripts/gate.sh` exits 0 after the skeleton landed, and its layout stage now confirms the new directories exist. |

**Gate:** `./scripts/gate.sh` — PASS green
**PR:** ☐ opened, url:
**Verdict:** ☑ closed — every criterion PASS; the gate is green and its back pressure is PROVEN (a deliberately failing test makes it exit 1).
