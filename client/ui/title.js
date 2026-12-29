// client/ui/title.js — the log-in (title) screen, in the 2026-12-29 design.
//
// Design §8.1: the Mjölnir wordmark in Rowdies 700 at 110 px over the
// cut-paper log-in panel (Player ID, Password, commit "Log in", primary
// "Create account"), flanked by two sleeping silhouettes with the rim copy
// behind them, on the rotating dusk background with the hammer watermark.
// The title screen's menu (Play, Store, Settings, Help, Credits, Exit)
// stays — it sits in its own cut-paper panel under the log-in panel.
//
// Enter submits the log-in; an error renders under the field it belongs to.
// Every colour is a palette token; every static word comes from i18n.

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { createButton } from "../../art/src/ui/button.js";
import { createMenuBackground } from "../../art/src/ui/menuBackground.js";
import { invertedDropShadowForMobile, renderInvertedDropShadow } from "../../art/src/ui/invertedShadow.js";
import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PANEL_POLYGON,
  TYPE_SCALE_VARS,
} from "../../art/src/ui/design.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";
import { resolve } from "../../art/src/palette.js";
import { BY_TYPE_ID } from "../../art/src/mobiles/index.js";

export const SCREEN_ID = "title";
const instance = createInstance("screen-title");
export const SCREEN_NAMESPACE = instance.namespace;

export const TITLE_MENU = Object.freeze([
  "play",
  "store",
  "settings",
  "help",
  "credits",
  "exit",
]);

const BACKGROUND_ICON = "hammer";

const FLANKING = Object.freeze([
  Object.freeze({ key: "left", typeId: 0, facing: "forward", left: 220, top: 420, width: 180 }),
  Object.freeze({ key: "right", typeId: 5, facing: "rear", left: 880, top: 420, width: 170 }),
]);

function cutPaper(el) {
  setAttrs(el, { "data-family": "panel" });
  setStyle(el, "boxSizing", "border-box");
  setStyle(el, "padding", "12px 18px");
  setStyle(el, "color", resolve("design.sand"));
  setStyle(el, "borderTopColor", resolve("design.ember"));
  setStyle(el, "borderTopStyle", "solid");
  setStyle(el, "borderTopWidth", "3px");
  setStyle(el, "borderRightWidth", "0px");
  setStyle(el, "borderBottomWidth", "0px");
  setStyle(el, "borderLeftWidth", "0px");
  setStyle(el, "clipPath", PANEL_POLYGON);
  setStyle(el, "backgroundImage", "none");
  setStyle(el, "boxShadow", "none");
  return el;
}

function place(el, left, top, width, height) {
  setStyle(el, "position", "absolute");
  setStyle(el, "left", `${left}px`);
  setStyle(el, "top", `${top}px`);
  setStyle(el, "width", `${width}px`);
  if (height !== undefined) setStyle(el, "height", `${height}px`);
  return el;
}

export function createTitleScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? options.settings?.language ?? "en");
  const t = (key, vars) => translate(language, key, vars);
  let creditsOpen = Boolean(options.creditsOpen);
  // B52: when the browser refuses to let a hosted tab close itself, the
  // client shows the documented exit notice instead.
  const exited = Boolean(options.exited);
  let loginError = null;
  const inputEls = { playerId: null, password: null };
  const errorEls = { playerId: null, password: null };

  const emit = (name, payload) => {
    if (typeof options[name] === "function") options[name](payload);
  };

  function openCredits() {
    creditsOpen = true;
    emit("onCredits");
  }

  function closeCredits() {
    creditsOpen = false;
    emit("onCreditsClose");
  }

  function setFieldError(field, message) {
    loginError = message ? { field, message } : null;
    for (const key of ["playerId", "password"]) {
      const el = errorEls[key];
      if (!el) continue;
      const text = loginError && loginError.field === key ? loginError.message : "";
      el.textContent = text;
      el.setAttribute("data-visible", String(Boolean(text)));
    }
  }

  function readFields() {
    const playerId = String(inputEls.playerId?.value ?? "").trim();
    const password = String(inputEls.password?.value ?? "");
    return { playerId, password };
  }

  /** Submit the log-in (mode "login" via Enter/Log in, "create" via Create account). */
  function submitLogin(mode = "login") {
    const { playerId, password } = readFields();
    if (!playerId) {
      setFieldError("playerId", t("title.errorPlayerId"));
      return false;
    }
    if (!password) {
      setFieldError("password", t("title.errorPassword"));
      return false;
    }
    setFieldError(null, null);
    if (mode === "create") {
      if (typeof options.onCreateAccount === "function") {
        options.onCreateAccount({ playerId, password });
      } else {
        emit("onLogIn", { playerId, password });
      }
    } else {
      emit("onLogIn", { playerId, password });
    }
    return true;
  }

  // The two log-in actions are built once, like the kit's buttons.
  const loginButton = createButton({
    label: t("title.login"),
    variant: "commit",
    onActivate: () => submitLogin("login"),
  });
  const createAccountButton = createButton({
    label: t("title.createAccount"),
    variant: "primary",
    onActivate: () => submitLogin("create"),
  });

  function buildField(doc, panel, config) {
    const label = doc.createElement("label");
    label.setAttribute("id", instance.id(`${config.id}-field`));
    label.setAttribute("for", instance.id(`${config.id}-input`));
    place(label, 30, config.top, 320);
    setStyle(label, "display", "block");
    setStyle(label, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
    setStyle(label, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
    setStyle(label, "color", resolve("design.sand"));
    const caption = doc.createElement("span");
    caption.setAttribute("id", instance.id(`${config.id}-label`));
    caption.textContent = config.label;
    setStyle(caption, "display", "block");
    label.appendChild(caption);

    const input = doc.createElement("input");
    input.setAttribute("id", instance.id(`${config.id}-input`));
    input.setAttribute("name", config.id);
    input.setAttribute("type", config.type);
    input.setAttribute("autocomplete", config.autocomplete);
    input.setAttribute("aria-describedby", instance.id(`${config.id}-error`));
    input.value = "";
    setStyle(input, "display", "block");
    setStyle(input, "width", "100%");
    setStyle(input, "height", "44px");
    setStyle(input, "boxSizing", "border-box");
    setStyle(input, "backgroundColor", resolve("design.sand"));
    setStyle(input, "color", resolve("design.night"));
    setStyle(input, "borderWidth", "0px");
    setStyle(input, "marginTop", "4px");
    setStyle(input, "padding", "0 10px");
    setStyle(input, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
    setStyle(input, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
    input.addEventListener("keydown", (event) => {
      if (event && event.key === "Enter") {
        if (typeof event.preventDefault === "function") event.preventDefault();
        submitLogin("login");
      }
    });
    input.addEventListener("input", (event) => {
      if (event && event.target && "value" in event.target) input.value = event.target.value;
    });
    label.appendChild(input);
    inputEls[config.key] = input;

    const error = doc.createElement("p");
    error.setAttribute("id", instance.id(`${config.id}-error`));
    error.setAttribute("role", "alert");
    error.setAttribute("data-error-for", config.key);
    error.setAttribute("data-visible", "false");
    error.textContent = "";
    setStyle(error, "display", "block");
    setStyle(error, "minHeight", "16px");
    setStyle(error, "margin", "2px 0 0");
    setStyle(error, "color", resolve("ui.alert"));
    setStyle(error, "fontSize", "13px");
    label.appendChild(error);
    errorEls[config.key] = error;

    panel.appendChild(label);
    return label;
  }

  function buildFlanking(doc, root) {
    for (const spec of FLANKING) {
      const mobile = BY_TYPE_ID[spec.typeId];
      const recipe = invertedDropShadowForMobile(mobile, { facing: spec.facing });
      const svg = renderInvertedDropShadow(doc, recipe);
      setAttrs(svg, {
        "data-mobile-silhouette": spec.key,
        "data-mobile-id": mobile.id,
        "data-facing": spec.facing,
        class: "idle",
      });
      setStyle(svg, "position", "absolute");
      setStyle(svg, "left", `${spec.left}px`);
      setStyle(svg, "top", `${spec.top}px`);
      setStyle(svg, "width", `${spec.width}px`);
      setStyle(svg, "height", "auto");
      setStyle(svg, "overflow", "visible");
      root.appendChild(svg);
    }
  }

  return {
    family: "screen-title",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    menu: TITLE_MENU,
    language,
    backgroundIcon: BACKGROUND_ICON,
    isCreditsOpen() {
      return creditsOpen;
    },
    getLoginError() {
      return loginError;
    },
    submit: submitLogin,
    toggleCredits(open) {
      creditsOpen = open === undefined ? !creditsOpen : Boolean(open);
      return creditsOpen;
    },
    activate(item) {
      if (item === "credits") {
        openCredits();
        return true;
      }
      if (TITLE_MENU.includes(item)) {
        emit(`on${item[0].toUpperCase()}${item.slice(1)}`);
        return true;
      }
      return false;
    },
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-thesis": "silhouettes-under-deep-sky",
        "data-credits-open": String(creditsOpen),
        "data-exited": String(exited),
        "data-background-icon": BACKGROUND_ICON,
      });
      setStyle(root, "position", "relative");
      setStyle(root, "minHeight", "720px");
      setStyle(root, "overflow", "hidden");
      setStyle(root, "padding", "0px");

      // -- the rotating dusk background with the hammer watermark --
      const background = createMenuBackground({
        icon: BACKGROUND_ICON,
        reduceMotion: Boolean(options.reduceMotion),
      });
      const backgroundEl = background.render(doc);
      setAttrs(backgroundEl, { "data-role": "title-art" });
      root.appendChild(backgroundEl);

      // -- the wordmark: Rowdies 700 at 110 px (design §8.1) --
      const heading = doc.createElement("h1");
      heading.setAttribute("id", instance.id("heading"));
      heading.textContent = t("app.title");
      place(heading, 0, 60, 1280);
      setStyle(heading, "margin", "0");
      setStyle(heading, "textAlign", "center");
      setStyle(heading, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(heading, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(heading, "fontSize", `var(${TYPE_SCALE_VARS.wordmark})`);
      setStyle(heading, "letterSpacing", "0");
      setStyle(heading, "color", resolve("design.sand"));
      setStyle(heading, "textShadow", `0 6px 0 ${resolve("design.night")}`);
      root.appendChild(heading);

      buildFlanking(doc, root);

      // -- the log-in panel --
      const panel = doc.createElement("section");
      panel.setAttribute("id", instance.id("login-panel"));
      panel.setAttribute("data-panel", "login");
      cutPaper(panel);
      place(panel, 455, 230, 380, 310);
      setStyle(panel, "position", "absolute");
      buildField(doc, panel, {
        id: "player-id",
        key: "playerId",
        label: t("title.playerId"),
        type: "text",
        autocomplete: "username",
        top: 20,
      });
      buildField(doc, panel, {
        id: "password",
        key: "password",
        label: t("title.password"),
        type: "password",
        autocomplete: "current-password",
        top: 100,
      });
      const loginEl = loginButton.render(doc);
      loginEl.setAttribute("data-action", "login");
      place(loginEl, 30, 200, 320, 52);
      panel.appendChild(loginEl);
      const createEl = createAccountButton.render(doc);
      createEl.setAttribute("data-action", "create-account");
      place(createEl, 30, 258, 320, 44);
      panel.appendChild(createEl);
      root.appendChild(panel);

      // -- the title menu, in the design's cut-paper panel --
      const navPanel = doc.createElement("section");
      navPanel.setAttribute("id", instance.id("nav-panel"));
      navPanel.setAttribute("data-panel", "title-menu");
      cutPaper(navPanel);
      place(navPanel, 250, 552, 780, 84);
      // The panel is one 84 px strip: the six menu items sit in a single
      // horizontal row inside it, centred. The clip-path clips anything
      // outside the panel, so a column overflow makes the menu unreachable.
      setStyle(navPanel, "display", "flex");
      setStyle(navPanel, "alignItems", "center");
      setStyle(navPanel, "justifyContent", "center");
      const nav = doc.createElement("nav");
      nav.setAttribute("id", instance.id("menu"));
      nav.setAttribute("role", "menu");
      setAttrs(nav, { "aria-label": t("title.play") });
      setStyle(nav, "display", "flex");
      setStyle(nav, "flexDirection", "row");
      setStyle(nav, "flexWrap", "wrap");
      setStyle(nav, "justifyContent", "center");
      setStyle(nav, "alignItems", "center");
      setStyle(nav, "gap", "10px");
      setStyle(nav, "marginTop", "0px");
      setStyle(nav, "width", "100%");

      const accentToken = budget.token("accent.neutral");
      for (const item of TITLE_MENU) {
        const isPlay = item === "play";
        const onActivate = item === "credits"
          ? openCredits
          : () => emit(`on${item[0].toUpperCase()}${item.slice(1)}`);
        const button = makeButton(
          doc,
          instance,
          `menu-${item}`,
          t(`title.${item}`),
          onActivate,
          {
            action: item,
            text: isPlay ? accentToken : "design.sand",
            background: "design.night",
            border: "design.ember",
          },
        );
        button.setAttribute("role", "menuitem");
        button.setAttribute("data-menu-item", item);
        setStyle(button, "padding", "6px 14px");
        setStyle(button, "minWidth", "0px");
        setStyle(button, "whiteSpace", "nowrap");
        setStyle(button, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(button, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(button, "fontSize", `var(${TYPE_SCALE_VARS.button})`);
        nav.appendChild(button);
      }
      navPanel.appendChild(nav);
      root.appendChild(navPanel);

      // -- credits, opened from the menu --
      if (creditsOpen) {
        const credits = doc.createElement("section");
        credits.setAttribute("id", instance.id("credits"));
        credits.setAttribute("data-credits", "true");
        credits.setAttribute("data-panel", "credits");
        cutPaper(credits);
        place(credits, 380, 170, 520, 380);
        setStyle(credits, "zIndex", "3");
        const title = doc.createElement("h2");
        title.setAttribute("id", instance.id("credits-title"));
        title.textContent = t("title.credits");
        setStyle(title, "margin", "0 0 8px");
        setStyle(title, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(title, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(title, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
        credits.appendChild(title);
        const body = doc.createElement("p");
        body.setAttribute("id", instance.id("credits-body"));
        body.textContent = t("title.creditsBody");
        setTokenStyle(body, "color", "design.sand");
        credits.appendChild(body);
        const close = makeButton(
          doc,
          instance,
          "credits-close",
          t("title.creditsClose"),
          closeCredits,
          { action: "credits-close", text: "design.night", background: "design.sun", border: "design.sun" },
        );
        credits.appendChild(close);
        root.appendChild(credits);
      }

      // -- the exit notice (B52): the documented behaviour for a hosted
      // tab, which the browser does not let a script close --
      if (exited) {
        const notice = doc.createElement("section");
        notice.setAttribute("id", instance.id("exited"));
        notice.setAttribute("data-exited", "true");
        notice.setAttribute("data-panel", "exit-notice");
        notice.setAttribute("role", "status");
        cutPaper(notice);
        place(notice, 380, 250, 520, 150);
        setStyle(notice, "zIndex", "4");
        const noticeTitle = doc.createElement("h2");
        noticeTitle.setAttribute("id", instance.id("exited-title"));
        noticeTitle.textContent = t("title.exitedTitle");
        setStyle(noticeTitle, "margin", "0 0 8px");
        setStyle(noticeTitle, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
        setStyle(noticeTitle, "fontWeight", String(FONT_WEIGHTS.display));
        setStyle(noticeTitle, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
        notice.appendChild(noticeTitle);
        const noticeBody = doc.createElement("p");
        noticeBody.setAttribute("id", instance.id("exited-body"));
        noticeBody.textContent = t("title.exitedBody");
        setTokenStyle(noticeBody, "color", "design.sand");
        notice.appendChild(noticeBody);
        root.appendChild(notice);
      }

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createTitleScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createTitleScreen, createScreen };
