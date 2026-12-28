// tests/b22-meta.test.mjs
//
// The runtime surface of B22 — avatar cosmetics, per-mobile stats and gold.
// No real browser render: the client DOM contract is asserted against a
// minimal fake DOM, and the visual render is MANUAL (this box has no GPU).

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

import {
  DEFAULT_AVATAR,
  STAT_MOBILE_NAMES,
  openDb,
} from "../server/db.js";
import * as meta from "../server/meta.js";
import {
  COSMETIC_CATEGORIES,
  COSMETICS,
  GOLD_AWARD,
  MetaError,
  applyMatchResult,
  getCosmetic,
  getMeta,
  goldAwardFor,
  setAvatar,
  validateAvatar,
} from "../server/meta.js";
import {
  ACCOUNT_DOM_IDS,
  renderAccount,
  statRowId,
} from "../client/ui/account.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");

function tempStore(t) {
  const dir = mkdtempSync(join(tmpdir(), "mjolnir-b22-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "accounts.json");
  return { dir, file, store: openDb(file) };
}

function createAccount(store, extra = {}) {
  return store.upsertFromOAuth({
    provider: "github",
    providerUserId: `provider-${Math.random().toString(36).slice(2)}`,
    ourName: "Tester",
    now: "2026-12-28T12:00:00.000Z",
    ...extra,
  });
}

function pickAvatar() {
  const byCategory = (category) =>
    COSMETICS.find((c) => c.category === category).id;
  return {
    banner: byCategory("banner"),
    palette: byCategory("palette"),
    silhouetteFrame: byCategory("silhouetteFrame"),
  };
}

// ── 1. catalogue ─────────────────────────────────────────────────────────
test("B22.1 the cosmetic catalogue has unique stable ids, valid categories and all three categories", () => {
  assert.ok(Array.isArray(COSMETICS) && COSMETICS.length > 0);
  const ids = new Set();
  const seenCategories = new Set();
  for (const cosmetic of COSMETICS) {
    assert.ok(cosmetic && typeof cosmetic === "object");
    assert.equal(typeof cosmetic.id, "string");
    assert.ok(cosmetic.id.length > 0, "every cosmetic needs a non-empty id");
    assert.equal(ids.has(cosmetic.id), false, `duplicate cosmetic id: ${cosmetic.id}`);
    ids.add(cosmetic.id);
    assert.ok(
      COSMETIC_CATEGORIES.includes(cosmetic.category),
      `invalid category: ${cosmetic.category}`,
    );
    seenCategories.add(cosmetic.category);
    assert.equal(typeof cosmetic.name, "string");
    assert.ok(cosmetic.name.length > 0, "every cosmetic needs a display name");
  }
  assert.deepEqual(
    [...seenCategories].sort(),
    [...COSMETIC_CATEGORIES].sort(),
    "all three categories must be represented",
  );
  for (const cosmetic of COSMETICS) {
    assert.deepEqual(getCosmetic(cosmetic.id), cosmetic);
  }
  assert.equal(getCosmetic("no-such-cosmetic"), null);

  // The default avatar is a real, valid selection from the catalogue.
  validateAvatar(DEFAULT_AVATAR);
});

// ── 2. avatar is one cosmetic of each category ───────────────────────────
test("B22.2 an avatar is exactly one cosmetic of each category and reads back the same three", (t) => {
  const { file, store } = tempStore(t);
  const account = createAccount(store);

  // Defaults are real contents, not null: one of each category.
  const initial = getMeta(store, account.id).avatar;
  validateAvatar(initial);
  for (const category of COSMETIC_CATEGORIES) {
    assert.equal(getCosmetic(initial[category]).category, category);
  }

  const selection = {
    banner: COSMETICS.filter((c) => c.category === "banner")[1].id,
    palette: COSMETICS.filter((c) => c.category === "palette")[1].id,
    silhouetteFrame: COSMETICS.filter((c) => c.category === "silhouetteFrame")[1].id,
  };
  setAvatar(store, account.id, selection);

  const read = getMeta(store, account.id).avatar;
  assert.deepEqual(read, selection);

  // Written to disk, readable from a fresh store instance.
  const fresh = openDb(file).findById(account.id);
  assert.deepEqual(fresh.avatarCosmetic, selection);

  // "Exactly one of each": an extra key or a missing slot is rejected.
  assert.throws(
    () => setAvatar(store, account.id, { ...selection, extra: "x" }),
    (err) => err instanceof MetaError && err.code === "invalid_avatar",
  );
  assert.throws(
    () => setAvatar(store, account.id, { banner: selection.banner }),
    (err) => err instanceof MetaError && err.code === "invalid_avatar",
  );
  // A cosmetic from the wrong category is rejected.
  assert.throws(
    () =>
      setAvatar(store, account.id, {
        ...selection,
        banner: COSMETICS.find((c) => c.category === "palette").id,
      }),
    (err) => err instanceof MetaError && err.code === "wrong_cosmetic_category",
  );
  assert.deepEqual(getMeta(store, account.id).avatar, selection);
});

// ── 3. unknown cosmetic rejected, previous avatar survives ───────────────
test("B22.3 an unknown cosmetic id is rejected and the previously set avatar survives", (t) => {
  const { file, store } = tempStore(t);
  const account = createAccount(store);
  const selection = pickAvatar();
  setAvatar(store, account.id, selection);
  const before = getMeta(store, account.id).avatar;

  assert.throws(
    () =>
      setAvatar(store, account.id, {
        ...selection,
        banner: "banner-not-in-the-catalogue",
      }),
    (err) => err instanceof MetaError && err.code === "unknown_cosmetic",
  );

  assert.deepEqual(getMeta(store, account.id).avatar, before);
  assert.deepEqual(
    openDb(file).findById(account.id).avatarCosmetic,
    selection,
  );
});

// ── 4. per-character stats ───────────────────────────────────────────────
test("B22.4 a match result increments the account's row for the played mobile", (t) => {
  const { store } = tempStore(t);
  const account = createAccount(store);

  applyMatchResult(store, account.id, {
    mobile: "Bastion",
    shotsFired: 4,
    damageDealt: 320,
    outcome: "win",
  });
  applyMatchResult(store, account.id, {
    mobile: "Bastion",
    shotsFired: 3,
    damageDealt: 180,
    outcome: "loss",
  });

  const { stats } = getMeta(store, account.id);
  assert.deepEqual(stats.Bastion, {
    shotsFired: 7,
    damageDealt: 500,
    wins: 1,
  });
  // Other mobiles are untouched.
  assert.deepEqual(stats.Sable, { shotsFired: 0, damageDealt: 0, wins: 0 });
  assert.deepEqual(stats.Backdraft, { shotsFired: 0, damageDealt: 0, wins: 0 });

  // Persisted: a fresh store reads the same totals back.
  const fresh = openDb(store.file);
  assert.deepEqual(getMeta(fresh, account.id).stats.Bastion, {
    shotsFired: 7,
    damageDealt: 500,
    wins: 1,
  });
});

// ── 5. stats keyed by our names, exactly the 16 table rows ───────────────
test("B22.5 stats keys are exactly the 16 ourName values mapped through the rename map", (t) => {
  const { store } = tempStore(t);
  const account = createAccount(store);

  const table = JSON.parse(
    readFileSync(
      join(REPO, "docs", "thors-hammer-1to1", "tables", "mobiles.json"),
      "utf8",
    ),
  );
  const legal = readFileSync(
    join(REPO, "docs", "thors-hammer-1to1", "legal-stance.md"),
    "utf8",
  );
  // Parse legal-stance.md §4.1 only: | typeId | Original | **Ours** | Role |
  const section41 = legal.slice(
    legal.indexOf("### 4.1"),
    legal.indexOf("### 4.2"),
  );
  assert.ok(section41.length > 0, "legal-stance.md §4.1 exists");
  const renameByTypeId = new Map();
  for (const line of section41.split("\n")) {
    const m = /^\|\s*(\d+)\s*\|\s*[^|]+\|\s*\*\*([^*]+)\*\*\s*\|/.exec(line);
    if (m) renameByTypeId.set(Number(m[1]), m[2].trim());
  }
  assert.equal(renameByTypeId.size, 16, "parsed 16 mobile renames");

  const expected = table.mobiles.map((row) => renameByTypeId.get(row.typeId));
  assert.equal(expected.length, 16);
  assert.ok(expected.every((name) => typeof name === "string" && name.length > 0));
  const expectedSorted = [...expected].sort();

  const { stats } = getMeta(store, account.id);
  assert.deepEqual(Object.keys(stats).sort(), expectedSorted);
  assert.deepEqual([...STAT_MOBILE_NAMES].sort(), expectedSorted);

  const originals = new Set(table.mobiles.map((m) => m.originalName));
  for (const key of Object.keys(stats)) {
    assert.equal(originals.has(key), false, `original name leaked as a stat key: ${key}`);
    assert.deepEqual(Object.keys(stats[key]).sort(), [
      "damageDealt",
      "shotsFired",
      "wins",
    ]);
  }

  // An original name is not a valid stat key.
  assert.throws(
    () =>
      applyMatchResult(store, account.id, {
        mobile: table.mobiles[0].originalName,
        shotsFired: 1,
        damageDealt: 1,
        outcome: "win",
      }),
    (err) => err instanceof MetaError && err.code === "unknown_mobile",
  );
  assert.deepEqual(Object.keys(getMeta(store, account.id).stats).sort(), expectedSorted);
});

// ── 6. gold is earned from matches, whole and non-negative ───────────────
test("B22.6 gold is earned from matches only, an integer, and equals the sum of awards", (t) => {
  const { store } = tempStore(t);
  const account = createAccount(store);

  assert.equal(getMeta(store, account.id).gold, 0);
  assert.equal(Number.isInteger(GOLD_AWARD.win), true);
  assert.equal(Number.isInteger(GOLD_AWARD.loss), true);
  assert.equal(GOLD_AWARD.draw, 0);
  assert.ok(GOLD_AWARD.win > GOLD_AWARD.loss && GOLD_AWARD.loss > 0);
  assert.equal(goldAwardFor("win"), GOLD_AWARD.win);
  assert.equal(goldAwardFor("loss"), GOLD_AWARD.loss);
  assert.equal(goldAwardFor("draw"), 0);

  applyMatchResult(store, account.id, {
    mobile: "Sable",
    shotsFired: 2,
    damageDealt: 100,
    outcome: "win",
  });
  applyMatchResult(store, account.id, {
    mobile: "Sable",
    shotsFired: 2,
    damageDealt: 50,
    outcome: "loss",
  });
  applyMatchResult(store, account.id, {
    mobile: "Sable",
    shotsFired: 1,
    damageDealt: 20,
    outcome: "draw", // zero-gold award
  });
  applyMatchResult(store, account.id, {
    mobile: "Sable",
    shotsFired: 0,
    damageDealt: 0,
    outcome: "draw", // still zero
  });

  const expected = GOLD_AWARD.win + GOLD_AWARD.loss + 0 + 0;
  const { gold, stats } = getMeta(store, account.id);
  assert.equal(gold, expected);
  assert.equal(Number.isInteger(gold), true);
  assert.ok(gold >= 0);
  assert.equal(stats.Sable.wins, 1);
  assert.deepEqual(getMeta(openDb(store.file), account.id).gold, expected);
});

// ── 7. no payment surface; only the award mutates gold ───────────────────
test("B22.7 no payment surface exists and only the match-award function changes gold", (t) => {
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
    /\bcurrency\b/i,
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

  const serverFiles = walk(join(REPO, "server"));
  assert.ok(serverFiles.length > 0);
  const hits = [];
  for (const file of serverFiles) {
    const text = readFileSync(file, "utf8");
    for (const re of forbidden) {
      const match = re.exec(text);
      if (match) hits.push(`${relative(REPO, file)}: ${match[0]}`);
    }
  }
  assert.deepEqual(hits, [], `payment-shaped token(s) in server/: ${hits.join(", ")}`);

  // The gold mutation surface: applyMatchResult is the ONLY exported
  // function that changes a balance.
  const exportedFunctions = Object.entries(meta)
    .filter(([, value]) => typeof value === "function" && !/^[A-Z]/.test(value.name || ""))
    .map(([name]) => name)
    .sort();
  assert.ok(exportedFunctions.includes("applyMatchResult"));
  for (const name of exportedFunctions) {
    assert.doesNotMatch(
      name,
      /^(?:set|add|credit|grant|topUp|deposit|buy|purchase|convert).*(?:Gold|Balance|Currency)|(?:Gold|Balance|Currency).*(?:Set|Add|Credit|Grant)$/i,
      `unexpected balance-mutating export: ${name}`,
    );
  }

  const { store } = tempStore(t);
  const account = createAccount(store);
  const before = getMeta(store, account.id).gold;
  assert.equal(before, 0);

  // Every non-award export leaves the balance unchanged.
  getCosmetic(COSMETICS[0].id);
  validateAvatar(pickAvatar());
  setAvatar(store, account.id, pickAvatar());
  getMeta(store, account.id);
  goldAwardFor("win");
  assert.equal(getMeta(store, account.id).gold, before);

  // Only the match-award path changes it, and only by the rule's award.
  applyMatchResult(store, account.id, {
    mobile: "Bastion",
    shotsFired: 1,
    damageDealt: 10,
    outcome: "win",
  });
  assert.equal(getMeta(store, account.id).gold, before + GOLD_AWARD.win);
});

// ── 8. client shows the meta layer ───────────────────────────────────────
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

test("B22.8 client renders owned cosmetics, per-mobile stats and gold from the server payload", (t) => {
  const { store } = tempStore(t);
  const account = createAccount(store, { ourName: "Mage" });
  const selection = pickAvatar();
  setAvatar(store, account.id, selection);
  applyMatchResult(store, account.id, {
    mobile: "Bastion",
    shotsFired: 5,
    damageDealt: 400,
    outcome: "win",
  });
  const payload = getMeta(store, account.id);
  const accountPayload = {
    id: account.id,
    provider: account.provider,
    ourName: account.ourName,
    avatarCosmetic: payload.avatar,
    createdAt: account.createdAt,
  };

  const root = makeRoot();
  renderAccount(root, accountPayload, { meta: payload });

  // Owned cosmetics: the three categories with their names from the payload.
  assert.ok(findById(root, ACCOUNT_DOM_IDS.cosmetics));
  for (const owned of payload.ownedCosmetics) {
    const id =
      owned.category === "banner"
        ? ACCOUNT_DOM_IDS.cosmeticBanner
        : owned.category === "palette"
          ? ACCOUNT_DOM_IDS.cosmeticPalette
          : ACCOUNT_DOM_IDS.cosmeticFrame;
    const node = findById(root, id);
    assert.ok(node, `missing cosmetic node for ${owned.category}`);
    assert.equal(node.textContent, owned.name);
    assert.equal(node.attributes["data-cosmetic-id"], owned.id);
    assert.equal(node.attributes["data-category"], owned.category);
  }

  // Per-mobile stats: every payload row is rendered, keyed by our names.
  const statsList = findById(root, ACCOUNT_DOM_IDS.stats);
  assert.ok(statsList);
  for (const mobile of Object.keys(payload.stats)) {
    const row = findById(root, statRowId(mobile));
    assert.ok(row, `missing stat row for ${mobile}`);
    assert.equal(row.attributes["data-mobile"], mobile);
    assert.equal(row.attributes["data-shots-fired"], String(payload.stats[mobile].shotsFired));
    assert.equal(row.attributes["data-damage-dealt"], String(payload.stats[mobile].damageDealt));
    assert.equal(row.attributes["data-wins"], String(payload.stats[mobile].wins));
    assert.ok(row.textContent.includes(mobile));
  }
  const bastionRow = findById(root, statRowId("Bastion"));
  assert.ok(bastionRow.textContent.includes("5"));
  assert.ok(bastionRow.textContent.includes("400"));
  assert.ok(bastionRow.textContent.includes("1"));

  // Gold is the plain number from the payload.
  const goldNode = findById(root, ACCOUNT_DOM_IDS.gold);
  assert.ok(goldNode);
  assert.equal(goldNode.textContent, String(payload.gold));
  assert.equal(Number.isInteger(Number(goldNode.textContent)), true);
  assert.equal(goldNode.attributes["data-gold"], String(payload.gold));

  // No currency symbol, no price, no "buy" affordance anywhere in the render.
  const nodes = findAll(root, () => true);
  const values = [];
  for (const node of nodes) {
    values.push(node.textContent || "");
    for (const v of Object.values(node.attributes || {})) values.push(v);
    if (node.tagName === "BUTTON" || node.tagName === "A") {
      values.push(node.textContent || "");
    }
  }
  const rendered = values.join(" ");
  assert.doesNotMatch(rendered, /[$€£¥¢¤₹₩₽]/);
  assert.doesNotMatch(rendered, /\b(?:buy|purchase|price|checkout|subscription|payment|paypal|stripe)\b/i);
  assert.equal(
    findAll(root, (n) => /\b(?:buy|purchase)\b/i.test(n.textContent || "")).length,
    0,
  );

  // And the module's own source carries no affordance text or currency glyph
  // (excluding `$`, which is JavaScript syntax in the slug helper).
  const source = readFileSync(join(REPO, "client", "ui", "account.js"), "utf8");
  assert.doesNotMatch(source, /[€£¥¢¤₹₩₽]/);
  assert.doesNotMatch(source, /\b(?:buy|purchase|price|checkout|subscription|payment)\b/i);

  // Visual render is MANUAL: never claimed here.
});

// ── 9. meta layer is cuttable ────────────────────────────────────────────
test("B22.9 shared/ never imports server/meta.js, so the meta layer is cuttable", () => {
  function walk(dir) {
    const out = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) out.push(...walk(full));
      else out.push(full);
    }
    return out;
  }

  const sharedFiles = walk(join(REPO, "shared"));
  assert.ok(sharedFiles.length > 0, "shared/ has files to scan");
  for (const file of sharedFiles) {
    if (!/\.(?:mjs|js)$/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(
      text,
      /(?:from\s+|import\s*\(|require\s*\()\s*["'][^"']*(?:server\/)?meta(?:\.js)?["']/,
      `${relative(REPO, file)} must not import the meta layer`,
    );
    assert.doesNotMatch(
      text,
      /server\/meta/,
      `${relative(REPO, file)} must not reference server/meta.js`,
    );
  }

  // The meta module is importable and usable without the simulation
  // importing it (the test itself imported it at module load).
  assert.equal(typeof getMeta, "function");
  assert.equal(typeof applyMatchResult, "function");
});
