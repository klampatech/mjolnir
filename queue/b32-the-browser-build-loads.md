# B32 — the browser build loads

**Lane:** infra · **Tier:** 1 · **Depends on:** B23
**Scorecard:** `queue/scorecards/b32-the-browser-build-loads-scorecard.md`

## Goal

**The page does not load today, and every test passes anyway.**

The client imports the shared modules with paths that leave the served
root: `client/net.js` does `import { … } from "../shared/protocol.js"`,
which the browser resolves as `/shared/protocol.js`. The static server's
document root is `client/`, so that URL is outside the root — and the
server answers **404**, correctly, because a static server that reads
outside its root is a file disclosure.

So `npm run serve` serves a page whose module graph 404s. The 228 tests
pass because node resolves `../shared/` on the **filesystem**, where it
exists. Nothing has ever asked a browser to load the game.

This bead makes the served build load, and makes the *browser* the thing
the test asserts on. GOAL.md §12 item 5 — "a browser build that opens a URL
and plays" — is not met until this lands.

## Files (the ownership boundary)

- `scripts/serve.mjs`
- `tests/browser-load.test.mjs`
- `package.json` (the `serve` script only)

## Notes that save the next bead time

- The house already has **Python Playwright** (`~/.local/bin/playwright` is
  `#!/usr/bin/python3`; `from playwright.sync_api import sync_playwright`
  works and launches Chromium). There is **no** node `playwright` module
  and the repo has **no dependencies** — keep it that way. Drive the
  browser from a small Python script under `tests/` and have the node test
  shell out to it, or assert the boot through the HTTP surface alone.
- `scripts/serve.mjs` already refuses to read outside its root
  (`resolve(join(ROOT, decoded))` and the `startsWith(ROOT + sep)` check)
  and already answers 404 for a traversal attempt **without touching the
  filesystem**. Whatever you do, that property must survive: serve
  `shared/` **explicitly**, as a named mount, not by widening the root to
  the repository — a wider root would put `GOAL.md`, `queue/` and
  `tests/` on the public internet.
- The server takes `--root` and `--port`; the repo's `serve` script is
  `node scripts/serve.mjs`.
- `client/index.html` has `<canvas id="game-canvas">` and loads
  `./boot.js` as a module. `client/boot.js` exports `boot(options)` and
  auto-boots in a browser.

## Acceptance criteria — every one must PASS

1. the served page loads its whole module graph: a test walks every
   `import`/`export … from` specifier in `client/**/*.js`, resolves it
   relative to the importing file, maps it to the URL a browser would
   request, and asserts the running server answers **200** for each — no
   404, and no specifier that escapes the served root
2. the shared modules are served, and the traversal protection survives:
   the test asserts `GET /shared/protocol.js` returns **200** with a
   JavaScript content type, AND that `GET /shared/../package.json`, its
   percent-encoded form, and `GET /../package.json` all return **404**
3. the page boots in a real browser with no error: a headless browser
   loads the served URL; the test asserts the page's console recorded **no
   error** and no unhandled rejection, that **no request returned a status
   of 400 or more**, and that `#game-canvas` is present in the DOM
4. the documented way to run it works: a test asserts `package.json`'s
   `serve` script, started on a free port, serves a page whose module
   graph loads — i.e. the entry point a browser opens is reachable, not
   just the files
5. the change is not a hole: a test asserts that with the server running,
   `GET /GOAL.md`, `GET /queue/` and `GET /package.json` are **404** — the
   repository's documents and its server source are not served

**Gate:** `./scripts/gate.sh` — and the new test file must be part of the
suite the gate runs.
