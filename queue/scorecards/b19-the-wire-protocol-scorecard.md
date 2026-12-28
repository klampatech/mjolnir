# B19 scorecard — the wire protocol

**Bead:** `queue/b19-the-wire-protocol.md`
bead: B19
**Lane:** logic · **Tier:** 2 · **Depends on:** B10
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the protocol is defined in one place with a version byte: a test asserts the module exports a single protocol version constant, that every message carries that version, and that the whole message table is reachable from one exported namespace — no second file defines a message | ☐ | |
| 2 | the message set covers the required ground: a test asserts the exported message table contains exactly one message for each of room join, team, ready, item lock, tank select, turn order, shot params, per-turn state, damage events and chat | ☐ | |
| 3 | it is server-authoritative by construction: a test asserts that every message declares a direction, that turn order, per-turn state and damage events are **server → client only**, that shot params and team and ready are **client → server intents only**, and that no client→server message carries an authoritative field (HP, delay, turn order, damage) | ☐ | |
| 4 | the messages round-trip: a test asserts that encoding then decoding a fixture of every message type returns an equal value, that a decode of an unknown message type throws a named error rather than returning garbage, and that a decode of a truncated payload throws | ☐ | |
| 5 | the item lock is a room feature and not a weather event: a test asserts the item-lock message exists in the room group, that no weather message carries an item-lock flag, and that the weather mask in the message table has no item-lock bit | ☐ | |
| 6 | the protocol is ours and says so: a test asserts the module's header names `legal-stance.md` §2 as the authority for the protocol being ours, and that no exported message name or field reuses an original's protocol identifier | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
