// owned by B21 — Google OAuth adapter
//
// Same shape as every adapter in server/auth/:
//   name, defaultScope, authorizeUrl(), exchangeCode(), fetchProfile()
//
// Credentials come from the environment (GOOGLE_CLIENT_ID and
// GOOGLE_CLIENT_SECRET); nothing secret is compiled in. exchangeCode()
// returns only the access token, and the browser never sees it.

export const name = "google";
export const defaultScope = "openid email profile";
export const authorizeEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
export const tokenEndpoint = "https://oauth2.googleapis.com/token";
export const profileEndpoint = "https://www.googleapis.com/oauth2/v3/userinfo";

/** Build the provider's authorization redirect URL. */
export function authorizeUrl({
  clientId,
  redirectUri,
  state,
  scope = defaultScope,
} = {}) {
  if (!clientId) throw new Error("google: client_id is not configured");
  if (!redirectUri) throw new Error("google: redirect_uri is not configured");
  if (!state) throw new Error("google: state is required");

  const url = new URL(authorizeEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", scope);
  url.searchParams.set("state", state);
  url.searchParams.set("access_type", "online");
  return url.href;
}

/** Exchange the authorization code for an access token. */
export async function exchangeCode({
  code,
  clientId,
  clientSecret,
  redirectUri,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!code) throw new Error("google: authorization code is missing");
  if (!clientId || !clientSecret) {
    throw new Error("google: OAuth credentials are not configured");
  }
  if (!redirectUri) throw new Error("google: redirect_uri is not configured");
  if (typeof fetchImpl !== "function") {
    throw new Error("google: fetch is unavailable");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
  });

  const res = await fetchImpl(tokenEndpoint, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res || !res.ok) {
    throw new Error(`google: token exchange failed (status ${res ? res.status : "none"})`);
  }
  const data = await res.json();
  if (!data || data.error || !data.access_token) {
    throw new Error("google: token exchange returned no access token");
  }

  // Only the access token leaves this function. Any refresh or id token the
  // provider also sent is deliberately dropped on the floor.
  return {
    accessToken: data.access_token,
    tokenType: data.token_type || "Bearer",
    scope: data.scope || defaultScope,
  };
}

/** Fetch the provider profile: the provider's user id and the player's name. */
export async function fetchProfile({
  accessToken,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!accessToken) throw new Error("google: access token is missing");
  if (typeof fetchImpl !== "function") {
    throw new Error("google: fetch is unavailable");
  }

  const res = await fetchImpl(profileEndpoint, {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res || !res.ok) {
    throw new Error(`google: profile fetch failed (status ${res ? res.status : "none"})`);
  }
  const user = await res.json();
  const providerUserId = user && user.sub != null ? String(user.sub) : "";
  // The player's own display name, shown as-is and never run through the
  // rename map (legal-stance.md §4).
  const displayName =
    user && (user.name || user.email) ? String(user.name || user.email) : "";

  if (!providerUserId || !displayName) {
    throw new Error("google: profile is missing an id or display name");
  }
  return { providerUserId, displayName };
}

/** Bind a configured adapter instance. */
export function createAdapter({
  clientId,
  clientSecret,
  redirectUri,
  fetchImpl = globalThis.fetch,
} = {}) {
  return {
    name,
    defaultScope,
    authorizeUrl: (opts = {}) =>
      authorizeUrl({
        clientId: opts.clientId ?? clientId,
        redirectUri: opts.redirectUri ?? redirectUri,
        state: opts.state,
        scope: opts.scope ?? defaultScope,
      }),
    exchangeCode: (opts = {}) =>
      exchangeCode({
        code: opts.code,
        clientId: opts.clientId ?? clientId,
        clientSecret: opts.clientSecret ?? clientSecret,
        redirectUri: opts.redirectUri ?? redirectUri,
        fetchImpl: opts.fetchImpl ?? fetchImpl,
      }),
    fetchProfile: (opts = {}) =>
      fetchProfile({
        accessToken: opts.accessToken,
        fetchImpl: opts.fetchImpl ?? fetchImpl,
      }),
  };
}

export default {
  name,
  defaultScope,
  authorizeUrl,
  exchangeCode,
  fetchProfile,
  createAdapter,
};
