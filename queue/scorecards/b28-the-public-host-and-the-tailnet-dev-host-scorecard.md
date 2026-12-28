# B28 scorecard — the public host and the tailnet dev host

**Bead:** `queue/b28-the-public-host-and-the-tailnet-dev-host.md`
bead: B28
**Lane:** infra · **Tier:** 4 · **Depends on:** B23, B26
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | `server/server.js` reads bind host and port from the environment; with no configuration it binds to loopback on the documented port, and with the env set it binds to the configured address — asserted by starting the server and reading the bound address back | ☐ | |
| 2 | `deploy/` contains a systemd user unit that starts the server, with `Restart=` set and a `WorkingDirectory=`; asserted by `systemd-analyze verify` (or the closest available equivalent) | ☐ | |
| 3 | `deploy/` contains a reverse-proxy config that listens on 443, sets security headers, proxies to the configured backend and forwards the WebSocket upgrade headers — asserted by the config validating and by grepping that it names the backend port and the upgrade headers | ☐ | |
| 4 | no secret is in the repo — `git ls-files` contains no `.env`-like file under `deploy/` or `server/`, every secret-looking value in a tracked config is a `${VAR}` placeholder, and a scan finds no credential literal | ☐ | |
| 5 | every env var the server reads is named in `docs/OPERATIONS.md` with its source and rotation procedure — a variable read by the code but missing from the doc fails the gate | ☐ | |
| 6 | a health endpoint answers 200 with `status: "ok"` and the server's uptime, and reports `"degraded"` rather than crashing when a dependency is down — asserted by starting the server and reading the endpoint back, including the degraded case | ☐ | |
| 7 | the dev host is tailnet-only — the dev config binds to a tailnet/loopback address, is not exposed by the reverse proxy, and the proxy config references only the public backend | ☐ | |
| 8 | a rollback procedure exists and is executable — `deploy/` contains a rollback script or documented exact commands that restore the previous version and restart the unit, with a `--check`/dry-run path exiting 0, and the doc naming the same commands | ☐ | |
| 9 | the deploy is idempotent and writes nothing into the git working tree at runtime — the unit's `WorkingDirectory` or the deploy script targets a release directory outside the tracked tree | ☐ | |
| 10 | after the deploy the public URL serves the client shell (200, `text/html`) and the health endpoint answers 200 — tailnet leg machine-checkable; the public-internet leg is MANUAL | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
