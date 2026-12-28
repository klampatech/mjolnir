# B28 — the public host and the tailnet dev host

**Lane:** infra · **Tier:** 4 · **Depends on:** B23, B26
**Scorecard:** `queue/scorecards/b28-the-public-host-and-the-tailnet-dev-host-scorecard.md`

## Goal

Deploy. Kyle hosts a public server that everyone reaches over a browser; dev is tailnet-only. Files: `deploy/`, `server/server.js` (the bind/config only), `docs/OPERATIONS.md`. Include: a systemd user unit, the reverse-proxy config, the env/secret handling (never in the repo), a health check, and a rollback procedure.

**Tier 4 on purpose:** this bead cannot start before the client exists. B23 is the client shell and network layer; B26 is the HUD and aim widget. There is nothing to deploy until a browser can open a URL and see a room.

## Files (the ownership boundary)

- `deploy/`
- `server/server.js` (the bind/config only)
- `docs/OPERATIONS.md`

## Acceptance criteria — every one must PASS

1. **the server binds to a configurable address and port.** `server/server.js` reads the bind host and port from the environment (with a documented default), and a test asserts: with no configuration it binds to loopback on the documented port, and with the env set it binds to the configured address. Asserted by actually starting the server and reading the bound address back — not by inspecting the source.
2. **a systemd user unit exists and is valid.** `deploy/` contains a `.service` unit that starts the server, with `Restart=` set and a `WorkingDirectory=` pointing at the repo. Asserted by `systemd-analyze verify` on the unit file (or the closest available equivalent if the user bus is unavailable) — a unit that systemd rejects does not ship.
3. **the reverse proxy terminates TLS and forwards to the server.** `deploy/` contains a proxy config (nginx or Caddy) that listens on 443, sets the security headers, and proxies to the configured backend. Asserted by the config file parsing/validating (`nginx -t` where available, or a config assertion) and by grepping that it names the backend port and the websocket upgrade headers.
4. **no secret is in the repo.** The OAuth client ids/secrets, the session signing key and the database credentials come from an environment file or the process environment, never from a tracked file. Asserted by: `git ls-files` contains no `.env`-like file under `deploy/` or `server/`; every secret-looking value in the tracked config is a **placeholder reference** (`${OAUTH_CLIENT_SECRET}`), not a literal; and a scan of the tracked tree finds no high-entropy literal that looks like a credential.
5. **the environment/secret handling is documented and machine-checked.** `docs/OPERATIONS.md` names every variable the server needs, where each comes from, and how to rotate it. Asserted by a check that every env var the server reads appears in the operations doc — a variable read by the code but missing from the doc fails the gate.
6. **a health check exists and works.** A health endpoint answers with 200 and a JSON body whose `status` is `"ok"` and which reports the server's uptime; a failing dependency is reported as `"degraded"` rather than as a crash. Asserted by starting the server and reading the endpoint back, including the degraded case.
7. **the dev host is tailnet-only.** The dev configuration binds to the tailnet address or to loopback and is **not** exposed by the reverse proxy; the public configuration is the only one the proxy serves. Asserted by reading the two configs back and asserting the dev bind address is a tailnet/loopback address and that the proxy config references only the public backend.
8. **a rollback procedure exists and is executable.** `docs/OPERATIONS.md` documents a rollback to the previous release, and `deploy/` contains a rollback script or a documented, exact sequence of commands that restores the previous version and restarts the unit. Asserted by the script existing and a `--check`/dry-run path exiting 0, and by the doc naming the same commands.
9. **the deploy is idempotent and does not touch the repo at runtime.** The unit's `WorkingDirectory` points at a **checkout outside the deployed tree** (or the deploy script copies files to a release directory), and no step writes into the git working tree. Asserted by reading the unit and the script back.
10. **a deployment smoke check passes.** After the deploy, the public URL serves the client shell (HTTP 200, `text/html`) and the health endpoint answers 200. **MANUAL** for the public-internet leg — this box may or may not have a public address and a DNS name; the tailnet leg is machine-checkable.

## Verify

```bash
node --test tests/
./scripts/gate.sh
systemd-analyze --user verify deploy/*.service
ls deploy/
```

## Notes

- **The public host is Kyle's own machine or a box he controls.** PLAN.md §1 records the decision: "Hosting — Kyle hosts; everyone connects via browser; accounts with OAuth for avatar cosmetics, stats and gold; **tailnet-only for dev**". `spec.md` §11 records the same as **ours** — the original's hosting model is not reconstructed.
- **Two environments, one codebase, one config difference.** The dev host is tailnet-only; the public host is reachable from a browser anywhere. Do this with environment-driven config (bind host, port, public URL, TLS), not with two code paths. The unit file and the proxy config may differ; the server binary does not.
- **The reverse proxy must carry the WebSocket upgrade.** B19 defines the wire protocol and B23 the client socket; if the proxy does not forward `Upgrade`/`Connection`, the client will connect and then silently fail every message. That is the classic way a deploy "works" and the game does not — assert it in the config, not in a manual test.
- **Secrets never enter the repo.** `.env` is already gitignored (B01 keeps it). The OAuth client secret and the session signing key belong in a root-owned (or user-owned, 0600) environment file referenced by the unit's `EnvironmentFile=`, outside the tracked tree. Criterion 4 exists because "we were careful" is not a check.
- **The rollback has to be real.** A deploy that can only go forward is not deployable. Keep at least the previous release directory, make the release path versioned, and document the exact commands to switch back and to restart the unit. If a rollout breaks at 2 a.m., the person at the keyboard is Kyle.
- **`server/server.js` is the logic lane's file** (PLAN.md §3: the logic lane owns `server/server.js`). This bead touches **only the bind and config surface** — the host, the port, the env reads and the health endpoint. Any behavioural change to the game server is out of scope here and would violate one-owner-per-module. Say in the PR body exactly which lines moved.
- **The health endpoint is a runtime surface, not a file.** "There is a `/health` file" is a weak gate; "the endpoint answers 200 with `status: ok` and reports uptime, and answers `degraded` when a dependency is down" is a gate. Criterion 6 is written that way on purpose.
- **Tier 4 exists to keep this from starting early.** If the client (B23) or the HUD (B26) is not done, this bead has nothing to deploy — split it rather than deploying a stub. If it turns out the public host needs a real DNS name and a certificate that this box cannot get, that leg is MANUAL and the rest of the bead still ships.
- **Non-commercial, and that constrains the deploy.** No payment provider, no ad script, no analytics that profile players. The public host serves the game and nothing else.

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
