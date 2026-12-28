// owned by B21/B22 — persistence
//
// A tiny file-backed account store with no dependencies and no in-memory
// cache: every read goes to disk, so a fresh process (or a fresh instance in
// a test) sees exactly what was written. The path is MJOLNIR_ACCOUNTS_DB at
// runtime, or data/accounts.json under the working directory.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";

const emptyData = () => ({ version: 1, accounts: [] });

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
    return this._read().accounts.map((a) => ({ ...a }));
  }

  /** Read one account fresh from disk, or null. */
  findById(id) {
    const found = this._read().accounts.find((a) => a.id === id);
    return found ? { ...found } : null;
  }

  /** Read one account by its provider identity, fresh from disk, or null. */
  findByProvider(provider, providerUserId) {
    const pid = String(providerUserId);
    const found = this._read().accounts.find(
      (a) => a.provider === provider && a.providerUserId === pid,
    );
    return found ? { ...found } : null;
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
    avatarCosmetic = null,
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
      if (account.avatarCosmetic === undefined) {
        account.avatarCosmetic = avatarCosmetic;
      }
    } else {
      account = {
        id: randomUUID(),
        provider,
        providerUserId: pid,
        ourName,
        avatarCosmetic,
        createdAt: now,
      };
      data.accounts.push(account);
    }

    this._write(data);
    return { ...account };
  }
}

export function openDb(filePath) {
  return new AccountStore(filePath);
}

export function defaultDbPath(env = process.env) {
  return env.MJOLNIR_ACCOUNTS_DB || resolve(process.cwd(), "data", "accounts.json");
}
