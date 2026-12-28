# B28 scorecard — the public host and the tailnet dev host

**Bead:** `queue/b28-the-public-host-and-the-tailnet-dev-host.md`
bead: B28
**Lane:** infra · **Tier:** 4 · **Depends on:** B23, B26
**Status:** closed

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `server/server.js` reads bind host and port from the environment; with no configuration it binds to loopback on the documented port, and with the env set it binds to the configured address — asserted by starting the server and reading the bound address back | PASS | `tests/b28-deploy.test.mjs` `B28.1a/1b`: starts the server with no configuration and reads the bound address back off `server.address()` — `127.0.0.1:8788` (the documented defaults `DEFAULT_HOST`/`DEFAULT_PORT`); with `MJOLNIR_HOST=127.0.0.2`/`MJOLNIR_PORT=8792` set it binds `127.0.0.2:8792`. The bind/config surface is additive — B20's `GameServer` is untouched (the PR body names exactly what moved). |
| 2 | `deploy/` contains a systemd user unit that starts the server, with `Restart=` set and a `WorkingDirectory=`; asserted by `systemd-analyze verify` | PASS | `B28.2`: `systemd-analyze --user verify deploy/mjolnir.service` exits 0. The unit sets `Restart=always`, `RestartSec=2`, `WorkingDirectory=%h/.local/share/mjolnir/current` (a release directory outside the checkout), `ExecStart=%h/bin/node server/server.js` and `EnvironmentFile=-%h/.config/mjolnir/mjolnir.env` (the `-` prefix keeps verify green on a host with no env file yet). |
| 3 | `deploy/` contains a reverse-proxy config that listens on 443, sets security headers, proxies to the configured backend and forwards the WebSocket upgrade headers — asserted by the config validating and by grepping that it names the backend port and the upgrade headers | PASS | `B28.3`: `deploy/nginx.conf` listens `443 ssl`, sets HSTS / `X-Content-Type-Options: nosniff` / `X-Frame-Options` / `Referrer-Policy`, `proxy_pass http://127.0.0.1:8788` (the backend port, tied to `DEFAULT_PORT` in the test), and forwards `proxy_set_header Upgrade $http_upgrade` + `Connection "upgrade"` — B19's wire protocol rides the same socket. nginx is not installed on this box, so the config assertion is the gate (the brief allows exactly this). |
| 4 | no secret is in the repo — `git ls-files` contains no `.env`-like file under `deploy/` or `server/`, every secret-looking value in a tracked config is a `${VAR}` placeholder, and a scan finds no credential literal | PASS | `B28.4`: `git ls-files` shows no `.env`-like file under `deploy/`/`server/`; every secret-looking value in `deploy/dev.conf`/`deploy/public.conf` is a `${VAR}` placeholder reference; a credential-shaped-literal scan over all tracked `deploy/`+`server/` files is clean. The real env file (`~/.config/mjolnir/mjolnir.env`, 0600) is untracked — OPERATIONS.md names it. |
| 5 | every env var the server reads is named in `docs/OPERATIONS.md` with its source and rotation procedure — a variable read by the code but missing from the doc fails the gate | PASS | `B28.5`: scans tracked `server/*.js` for env reads and asserts each is named in the doc — `MJOLNIR_HOST`, `MJOLNIR_PORT`, `MJOLNIR_PUBLIC_URL`, `MJOLNIR_BASE_URL`, `MJOLNIR_ACCOUNTS_DB`; the six OAuth vars (read via template-string keys, invisible to the scan) are asserted present too, each with source and rotation in the doc's table. |
| 6 | a health endpoint answers 200 with `status: "ok"` and the server's uptime, and reports `"degraded"` rather than crashing when a dependency is down — asserted by starting the server and reading the endpoint back, including the degraded case | PASS | `B28.6`: `GET /health` → 200 `{"status":"ok","uptimeMs":…}`; with an injected dependency whose check throws → 503 `{"status":"degraded","failed":["db"]}` — the endpoint keeps answering, the failing dep is named, the process never crashes. |
| 7 | the dev host is tailnet-only — the dev config binds to a tailnet/loopback address, is not exposed by the reverse proxy, and the proxy config references only the public backend | PASS | `B28.7`: `deploy/dev.conf` binds `MJOLNIR_HOST=127.0.0.1` (loopback/tailnet); `deploy/nginx.conf` has exactly one backend (`127.0.0.1:8788`, the public one) and never references the dev config. Dev is reached directly over the tailnet; the proxy serves only the public backend. |
| 8 | a rollback procedure exists and is executable — `deploy/` contains a rollback script or documented exact commands that restore the previous version and restart the unit, with a `--check`/dry-run path exiting 0, and the doc naming the same commands | PASS | `B28.8`: `deploy/rollback.sh` exists and is executable; `./deploy/rollback.sh --check` exits 0 (as does `./deploy/deploy.sh --check`); `docs/OPERATIONS.md` names the same commands (`./deploy/rollback.sh --check`, `./deploy/rollback.sh`, `./deploy/deploy.sh --check`, `./deploy/deploy.sh`). Rollback repoints `current` at the previous release and restarts the unit. |
| 9 | the deploy is idempotent and writes nothing into the git working tree at runtime — the unit's `WorkingDirectory` or the deploy script targets a release directory outside the tracked tree | PASS | `B28.9`: the unit's `WorkingDirectory=%h/.local/share/mjolnir/current` — outside the checkout; `deploy/deploy.sh` copies via `git archive HEAD` (read-only) into a versioned `releases/<ts>` directory and moves the `current` symlink atomically; neither script carries a command-position git write verb; running deploy twice is safe (a new release each time). |
| 10 | after the deploy the public URL serves the client shell (200, `text/html`) and the health endpoint answers 200 — tailnet leg machine-checkable; the public-internet leg is MANUAL | PASS (tailnet leg) / MANUAL (public leg) | `B28.10`: starts the server and reads back — `GET /` → 200 `text/html` (the client shell) and `GET /health` → 200 `{"status":"ok"}`. The public-internet leg is MANUAL: this box may not have a public address or DNS name; the tailnet leg is the automated gate and the rest of the bead ships without it. The render/public reach was not verified here and is not claimed. |

**Gate:** `./scripts/gate.sh` — PASS green (unit suite incl. `tests/b28-deploy.test.mjs` 11/11; table invariants; spec layout; watchdog drift; law; syntax)
**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/61
**Merge sha:** `53f6707b0edb5a6ce6b8cefa8181fdaac4404513`
**Verdict:** ☑ closed — criteria 1–9 PASS (verified by `node --test tests/` 214/214 and `./scripts/gate.sh` green at the PR head `ea1e7dd`); criterion 10's tailnet leg PASS and its public-internet leg is MANUAL — not verified here, not claimed. Merged with a merge commit.

## Decisions taken

- **The documented default port is 8788, not 8787.** Port 8787 is occupied on
  this box by another project's server (`node net/server/index.js 8787`); a
  default the gate cannot bind is a default that turns the gate red. 8788 is
  free here and is what `server.js`, `nginx.conf`, both conf examples and
  OPERATIONS.md name.
- **Degraded answers 503, ok answers 200.** The criterion mandates 200 with
  `status:"ok"`; "reported as degraded rather than crashing" is met by a
  503 whose body says `status:"degraded"` and names the failed deps — the
  endpoint keeps answering and the process never dies.
- **No WebSocket server implementation in this bead.** B28 owns the bind/config
  surface only (one-owner-per-module): the wire protocol (B19) rides the same
  socket and the proxy forwards the upgrade — asserted in the config, not
  implemented here. The client (B23) and HUD (B26) are landed, so there is
  something to deploy.
- **No session signing key to rotate.** Sessions are opaque server-side ids
  (B21); the env file carries the OAuth credentials only, and OPERATIONS.md
  says so.
- **The public-internet smoke leg is MANUAL.** This box may not have a public
  address or a DNS name; the tailnet leg is the automated gate, and the
  public reach is not claimed.