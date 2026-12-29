# B53 — the client recovers or fails honestly on a server restart

**Lane:** client · **Tier:** 2 · **Depends on:** B23 (network layer)
**Scorecard:** `queue/scorecards/b53-the-client-recovers-on-server-restart-scorecard.md`
**Filed by:** B50 (the playtest sweep) — a genuine gap found by the sweep.

## The gap

`client/net.js` `ws.onclose` is silent once joined
(`if (settled && this.joined) return;`) and there is no reconnect path.
When the server restarts mid-session, the socket dies and the client
freezes on stale state — it neither recovers (reconnect + rejoin) nor
fails honestly (signals the loss). B50 matrix #23.

## What must be true

1. On a server restart mid-session, the client either reconnects and
   rejoins the same match (recovers) or surfaces an honest failure (a
   notice/overlay) — never a silent freeze on stale state.
2. Zero console errors / unhandled rejections across the recovery.

## Out of scope

- The restart orchestration itself (B48's supervised host restarts the
  process). Matchmaking.

Co-Authored-By: evo-bot-app[bot] <355532511+evo-bot-app[bot]@users.noreply.github.com>