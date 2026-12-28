# B21 — accounts and OAuth

**Lane:** infra · **Tier:** 2 · **Depends on:** B01
**Scorecard:** `queue/scorecards/b21-accounts-and-oauth-scorecard.md`

## Goal

Kyle hosts a public server; everyone connects via browser; accounts carry avatar cosmetics, stats and gold. GitHub + Google OAuth, session cookies, a persisted account record.

**This bead is the security-sensitive one.** The acceptance criteria are about the *runtime surface* — what the browser can and cannot see — not about the existence of files. A green suite that never asserts "the provider token is not in the client payload" is a weak gate.

**Non-commercial, and the code must say so.** No monetisation, no advertising, no in-app purchase, no payment provider, no "buy gold" endpoint. Gold is earned in matches and has no cash value (`docs/thors-hammer-1to1/legal-stance.md` §1).

## Files (the ownership boundary)

- `server/accounts.js`
- `server/db.js`
- `client/ui/account.js`
- `server/auth/`

## Acceptance criteria — every one must PASS

1. **the OAuth state parameter is checked.** A callback whose `state` does not match the value stored for the session is rejected with a 4xx and **no session is created**. Asserted by driving the callback handler directly with a wrong state and reading back the response: it is a rejection, and a `GET /api/me` afterwards returns 401.
2. **the state is single-use.** A callback with the *correct* state succeeds exactly once; replaying the same callback URL a second time is rejected. Asserted by calling the callback twice with the same state and reading back the second response.
3. **the session cookie is httpOnly and SameSite.** The `Set-Cookie` header on a successful sign-in contains `HttpOnly` and `SameSite=Lax` (or `Strict`), and its value is not readable from `document.cookie`. Asserted by reading the raw header back off the response and by checking the cookie is absent from a client-side script's view.
4. **the provider token is never echoed to the client.** After a successful sign-in, the response body contains **no** access token, refresh token, `id_token`, or provider secret — asserted by scanning the serialised body for the token string and for the token-shaped keys, not by a code review.
5. **the token is not readable at rest by the client.** The client-visible account payload is exactly the allow-listed fields (id, provider, ourName, avatarCosmetic, createdAt); any extra field — in particular anything token-shaped — fails the test. Asserted against a fixed allow-list, so a new field has to be added deliberately.
6. **an account record persists.** Sign in, then read the account back from `server/db.js` **after a fresh read of the store** (not from an in-memory cache): the record has a stable id, the provider, the provider's user id, our display name, and a creation timestamp. Asserted by writing, re-reading from disk, and comparing.
7. **signing in twice with the same provider id yields the same account id** — no duplicate account rows. Asserted by signing in twice and comparing the two ids.
8. **both providers are wired**: `server/auth/` contains a GitHub adapter and a Google adapter, and each exposes the same shape (authorize URL builder, callback exchange, profile fetch). Asserted by iterating the adapters and calling each one's authorize-URL builder, checking the result is a well-formed https URL to the right provider host with the `state`, `client_id`, `redirect_uri` and `scope` parameters present.
9. **no payment surface exists.** A scan of `server/` for payment, purchase, checkout, subscription, stripe, paypal and similar tokens finds none; and there is no endpoint that mints currency for money. Asserted by a scan, so a later bead cannot quietly add monetisation.
10. **the client account module shows the signed-in state.** `client/ui/account.js` renders the signed-in name and avatar from the account payload, and renders a sign-in control when there is no session. Asserted against the module's DOM contract in the same style as the other client beads — **MANUAL** for anything that needs a real browser render; the DOM-shape assertion itself is machine-checkable.

## Verify

```bash
node --test tests/
./scripts/gate.sh
```

## Notes

- **The provider secrets live outside the repo.** `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` / `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` come from the environment (`.env` is already gitignored; B01 keeps it that way). The bead's own tests must run with **fake** credentials — no test may require a real OAuth round trip, and no test may print a secret.
- **No npm dependencies.** B01's manifest has zero dependencies, and that stays true: the OAuth dance is a redirect, a code exchange and a profile fetch, all of which `node:https` and `fetch` do. Do not add an OAuth library. The `state` store is a signed, expiring cookie or a server-side nonce in the session store — the server-side nonce is the better choice and is what criterion 1 should assert.
- **The two rear-facing mobiles and the rename map do not affect this bead**, but the legal rule does: a provider's display name is *the user's own name*, not an original game's name, so it is displayed as-is and is not subject to the rename map (`legal-stance.md` §4). The account's *display* name is the player's, not ours — that is the one name in the game we do not control, and it must not be sanitised into an original name.
- **Gold and cosmetics are B22, not this bead.** This bead creates the *account* — the row the meta layer hangs off. Criterion 6 requires the account record to persist; the cosmetics, stats and gold columns belong to B22 and are added there. Do not build the meta layer here.
- **Sessions are server-authoritative.** The session cookie is an opaque id; the server holds the truth. That keeps the whole thing consistent with PLAN.md §2 ("the client renders; the server decides") and means revoking a session is a server-side act.
- The account screen's *visual* quality is an art-lane concern (B27 owns the room and account screens). B21 owns the module's data contract and its DOM ids; B27 owns how it looks. One owner per DOM id (STANDING-RULES §Code conventions) — agree the ids in the PR body and note them in `docs/PLAN.md`.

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
