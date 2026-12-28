// owned by B21/B22 — the account module's data contract and DOM ids.
// B27 owns how the account screen looks; the ids below are the contract
// between the two modules (one owner per DOM id, STANDING-RULES).
//
// Contract:
//   root      the host screen provides the element passed to renderAccount
//   signedIn  section shown when there is a session (#account-signed-in)
//   name      the player's own display name, shown as-is (#account-name)
//   avatar    the avatar cosmetic element (#account-avatar)
//   signIn    the sign-in control when there is no session (#account-sign-in)
//   cosmetics the owned cosmetic selections (#account-cosmetics and the
//             three #account-cosmetic-{banner,palette,silhouette-frame})
//   stats     one row per mobile, keyed by OUR mobile names (#account-stats,
//             row ids account-stat-<mobile>)
//   gold      the earned balance as a plain integer (#account-gold)
//
// No framework, no build step, no innerHTML: plain DOM creation. The
// account screen is read-only against the server: it renders options.meta
// exactly as the server payload supplied it.

// B27: the account screens, exactly four (criterion 9) — sign-in,
// cosmetics, stats, gold. Sign-in offers the OAuth pair (GitHub, Google,
// spec.md §11); the screens are read-only against the server (criterion
// 11): they render options.meta exactly as supplied and never mutate
// local authoritative state.
export const ACCOUNT_SCREENS = Object.freeze([
  "signIn",
  "cosmetics",
  "stats",
  "gold",
]);

export const ACCOUNT_DOM_IDS = Object.freeze({
  root: "account",
  signedIn: "account-signed-in",
  name: "account-name",
  avatar: "account-avatar",
  signIn: "account-sign-in",
  cosmetics: "account-cosmetics",
  cosmeticBanner: "account-cosmetic-banner",
  cosmeticPalette: "account-cosmetic-palette",
  cosmeticFrame: "account-cosmetic-silhouette-frame",
  stats: "account-stats",
  gold: "account-gold",
});

/** The DOM id for one per-mobile stat row. */
export function statRowId(mobile) {
  const slug = String(mobile)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `account-stat-${slug}`;
}

/** Pure view state derived from the client account payload. */
export function accountViewState(account) {
  if (!account || typeof account !== "object" || !account.id) {
    return { signedIn: false };
  }
  return {
    signedIn: true,
    name: typeof account.ourName === "string" ? account.ourName : "",
    avatarCosmetic:
      account.avatarCosmetic === undefined ? null : account.avatarCosmetic,
    provider: typeof account.provider === "string" ? account.provider : "",
  };
}

function clearElement(element) {
  if (typeof element.replaceChildren === "function") {
    element.replaceChildren();
  } else if (Array.isArray(element.children)) {
    element.children.length = 0;
  } else {
    element.textContent = "";
  }
}

function makeElement(doc, tag, id, text) {
  const element = doc.createElement(tag);
  if (id) element.setAttribute("id", id);
  if (text !== undefined) element.textContent = text;
  return element;
}

function avatarDomValue(avatar) {
  if (typeof avatar === "string") return avatar;
  if (avatar && typeof avatar === "object") {
    return JSON.stringify({
      banner: avatar.banner ?? null,
      palette: avatar.palette ?? null,
      silhouetteFrame: avatar.silhouetteFrame ?? null,
    });
  }
  return "";
}

function renderCosmetics(doc, section, meta) {
  const wrap = makeElement(doc, "div", ACCOUNT_DOM_IDS.cosmetics);
  wrap.setAttribute("data-meta", "cosmetics");
  const ids = {
    banner: ACCOUNT_DOM_IDS.cosmeticBanner,
    palette: ACCOUNT_DOM_IDS.cosmeticPalette,
    silhouetteFrame: ACCOUNT_DOM_IDS.cosmeticFrame,
  };
  const owned = Array.isArray(meta.ownedCosmetics) ? meta.ownedCosmetics : [];
  const seen = new Set();
  for (const item of owned) {
    if (!item || typeof item !== "object" || seen.has(item.category)) continue;
    const id = ids[item.category];
    if (!id) continue;
    seen.add(item.category);
    const el = makeElement(doc, "div", id, String(item.name ?? item.id ?? ""));
    el.setAttribute("data-cosmetic-id", String(item.id ?? ""));
    el.setAttribute("data-category", String(item.category));
    wrap.appendChild(el);
  }
  section.appendChild(wrap);
}

function renderStats(doc, section, meta) {
  const list = makeElement(doc, "ul", ACCOUNT_DOM_IDS.stats);
  list.setAttribute("data-meta", "stats");
  const stats = meta.stats && typeof meta.stats === "object" ? meta.stats : {};
  for (const [mobile, row] of Object.entries(stats)) {
    const shotsFired = Number.isInteger(row?.shotsFired) ? row.shotsFired : 0;
    const damageDealt = Number.isInteger(row?.damageDealt) ? row.damageDealt : 0;
    const wins = Number.isInteger(row?.wins) ? row.wins : 0;
    const li = makeElement(doc, "li", statRowId(mobile));
    li.setAttribute("data-mobile", mobile);
    li.setAttribute("data-shots-fired", String(shotsFired));
    li.setAttribute("data-damage-dealt", String(damageDealt));
    li.setAttribute("data-wins", String(wins));
    li.textContent = `${mobile}: ${shotsFired} shots fired, ${damageDealt} damage, ${wins} wins`;
    list.appendChild(li);
  }
  section.appendChild(list);
}

function renderGold(doc, section, meta) {
  const wrap = makeElement(doc, "div", null);
  wrap.setAttribute("data-meta", "gold");
  const label = makeElement(doc, "span", null, "Gold");
  const gold =
    Number.isInteger(meta.gold) && meta.gold >= 0 ? meta.gold : 0;
  const amount = makeElement(doc, "span", ACCOUNT_DOM_IDS.gold, String(gold));
  amount.setAttribute("data-gold", String(gold));
  amount.setAttribute("aria-label", "Gold balance");
  wrap.appendChild(label);
  wrap.appendChild(amount);
  section.appendChild(wrap);
}

/**
 * Render the account module into `root`.
 *   account null -> a sign-in control (#account-sign-in)
 *   account payload -> signed-in name and avatar (#account-signed-in, ...)
 *   options.meta = the server's meta payload (avatar cosmetics, stats, gold)
 * Returns the rendered top element.
 */
export function renderAccount(root, account, options = {}) {
  if (!root) throw new Error("renderAccount needs a root element");
  const doc =
    root.ownerDocument ||
    (typeof document !== "undefined" ? document : null);
  if (!doc || typeof doc.createElement !== "function") {
    throw new Error("renderAccount needs a document");
  }

  clearElement(root);
  const view = accountViewState(account);

  if (!view.signedIn) {
    const button = makeElement(
      doc,
      "button",
      ACCOUNT_DOM_IDS.signIn,
      "Sign in",
    );
    button.setAttribute("type", "button");
    button.setAttribute("data-providers", "github,google");
    if (typeof options.onSignIn === "function") {
      button.addEventListener("click", options.onSignIn);
    }
    root.appendChild(button);
    return button;
  }

  const section = makeElement(doc, "section", ACCOUNT_DOM_IDS.signedIn);
  section.setAttribute("data-provider", view.provider);

  const avatar = makeElement(doc, "div", ACCOUNT_DOM_IDS.avatar);
  avatar.setAttribute("role", "img");
  avatar.setAttribute("aria-label", view.name);
  avatar.setAttribute("data-cosmetic", avatarDomValue(view.avatarCosmetic));
  if (
    view.avatarCosmetic &&
    typeof view.avatarCosmetic === "object" &&
    !Array.isArray(view.avatarCosmetic)
  ) {
    for (const slot of ["banner", "palette", "silhouetteFrame"]) {
      if (view.avatarCosmetic[slot] != null) {
        avatar.setAttribute(
          `data-${slot === "silhouetteFrame" ? "silhouette-frame" : slot}`,
          String(view.avatarCosmetic[slot]),
        );
      }
    }
  }

  const name = makeElement(doc, "span", ACCOUNT_DOM_IDS.name, view.name);

  section.appendChild(avatar);
  section.appendChild(name);

  if (options.meta && typeof options.meta === "object") {
    renderCosmetics(doc, section, options.meta);
    renderStats(doc, section, options.meta);
    renderGold(doc, section, options.meta);
  }

  root.appendChild(section);
  return section;
}

export default {
  ACCOUNT_DOM_IDS,
  accountViewState,
  renderAccount,
  statRowId,
};
