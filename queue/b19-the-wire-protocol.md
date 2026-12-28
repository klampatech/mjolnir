# B19 — the wire protocol

**Lane:** logic · **Tier:** 2 · **Depends on:** B10
**Scorecard:** `queue/scorecards/b19-the-wire-protocol-scorecard.md`

## Goal

**Our protocol, not the original's.** `legal-stance.md` §2: the wire protocol is ours — a new protocol, not the original's. The original's protocol is studied (route R3, the server emulator) so we know what a protocol has to carry; we do not copy its fields.

What the client and server exchange:

- room join, team, ready, item lock, tank select, turn order, shot params, per-turn state, damage events, chat.

**Server-authoritative.** The client sends *intent*; the server sends *state*. A client that decides anything is a cheat. So the message set is split by direction, and that split is the protocol's main structural claim — a `turnOrder` message is server→client only, a `fire` intent is client→server only.

One place, one version byte.

## Files (the ownership boundary)

- `shared/protocol.js`
- `tests/protocol.test.mjs`

## Acceptance criteria — every one must PASS

1. the protocol is defined in one place with a version byte: a test asserts the module exports a single protocol version constant, that every message carries that version, and that the whole message table is reachable from one exported namespace — no second file defines a message
2. the message set covers the required ground: a test asserts the exported message table contains exactly one message for each of room join, team, ready, item lock, tank select, turn order, shot params, per-turn state, damage events and chat
3. it is server-authoritative by construction: a test asserts that every message declares a direction, that turn order, per-turn state and damage events are **server → client only**, that shot params and team and ready are **client → server intents only**, and that no client→server message carries an authoritative field (HP, delay, turn order, damage)
4. the messages round-trip: a test asserts that encoding then decoding a fixture of every message type returns an equal value, that a decode of an unknown message type throws a named error rather than returning garbage, and that a decode of a truncated payload throws
5. the item lock is a room feature and not a weather event: a test asserts the item-lock message exists in the room group, that no weather message carries an item-lock flag, and that the weather mask in the message table has no item-lock bit
6. the protocol is ours and says so: a test asserts the module's header names `legal-stance.md` §2 as the authority for the protocol being ours, and that no exported message name or field reuses an original's protocol identifier

## Verify

```bash
./scripts/gate.sh
node --test tests/protocol.test.mjs
```

## Notes

**legal-stance.md §2** is the bead's authority: "The wire protocol | **ours** — a new protocol, not the original's". **spec.md §1** supplies the *content*: teams are chosen in the room, tank select / team change / item lock / ready are room features, item lock is a **match setup toggle and not a weather event**, the turn order is re-sorted by accumulated delay every tick, and the turn counter comes from the packet and not from the client.

**The item lock is the field that keeps going wrong.** It appeared in the study as weather and the protocol emulator corrected it: item lock is a **room configuration** feature, alongside tank select, team change and ready. Criterion 5 asserts it lands in the room group and that the weather mask has no such bit — the exact shape of the mistake the study made.

**The version byte is not decoration.** The protocol will change during P3 and P4. A version byte plus a named error on an unknown version lets a client from last week's build fail loudly instead of misreading a field. Criterion 1 makes the version mandatory on every message and criterion 4 makes the unknown-type failure loud.

**Direction is the discipline.** Splitting the message table by direction is how "server-authoritative" stops being a slogan: a client→server message physically cannot carry the turn order or the HP, so there is no code path where the client asserts them. Criterion 3 asserts the *fields*, not just the labels — a message called `setTurnOrder` marked client→server but carrying an order array would pass a naive check and fail this one.

**unknowns.md U2** (the original's four unnamed event slots) constrains what the weather group may contain: the original's protocol names seven effects and leaves four slots unnamed. Our protocol does not need to reproduce that, but it must not invent four behaviours and call them recovered. The weather group's shape follows B17's seven-named-plus-four-unnamed set.

**Assumption, written down.** The encoding is JSON-compatible text over a WebSocket, with a version byte and a type tag per message. Binary framing is premature for a protocol whose traffic is a handful of small messages per turn, and JSON is inspectable in the browser devtools while a match is running — which is worth more during P4 than a few saved bytes.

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
