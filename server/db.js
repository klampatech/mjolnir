// owned by B21/B22 — persistence
//
// A tiny file-backed account store with no dependencies and no in-memory
// cache: every read goes to disk, so a fresh process (or a fresh instance in
// a test) sees exactly what was written. The path is MJOLNIR_ACCOUNTS_DB at
// runtime, or data/accounts.json under the working directory.
//
// B22 adds the meta columns to each account record: the avatar cosmetic
// selection (`avatarCosmetic`), the per-mobile stats map (`stats`, keyed by
// OUR mobile names only) and the earned gold balance (`gold`, an integer).
// The meta layer in server/meta.js validates and awards; this store persists.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";

import { mobiles } from "../shared/data.js";

/** The 16 stat keys are OUR mobile display names, in table order. */
export const STAT_MOBILE_NAMES = Object.freeze(
  mobiles.map((m) => m.ourName),
);

/** The default avatar selection — one cosmetic of each category. */
export const DEFAULT_AVATAR = Object.freeze({
  banner: "banner-dawn-ridge",
  palette: "palette-basalt-dusk",
  silhouetteFrame: "frame-iron-crest",
});

/** A fresh per-mobile stats map with all 16 OUR names zeroed. */
export function emptyStats() {
  const stats = {};
  for (const name of STAT_MOBILE_NAMES) {
    stats[name] = { shotsFired: 0, damageDealt: 0, wins: 0 };
  }
  return stats;
}

const emptyData = () => ({ version: 1, accounts: [] });
const clone = (value) => structuredClone(value);

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

export class AccountStore {
  constructor(filePath) {
    if (!filePath) throw new Error("AccountStore needs a file path");
    this.file = resolve(filePath);
  }

  _read() {
    if (!existsSync(this.file)) return emptyData();
    const raw = readFileSync(this.file, "utf8");
    if (raw.trim() === "") return emptyData();
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.accounts)) return emptyData();
    return data;
  }

  _write(data) {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
    renameSync(tmp, this.file);
  }

  /** Every account record, read fresh from disk. */
  all() {
    return this._read().accounts.map((a) => clone(a));
  }

  /** Read one account fresh from disk, or null. */
  findById(id) {
    const found = this._read().accounts.find((a) => a.id === id);
    return found ? clone(found) : null;
  }

  /** Read one account by its provider identity, fresh from disk, or null. */
  findByProvider(provider, providerUserId) {
    const pid = String(providerUserId);
    const found = this._read().accounts.find(
      (a) => a.provider === provider && a.providerUserId === pid,
    );
    return found ? clone(found) : null;
  }

  /**
   * Insert or update the account for a (provider, providerUserId) pair.
   *
   * The pair is the identity: signing in again yields the same account id
   * and never adds a second row. `ourName` is the player's own display name
   * from the provider, displayed as-is (legal-stance.md §4).
   */
  upsertFromOAuth({
    provider,
    providerUserId,
    ourName,
    avatarCosmetic,
    now = new Date().toISOString(),
  }) {
    for (const [name, value] of [
      ["provider", provider],
      ["providerUserId", providerUserId],
      ["ourName", ourName],
      ["now", now],
    ]) {
      if (typeof value !== "string" || value.length === 0) {
        throw new Error(`upsertFromOAuth: ${name} must be a non-empty string`);
      }
    }

    const data = this._read();
    const pid = String(providerUserId);
    let account = data.accounts.find(
      (a) => a.provider === provider && a.providerUserId === pid,
    );

    if (account) {
      account.ourName = ourName;
      if (account.avatarCosmetic == null) {
        account.avatarCosmetic = clone(DEFAULT_AVATAR);
      }
      if (!account.stats || typeof account.stats !== "object") {
        account.stats = emptyStats();
      }
      if (!isNonNegativeInteger(account.gold)) {
        account.gold = 0;
      }
    } else {
      account = {
        id: randomUUID(),
        provider,
        providerUserId: pid,
        ourName,
        avatarCosmetic:
          avatarCosmetic == null ? clone(DEFAULT_AVATAR) : clone(avatarCosmetic),
        stats: emptyStats(),
        gold: 0,
        createdAt: now,
      };
      data.accounts.push(account);
    }

    this._write(data);
    return clone(account);
  }

  /** Persist an already-validated avatar selection for one account. */
  setAvatar(accountId, avatar) {
    if (!avatar || typeof avatar !== "object") {
      throw new Error("setAvatar: avatar must be an object");
    }
    const data = this._read();
    const account = data.accounts.find((a) => a.id === accountId);
    if (!account) return null;
    account.avatarCosmetic = clone(avatar);
    this._write(data);
    return clone(account);
  }

  /**
   * Persist one match result's stat and gold increment. The meta layer
   * validates the mobile name and the award before calling; this is the only
   * method that changes a gold balance.
   */
  recordMatchResult(
    accountId,
    {
      mobileName,
      shotsFired = 0,
      damageDealt = 0,
      win = false,
      goldDelta = 0,
    } = {},
  ) {
    if (!STAT_MOBILE_NAMES.includes(mobileName)) {
      throw new Error(`recordMatchResult: unknown mobile ${JSON.stringify(mobileName)}`);
    }
    for (const [name, value] of [
      ["shotsFired", shotsFired],
      ["damageDealt", damageDealt],
    ]) {
      if (!isNonNegativeInteger(value)) {
        throw new Error(`recordMatchResult: ${name} must be a non-negative integer`);
      }
    }
    if (typeof win !== "boolean") {
      throw new Error("recordMatchResult: win must be a boolean");
    }
    if (!isNonNegativeInteger(goldDelta)) {
      throw new Error("recordMatchResult: goldDelta must be a non-negative integer");
    }

    const data = this._read();
    const account = data.accounts.find((a) => a.id === accountId);
    if (!account) return null;

    if (!account.stats || typeof account.stats !== "object") {
      account.stats = emptyStats();
    }
    const base = emptyStats();
    for (const name of STAT_MOBILE_NAMES) {
      const row = account.stats[name];
      if (!row || typeof row !== "object") {
        account.stats[name] = base[name];
      } else {
        for (const field of ["shotsFired", "damageDealt", "wins"]) {
          if (!isNonNegativeInteger(row[field])) row[field] = 0;
        }
      }
    }

    const row = account.stats[mobileName];
    row.shotsFired += shotsFired;
    row.damageDealt += damageDealt;
    if (win) row.wins += 1;

    if (!isNonNegativeInteger(account.gold)) account.gold = 0;
    account.gold += goldDelta;

    this._write(data);
    return clone(account);
  }
}

export function openDb(filePath) {
  return new AccountStore(filePath);
}

export function defaultDbPath(env = process.env) {
  return env.MJOLNIR_ACCOUNTS_DB || resolve(process.cwd(), "data", "accounts.json");
}
