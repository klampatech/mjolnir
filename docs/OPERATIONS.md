# OPERATIONS — the public host and the tailnet dev host

Bead B28. One codebase, two environments, one config difference:

- **Dev host (tailnet-only):** binds to loopback (`MJOLNIR_HOST=127.0.0.1`,
  `MJOLNIR_PORT=8788`), is reached directly over the tailnet, and is **not**
  served by the reverse proxy.
- **Public host:** the same server process, bound per its environment file,
  with `deploy/nginx.conf` terminating TLS on 443 in front of it and
  forwarding the WebSocket upgrade headers (B19's wire protocol rides the
  same socket — without `Upgrade`/`Connection` the client connects and then
  silently fails every message).

The server binary is identical in both; only the environment and the proxy
differ. See `deploy/dev.conf` and `deploy/public.conf` for the tracked
examples (secret values are `${VAR}` placeholders, never literals).

## Environment variables — every one, its source, its rotation

The server reads these from the process environment (the systemd unit's
`EnvironmentFile=-%h/.config/mjolnir/mjolnir.env`, mode 0600, **outside the
tracked tree**, or from the shell). None is ever committed.

| Variable | What it is | Where it comes from | Rotation |
|---|---|---|---|
| `MJOLNIR_HOST` | bind address | environment file; default `127.0.0.1` (loopback) | n/a — a config value, not a secret |
| `MJOLNIR_PORT` | bind port | environment file; default `8788` | n/a — a config value, not a secret |
| `MJOLNIR_PUBLIC_URL` | canonical public origin (OAuth redirects, client endpoints) | environment file (`https://play.example.org` placeholder in `deploy/public.conf`) | n/a — a config value |
| `MJOLNIR_BASE_URL` | fallback origin when `MJOLNIR_PUBLIC_URL` is unset | environment file | n/a — a config value |
| `MJOLNIR_ACCOUNTS_DB` | accounts DB path; default `<cwd>/data/accounts.json` (runtime state, gitignored) | environment file; point it at a persistent path (`~/.local/share/mjolnir/accounts.json`) so a redeploy never loses it | n/a — a config value |
| `GITHUB_CLIENT_ID` | GitHub OAuth app id | the GitHub OAuth app (`deploy/dev.conf` shows the `${VAR}` placeholder) | rotate in the GitHub app settings, then update the env file and restart the unit |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth secret | the GitHub OAuth app | rotate in the GitHub app settings, then update the env file and restart the unit |
| `GITHUB_REDIRECT_URI` | GitHub OAuth callback (`<origin>/api/auth/github/callback`) | environment file, derived from `MJOLNIR_PUBLIC_URL` | n/a — derived config |
| `GOOGLE_CLIENT_ID` | Google OAuth client id | the Google Cloud console | rotate in the console, then update the env file and restart the unit |
| `GOOGLE_CLIENT_SECRET` | Google OAuth secret | the Google Cloud console | rotate in the console, then update the env file and restart the unit |
| `GOOGLE_REDIRECT_URI` | Google OAuth callback (`<origin>/api/auth/google/callback`) | environment file, derived from `MJOLNIR_PUBLIC_URL` | n/a — derived config |

Sessions are opaque server-side ids (B21): there is no session signing key
to rotate. Provider tokens never enter any client payload.

**Secret handling rule:** the env file is `0600`, owned by the user running
the unit, and lives at `~/.config/mjolnir/mjolnir.env` — outside the repo.
The tracked `deploy/*.conf` examples carry `${VAR}` placeholders only. A
scan of the tracked tree must find no credential literal (B28's gate test
enforces this).

## The systemd user unit

`deploy/mjolnir.service` — install once per host:

```bash
cp deploy/mjolnir.service ~/.config/systemd/user/mjolnir.service
systemctl --user daemon-reload
systemctl --user enable --now mjolnir.service
```

The unit runs from `%h/.local/share/mjolnir/current` — a release directory
**outside the git checkout** — with `Restart=always`, `RestartSec=2` and
`EnvironmentFile=-%h/.config/mjolnir/mjolnir.env`. Validate it any time:

```bash
systemd-analyze --user verify deploy/mjolnir.service
```

## The reverse proxy (public host only)

`deploy/nginx.conf` listens on **443 with TLS**, sets the security headers
(HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options`,
`Referrer-Policy`) and proxies to the backend `http://127.0.0.1:8788`,
forwarding `Upgrade`/`Connection` for the WebSocket. Install on the public
host only:

```bash
# place the config (with real TLS paths) in /etc/nginx/conf.d/
nginx -t && systemctl reload nginx
```

The dev host never runs this config — dev is tailnet-only and is not
exposed by the proxy.

## Deploy and rollback — the exact commands

`deploy/deploy.sh` copies the tracked tree (`git archive HEAD` — `.git`
never travels) into a versioned release directory
`~/.local/share/mjolnir/releases/<ts>` and points `current` at it. It never
writes into the repo, and running it twice is safe (a new release each
time; `current` moves atomically).

```bash
./deploy/deploy.sh --check   # print the planned actions, exit 0
./deploy/deploy.sh           # deploy and restart the unit
```

**Rollback** to the previous release — the same commands the script
implements:

```bash
./deploy/rollback.sh --check  # print the planned actions, exit 0
./deploy/rollback.sh          # point current at the previous release, restart the unit
```

A rollout that breaks at 2 a.m. is fixed by `./deploy/rollback.sh` and
nothing else. The previous release directory is always kept; releases are
versioned by timestamp, so "previous" is well-defined.

## Health check

`GET /health` answers **200** with `{"status":"ok","uptimeMs":...}` and
**503** with `{"status":"degraded","failed":[...]}` when a dependency is
down — a failing dependency is reported, never a crash. The dependency set
is injectable (tests use it to prove the degraded path); the default set is
the accounts DB probe.

## Deployment smoke check

After a deploy:

```bash
curl -sI http://127.0.0.1:8788/ | head -1   # HTTP 200, text/html (client shell)
curl -s http://127.0.0.1:8788/health        # {"status":"ok",...}
```

The tailnet leg is machine-checked by `tests/b28-deploy.test.mjs`; the
public-internet leg (real DNS name + certificate) is **MANUAL** — this box
may not have one, and the rest of the bead still ships without it.

## Non-commercial constraint

No payment provider, no ad script, no analytics that profile players. The
public host serves the game and nothing else.