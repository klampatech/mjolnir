# B21 scorecard — accounts and OAuth

**Bead:** `queue/b21-accounts-and-oauth.md`
bead: B21
**Lane:** infra · **Tier:** 2 · **Depends on:** B01
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the OAuth state parameter is checked — a callback whose `state` does not match the stored value is rejected with a 4xx and creates no session; a `GET /api/me` afterwards returns 401 | ☐ | |
| 2 | the state is single-use — a callback with the correct state succeeds exactly once and the replayed callback URL is rejected | ☐ | |
| 3 | the session cookie is httpOnly and SameSite — the `Set-Cookie` header on a successful sign-in contains `HttpOnly` and `SameSite=Lax` (or `Strict`), and the cookie value is not readable from `document.cookie` | ☐ | |
| 4 | the provider token is never echoed to the client — the sign-in response body contains no access token, refresh token, `id_token` or provider secret, asserted by scanning the serialised body for the token string and token-shaped keys | ☐ | |
| 5 | the client-visible account payload is exactly the allow-listed fields (id, provider, ourName, avatarCosmetic, createdAt); any extra field fails the test | ☐ | |
| 6 | an account record persists — sign in, re-read the account from `server/db.js` from disk (not from an in-memory cache), and the record has a stable id, the provider, the provider's user id, our display name and a creation timestamp | ☐ | |
| 7 | signing in twice with the same provider id yields the same account id — no duplicate account rows | ☐ | |
| 8 | `server/auth/` contains a GitHub adapter and a Google adapter with the same shape; each authorize-URL builder returns a well-formed https URL to the right provider host with `state`, `client_id`, `redirect_uri` and `scope` present | ☐ | |
| 9 | no payment surface exists — a scan of `server/` finds no payment, purchase, checkout, subscription, stripe or paypal token, and no endpoint mints currency for money | ☐ | |
| 10 | `client/ui/account.js` renders the signed-in name and avatar from the account payload and a sign-in control when there is no session — DOM-shape assertion machine-checkable; anything needing a real browser render is MANUAL | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
