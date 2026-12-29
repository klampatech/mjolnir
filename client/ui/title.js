// client/ui/title.js — the title screen (B40).
//
// Boot lands here. In one frame: near-black silhouettes against a deep sky
// built from the sky-ramp tokens, and the accent used ONCE — the primary
// Play control. The whole menu is here: play, store, settings, help,
// credits, exit. Every menu item is a keyboard-reachable button and every
// colour is a palette token (no literals).

import { createInstance } from "../../art/src/ui/base.js";
import {
  createScreenRoot,
  createScreenBudget,
  finalizeScreenRoot,
  makeButton,
  makeHeading,
  makeSection,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "../../art/src/ui/screen.js";
import { normalizeLanguage, translate } from "../../art/src/ui/i18n.js";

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

export function createTitleScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? options.settings?.language ?? "en");
  let creditsOpen = false;

  const emit = (name) => {
    if (typeof options[name] === "function") options[name]();
  };

  function skyBand(doc, root, key, token) {
    const band = doc.createElement("div");
    band.setAttribute("id", instance.id(`sky-${key}`));
    band.setAttribute("data-sky-layer", key);
    setTokenStyle(band, "backgroundColor", token);
    setStyle(band, "width", "100%");
    setStyle(band, "height", "90px");
    root.appendChild(band);
    return band;
  }

  function silhouetteLayer(doc, root, key, token) {
    const layer = doc.createElement("div");
    layer.setAttribute("id", instance.id(`silhouette-${key}`));
    layer.setAttribute("data-silhouette", key);
    setTokenStyle(layer, "backgroundColor", token);
    setStyle(layer, "width", "100%");
    setStyle(layer, "height", "72px");
    root.appendChild(layer);
    return layer;
  }

  return {
    family: "screen-title",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    menu: TITLE_MENU,
    language,
    isCreditsOpen() {
      return creditsOpen;
    },
    toggleCredits(open) {
      creditsOpen = open === undefined ? !creditsOpen : Boolean(open);
      return creditsOpen;
    },
    activate(item) {
      if (item === "credits") {
        creditsOpen = true;
        emit("onCredits");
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
      });
      const t = (key, vars) => translate(language, key, vars);

      // -- the frame: deep sky bands, then near-black silhouettes --
      const sky = makeSection(doc, instance, "sky", { "aria-hidden": "true" });
      skyBand(doc, sky, "zenith", "sky.zenith");
      skyBand(doc, sky, "upper", "sky.upper");
      skyBand(doc, sky, "mid", "sky.mid");
      skyBand(doc, sky, "lower", "sky.lower");
      skyBand(doc, sky, "horizon", "sky.horizon");
      const sun = doc.createElement("div");
      sun.setAttribute("id", instance.id("sun"));
      sun.setAttribute("data-sky-layer", "sunCore");
      setTokenStyle(sun, "backgroundColor", "sky.sunCore");
      setStyle(sun, "width", "48px");
      setStyle(sun, "height", "48px");
      sky.appendChild(sun);
      root.appendChild(sky);

      const silhouettes = makeSection(doc, instance, "silhouettes", {
        "aria-hidden": "true",
      });
      silhouetteLayer(doc, silhouettes, "far", "fill.far");
      silhouetteLayer(doc, silhouettes, "mid", "fill.mid");
      silhouetteLayer(doc, silhouettes, "near", "fill.near");
      root.appendChild(silhouettes);

      // -- the wordmark and the menu --
      const header = makeSection(doc, instance, "menu-panel");
      header.appendChild(makeHeading(doc, instance, "heading", t("app.title")));
      const tagline = doc.createElement("p");
      tagline.setAttribute("id", instance.id("tagline"));
      tagline.textContent = t("title.tagline");
      setTokenStyle(tagline, "color", "sky.sunCore");
      header.appendChild(tagline);

      const nav = doc.createElement("nav");
      nav.setAttribute("id", instance.id("menu"));
      nav.setAttribute("role", "menu");
      setAttrs(nav, { "aria-label": t("title.play") });

      const accentToken = budget.token("accent.neutral");
      for (const item of TITLE_MENU) {
        const isPlay = item === "play";
        const onActivate =
          item === "credits"
            ? () => {
                creditsOpen = true;
                emit("onCredits");
              }
            : () => emit(`on${item[0].toUpperCase()}${item.slice(1)}`);
        const button = makeButton(
          doc,
          instance,
          `menu-${item}`,
          t(`title.${item}`),
          onActivate,
          {
            action: item,
            text: isPlay ? accentToken : "sky.sunCore",
            background: "fill.near",
            border: "fill.mid",
          },
        );
        button.setAttribute("role", "menuitem");
        button.setAttribute("data-menu-item", item);
        nav.appendChild(button);
      }
      header.appendChild(nav);
      root.appendChild(header);

      // -- credits, opened from the menu --
      if (creditsOpen) {
        const credits = makeSection(doc, instance, "credits", {
          "data-credits": "true",
        });
        credits.appendChild(makeHeading(doc, instance, "credits-title", t("title.credits"), "h2"));
        const body = doc.createElement("p");
        body.setAttribute("id", instance.id("credits-body"));
        body.textContent = t("title.creditsBody");
        setTokenStyle(body, "color", "sky.sunCore");
        credits.appendChild(body);
        const close = makeButton(doc, instance, "credits-close", t("title.creditsClose"), () => {
          creditsOpen = false;
        }, { action: "credits-close" });
        credits.appendChild(close);
        root.appendChild(credits);
      }

      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createTitleScreen;
export default { SCREEN_ID, SCREEN_NAMESPACE, createTitleScreen, createScreen };
