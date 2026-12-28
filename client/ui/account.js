// owned by B21 — the account module's data contract and DOM ids.
// B27 owns how the account screen looks; the ids below are the contract
// between the two modules (one owner per DOM id, STANDING-RULES).
//
// Contract:
//   root      the host screen provides the element passed to renderAccount
//   signedIn  section shown when there is a session (#account-signed-in)
//   name      the player's own display name, shown as-is (#account-name)
//   avatar    the avatar cosmetic element (#account-avatar, data-cosmetic)
//   signIn    the sign-in control when there is no session (#account-sign-in)
//
// No framework, no build step, no innerHTML: plain DOM creation.

export const ACCOUNT_DOM_IDS = Object.freeze({
  root: "account",
  signedIn: "account-signed-in",
  name: "account-name",
  avatar: "account-avatar",
  signIn: "account-sign-in",
});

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

/**
 * Render the account module into `root`.
 *   account null -> a sign-in control (#account-sign-in)
 *   account payload -> signed-in name and avatar (#account-signed-in, ...)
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
  avatar.setAttribute(
    "data-cosmetic",
    view.avatarCosmetic === null ? "" : String(view.avatarCosmetic),
  );

  const name = makeElement(doc, "span", ACCOUNT_DOM_IDS.name, view.name);

  section.appendChild(avatar);
  section.appendChild(name);
  root.appendChild(section);
  return section;
}

export default {
  ACCOUNT_DOM_IDS,
  accountViewState,
  renderAccount,
};
