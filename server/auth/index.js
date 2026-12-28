// owned by B21 — the OAuth adapters, configured from the environment
//
// The two providers are deliberately the same shape so accounts.js can drive
// both through one code path (and so the scorecard's adapter iteration can
// check them the same way).

import * as github from "./github.js";
import * as google from "./google.js";

export const adapters = Object.freeze({ github, google });

/** The provider adapters, in a stable order. */
export function listAdapters() {
  return [github, google];
}

function providerConfig(provider, env, baseUrl) {
  const prefix = provider.toUpperCase();
  const clientId = env[`${prefix}_CLIENT_ID`] || "";
  const clientSecret = env[`${prefix}_CLIENT_SECRET`] || "";
  const root = String(
    baseUrl ||
      env.MJOLNIR_PUBLIC_URL ||
      env.MJOLNIR_BASE_URL ||
      "http://127.0.0.1:8080",
  ).replace(/\/+$/, "");
  const redirectUri =
    env[`${prefix}_REDIRECT_URI`] || `${root}/api/auth/${provider}/callback`;
  return { clientId, clientSecret, redirectUri };
}

/** Build configured adapters from env or explicit provider configs. */
export function createAdapters({
  env = process.env,
  fetchImpl = globalThis.fetch,
  baseUrl,
  providers,
} = {}) {
  const make = (provider, mod) => {
    const cfg =
      providers && providers[provider]
        ? providers[provider]
        : providerConfig(provider, env, baseUrl);
    return mod.createAdapter({ ...cfg, fetchImpl });
  };
  return {
    github: make("github", github),
    google: make("google", google),
  };
}
