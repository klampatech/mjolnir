// owned by B21 — OAuth sessions and account records
//
// Non-commercial (legal-stance.md §1): Gold is earned in matches only and
// cannot be exchanged for anything; this module has no commercial surface
// and adds none.
//
// Security posture:
//   - OAuth state is a server-side nonce tied to a pending session cookie.
//     It is checked before anything else and is single-use.
//   - Sessions are server-authoritative: the cookie is an opaque id and the
//     server holds the truth.
//   - The session cookie is HttpOnly and SameSite=Lax.
//   - Provider tokens stay on the server. The client only ever receives the
//     allow-listed account fields in toPublicAccount().
//
// Endpoints:
//   GET  /api/auth/:provider/start     -> 302 to the provider, with state
//   GET  /api/auth/:provider/callback  -> exchanges code, sets session
//   GET  /api/me                       -> the public account, or 401
//   POST /api/logout                   -> revokes the session

import { randomBytes } from "node:crypto";
import { defaultDbPath, openDb } from "./db.js";
import { createAdapters } from "./auth/index.js";

/** The ONLY account fields the browser ever sees — fixed allow-list. */
export const PUBLIC_ACCOUNT_FIELDS = Object.freeze([
  "id",
  "provider",
  "ourName",
  "avatarCosmetic",
  "createdAt",
]);

export const SESSION_COOKIE = "mjolnir_session";
export const PENDING_COOKIE = "mjolnir_oauth_pending";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const STATE_TTL_MS = 10 * 60 * 1000;

/** Project an account record onto the fixed client allow-list. */
export function toPublicAccount(account) {
  if (!account || typeof account !== "object") return null;
  return {
    id: account.id,
    provider: account.provider,
    ourName: account.ourName,
    avatarCosmetic: account.avatarCosmetic,
    createdAt: account.createdAt,
  };
}

function jsonResponse(status, body, extraHeaders = {}) {
  return {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  };
}

function headerValue(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") return headers.get(name) || "";
  const wanted = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === wanted) {
      const value = headers[key];
      return Array.isArray(value) ? value.join("; ") : String(value ?? "");
    }
  }
  return "";
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(";")) {
    const at = part.indexOf("=");
    if (at < 0) continue;
    const key = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

function cookieHeader(name, value, maxAgeSeconds, { clear = false } = {}) {
  // HttpOnly and SameSite are not optional. No Secure flag: the dev host is
  // plain http; the public host (B28) terminates TLS in front of this.
  if (clear) {
    return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  }
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function createAccountService(options = {}) {
  const env = options.env || process.env;
  const now = options.now || (() => Date.now());
  const randomId = options.randomId || (() => randomBytes(24).toString("base64url"));
  const store = options.store || openDb(defaultDbPath(env));
  const providerOptions = options.providers || {};
  const adapterMap =
    options.adapters || createAdapters({ env, fetchImpl: options.fetchImpl });
  const sessionTtlMs = options.sessionTtlMs ?? SESSION_TTL_MS;
  const stateTtlMs = options.stateTtlMs ?? STATE_TTL_MS;

  // Server-side truth. The browser only holds opaque ids.
  const pendingStates = new Map(); // pendingId -> { provider, state, expiresAt }
  const sessions = new Map(); // sessionId -> { accountId, expiresAt }

  function purgeExpired() {
    const t = now();
    for (const [id, entry] of pendingStates) {
      if (entry.expiresAt <= t) pendingStates.delete(id);
    }
    for (const [id, entry] of sessions) {
      if (entry.expiresAt <= t) sessions.delete(id);
    }
  }

  function providerSettings(provider) {
    const prefix = provider.toUpperCase();
    const supplied = providerOptions[provider] || {};
    const root = String(
      env.MJOLNIR_PUBLIC_URL ||
        env.MJOLNIR_BASE_URL ||
        "http://127.0.0.1:8080",
    ).replace(/\/+$/, "");
    return {
      clientId: supplied.clientId || env[`${prefix}_CLIENT_ID`] || "",
      clientSecret: supplied.clientSecret || env[`${prefix}_CLIENT_SECRET`] || "",
      redirectUri:
        supplied.redirectUri ||
        env[`${prefix}_REDIRECT_URI`] ||
        `${root}/api/auth/${provider}/callback`,
    };
  }

  function sessionFor(cookies) {
    const id = cookies[SESSION_COOKIE];
    if (!id) return null;
    const session = sessions.get(id);
    if (!session) return null;
    if (session.expiresAt <= now()) {
      sessions.delete(id);
      return null;
    }
    return session;
  }

  function createSession(accountId) {
    const id = randomId();
    sessions.set(id, { accountId, expiresAt: now() + sessionTtlMs });
    return id;
  }

  function handleMe(cookies) {
    const session = sessionFor(cookies);
    if (!session) return jsonResponse(401, { error: "unauthenticated" });
    const account = store.findById(session.accountId);
    if (!account) return jsonResponse(401, { error: "unauthenticated" });
    return jsonResponse(200, { account: toPublicAccount(account) });
  }

  function handleLogout(cookies) {
    const id = cookies[SESSION_COOKIE];
    if (id) sessions.delete(id);
    return jsonResponse(
      200,
      { ok: true },
      { "set-cookie": [cookieHeader(SESSION_COOKIE, "", 0, { clear: true })] },
    );
  }

  function handleStart(provider) {
    purgeExpired();
    const adapter = adapterMap[provider];
    const settings = providerSettings(provider);
    const pendingId = randomId();
    const state = randomId();
    pendingStates.set(pendingId, {
      provider,
      state,
      expiresAt: now() + stateTtlMs,
    });

    let location;
    try {
      location = adapter.authorizeUrl({
        clientId: settings.clientId,
        redirectUri: settings.redirectUri,
        state,
        scope: adapter.defaultScope || adapter.scope,
      });
    } catch {
      pendingStates.delete(pendingId);
      return jsonResponse(503, { error: "provider_not_configured" });
    }

    return {
      status: 302,
      headers: {
        location,
        "set-cookie": [
          cookieHeader(
            PENDING_COOKIE,
            pendingId,
            Math.floor(stateTtlMs / 1000),
          ),
        ],
      },
      body: "",
    };
  }

  async function handleCallback(provider, params, cookies) {
    purgeExpired();
    const pendingId = cookies[PENDING_COOKIE];
    const entry = pendingId ? pendingStates.get(pendingId) : null;
    const state = params.get("state") || "";
    const code = params.get("code") || "";

    // The state parameter must match the server-side nonce stored for this
    // pending session. Wrong or missing state is rejected before any exchange
    // and creates no session. The entry is left intact so an unrelated bogus
    // callback cannot cancel a real sign-in.
    if (
      !entry ||
      entry.provider !== provider ||
      entry.expiresAt <= now() ||
      !state ||
      state !== entry.state
    ) {
      return jsonResponse(400, { error: "invalid_state" });
    }

    if (!code) return jsonResponse(400, { error: "missing_code" });

    // Single-use: consume the nonce BEFORE exchanging, so replaying this
    // callback URL can never mint a second session.
    pendingStates.delete(pendingId);

    const adapter = adapterMap[provider];
    const settings = providerSettings(provider);
    let profile;
    try {
      const exchanged = await adapter.exchangeCode({
        code,
        clientId: settings.clientId,
        clientSecret: settings.clientSecret,
        redirectUri: settings.redirectUri,
      });
      const accessToken = exchanged && exchanged.accessToken;
      if (!accessToken) throw new Error("no access token");
      profile = await adapter.fetchProfile({ accessToken });
      // The access token dies here: it is never stored, serialised or echoed.
    } catch {
      return jsonResponse(502, { error: "provider_exchange_failed" });
    }

    if (!profile || !profile.providerUserId || !profile.displayName) {
      return jsonResponse(502, { error: "provider_profile_incomplete" });
    }

    const account = store.upsertFromOAuth({
      provider,
      providerUserId: String(profile.providerUserId),
      ourName: String(profile.displayName),
      now: new Date(now()).toISOString(),
    });

    const sessionId = createSession(account.id);
    return jsonResponse(
      200,
      { account: toPublicAccount(account) },
      {
        "set-cookie": [
          cookieHeader(
            SESSION_COOKIE,
            sessionId,
            Math.floor(sessionTtlMs / 1000),
          ),
          cookieHeader(PENDING_COOKIE, "", 0, { clear: true }),
        ],
      },
    );
  }

  async function handleRequest({ method = "GET", url = "/", headers = {} } = {}) {
    let parsed;
    try {
      parsed = new URL(url, "http://localhost");
    } catch {
      return jsonResponse(400, { error: "bad_request" });
    }
    const path = parsed.pathname;
    const verb = String(method).toUpperCase();
    const cookies = parseCookies(headerValue(headers, "cookie"));

    if (verb === "GET" && path === "/api/me") return handleMe(cookies);
    if (verb === "POST" && path === "/api/logout") return handleLogout(cookies);

    const match = /^\/api\/auth\/([a-z0-9_-]+)\/(start|callback)$/.exec(path);
    if (match && verb === "GET") {
      const [, provider, action] = match;
      if (!Object.prototype.hasOwnProperty.call(adapterMap, provider)) {
        return jsonResponse(404, { error: "unknown_provider" });
      }
      if (action === "start") return handleStart(provider);
      return handleCallback(provider, parsed.searchParams, cookies);
    }

    return jsonResponse(404, { error: "not_found" });
  }

  return {
    handleRequest,
    store,
    providers: Object.keys(adapterMap),
  };
}

/** Bridge the request handler onto node:http. */
export function createAccountsHttpHandler(service) {
  return async function accountsHttpHandler(req, res) {
    const result = await service.handleRequest({
      method: req.method,
      url: req.url,
      headers: req.headers,
    });
    res.writeHead(result.status, result.headers);
    res.end(result.body);
  };
}
