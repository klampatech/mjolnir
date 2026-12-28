// tests/b21-accounts.test.mjs
//
// The runtime surface of B21 — accounts and OAuth. Every criterion in
// queue/b21-accounts-and-oauth.md is asserted against what the browser can
// actually see, not merely that a file exists. Tests use fake credentials and
// fake provider adapters: nothing here makes a real network round trip, and
// nothing prints a secret.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { openDb } from "../server/db.js";
import {
  PENDING_COOKIE,
  PUBLIC_ACCOUNT_FIELDS,
  SESSION_COOKIE,
  createAccountService,
  toPublicAccount,
} from "../server/accounts.js";
import * as githubAdapter from "../server/auth/github.js";
import * as googleAdapter from "../server/auth/google.js";
import { listAdapters } from "../server/auth/index.js";
import {
  ACCOUNT_DOM_IDS,
  renderAccount,
} from "../client/ui/account.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");

const ACCESS_TOKEN = "gho_FAKE_ACCESS_TOKEN_9f8e7d6c5b4a";
const REFRESH_TOKEN = "ghr_FAKE_REFRESH_TOKEN_1a2b3c4d5e6f";
const ID_TOKEN = "eyJ_FAKE_ID_TOKEN_4d5e6f7a8b9c";
const CLIENT_SECRET = "fake-client-secret-never-echoed";
const FIXED_ALLOW_LIST = ["avatarCosmetic", "createdAt", "id", "ourName", "provider"];

function tempDb(t) {
  const dir = mkdtempSync(join(tmpdir(), "mjolnir-b21-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, file: join(dir, "accounts.json") };
}

function makeFakeAdapter(name, profile) {
  return {
    name,
    defaultScope: "read:user",
    authorizeUrl({ clientId, redirectUri, state, scope = "read:user" }) {
      if (!clientId || !redirectUri || !state) {
        throw new Error("missing authorize params");
      }
      const url = new URL("https://github.com/login/oauth/authorize");
      url.searchParams.set("response_type", "code");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("scope", scope);
      url.searchParams.set("state", state);
      return url.href;
    },
    async exchangeCode({ code }) {
      if (code !== "valid-code") throw new Error("bad code");
      return {
        accessToken: ACCESS_TOKEN,
        refreshToken: REFRESH_TOKEN,
        idToken: ID_TOKEN,
      };
    },
    async fetchProfile({ accessToken }) {
      if (accessToken !== ACCESS_TOKEN) throw new Error("bad access token");
      return profile;
    },
  };
}

function makeService({
  dbFile,
  profile = { providerUserId: "github-user-42", displayName: "Player One" },
} = {}) {
  const github = makeFakeAdapter("github", profile);
  const google = makeFakeAdapter("google", {
    providerUserId: "google-user-99",
    displayName: "Player Two",
  });
  const service = createAccountService({
    store: openDb(dbFile),
    env: {},
    providers: {
      github: {
        clientId: "fake-github-client-id",
        clientSecret: CLIENT_SECRET,
        redirectUri: "http://127.0.0.1:8080/api/auth/github/callback",
      },
      google: {
        clientId: "fake-google-client-id",
        clientSecret: CLIENT_SECRET,
        redirectUri: "http://127.0.0.1:8080/api/auth/google/callback",
      },
    },
    adapters: { github, google },
    now: () => Date.UTC(2026, 11, 28, 12, 0, 0),
  });
  return { service, github, google };
}

async function startSignIn(service, provider = "github") {
  const res = await service.handleRequest({
    method: "GET",
    url: `/api/auth/${provider}/start`,
  });
  assert.equal(res.status, 302, `start must redirect (got ${res.status})`);
  const location = res.headers.location;
  assert.ok(location, "start must set a Location header");
  const setCookies = res.headers["set-cookie"] || [];
  const pendingSetCookie = setCookies.find((c) =>
    c.startsWith(`${PENDING_COOKIE}=`),
  );
  assert.ok(pendingSetCookie, "start must set the pending-state cookie");
  const state = new URL(location).searchParams.get("state");
  assert.ok(state, "authorize URL must carry state");
  return {
    res,
    location,
    state,
    pendingSetCookie,
    pendingCookie: pendingSetCookie.split(";")[0],
  };
}

async function runCallback(
  service,
  provider,
  { state, code = "valid-code", cookie } = {},
) {
  const qs = new URLSearchParams();
  if (code !== undefined) qs.set("code", code);
  if (state !== undefined) qs.set("state", state);
  return service.handleRequest({
    method: "GET",
    url: `/api/auth/${provider}/callback?${qs.toString()}`,
    headers: cookie ? { cookie } : {},
  });
}

function sessionSetCookie(res) {
  const setCookies = res.headers["set-cookie"] || [];
  return setCookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
}

async function signIn(service, provider = "github") {
  const started = await startSignIn(service, provider);
  const res = await runCallback(service, provider, {
    state: started.state,
    cookie: started.pendingCookie,
  });
  assert.equal(res.status, 200, `sign-in failed: ${res.body}`);
  const sessionCookie = sessionSetCookie(res);
  assert.ok(sessionCookie, "successful sign-in must set the session cookie");
  return {
    started,
    res,
    sessionCookie,
    sessionPair: sessionCookie.split(";")[0],
    body: JSON.parse(res.body),
  };
}

// ── 1. state is checked ──────────────────────────────────────────────────
test("B21.1 a callback with the wrong state is rejected with 4xx and creates no session", async (t) => {
  const { file } = tempDb(t);
  const { service } = makeService({ dbFile: file });
  const started = await startSignIn(service);

  const res = await runCallback(service, "github", {
    state: "definitely-not-the-stored-state",
    cookie: started.pendingCookie,
  });
  assert.ok(
    res.status >= 400 && res.status < 500,
    `wrong state must be 4xx, got ${res.status}`,
  );
  assert.equal(
    sessionSetCookie(res),
    undefined,
    "a rejected callback must not set a session cookie",
  );
  assert.equal(JSON.parse(res.body).account, undefined);

  // No session was created: /api/me is 401 with no cookie and with only the
  // pending-state cookie.
  const meNoCookie = await service.handleRequest({
    method: "GET",
    url: "/api/me",
  });
  assert.equal(meNoCookie.status, 401);
  const mePending = await service.handleRequest({
    method: "GET",
    url: "/api/me",
    headers: { cookie: started.pendingCookie },
  });
  assert.equal(mePending.status, 401);

  // A callback with no pending cookie at all is also rejected.
  const noPending = await runCallback(service, "github", {
    state: started.state,
  });
  assert.ok(noPending.status >= 400 && noPending.status < 500);
});

// ── 2. state is single-use ───────────────────────────────────────────────
test("B21.2 a callback with the correct state succeeds once; replay is rejected", async (t) => {
  const { file } = tempDb(t);
  const { service } = makeService({ dbFile: file });
  const first = await signIn(service);

  // The same callback URL (same code, same state, same pending cookie).
  const replay = await runCallback(service, "github", {
    state: first.started.state,
    cookie: first.started.pendingCookie,
  });
  assert.ok(
    replay.status >= 400 && replay.status < 500,
    `replayed state must be 4xx, got ${replay.status}`,
  );
  assert.equal(sessionSetCookie(replay), undefined);

  // The session from the single successful callback is the only one and works.
  const me = await service.handleRequest({
    method: "GET",
    url: "/api/me",
    headers: { cookie: first.sessionPair },
  });
  assert.equal(me.status, 200);
  assert.equal(JSON.parse(me.body).account.id, first.body.account.id);
});

// ── 3. session cookie flags ──────────────────────────────────────────────
test("B21.3 the session cookie is HttpOnly and SameSite, and invisible to document.cookie", async (t) => {
  const { file } = tempDb(t);
  const { service } = makeService({ dbFile: file });
  const { res, sessionCookie } = await signIn(service);

  assert.match(sessionCookie, new RegExp(`^${SESSION_COOKIE}=[^;]+`));
  assert.match(sessionCookie, /;\s*HttpOnly\b/i);
  assert.match(sessionCookie, /;\s*SameSite=(Lax|Strict)\b/i);
  assert.match(sessionCookie, /;\s*Path=\//i);

  const value = sessionCookie.split(";")[0].slice(SESSION_COOKIE.length + 1);
  assert.ok(value.length >= 16, "session id must be an opaque non-trivial id");

  // The client-side view: a browser hides HttpOnly cookies from
  // document.cookie. Model that from the raw Set-Cookie headers.
  const setCookies = res.headers["set-cookie"] || [];
  assert.ok(setCookies.includes(sessionCookie));
  const documentCookie = setCookies
    .filter((c) => !/;\s*HttpOnly\b/i.test(c))
    .map((c) => c.split(";")[0])
    .join("; ");
  assert.ok(
    !documentCookie.includes(SESSION_COOKIE) &&
      !documentCookie.includes(value),
    "the session cookie must be absent from document.cookie",
  );
});

// ── 4. provider token never echoed ───────────────────────────────────────
function collectKeys(value, out = []) {
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, out);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      collectKeys(v, out);
    }
  }
  return out;
}

test("B21.4 the sign-in response never echoes a provider token or secret", async (t) => {
  const { file } = tempDb(t);
  const { service } = makeService({ dbFile: file });
  const { res, body } = await signIn(service);

  for (const secret of [
    ACCESS_TOKEN,
    REFRESH_TOKEN,
    ID_TOKEN,
    CLIENT_SECRET,
  ]) {
    assert.ok(
      !res.body.includes(secret),
      "the response body must not contain a provider token or secret",
    );
  }
  assert.doesNotMatch(
    res.body,
    /"(?:access_?token|refresh_?token|id_?token|provider_?token|client_?secret|secret)"/i,
    "no token-shaped key may appear in the response body",
  );

  const keys = collectKeys(JSON.parse(res.body));
  for (const key of keys) {
    assert.doesNotMatch(
      key,
      /token|secret|password/i,
      `token-shaped key leaked to the client: ${key}`,
    );
  }
  assert.deepEqual(Object.keys(body), ["account"]);
});

// ── 5. client account payload allow-list ─────────────────────────────────
test("B21.5 the client-visible account payload is exactly the allow-listed fields", async (t) => {
  const { file } = tempDb(t);
  const { service } = makeService({ dbFile: file });
  const { sessionPair, body } = await signIn(service);

  assert.deepEqual(
    [...PUBLIC_ACCOUNT_FIELDS].sort(),
    FIXED_ALLOW_LIST,
    "PUBLIC_ACCOUNT_FIELDS is the fixed allow-list",
  );
  assert.deepEqual(Object.keys(body.account).sort(), FIXED_ALLOW_LIST);
  assert.equal(body.account.providerUserId, undefined);

  const me = await service.handleRequest({
    method: "GET",
    url: "/api/me",
    headers: { cookie: sessionPair },
  });
  assert.equal(me.status, 200);
  assert.deepEqual(
    Object.keys(JSON.parse(me.body).account).sort(),
    FIXED_ALLOW_LIST,
  );

  // A deliberately polluted record still projects to exactly the allow-list.
  const projected = toPublicAccount({
    ...body.account,
    providerUserId: "provider-internal-id",
    accessToken: ACCESS_TOKEN,
    refreshToken: REFRESH_TOKEN,
    idToken: ID_TOKEN,
    clientSecret: CLIENT_SECRET,
  });
  assert.deepEqual(Object.keys(projected).sort(), FIXED_ALLOW_LIST);
});

// ── 6. account record persists ───────────────────────────────────────────
test("B21.6 an account record persists to disk with its provider identity, display name and timestamp", async (t) => {
  const { file } = tempDb(t);
  // The player's own display name is shown as-is — even when it happens to
  // be an original name, the rename map does not touch it (legal-stance §4).
  const { service } = makeService({
    dbFile: file,
    profile: { providerUserId: "provider-user-6", displayName: "Mage" },
  });
  const { body } = await signIn(service);
  const id = body.account.id;

  // A fresh store instance reads from disk — no in-memory cache to fool us.
  const fresh = openDb(file);
  const record = fresh.findById(id);
  assert.ok(record, "the account must be re-readable from a fresh store");
  assert.equal(record.id, id);
  assert.equal(record.provider, "github");
  assert.equal(record.providerUserId, "provider-user-6");
  assert.equal(record.ourName, "Mage");
  assert.equal(
    record.ourName,
    "Mage",
    "the provider display name must not be sanitised into a renamed one",
  );
  assert.equal(typeof record.createdAt, "string");
  assert.ok(
    !Number.isNaN(Date.parse(record.createdAt)),
    "createdAt must be a valid timestamp",
  );

  const onDisk = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(onDisk.accounts.length, 1);
  assert.deepEqual(onDisk.accounts[0], record);
});

// ── 7. signing in twice is idempotent ────────────────────────────────────
test("B21.7 signing in twice with the same provider id yields the same account id and one row", async (t) => {
  const { file } = tempDb(t);
  const profile = {
    providerUserId: "stable-provider-user-7",
    displayName: "Same Player",
  };

  const first = await signIn(makeService({ dbFile: file, profile }).service);
  // Second sign-in through a brand-new service and fresh store on the same file.
  const second = await signIn(makeService({ dbFile: file, profile }).service);

  assert.equal(second.body.account.id, first.body.account.id);

  const rows = openDb(file).all();
  assert.equal(rows.length, 1, "no duplicate account rows");
  assert.equal(rows[0].id, first.body.account.id);
  assert.equal(rows[0].providerUserId, "stable-provider-user-7");
});

// ── 8. both providers wired with the same shape ──────────────────────────
test("B21.8 GitHub and Google adapters share a shape and build valid authorize URLs", async () => {
  const files = readdirSync(join(REPO, "server", "auth"));
  assert.ok(files.includes("github.js"), "server/auth/github.js must exist");
  assert.ok(files.includes("google.js"), "server/auth/google.js must exist");

  const expected = [
    {
      name: "github",
      host: "github.com",
      module: githubAdapter,
      profileBody: { id: 101, login: "octoplayer", name: "Octo Player" },
      expectProviderUserId: "101",
      expectDisplayName: "Octo Player",
    },
    {
      name: "google",
      host: "accounts.google.com",
      module: googleAdapter,
      profileBody: { sub: "google-202", name: "G Player" },
      expectProviderUserId: "google-202",
      expectDisplayName: "G Player",
    },
  ];

  const wired = listAdapters();
  assert.equal(wired.length, 2);
  assert.deepEqual(
    wired.map((a) => a.name).sort(),
    ["github", "google"],
  );

  for (const exp of expected) {
    const adapter = exp.module;
    for (const fn of ["authorizeUrl", "exchangeCode", "fetchProfile"]) {
      assert.equal(
        typeof adapter[fn],
        "function",
        `${exp.name} adapter must expose ${fn}()`,
      );
    }

    const redirectUri = `https://mjolnir.example/api/auth/${exp.name}/callback`;
    const url = adapter.authorizeUrl({
      clientId: "fake-client-id",
      redirectUri,
      state: "state-abc-123",
    });
    const parsed = new URL(url);
    assert.equal(parsed.protocol, "https:");
    assert.equal(parsed.hostname, exp.host);
    assert.equal(parsed.searchParams.get("state"), "state-abc-123");
    assert.equal(parsed.searchParams.get("client_id"), "fake-client-id");
    assert.equal(parsed.searchParams.get("redirect_uri"), redirectUri);
    assert.ok(
      parsed.searchParams.get("scope"),
      `${exp.name} authorize URL must carry scope`,
    );

    // Exercise exchange and profile with an injected fake fetch — no network.
    const calls = [];
    const fetchImpl = async (urlString, opts = {}) => {
      calls.push({ url: urlString, opts });
      if (String(urlString).includes("token")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "provider-access-token",
            token_type: "bearer",
            refresh_token: "provider-refresh-token",
            id_token: "provider-id-token",
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => exp.profileBody,
      };
    };

    const exchanged = await adapter.exchangeCode({
      code: "auth-code",
      clientId: "fake-client-id",
      clientSecret: CLIENT_SECRET,
      redirectUri,
      fetchImpl,
    });
    assert.equal(exchanged.accessToken, "provider-access-token");
    assert.deepEqual(
      Object.keys(exchanged).sort(),
      ["accessToken", "scope", "tokenType"],
      "exchangeCode must not hand back refresh/id tokens",
    );

    const profile = await adapter.fetchProfile({
      accessToken: exchanged.accessToken,
      fetchImpl,
    });
    assert.equal(profile.providerUserId, exp.expectProviderUserId);
    assert.equal(profile.displayName, exp.expectDisplayName);
    assert.equal(calls.length, 2);
  }
});

// ── 9. no payment surface ────────────────────────────────────────────────
test("B21.9 server/ contains no payment-shaped surface", () => {
  const forbidden = [
    /\bpayment/i,
    /\bpurchase/i,
    /\bcheckout/i,
    /\bsubscription/i,
    /\bstripe/i,
    /\bpaypal/i,
    /\bbilling/i,
    /\binvoice/i,
    /\bdonat(?:e|ion)/i,
    /\bwallet/i,
    /\bpricing/i,
    /\bprice/i,
    /\bbuy(?:ing|s)?\b/i,
    /\bsell(?:ing|s)?\b/i,
    /\bsale\b/i,
    /\badvertis/i,
    /\bsponsor/i,
    /\bmerch/i,
    /\brefund/i,
    /\bshop\b/i,
    /\bcart\b/i,
    /\bmonetis/i,
    /\bmonetiz/i,
    /\bvenmo/i,
    /\bcoinbase/i,
  ];

  function walk(dir) {
    const out = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) out.push(...walk(full));
      else out.push(full);
    }
    return out;
  }

  const files = walk(join(REPO, "server"));
  assert.ok(files.length > 0, "server/ has source files to scan");
  const hits = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const re of forbidden) {
      const match = re.exec(text);
      if (match) {
        hits.push(`${relative(REPO, file)}: ${match[0]}`);
      }
    }
  }
  assert.deepEqual(
    hits,
    [],
    `payment-shaped token(s) found in server/: ${hits.join(", ")}`,
  );
});

// ── 10. client account module DOM contract ───────────────────────────────
function makeFakeDocument() {
  return {
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        id: "",
        textContent: "",
        attributes: {},
        children: [],
        listeners: {},
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === "id") this.id = String(value);
        },
        getAttribute(name) {
          return this.attributes[name];
        },
        addEventListener(type, fn) {
          this.listeners[type] = fn;
        },
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren() {
          this.children.length = 0;
        },
      };
    },
  };
}

function makeRoot() {
  return {
    ownerDocument: makeFakeDocument(),
    children: [],
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    replaceChildren() {
      this.children.length = 0;
    },
  };
}

function findAll(node, predicate, out = []) {
  if (predicate(node)) out.push(node);
  for (const child of node.children || []) findAll(child, predicate, out);
  return out;
}

function findById(root, id) {
  return findAll(root, (n) => n.id === id)[0];
}

test("B21.10 client account module renders signed-in name/avatar and a sign-in control", () => {
  assert.equal(ACCOUNT_DOM_IDS.root, "account");
  assert.equal(ACCOUNT_DOM_IDS.signedIn, "account-signed-in");
  assert.equal(ACCOUNT_DOM_IDS.name, "account-name");
  assert.equal(ACCOUNT_DOM_IDS.avatar, "account-avatar");
  assert.equal(ACCOUNT_DOM_IDS.signIn, "account-sign-in");

  // Signed out: a sign-in control, no signed-in section.
  const signedOutRoot = makeRoot();
  let clicked = 0;
  renderAccount(signedOutRoot, null, {
    onSignIn: () => {
      clicked += 1;
    },
  });
  const signIn = findById(signedOutRoot, ACCOUNT_DOM_IDS.signIn);
  assert.ok(signIn, "signed-out state must render the sign-in control");
  assert.equal(signIn.tagName, "BUTTON");
  assert.equal(signIn.textContent, "Sign in");
  assert.equal(findById(signedOutRoot, ACCOUNT_DOM_IDS.signedIn), undefined);
  assert.equal(typeof signIn.listeners.click, "function");
  signIn.listeners.click();
  assert.equal(clicked, 1, "the sign-in control invokes onSignIn");

  // Signed in: name and avatar from the payload, no sign-in control.
  const signedInRoot = makeRoot();
  const payload = {
    id: "account-10",
    provider: "github",
    ourName: "Mage",
    avatarCosmetic: "cosmetic-crown-azure",
    createdAt: "2026-12-28T12:00:00.000Z",
  };
  renderAccount(signedInRoot, payload, {
    onSignIn: () => assert.fail("no sign-in control when signed in"),
  });
  const signedIn = findById(signedInRoot, ACCOUNT_DOM_IDS.signedIn);
  assert.ok(signedIn, "signed-in state must render the signed-in section");
  const name = findById(signedInRoot, ACCOUNT_DOM_IDS.name);
  assert.ok(name, "signed-in state must render the name");
  assert.equal(name.textContent, payload.ourName);
  const avatar = findById(signedInRoot, ACCOUNT_DOM_IDS.avatar);
  assert.ok(avatar, "signed-in state must render the avatar");
  assert.equal(
    avatar.attributes["data-cosmetic"],
    payload.avatarCosmetic,
  );
  assert.equal(findById(signedInRoot, ACCOUNT_DOM_IDS.signIn), undefined);

  // Signed-in state is driven by the payload: an empty account is signed out.
  const clearedRoot = makeRoot();
  renderAccount(clearedRoot, null);
  assert.equal(findById(clearedRoot, ACCOUNT_DOM_IDS.signedIn), undefined);
  assert.ok(findById(clearedRoot, ACCOUNT_DOM_IDS.signIn));
});
