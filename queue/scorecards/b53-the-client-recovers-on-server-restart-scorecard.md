# B53 scorecard — the-client-recovers-on-server-restart

**Bead:** `queue/b53-the-client-recovers-on-server-restart.md`
bead: B53
**Lane:** client · **Filed by:** B50 (the playtest sweep)

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | on a server restart mid-session the client either reconnects and rejoins the same match (recovers) or surfaces an honest failure (notice/overlay) — never a silent freeze on stale state | | |
| 2 | zero console errors / unhandled rejections across the recovery | | |
| 3 | the gate is green | | |

**The gap being closed:** `client/net.js` `ws.onclose` is silent once joined and there is no reconnect path, so a server restart leaves the client frozen on stale state (B50 #23).