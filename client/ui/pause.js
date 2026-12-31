// client/ui/pause.js — the pause overlay (B40), which B117 turns into the
// battle's OPTION MENU: Esc (or the battle's top-left Options button) opens
// it mid-battle. It carries the original's options — the shooting mode
// (Slice / Sniper / Dragshot), the mouse's aim speed, the music and effect
// volumes, the background toggle and a gated quit — plus Resume, Settings
// and Help. Keyboard: Escape resumes.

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
import {
  DEFAULT_SETTINGS,
  MOUSE_SPEED_RANGE,
  SHOOTING_MODES,
  normalizeSettings,
} from "../../art/src/ui/preferences.js";

export const SCREEN_ID = "pause";
const instance = createInstance("screen-pause");
export const SCREEN_NAMESPACE = instance.namespace;

export const PAUSE_ACTIONS = Object.freeze(["resume", "settings", "help", "leave"]);

/**
 * B117: the quit gate. The original only let a player quit after a certain
 * number of turns and charged 100 gold per teammate (period documentation).
 * The 100 gold is the guide's number; the turn threshold is OUR pick
 * (`adaptation`) because the guide gives no number.
 */
export const QUIT_RULES = Object.freeze({
  minTurn: 3,
  goldPerTeammate: 100,
  provenance: "adaptation",
  owner: "B117",
});

function fieldRow(doc, target, id, labelText) {
  const row = doc.createElement("div");
  row.id = id;
  setAttrs(row, { "data-role": "option-row" });
  setStyle(row, "display", "flex");
  setStyle(row, "alignItems", "center");
  setStyle(row, "justifyContent", "space-between");
  setStyle(row, "gap", "10px");
  setStyle(row, "padding", "4px 0");
  const label = doc.createElement("span");
  label.id = `${id}-label`;
  label.textContent = labelText;
  setTokenStyle(label, "color", "design.sand");
  setStyle(label, "fontSize", "12px");
  row.appendChild(label);
  return row;
}

export function createPauseOverlay(options = {}) {
  const language = normalizeLanguage(options.language ?? "en");
  const settings = normalizeSettings(options.settings ?? DEFAULT_SETTINGS);
  const matchTurn = Number.isFinite(options.matchTurn) ? Number(options.matchTurn) : 0;
  const teamSize =
    Number.isFinite(options.teamSize) && Number(options.teamSize) > 0
      ? Math.floor(Number(options.teamSize))
      : 1;
  const quitCost = QUIT_RULES.goldPerTeammate * teamSize;
  const quitUnlocked = matchTurn >= QUIT_RULES.minTurn;

  return {
    family: "screen-pause",
    screenId: SCREEN_ID,
    namespace: instance.namespace,
    rootId: instance.rootId,
    language,
    actions: PAUSE_ACTIONS,
    settings,
    quitRules: QUIT_RULES,
    render(doc) {
      const budget = createScreenBudget();
      const root = createScreenRoot(doc, instance, SCREEN_ID, { minWidth: 1024 });
      setAttrs(root, {
        "data-overlay": "pause",
        "data-role": "option-menu",
        "data-shooting-mode": settings.shootingMode,
        "data-mouse-speed": String(settings.mouseSpeed),
        role: "dialog",
        "aria-modal": "true",
      });
      const t = (key, vars) => translate(language, key, vars);
      root.appendChild(makeHeading(doc, instance, "heading", t("options.title")));
      const panel = makeSection(doc, instance, "panel");

      // ── Shooting mode: Slice / Sniper / Dragshot (mutually exclusive) ──
      const modeRow = fieldRow(doc, instance, instance.id("option-mode-row"), t("options.shootingMode"));
      const modeButtons = doc.createElement("div");
      setAttrs(modeButtons, { "data-role": "option-modes" });
      const modeKeys = {
        slice: "options.modeSlice",
        sniper: "options.modeSniper",
        dragshot: "options.modeDragshot",
      };
      for (const mode of SHOOTING_MODES) {
        const button = doc.createElement("button");
        button.setAttribute("id", instance.id(`option-mode-${mode}`));
        const active = settings.shootingMode === mode;
        setAttrs(button, {
          type: "button",
          "data-role": "option-mode",
          "data-mode": mode,
          "data-setting": "options.shootingMode",
          "data-value": mode,
          "data-active": String(active),
          "aria-pressed": String(active),
        });
        button.textContent = t(modeKeys[mode]);
        setStyle(button, "padding", "3px 8px");
        setStyle(button, "marginLeft", "4px");
        setTokenStyle(button, "backgroundColor", active ? "design.sun" : "ui.battleDeep");
        setTokenStyle(button, "color", active ? "design.night" : "design.sand");
        button.addEventListener("click", (event) => {
          if (event && typeof event.preventDefault === "function") event.preventDefault();
          if (typeof options.onOptionChange === "function") {
            options.onOptionChange("shootingMode", mode);
          }
        });
        modeButtons.appendChild(button);
      }
      modeRow.appendChild(modeButtons);
      panel.appendChild(modeRow);

      // ── Mouse aim speed (1..10) ────────────────────────────────────────
      const speedRow = fieldRow(doc, instance, instance.id("option-speed-row"), t("options.mouseSpeed"));
      const speedValue = doc.createElement("span");
      speedValue.setAttribute("id", instance.id("option-speed-value"));
      setAttrs(speedValue, { "data-role": "option-mouse-speed-value" });
      speedValue.textContent = String(settings.mouseSpeed);
      const speedInput = doc.createElement("input");
      speedInput.setAttribute("id", instance.id("option-speed-input"));
      setAttrs(speedInput, {
        type: "range",
        min: String(MOUSE_SPEED_RANGE.min),
        max: String(MOUSE_SPEED_RANGE.max),
        step: "1",
        value: String(settings.mouseSpeed),
        "data-role": "option-mouse-speed",
        "data-setting": "options.mouseSpeed",
      });
      speedInput.value = String(settings.mouseSpeed);
      const commitSpeed = (event) => {
        const next = Number(event?.target?.value ?? speedInput.value);
        if (typeof options.onOptionChange === "function") {
          options.onOptionChange("mouseSpeed", next);
        }
      };
      speedInput.addEventListener("input", commitSpeed);
      speedInput.addEventListener("change", commitSpeed);
      speedRow.appendChild(speedInput);
      speedRow.appendChild(speedValue);
      panel.appendChild(speedRow);

      // ── Music and effect volumes ───────────────────────────────────────
      const addVolumeRow = (id, labelKey, settingKey, value, role) => {
        const row = fieldRow(doc, instance, instance.id(`option-${id}-row`), t(labelKey));
        const input = doc.createElement("input");
        input.setAttribute("id", instance.id(`option-${id}-input`));
        setAttrs(input, {
          type: "range",
          min: "0",
          max: "100",
          step: "1",
          value: String(value),
          "data-role": role,
          "data-setting": settingKey,
        });
        input.value = String(value);
        const out = doc.createElement("span");
        out.setAttribute("id", instance.id(`option-${id}-value`));
        out.textContent = String(value);
        const commit = (event) => {
          const next = Number(event?.target?.value ?? input.value);
          if (typeof options.onOptionChange === "function") {
            options.onOptionChange(id === "music" ? "musicVolume" : "effectsVolume", next);
          }
        };
        input.addEventListener("input", commit);
        input.addEventListener("change", commit);
        row.appendChild(input);
        row.appendChild(out);
        panel.appendChild(row);
      };
      addVolumeRow("music", "options.musicVolume", "options.musicVolume", settings.sound.masterVolume, "option-music-volume");
      addVolumeRow("effects", "options.effectsVolume", "options.effectsVolume", settings.sound.effectsVolume, "option-effects-volume");

      // ── Background toggle ──────────────────────────────────────────────
      const bgRow = fieldRow(doc, instance, instance.id("option-background-row"), t("options.background"));
      const bgToggle = doc.createElement("button");
      bgToggle.setAttribute("id", instance.id("option-background"));
      setAttrs(bgToggle, {
        type: "button",
        "data-role": "option-background",
        "data-setting": "options.background",
        "data-value": String(Boolean(settings.video.parallax)),
        "aria-pressed": String(Boolean(settings.video.parallax)),
      });
      bgToggle.textContent = t(settings.video.parallax ? "options.on" : "options.off");
      bgToggle.addEventListener("click", (event) => {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (typeof options.onOptionChange === "function") {
          options.onOptionChange("background", !settings.video.parallax);
        }
      });
      bgRow.appendChild(bgToggle);
      panel.appendChild(bgRow);

      // ── Resume / Settings / Help (the overlay's existing actions) ──────
      const buttons = [
        ["resume", "onResume"],
        ["settings", "onSettings"],
        ["help", "onHelp"],
      ];
      for (const [name, handler] of buttons) {
        const button = makeButton(
          doc,
          instance,
          name,
          t(`pause.${name}`),
          options[handler],
          { action: name },
        );
        panel.appendChild(button);
      }

      // ── Gated quit ─────────────────────────────────────────────────────
      const quitRow = doc.createElement("div");
      quitRow.setAttribute("id", instance.id("option-quit-row"));
      setAttrs(quitRow, { "data-role": "option-row" });
      const quit = doc.createElement("button");
      quit.setAttribute("id", instance.id("option-quit"));
      setAttrs(quit, {
        type: "button",
        "data-role": "option-quit",
        "data-action": "leave",
        "data-gated": String(!quitUnlocked),
        "data-min-turn": String(QUIT_RULES.minTurn),
        "data-gold-cost": String(quitCost),
        "aria-disabled": String(!quitUnlocked),
      });
      if (!quitUnlocked) quit.setAttribute("disabled", "true");
      const quitText = quitUnlocked
        ? t("options.quit")
        : t("options.quitLocked", { turn: QUIT_RULES.minTurn });
      quit.textContent = `${quitText} (${t("options.quitCost", { gold: quitCost })})`;
      quit.addEventListener("click", (event) => {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (!quitUnlocked) return;
        if (typeof options.onLeave === "function") options.onLeave(event);
      });
      quitRow.appendChild(quit);
      panel.appendChild(quitRow);

      root.appendChild(panel);
      root.addEventListener("keydown", (event) => {
        if (event && event.key === "Escape" && typeof options.onResume === "function") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          options.onResume(event);
        }
      });
      finalizeScreenRoot(root, budget);
      return root;
    },
  };
}

export const createScreen = createPauseOverlay;
export default {
  SCREEN_ID,
  SCREEN_NAMESPACE,
  PAUSE_ACTIONS,
  QUIT_RULES,
  createPauseOverlay,
  createScreen,
};
