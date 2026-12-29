// client/ui/title.js — the title screen (B40; recomposed by B43).
//
// Boot lands here. In one frame: near-black shaped silhouettes with a lit
// key-light rim standing against a deep, smooth sky; the accent is used
// ONCE — the primary Play control. The whole menu is here: play, store,
// settings, help, credits, exit. Every menu item is a keyboard-reachable
// button and every colour is a palette token (no literals).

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
import { resolve } from "../../art/src/palette.js";
import {
  SKY_BANDS,
  TITLE_CLOUDS,
  TITLE_HAZE,
  TITLE_KEY_LIGHT,
  TITLE_SILHOUETTES,
} from "../../art/src/title-art.js";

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

const SVG_NS = "http://www.w3.org/2000/svg";

function svgElement(doc, tag) {
  if (typeof doc.createElementNS === "function") {
    return doc.createElementNS(SVG_NS, tag);
  }
  return doc.createElement(tag);
}

export function createTitleScreen(options = {}) {
  const language = normalizeLanguage(options.language ?? options.settings?.language ?? "en");
  let creditsOpen = false;

  const emit = (name) => {
    if (typeof options[name] === "function") options[name]();
  };

  function skyBand(doc, root, band) {
    const el = doc.createElement("div");
    el.setAttribute("id", instance.id(`sky-${band.key}`));
    el.setAttribute("data-sky-layer", band.key);
    setTokenStyle(el, "backgroundColor", band.token);
    // Smooth gradient from this stop into the next: the five palette tokens
    // read as one deep sky ramp instead of five flat colour strips.
    setStyle(
      el,
      "backgroundImage",
      `linear-gradient(to bottom, ${resolve(band.token)}, ${resolve(band.to)})`,
    );
    if (band.keyLight) {
      setAttrs(el, {
        "data-key-light-token": TITLE_KEY_LIGHT,
        "data-key-light-color": resolve(TITLE_KEY_LIGHT),
      });
    }
    setStyle(el, "position", "absolute");
    setStyle(el, "left", "0");
    setStyle(el, "right", "0");
    setStyle(el, "top", `${band.top}%`);
    setStyle(el, "height", `${band.height}%`);
    root.appendChild(el);
    return el;
  }

  function buildArt(doc) {
    const svg = svgElement(doc, "svg");
    setAttrs(svg, {
      viewBox: "0 0 1280 720",
      preserveAspectRatio: "none",
      "aria-hidden": "true",
      "data-role": "title-art",
    });
    setStyle(svg, "position", "absolute");
    setStyle(svg, "left", "0");
    setStyle(svg, "top", "0");
    setStyle(svg, "width", "100%");
    setStyle(svg, "height", "100%");
    setStyle(svg, "display", "block");

    // Cloud bands sit in the upper sky, behind every silhouette.
    for (const cloud of TITLE_CLOUDS) {
      const path = svgElement(doc, "path");
      setAttrs(path, {
        d: cloud.path,
        fill: resolve("fill.haze"),
        "fill-opacity": String(cloud.opacity),
        "data-cloud": cloud.name,
      });
      svg.appendChild(path);
    }

    for (const layer of TITLE_SILHOUETTES) {
      const group = svgElement(doc, "g");
      setAttrs(group, { "data-silhouette": layer.key });
      // The palette token is also carried on the group's style surface (the
      // rendered token the kit checks), while the paths carry it as fill.
      setTokenStyle(group, "backgroundColor", layer.fill);

      for (const shape of layer.shapes) {
        const path = svgElement(doc, "path");
        setAttrs(path, {
          d: shape.path,
          fill: resolve(layer.fill),
          "fill-rule": "nonzero",
          "data-shape": shape.name,
        });
        group.appendChild(path);
      }
      for (const d of layer.rims) {
        const rim = svgElement(doc, "path");
        setAttrs(rim, {
          d,
          fill: "none",
          stroke: resolve(TITLE_KEY_LIGHT),
          "stroke-width": String(layer.rimWidth),
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "stroke-opacity": String(layer.rimOpacity),
          "data-rim": layer.key,
        });
        group.appendChild(rim);
      }
      svg.appendChild(group);

      // Haze between this layer and the next (stronger toward the back).
      for (const haze of TITLE_HAZE.filter((band) => band.after === layer.key)) {
        const rect = svgElement(doc, "rect");
        setAttrs(rect, {
          x: "0",
          y: String(haze.y),
          width: "1280",
          height: String(haze.height),
          fill: resolve("fill.haze"),
          "fill-opacity": String(haze.opacity),
          "data-haze": haze.key,
        });
        svg.appendChild(rect);
      }
    }
    return svg;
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
      setStyle(root, "position", "relative");
      setStyle(root, "minHeight", "720px");
      setStyle(root, "overflow", "hidden");
      const t = (key, vars) => translate(language, key, vars);

      // -- the frame: deep sky bands, then near-black silhouettes --
      const sky = makeSection(doc, instance, "sky", { "aria-hidden": "true" });
      setStyle(sky, "position", "absolute");
      setStyle(sky, "left", "0");
      setStyle(sky, "right", "0");
      setStyle(sky, "top", "0");
      setStyle(sky, "bottom", "0");
      setStyle(sky, "backgroundColor", "transparent");
      setStyle(sky, "borderStyle", "none");
      for (const band of SKY_BANDS) skyBand(doc, sky, band);

      const sun = doc.createElement("div");
      sun.setAttribute("id", instance.id("sun"));
      sun.setAttribute("data-sky-layer", "sunCore");
      sun.setAttribute("data-key-light-token", TITLE_KEY_LIGHT);
      setTokenStyle(sun, "backgroundColor", "sky.sunCore");
      setStyle(
        sun,
        "backgroundImage",
        `radial-gradient(circle, ${resolve("sky.sunCore")} 0%, ${resolve(TITLE_KEY_LIGHT)} 32%, transparent 70%)`,
      );
      setStyle(sun, "position", "absolute");
      setStyle(sun, "left", "70%");
      setStyle(sun, "top", "68%");
      setStyle(sun, "width", "160px");
      setStyle(sun, "height", "160px");
      setStyle(sun, "marginLeft", "-80px");
      setStyle(sun, "marginTop", "-80px");
      setStyle(sun, "borderRadius", "50%");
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
      setStyle(silhouettes, "backgroundColor", "transparent");
      setStyle(silhouettes, "borderStyle", "none");
      silhouettes.appendChild(buildArt(doc));
      root.appendChild(silhouettes);

      // -- the wordmark and the menu --
      const header = makeSection(doc, instance, "menu-panel");
      setStyle(header, "position", "relative");
      setStyle(header, "zIndex", "2");
      setStyle(header, "backgroundColor", "transparent");
      setStyle(header, "borderStyle", "none");
      setStyle(header, "maxWidth", "420px");
      setStyle(header, "paddingTop", "40px");
      setStyle(header, "paddingLeft", "44px");
      const heading = makeHeading(doc, instance, "heading", t("app.title"));
      setStyle(heading, "fontSize", "56px");
      setStyle(heading, "letterSpacing", "4px");
      setStyle(heading, "marginBottom", "4px");
      header.appendChild(heading);
      const tagline = doc.createElement("p");
      tagline.setAttribute("id", instance.id("tagline"));
      tagline.textContent = t("title.tagline");
      setTokenStyle(tagline, "color", "sky.sunCore");
      header.appendChild(tagline);

      const nav = doc.createElement("nav");
      nav.setAttribute("id", instance.id("menu"));
      nav.setAttribute("role", "menu");
      setAttrs(nav, { "aria-label": t("title.play") });
      setStyle(nav, "display", "grid");
      setStyle(nav, "gap", "8px");
      setStyle(nav, "maxWidth", "260px");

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
        setStyle(button, "padding", "8px 14px");
        setStyle(button, "textAlign", "left");
        nav.appendChild(button);
      }
      header.appendChild(nav);
      root.appendChild(header);

      // -- credits, opened from the menu --
      if (creditsOpen) {
        const credits = makeSection(doc, instance, "credits", {
          "data-credits": "true",
        });
        setStyle(credits, "position", "relative");
        setStyle(credits, "zIndex", "3");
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
