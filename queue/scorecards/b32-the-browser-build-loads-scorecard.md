# B32 scorecard — the browser build loads

**Bead:** `queue/b32-the-browser-build-loads.md`
bead: B32
**Lane:** infra · **Tier:** 1 · **Depends on:** B23
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the served page loads its whole module graph: a test walks every `import`/`export … from` specifier in `client/**/*.js`, resolves it relative to the importing file, maps it to the URL a browser would request, and asserts the running server answers **200** for each — no 404, and no specifier that escapes the served root | ☐ | |
| 2 | the shared modules are served, and the traversal protection survives: the test asserts `GET /shared/protocol.js` returns **200** with a JavaScript content type, AND that `GET /shared/../package.json`, its percent-encoded form, and `GET /../package.json` all return **404** | ☐ | |
| 3 | the page boots in a real browser with no error: a headless browser loads the served URL; the test asserts the page's console recorded **no error** and no unhandled rejection, that **no request returned a status of 400 or more**, and that `#game-canvas` is present in the DOM | ☐ | |
| 4 | the documented way to run it works: a test asserts `package.json`'s `serve` script, started on a free port, serves a page whose module graph loads — i.e. the entry point a browser opens is reachable, not just the files | ☐ | |
| 5 | the change is not a hole: a test asserts that with the server running, `GET /GOAL.md`, `GET /queue/` and `GET /package.json` are **404** — the repository's documents and its server source are not served | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
