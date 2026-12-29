// art/src/ui/panel.js — panel family: the cut-paper panel.
//
// Design §5.1: every panel is the same torn-paper shape — night at 93 %,
// a 3 px ember rule along the top, and ONE torn polygon. The polygon
// constant lives in design.js and the same value is declared as the CSS
// custom property --mjolnir-panel-clip in client/styles.css.

import {
  createInstance,
  deepFreeze,
  makeElement,
  requireDocument,
  setAttrs,
  setStyle,
  setTokenStyle,
} from "./base.js";
import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  PANEL_PADDING,
  PANEL_POLYGON,
  PANEL_TOP_RULE,
  TYPE_SCALE_VARS,
} from "./design.js";

export function createPanel(options = {}) {
  const { title = "Panel", body = "" } = options;
  const instance = createInstance("panel");
  const tokens = deepFreeze({
    background: "design.night",
    border: PANEL_TOP_RULE.token,
    text: "design.sand",
  });

  return deepFreeze({
    family: "panel",
    namespace: instance.namespace,
    rootId: instance.rootId,
    tokens,
    polygon: PANEL_POLYGON,
    topRule: PANEL_TOP_RULE,
    render(doc) {
      const target = requireDocument(doc);
      const root = makeElement(target, "section", instance.rootId);
      setAttrs(root, {
        "data-family": "panel",
        "data-panel-shape": "cut-paper",
      });
      // The 93 % night fill comes from the stylesheet's panel rule; the
      // border/top rule, ink and torn shape are inline so the component is
      // complete even without the stylesheet.
      setTokenStyle(root, "color", tokens.text);
      setTokenStyle(root, "borderTopColor", tokens.border);
      setStyle(root, "borderTopStyle", "solid");
      setStyle(root, "borderTopWidth", PANEL_TOP_RULE.width);
      setStyle(root, "borderRightWidth", "0px");
      setStyle(root, "borderBottomWidth", "0px");
      setStyle(root, "borderLeftWidth", "0px");
      setStyle(root, "borderRadius", "0px");
      setStyle(root, "backgroundImage", "none");
      setStyle(root, "boxShadow", "none");
      setStyle(root, "clipPath", PANEL_POLYGON);
      setStyle(root, "padding", PANEL_PADDING);
      setStyle(root, "boxSizing", "border-box");

      const header = makeElement(target, "header", instance.id("header"));
      const heading = makeElement(
        target,
        "h2",
        instance.id("title"),
        String(title),
      );
      setStyle(heading, "fontFamily", `var(--mjolnir-font-display, "${FONT_FAMILIES.display}")`);
      setStyle(heading, "fontWeight", String(FONT_WEIGHTS.display));
      setStyle(heading, "fontSize", `var(${TYPE_SCALE_VARS.panelTitle})`);
      header.appendChild(heading);
      const content = makeElement(
        target,
        "p",
        instance.id("body"),
        String(body),
      );
      setStyle(content, "fontFamily", `var(--mjolnir-font-body, "${FONT_FAMILIES.body}")`);
      setStyle(content, "fontSize", `var(${TYPE_SCALE_VARS.body})`);
      root.appendChild(header);
      root.appendChild(content);
      return root;
    },
  });
}
