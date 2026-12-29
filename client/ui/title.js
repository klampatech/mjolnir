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

  function skyBand(doc, root, key, token, top) {
    const band = doc.createElement("div");
    band.setAttribute("id", instance.id(`sky-${key}`));
    band.setAttribute("data-sky-layer", key);
    setTokenStyle(band, "backgroundColor", token);
    // The sky is a LAYER, not a stack of strips: each band is a full-width
    // strip of the same height, positioned over the one below it. Stacked
    // as flow content they pushed the menu below the fold and the screen
    // read as a bar chart instead of a sky.
    setStyle(band, "position", "absolute");
    setStyle(band, "left", "0");
    setStyle(band, "right", "0");
    setStyle(band, "top", `${top}%`);
    setStyle(band, "height", "20%");
    root.appendChild(band);
    return band;
  }

  function silhouetteLayer(doc, root, key, token, height) {
    const layer = doc.createElement("div");
    layer.setAttribute("id", instance.id(`silhouette-${key}`));
    layer.setAttribute("data-silhouette", key);
    setTokenStyle(layer, "backgroundColor", token);
    // The ridges are layers too: anchored to the bottom of the screen,
    // each one shorter and nearer than the one behind it.
    setStyle(layer, "position", "absolute");
    setStyle(layer, "left", "0");
    setStyle(layer, "right", "0");
    setStyle(layer, "bottom", "0");
    setStyle(layer, "height", height);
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
      setStyle(sky, "position", "absolute");
      setStyle(sky, "left", "0");
      setStyle(sky, "right", "0");
      setStyle(sky, "top", "0");
      setStyle(sky, "bottom", "0");
      setStyle(sky, "borderStyle", "none");
      skyBand(doc, sky, "zenith", "sky.zenith", 0);
      skyBand(doc, sky, "upper", "sky.upper", 20);
      skyBand(doc, sky, "mid", "sky.mid", 40);
      skyBand(doc, sky, "lower", "sky.lower", 60);
      skyBand(doc, sky, "horizon", "sky.horizon", 80);
      const sun = doc.createElement("div");
      sun.setAttribute("id", instance.id("sun"));
      sun.setAttribute("data-sky-layer", "sunCore");
      setTokenStyle(sun, "backgroundColor", "sky.sunCore");
      setStyle(sun, "position", "absolute");
      setStyle(sun, "left", "50%");
      setStyle(sun, "top", "58%");
      setStyle(sun, "width", "48px");
      setStyle(sun, "height", "48px");
      sky.appendChild(sun);
      root.appendChild(sky);

      const silhouettes = makeSection(doc, instance, "silhouettes", {
        "aria-hidden": "true",
      });
      setStyle(silhouettes, "position", "absolute");
      setStyle(silhouettes, "left", "0");
      setStyle(silhouettes, "right", "0");
      setStyle(silhouettes, "top", "0");
      setStyle(silhouettes, "bottom", "0");
      setStyle(silhouettes, "borderStyle", "none");
      silhouetteLayer(doc, silhouettes, "far", "fill.far", "38%");
      silhouetteLayer(doc, silhouettes, "mid", "fill.mid", "24%");
      silhouetteLayer(doc, silhouettes, "near", "fill.near", "12%");
      root.appendChild(silhouettes);

      // -- the wordmark and the menu --
      const header = makeSection(doc, instance, "menu-panel");
      // The menu panel is the foreground: it sits over the sky and the
      // ridges, which are the background.
      setStyle(header, "position", "relative");
      setStyle(header, "zIndex", "2");
      setStyle(header, "backgroundColor", "transparent");
      setStyle(header, "borderStyle", "none");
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
