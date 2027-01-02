// client/boot.js
//
// Owned by: B23 — the boot sequence that wires the shell, the renderer
// selection and the network layer together.
//
// Importing this module performs no network call and no DOM work: boot() is
// called explicitly, and in a browser the auto-boot below runs only once the
// DOM is present. The shell state itself lives in client/app.js and is
// importable without a DOM.

import {
  buildRenderState,
  createShell,
  createScreenFlow,
  FLOW_TRANSITIONS,
  instantiateScreen,
  preloadScreen,
  selectRenderer,
} from "./app.js";
import { NetClient, websocketUrl } from "./net.js";
import { adoptMenuBackground, attachStage } from "./stage.js";
import { createMessage } from "../shared/protocol.js";
import { getAimClamp, SHOTS, validateAim } from "../shared/aim.js";
import { shotDelayCost } from "../shared/delay.js";
import { TICK_HZ, TURN_WINDOW_TICKS } from "../shared/turn.js";
import { DEFAULT_MAP, MAP_BY_ID } from "../shared/terrain.js";
import {
  DEFAULT_STAGE_TOGGLES,
  STAGE_FEATURE_TOGGLES,
  normaliseStageToggles,
  stageForMap,
} from "../shared/stage.js";
import { TOKENS } from "../art/src/palette.js";

/**
 * Wire the client shell: select the renderer (Canvas 2D default/fallback),
 * create the shell state, and connect the WebSocket network layer.
 */
export async function boot(options = {}) {
  const {
    document: doc = globalThis.document,
    location: loc = globalThis.location,
    window: win = globalThis.window,
    WebSocketImpl = globalThis.WebSocket,
    search = loc?.search ?? "",
    roomId = "lobby",
    url = websocketUrl(loc),
    loaders = {},
    connect = true,
  } = options;
  // B76: the display name defaults to "Player" unless the query string
  // carries ?name= (used by the B76 test to drive two distinct-named clients
  // so the roster nameplates do not duplicate).
  const searchParams = new URLSearchParams(search);
  const displayName = options.displayName ?? searchParams.get("name") ?? "Player";

  // B97: the player's own settings (the same bindingList the Settings store
  // writes and the Help screen lists). Loaded through a guarded dynamic
  // import so the shell keeps its boundary; read fresh whenever the
  // dispatcher, the battle hints or the Help screen need them.
  let loadSettingsFn = null;
  let settingsStore = null;
  let SHOOTING_MODES_FALLBACK = null;
  try {
    const prefsMod = await import("../art/src/ui/preferences.js");
    if (prefsMod && typeof prefsMod.loadSettings === "function") {
      loadSettingsFn = prefsMod.loadSettings;
    }
    if (prefsMod && typeof prefsMod.createSettingsStore === "function") {
      settingsStore = prefsMod.createSettingsStore();
    }
    SHOOTING_MODES_FALLBACK = prefsMod?.SHOOTING_MODES ?? null;
  } catch {
    loadSettingsFn = null;
    settingsStore = null;
  }
  // B112: the Warden's turn is the art module's named timing; loaded through
  // a guarded dynamic import so the shell keeps its boundary (B97's rule).
  let wardenTurnSeconds = 0.9;
  try {
    const motionModule = await import("../art/src/ui/motion.js");
    if (Number.isFinite(motionModule?.MOTION_TIMINGS?.wardenTurn)) {
      wardenTurnSeconds = motionModule.MOTION_TIMINGS.wardenTurn;
    }
  } catch {
    wardenTurnSeconds = 0.9;
  }
  function currentSettings() {
    try {
      // Read fresh from storage (a rebind or option change takes effect at
      // once, including a write made directly to the settings key).
      if (loadSettingsFn) return loadSettingsFn();
      if (settingsStore && typeof settingsStore.getSettings === "function") {
        return settingsStore.getSettings();
      }
    } catch {
      /* a storage that refuses reads falls back to defaults in the caller */
    }
    return null;
  }
  function currentShootingMode() {
    const mode = currentSettings()?.shootingMode;
    const allowed = Array.isArray(SHOOTING_MODES_FALLBACK)
      ? SHOOTING_MODES_FALLBACK
      : ["slice", "sniper", "dragshot"];
    return allowed.includes(mode) ? mode : "slice";
  }
  function currentMouseSpeed() {
    const raw = Number(currentSettings()?.mouseSpeed);
    if (!Number.isFinite(raw)) return 10;
    return Math.max(1, Math.min(10, Math.round(raw)));
  }

  // The stylesheet reads the SAME palette the components do: art/palette.json
  // is published as CSS custom properties, so a colour has one home and the
  // stylesheet cannot drift from the art.
  const root = doc?.documentElement;
  if (root && root.style && typeof root.style.setProperty === "function") {
    for (const [token, hex] of Object.entries(TOKENS)) {
      root.style.setProperty(`--mjolnir-${token.replace(".", "-")}`, hex);
    }
  }

  const canvas = doc?.getElementById ? doc.getElementById("game-canvas") : null;

  // B94: the page IS the game. Fit the fixed 1280 × 720 design stage to the
  // viewport (contain, centred) and size the canvas backing store by
  // devicePixelRatio; a resize or a zoom re-fits and re-rasterises.
  let drawNow = null;
  const stage = attachStage({
    document: doc,
    window: win,
    canvas,
    onResize: () => {
      if (typeof drawNow === "function") drawNow();
    },
  });

  const renderer = await selectRenderer({ search, canvas, loaders });
  const shell = createShell({ renderer: renderer.id, rendererFallback: renderer.id === "2d" && /renderer=three/.test(search) });
  if (canvas && canvas.dataset) canvas.dataset.renderer = renderer.id;

  // ── the screens ──────────────────────────────────────────────────────────
  //
  // The shell had the screen registry and the flow, and the screen modules
  // existed, but NOTHING mounted a screen: the page showed a canvas and
  // nothing else. So the title screen — the first thing a player sees —
  // was never on the page.
  const flow = createScreenFlow();

  // B129: which player in the server's turn:state is US. The server addresses
  // each client's copy of the room state with `you` — the player id assigned
  // at room:join — so the client reads its identity from that field and never
  // guesses from a slot index or join order. The ready room uses this to mark
  // our own team as selected, the team balance uses it to choose exactly one
  // client to emit the room:team intent, and the battle controls are live
  // only when the server's active slot is this player's own slot.
  let lastBalanceKey = null;
  const TEAM_ORDER = ["cinder", "tide"];

  function selfPlayerId() {
    const id = shell.getState().selfPlayerId;
    return typeof id === "string" && id.length > 0 ? id : null;
  }

  function selfPlayerOf(players) {
    const id = selfPlayerId();
    if (!id || !Array.isArray(players)) return null;
    return players.find((player) => player && player.id === id) ?? null;
  }

  function selfSlotOf(players) {
    const me = selfPlayerOf(players);
    return me && Number.isInteger(me.slot) ? me.slot : null;
  }

  function isMyTurnNow() {
    const s = shell.getState();
    const players = Array.isArray(s.players) ? s.players : [];
    const slot = selfSlotOf(players);
    return slot !== null && Number.isInteger(s.activeSlot) && slot === s.activeSlot;
  }

  function localSlotOf(players) {
    return selfSlotOf(players);
  }

  // B73: two players cannot end up on the same team by accident. The
  // server's room:team is the authority (it applies every change and
  // broadcasts turn:state); when the server's state leaves one team a
  // player short, the highest-slot player on the larger team's client asks
  // the server to move them. Every client computes the same mover, so only
  // one room:team is ever sent and the server replies with the new state.
  function balanceTeamIntent(players) {
    if (!Array.isArray(players) || players.length < 2) return null;
    const byTeam = new Map(TEAM_ORDER.map((team) => [team, []]));
    for (const player of players) {
      const bucket = byTeam.get(player?.team);
      if (bucket) bucket.push(player);
    }
    const [first, second] = TEAM_ORDER;
    const larger = byTeam.get(first).length >= byTeam.get(second).length ? first : second;
    const smaller = larger === first ? second : first;
    if (byTeam.get(larger).length - byTeam.get(smaller).length <= 1) return null;
    const mover = [...byTeam.get(larger)].sort(
      (a, b) => (a?.slot ?? 0) - (b?.slot ?? 0),
    )[byTeam.get(larger).length - 1];
    const moverSlot = Number.isInteger(mover?.slot)
      ? mover.slot
      : players.length - 1;
    if (localSlotOf(players) !== moverSlot) return null;
    return createMessage("room:team", { team: smaller });
  }

  /**
   * B85: surface the server's super-shot lock on both clients' HUD (the
   * shooter's SS button and every roster row) from the authoritative
   * `turn:state` player rows. The HUD modules remain unaware of the lock
   * rule; boot only stamps the state it received onto the mounted DOM.
   */
  function decorateSuperShotLock() {
    if (typeof doc?.querySelectorAll !== "function") return;
    const s = shell.getState();
    const players = Array.isArray(s.players) ? s.players : [];
    const active = players.find((player) => player.slot === s.activeSlot);
    const activeLock = Number.isInteger(active?.ssLock) ? active.ssLock : 0;
    for (const row of doc.querySelectorAll('[data-role="roster-player"]')) {
      const slot = Number(row.getAttribute?.("data-player-slot"));
      const player = players.find((p) => p.slot === slot);
      const lock = Number.isInteger(player?.ssLock) ? player.ssLock : 0;
      row.setAttribute?.("data-ss-lock", String(lock));
    }
    for (const btn of doc.querySelectorAll('[data-role="shot-type"][data-shot="SS"]')) {
      btn.setAttribute?.("data-locked", String(activeLock > 0));
      btn.setAttribute?.("data-lock-remaining", String(activeLock));
      if (activeLock > 0) {
        const base = btn.getAttribute?.("aria-label") || "SS shot";
        const suffix = ` (locked for ${activeLock} more own turn${activeLock === 1 ? "" : "s"})`;
        btn.setAttribute?.("aria-label", base.includes("locked for") ? base : base + suffix);
        btn.setAttribute?.("title", `SS locked for ${activeLock} more own turn${activeLock === 1 ? "" : "s"}`);
      }
    }
  }

  /**
   * B86: the client's stage screen, mounted inside the ready room's stage
   * panel before the match starts. It renders the shared/stage.js stage model
   * — the three hazard types (eight spawn slots each) and the eight feature
   * toggles — and turns the stage panel's map picker and the toggle controls
   * into room:stage intents. The server's authoritative room:stage reply
   * updates the shell and the screen re-renders from that state; nothing is
   * mutated locally. The stage's ART is out of scope for this lane.
   */
  function currentStageState() {
    const s = shell.getState();
    const mapId = MAP_BY_ID[s.mapId] ? s.mapId : DEFAULT_MAP.id;
    let toggles;
    try {
      toggles = normaliseStageToggles(
        s.stageToggles ?? {},
        DEFAULT_STAGE_TOGGLES,
      );
    } catch {
      toggles = DEFAULT_STAGE_TOGGLES;
    }
    return { mapId, toggles };
  }

  function decorateStageScreen() {
    if (typeof doc?.querySelector !== "function") return;
    const panel = doc.querySelector('[data-panel="stage"]');
    if (!panel) return;
    const { mapId, toggles } = currentStageState();
    const model = stageForMap(mapId, toggles);
    panel.setAttribute("data-role", "stage-screen");
    panel.setAttribute("data-stage-map-id", model.mapId);
    panel.setAttribute("data-stage-name", model.name);
    // B148: the selected map's level theme id travels with the stage screen,
    // the same id the client resolves for the battle frame.
    panel.setAttribute("data-stage-theme", MAP_BY_ID[model.mapId]?.theme ?? "");
    panel.setAttribute("data-hazard-count", String(model.hazards.length));
    panel.setAttribute("data-toggle-count", String(STAGE_FEATURE_TOGGLES.length));

    // The design's stage thumbnail is a placeholder; hide it so the rules
    // (hazards + toggles) fit the panel's 380 x 200 box without overflow.
    const thumbnail = panel.querySelector('[data-role="stage-thumbnail"]');
    if (thumbnail?.style) thumbnail.style.display = "none";

    const old = panel.querySelector('[data-role="stage-rules"]');
    if (old && typeof old.remove === "function") old.remove();

    const rules = doc.createElement("div");
    rules.setAttribute("data-role", "stage-rules");
    rules.style.display = "flex";
    rules.style.flexDirection = "column";
    rules.style.gap = "2px";
    rules.style.marginTop = "4px";

    const hazardRow = doc.createElement("div");
    hazardRow.setAttribute("data-role", "stage-hazards");
    hazardRow.style.display = "flex";
    hazardRow.style.flexWrap = "wrap";
    hazardRow.style.gap = "4px";
    for (const hazard of model.hazards) {
      const el = doc.createElement("span");
      el.setAttribute("data-role", "stage-hazard");
      el.setAttribute("data-hazard-id", hazard.id);
      el.setAttribute("data-hazard-name", hazard.ourName);
      el.setAttribute("data-spawn-slots", String(hazard.spawnSlots));
      el.setAttribute("title", `${hazard.ourName}: ${hazard.spawnSlots} spawn slots`);
      el.textContent = `${hazard.ourName} (${hazard.spawnSlots})`;
      el.style.fontSize = "10px";
      el.style.lineHeight = "12px";
      el.style.whiteSpace = "nowrap";
      el.style.color = "var(--mjolnir-design-sand)";
      hazardRow.appendChild(el);
    }
    rules.appendChild(hazardRow);

    const toggleRow = doc.createElement("div");
    toggleRow.setAttribute("data-role", "stage-toggles");
    toggleRow.style.display = "flex";
    toggleRow.style.flexWrap = "wrap";
    toggleRow.style.gap = "2px";
    for (const toggle of STAGE_FEATURE_TOGGLES) {
      const enabled = model.toggles[toggle.id] === true;
      const changeable = toggle.changeable === true;
      const el = doc.createElement(changeable ? "button" : "span");
      el.setAttribute("data-role", "stage-toggle");
      el.setAttribute("data-toggle-id", toggle.id);
      el.setAttribute("data-toggle-name", toggle.ourName);
      el.setAttribute("data-enabled", String(enabled));
      el.setAttribute("data-changeable", String(changeable));
      if (changeable) {
        el.setAttribute("type", "button");
        el.setAttribute("aria-pressed", String(enabled));
        el.setAttribute("aria-label", `${toggle.ourName}: ${enabled ? "on" : "off"}`);
      } else {
        el.setAttribute(
          "title",
          `${toggle.ourName}: a version field, not a hazard`,
        );
      }
      el.textContent = `${toggle.ourName}: ${enabled ? "on" : "off"}`;
      el.style.fontSize = "10px";
      el.style.lineHeight = "12px";
      el.style.padding = "0px";
      el.style.margin = "0px";
      el.style.minHeight = "0px";
      el.style.height = "auto";
      el.style.border = "0px";
      el.style.backgroundColor = "transparent";
      el.style.fontFamily = "inherit";
      el.style.whiteSpace = "nowrap";
      el.style.color = "var(--mjolnir-design-sand)";
      el.style.cursor = changeable ? "pointer" : "default";
      if (changeable) {
        el.addEventListener("click", () => {
          const current = currentStageState();
          const nextToggles = normaliseStageToggles(
            { ...current.toggles, [toggle.id]: !current.toggles[toggle.id] },
            current.toggles,
          );
          handlers.onIntent(
            createMessage("room:stage", {
              mapId: current.mapId,
              toggles: nextToggles,
            }),
          );
        });
      }
      toggleRow.appendChild(el);
    }
    rules.appendChild(toggleRow);
    panel.appendChild(rules);

    // The map picker becomes the stage picker: choosing a map emits the
    // room:stage intent with the current toggles; the server decides.
    for (const option of panel.querySelectorAll("[data-map-id]")) {
      const optionMapId = option.getAttribute("data-map-id");
      if (!optionMapId) continue;
      const button =
        typeof option.querySelector === "function"
          ? option.querySelector('[data-family="button"]')
          : null;
      const target = button ?? option;
      target.addEventListener("click", () => {
        const current = currentStageState();
        handlers.onIntent(
          createMessage("room:stage", {
            mapId: optionMapId,
            toggles: current.toggles,
          }),
        );
      });
    }
  }

  // Every flow change repaints the page.
  //
  // Without this the title screen's PLAY button moved the flow to
  // "loading" and NOTHING changed on the page: the screen was only ever
  // re-mounted when the SERVER sent a message, so a click looked dead.
  // The flow moves; the page must follow it.
  function navigate(change) {
    change();
    reconcile();
    return requestSync();
  }

  const handlers = {
    onPlay: () => navigate(() => flow.go("loading")),
    onLogIn: () => navigate(() => flow.go("serverSelect")),
    onServers: () => navigate(() => flow.go("serverSelect")),
    onCreateAccount: () => navigate(() => flow.go("serverSelect")),
    onServerJoin: () =>
      navigate(() => (flow.screen === "serverSelect" ? flow.go("roomList") : flow.go("roomList"))),
    onStore: () => navigate(() => flow.go("store")),
    onSettings: () => navigate(() => flow.go("settings")),
    onHelp: () => navigate(() => flow.go("help")),
    onOpenHelp: () => {
      cancelActiveHold();
      return navigate(() => flow.openOverlay("help"));
    },
    onOpenChat: () => {
      cancelActiveHold();
      return navigate(() => flow.openOverlay("chat"));
    },
    onOpenSpectator: () => {
      cancelActiveHold();
      return navigate(() => flow.openOverlay("spectator"));
    },
    onPause: () => {
      cancelActiveHold();
      return navigate(() => flow.openOverlay("pause"));
    },
    // B117: the option menu's controls write the one settings store (the
    // same one the Settings screen uses) and re-render at once; changing
    // the shooting mode ends any charge in progress.
    onOptionChange: (key, value) => {
      if (!settingsStore) return false;
      try {
        if (key === "shootingMode") {
          if (!["slice", "sniper", "dragshot"].includes(value)) return false;
          settingsStore.setShootingMode(value);
          cancelActiveHold();
        } else if (key === "mouseSpeed") {
          const n = Number(value);
          if (!Number.isFinite(n)) return false;
          settingsStore.setMouseSpeed(n);
        } else if (key === "musicVolume") {
          const n = Number(value);
          if (!Number.isFinite(n)) return false;
          settingsStore.setSound("masterVolume", Math.max(0, Math.min(100, Math.round(n))));
        } else if (key === "effectsVolume") {
          const n = Number(value);
          if (!Number.isFinite(n)) return false;
          settingsStore.setSound("effectsVolume", Math.max(0, Math.min(100, Math.round(n))));
        } else if (key === "background") {
          settingsStore.setVideo("parallax", Boolean(value));
        } else {
          return false;
        }
      } catch {
        return false;
      }
      // Force the mounted option menu to re-render with the new setting.
      mounted.overlay = null;
      requestSync();
      draw();
      return true;
    },
    onResume: () => navigate(() => flow.closeOverlay()),
    onDismiss: () => navigate(() => flow.closeOverlay()),
    onClose: () =>
      navigate(() => (flow.overlay ? flow.closeOverlay() : flow.go("title"))),
    onCancel: () => navigate(() => flow.closeOverlay()),
    onBack: () =>
      navigate(() => (flow.overlay ? flow.closeOverlay() : flow.go("title"))),
    onJoin: () => navigate(() => flow.go("readyRoom")),
    onQuickJoin: () => navigate(() => flow.go("readyRoom")),
    onCreate: () => navigate(() => flow.go("readyRoom")),
    onLeave: () => navigate(() => flow.go("roomList")),
    onPlayAgain: () => navigate(() => flow.go("readyRoom")),
    onReturnToLobby: () => navigate(() => flow.go("roomList")),
    // B61: Credits is title-screen state. The screen emits the toggle and
    // boot re-renders the title with the state (the screen receives it).
    onCredits: () => {
      titleCreditsOpen = true;
      navigate(() => {});
    },
    onCreditsClose: () => {
      titleCreditsOpen = false;
      navigate(() => {});
    },
    // B52: Exit leaves the game. Disconnect cleanly, ask the browser to
    // close the window, and if this is a hosted tab the browser refuses
    // to close (only script-opened windows may be closed), show the
    // documented exit notice — the client is disconnected and the player
    // closes the tab themselves.
    onExit: () => {
      if (net && typeof net.close === "function") {
        try {
          net.close();
        } catch {
          /* already disconnected */
        }
      }
      let closeRequested = false;
      if (win && typeof win.close === "function") {
        try {
          win.close();
          closeRequested = true;
        } catch {
          /* the browser refused to close this tab */
        }
      }
      titleExited = true;
      navigate(() => {});
      return closeRequested;
    },
    onSignIn: () => {},
    onSend: () => {},
    onChange: () => {},
    onChannelChange: () => {},
    onEquip: () => {},
    // The room screen's buttons emit PROTOCOL MESSAGES ("room:ready",
    // "room:team"); they go to the server, never to the client state.
    onIntent: (message) => {
      try {
        net.sendIntent(message);
      } catch (err) {
        if (globalThis) globalThis.__mjolnirIntentError = String(err?.message ?? err);
      }
    },
  };

  let titleCreditsOpen = false;
  let titleExited = false;
  // B53: a connection lost mid-session is an honest failure, never a silent
  // freeze on stale state. The notice overlay carries the reason until the
  // player dismisses it.
  let connectionNotice = null;
  let connectionError = null;
  const mounted = { screen: null, overlay: null, titleCreditsOpen: false, titleExited: false, battleScreen: null, inGameSettings: false };

  // ── the battle frame: the canvas with the HUD layered on top ──────────────
  //
  // The battle screen used to mount below the canvas, in normal flow, so
  // the frame a player saw was the canvas alone. B43 wraps the canvas in a
  // positioned stage and mounts the battle HUD into an overlay over it.
  // B94: the stage now lives inside #stage (the fitted 1280 × 720 frame),
  // created by index.html or by client/stage.js's ensureStage.
  const battleOverlay =
    stage?.nodes?.overlay ??
    (doc?.getElementById ? doc.getElementById("battle-overlay") : null);

  // The player's local aim input and power. These are INPUTS, not outcomes:
  // the widget clamps the pointer into the mobile's clamp and builds a
  // turn:shot intent; the server still decides everything that follows.
  // B115: holdStartMs anchors the charge — finite while the shot control
  // is held (the power charges from 0 at CHARGE_RATE), null otherwise.
  const localAim = { mobile: null, shot: "S1", angle: null, power: 60, itemId: null, holdStartMs: null, holdSource: null };

  // B82: the turn timer runs on the client once per second while the
  // battle is mounted. The HUD itself holds no clock (it renders the tick
  // it is given); boot advances the local tick and re-renders. It resets to
  // 0 whenever the server's turn:state names a new turn/active slot.
  let localTick = 0;
  let localTickTimer = null;
  let lastTimerTurnKey = null;
  // B117: a Dragshot drag holds the pointer down across the HUD's re-render.
  // The one-second tick remount swaps the aim widget's DOM (and with it the
  // drag state), so defer that tick's re-render until the pointer is
  // released — the drag continues on the widget that received pointerdown.
  let pointerHeld = false;
  let deferredTickSync = false;

  // B84: the fall animation. The server reports the fall in battle:damage's
  // typed `fall` event ({ id, slot, fromY, toY, dead }); boot animates the
  // mobile down from fromY to toY over a short interval so the fall is
  // visible in the frame the player is watching (a pure renderer override —
  // the simulation state stays the server's). A dead faller is drawn falling
  // out of the world and then hidden (alive: false in the shell).
  const FALL_ANIMATION_FRAMES = 20;
  let fallAnimation = null;
  let fallTimer = null;

  // B89: the shot's own animation — the barrel recoil, the firing kick
  // and the muzzle flash fire ONCE per shot (a pure function of
  // seconds-since-shot, advanced by a short local interval). Reduced
  // motion does not stop these: they are the shot, not decoration.
  let shotFx = null;
  let shotFxTimer = null;
  function stopShotFx() {
    if (shotFxTimer !== null) {
      clearInterval(shotFxTimer);
      shotFxTimer = null;
    }
    shotFx = null;
  }
  function startShotFx(typeId) {
    stopShotFx();
    if (!Number.isInteger(typeId)) return;
    shotFx = { typeId, since: 0 };
    shotFxTimer = setInterval(() => {
      if (!shotFx) return;
      shotFx.since += 0.03;
      if (shotFx.since > 0.75) {
        stopShotFx();
        draw();
        return;
      }
      draw();
    }, 30);
    if (shotFxTimer && typeof shotFxTimer.unref === "function") shotFxTimer.unref();
  }

  // B91: the shot in flight is a PLAYBACK of the server's flight path.
  // When the server's `shot` event arrives, a local interval advances the
  // elapsed seconds and draw() hands the override to buildRenderState,
  // which samples the server's path. The client simulates nothing.
  let flightPlayback = null;
  let flightTimer = null;
  function stopFlightPlayback() {
    if (flightTimer !== null) {
      clearInterval(flightTimer);
      flightTimer = null;
    }
    flightPlayback = null;
  }
  function startFlightPlayback(shot) {
    stopFlightPlayback();
    if (!shot || !Array.isArray(shot.path) || shot.path.length < 2) return;
    const duration =
      Number.isFinite(shot.timeSeconds) && shot.timeSeconds > 0
        ? shot.timeSeconds
        : (shot.path.length - 1) * 0.05;
    if (!(duration > 0)) return;
    flightPlayback = { seconds: 0, duration };
    flightTimer = setInterval(() => {
      if (!flightPlayback) return;
      flightPlayback.seconds += 0.03;
      if (flightPlayback.seconds >= flightPlayback.duration) {
        stopFlightPlayback();
        // B112: the Warden's strike plays after the shell's flight lands.
        const pending = pendingWardenEvent;
        pendingWardenEvent = null;
        if (pending) startWardenPlayback(pending);
        draw();
        return;
      }
      draw();
    }, 30);
    if (flightTimer && typeof flightTimer.unref === "function") flightTimer.unref();
  }

  // B112: the Warden's strike playback — the server's event carries the
  // target, the hit point and the beam duration; the client plays exactly
  // that through buildRenderState's `warden` override and computes nothing.
  let wardenPlayback = null;
  let wardenTimer = null;
  let pendingWardenEvent = null;
  function stopWardenPlayback() {
    if (wardenTimer !== null) {
      clearInterval(wardenTimer);
      wardenTimer = null;
    }
    wardenPlayback = null;
  }
  function startWardenPlayback(event) {
    stopWardenPlayback();
    if (
      !event ||
      typeof event !== "object" ||
      !event.target ||
      !event.hitPoint ||
      !Number.isFinite(event.duration) ||
      !(event.duration > 0)
    ) {
      return;
    }
    const normalised = {
      type: "warden",
      target: { x: event.target.x, y: event.target.y },
      hitPoint: { x: event.hitPoint.x, y: event.hitPoint.y },
      duration: event.duration,
    };
    if (flightPlayback) {
      pendingWardenEvent = normalised;
      return;
    }
    const duration = wardenTurnSeconds + event.duration;
    wardenPlayback = { event: normalised, elapsed: 0, duration };
    wardenTimer = setInterval(() => {
      if (!wardenPlayback) return;
      wardenPlayback.elapsed += 0.03;
      if (wardenPlayback.elapsed >= wardenPlayback.duration) {
        stopWardenPlayback();
        draw();
        return;
      }
      draw();
    }, 30);
    if (wardenTimer && typeof wardenTimer.unref === "function") wardenTimer.unref();
  }

  function stopFallAnimation() {
    if (fallTimer !== null) {
      clearInterval(fallTimer);
      fallTimer = null;
    }
    fallAnimation = null;
  }

  function startFallAnimation(falls) {
    const entries = Array.isArray(falls) ? falls.filter((f) => f && Number.isFinite(f.fromY) && Number.isFinite(f.toY)) : [];
    if (entries.length === 0) return;
    stopFallAnimation();
    fallAnimation = { falls: entries, frame: 0 };
    fallTimer = setInterval(() => {
      if (!fallAnimation) return;
      fallAnimation.frame += 1;
      if (fallAnimation.frame >= FALL_ANIMATION_FRAMES) {
        stopFallAnimation();
      }
      draw();
    }, 16);
    if (typeof fallTimer.unref === "function") fallTimer.unref();
  }

  function currentFallOverrides() {
    if (!fallAnimation) return undefined;
    const t = Math.max(0, Math.min(1, fallAnimation.frame / FALL_ANIMATION_FRAMES));
    const eased = t * t; // falling accelerates
    const mobiles = {};
    for (const fall of fallAnimation.falls) {
      const y = fall.fromY + (fall.toY - fall.fromY) * eased;
      if (fall.id !== undefined) mobiles[fall.id] = { y, alive: true };
      if (fall.slot !== undefined) mobiles[fall.slot] = { y, alive: true };
    }
    return { mobiles };
  }

  // B132: a mobile's walk playback. The server answers turn:move with a new
  // x/y (a 20 px step); boot walks the mobile from its previous position to
  // the server's new one over a short local playback, handing buildRenderState
  // the frame's x, the previous frame's x and the distance travelled. The
  // moving flag and the walk-cycle phase are derived from that actual
  // displacement — no hand-set moving flag, and a short move is a short stride.
  const MOVE_WALK_SPEED = 40; // design px per second
  const MOVE_MIN_SECONDS = 0.2;
  const MOVE_MAX_SECONDS = 0.8;
  let movePlayback = new Map();
  let moveTimer = null;
  function stopMovePlayback() {
    if (moveTimer !== null) {
      clearInterval(moveTimer);
      moveTimer = null;
    }
    movePlayback = new Map();
  }
  function startMoveTimer() {
    if (moveTimer !== null) return;
    moveTimer = setInterval(() => {
      let anyActive = false;
      for (const entry of movePlayback.values()) {
        if (entry.done) continue;
        entry.elapsed = Math.min(entry.duration, entry.elapsed + 0.03);
        if (entry.elapsed >= entry.duration) entry.done = true;
        else anyActive = true;
      }
      draw();
      if (!anyActive) {
        clearInterval(moveTimer);
        moveTimer = null;
      }
    }, 30);
    if (moveTimer && typeof moveTimer.unref === "function") moveTimer.unref();
  }
  function startMoveAnimations(previousPlayers, nextPlayers) {
    if (!Array.isArray(previousPlayers) || !Array.isArray(nextPlayers)) return false;
    const previousById = new Map();
    for (const player of previousPlayers) {
      if (!player || !Number.isFinite(player.x)) continue;
      previousById.set(player.id ?? String(player.slot), player);
    }
    let any = false;
    for (const player of nextPlayers) {
      if (!player || !Number.isFinite(player.x)) continue;
      const id = player.id ?? String(player.slot);
      const previous = previousById.get(id);
      if (!previous || !Number.isFinite(previous.x)) continue;
      const previousY = Number.isFinite(previous.y) ? previous.y : player.y;
      // B132: walking is horizontal displacement (a fall's y-only change is
      // not a step); the y moves with the x so a step up/down follows ground.
      if (Math.abs(player.x - previous.x) <= 1e-6) continue;
      let fromX = previous.x;
      let fromY = previousY;
      const existing = movePlayback.get(id);
      if (existing) {
        if (existing.done) {
          fromX = existing.toX;
          fromY = existing.toY;
        } else {
          const t =
            existing.duration > 0
              ? Math.min(1, existing.elapsed / existing.duration)
              : 1;
          fromX = existing.fromX + (existing.toX - existing.fromX) * t;
          fromY = existing.fromY + (existing.toY - existing.fromY) * t;
        }
      }
      const toX = player.x;
      const toY = Number.isFinite(player.y) ? player.y : fromY;
      const distance = Math.hypot(toX - fromX, toY - fromY);
      if (!(distance > 0.001)) continue;
      const duration = Math.max(
        MOVE_MIN_SECONDS,
        Math.min(MOVE_MAX_SECONDS, distance / MOVE_WALK_SPEED),
      );
      movePlayback.set(id, {
        fromX,
        fromY,
        toX,
        toY,
        distance,
        duration,
        elapsed: 0,
        done: false,
        prevX: fromX,
        prevY: fromY,
      });
      any = true;
    }
    if (any) startMoveTimer();
    return any;
  }
  function currentMoveOverrides() {
    const mobiles = {};
    for (const [id, entry] of movePlayback) {
      if (entry.done) {
        // settled: same position as the previous frame -> still. Do NOT
        // override x/y here: a later fall/sway override must still apply.
        mobiles[id] = {
          previousX: entry.toX,
          previousY: entry.toY,
          walkDistance: 0,
        };
        continue;
      }
      const t = entry.duration > 0 ? Math.min(1, entry.elapsed / entry.duration) : 1;
      const x = entry.fromX + (entry.toX - entry.fromX) * t;
      const y = entry.fromY + (entry.toY - entry.fromY) * t;
      mobiles[id] = {
        x,
        y,
        previousX: Number.isFinite(entry.prevX) ? entry.prevX : entry.fromX,
        previousY: Number.isFinite(entry.prevY) ? entry.prevY : entry.fromY,
        walkDistance: Math.hypot(x - entry.fromX, y - entry.fromY),
      };
    }
    return mobiles;
  }

  function stopLocalTickTimer() {
    if (localTickTimer !== null) {
      clearInterval(localTickTimer);
      localTickTimer = null;
    }
  }

  function startLocalTickTimer() {
    stopLocalTickTimer();
    localTickTimer = setInterval(() => {
      if (!matchStarted || flow.getState().screen !== "battle") return;
      if (localTick >= TURN_WINDOW_TICKS) return;
      localTick = Math.min(TURN_WINDOW_TICKS, localTick + TICK_HZ);
      if (pointerHeld) {
        deferredTickSync = true;
        return;
      }
      requestSync();
    }, 1000);
    if (localTickTimer && typeof localTickTimer.unref === "function") {
      localTickTimer.unref();
    }
  }

  function battleState() {
    const s = shell.getState();
    const players = Array.isArray(s.players) ? s.players : [];
    const activeSlot = s.activeSlot;
    const active =
      players.find((player) => player.slot === activeSlot) ??
      players.find((player) => player.slot === s.turnOrder?.[0]) ??
      players[0] ??
      null;
    const mobile = active && Number.isInteger(active.typeId) ? active.typeId : 0;
    const shot = localAim.shot;
    if (localAim.mobile !== mobile || localAim.angle === null) {
      let band;
      try {
        band = getAimClamp(mobile, shot);
      } catch (err) {
        band = getAimClamp(0, shot);
      }
      localAim.mobile = mobile;
      localAim.angle = band.min + Math.floor((band.max - band.min) / 2);
    }
    const wind = active?.wind ?? s.wind ?? { force: 0, angle: 0 };
    const activeItems = Array.isArray(active?.items) ? active.items : null;
    // B64: a selected item is one-shot input for the next Fire; drop it if
    // the server no longer says the active player owns it.
    const selectedItemId =
      localAim.itemId &&
      Array.isArray(activeItems) &&
      activeItems.some((entry) => (entry.id ?? entry.itemId) === localAim.itemId)
        ? localAim.itemId
        : null;
    if (localAim.itemId !== selectedItemId) localAim.itemId = selectedItemId;
    // B88: the active mobile's rendered world position, so the HUD's name
    // plate attaches to the mobile itself (not a fixed sky point).
    let mobileAnchor = null;
    try {
      const frame = buildRenderState(s);
      const list = Array.isArray(frame.mobiles) ? frame.mobiles : [];
      const match =
        (active?.id !== undefined && list.find((m) => m.id === active.id)) ||
        list.find((m) => m.typeId === mobile) ||
        list[0] ||
        null;
      if (match) {
        mobileAnchor = {
          x: match.x,
          y: match.y,
          facing: match.facing ?? null,
          typeId: match.typeId ?? null,
        };
      }
    } catch (err) {
      mobileAnchor = null;
    }
    // B80: the mobile's shot delay costs for the shot-type buttons (table
    // values, bound for display — the HUD renders what it is given).
    let shotDelays = null;
    try {
      shotDelays = {
        S1: shotDelayCost(mobile, "S1"),
        S2: shotDelayCost(mobile, "S2"),
        SS: shotDelayCost(mobile, "SS"),
      };
    } catch (err) {
      shotDelays = null;
    }
    return {
      mobile,
      shot,
      angle: localAim.angle,
      power: localAim.power,
      // B115: the charge anchor — finite while the shot control is held.
      holdStartMs: localAim.holdStartMs,
      // B117: the shooting mode and mouse aim speed are client settings;
      // the HUD shows the mode and the aim widget implements it.
      shootingMode: currentShootingMode(),
      mouseSpeed: currentMouseSpeed(),
      tick: localTick,
      turn: s.turn ?? 0,
      delay: active?.delay ?? 0,
      wind,
      item: active?.item ?? null,
      items: activeItems,
      itemId: selectedItemId,
      shotDelays,
      mobileAnchor,
      forecast: active?.forecast ?? null,
      players,
      activeSlot: activeSlot ?? null,
      // B74: the local player's slot — the player list renders this
      // player's own delay absolute and every other player's a signed
      // relative value against it. B129: the identity comes from the server's
      // `you` field on turn:state, never from a slot index.
      selfSlot: selfSlotOf(players),
      // B129: the aim widget and Fire are live only on our own turn.
      isMyTurn: isMyTurnNow(),
      hp: active?.hp,
      shield: active?.shield,
      source: "server",
    };
  }

  const battleHandlers = {
    onAimChange: ({ angle, power }) => {
      if (!isMyTurnNow()) return;
      localAim.angle = angle;
      localAim.power = power;
    },
    // B115: the Fire control is a hold — pressing it (pointer or key)
    // anchors the charge; the release fires at the bar's value.
    onHoldStart: () => beginHold("pointer"),
    onFire: (message) => {
      // B129: a stale widget from another player's turn cannot send a shot.
      if (!isMyTurnNow()) return null;
      try {
        if (net && typeof net.sendIntent === "function") net.sendIntent(message);
      } catch (err) {
        if (globalThis) globalThis.__mjolnirIntentError = String(err?.message ?? err);
      }
      // B89: the shot's own recoil, kick and flash fire once per shot.
      if (message && Number.isInteger(message.typeId)) startShotFx(message.typeId);
      // B64: the selected item rides this one shot intent; clear the local
      // selection so it cannot leak to the next turn.
      if (message.itemId) localAim.itemId = null;
      return message;
    },
    // B64: clicking a HUD item button selects it for the next Fire intent.
    onItemSelect: (entry) => {
      const id = entry && (entry.id ?? entry.itemId);
      localAim.itemId = typeof id === "string" && id.length > 0 ? id : null;
      return requestSync();
    },
    // B80: clicking a HUD shot-type button changes the selected shot. The
    // HUD re-renders so the aim widget's shot, clamp and true-angle band
    // follow the selection, and the next Fire intent carries it.
    onShotSelect: (nextShot) => {
      if (!SHOTS.includes(nextShot)) return undefined;
      if (localAim.shot === nextShot) return requestSync();
      localAim.shot = nextShot;
      // Keep the aim legal for the new shot: preserve the current angle when
      // it is inside the new clamp, otherwise clamp it into the new band.
      const mobile = localAim.mobile ?? 0;
      let clamp;
      try {
        clamp = getAimClamp(mobile, nextShot);
      } catch (err) {
        clamp = getAimClamp(0, nextShot);
      }
      if (localAim.angle === null) {
        localAim.angle = clamp.min + Math.floor((clamp.max - clamp.min) / 2);
      } else if (localAim.angle < clamp.min) {
        localAim.angle = clamp.min;
      } else if (localAim.angle > clamp.max) {
        localAim.angle = clamp.max;
      }
      return requestSync();
    },
  };

  // ── B97: the keyboard dispatcher's battle/menu actions ──────────────────
  function keyboardBattleActive() {
    const st = flow.getState();
    return st.screen === "battle" && !st.overlay;
  }
  function adjustAimFromKeyboard(kind, delta) {
    if (!keyboardBattleActive()) return false;
    // B129: only the client whose turn it is may move its aim.
    if (!isMyTurnNow()) return false;
    const state = battleState();
    if (kind !== "angle") return false;
    let clamp;
    try {
      clamp = getAimClamp(state.mobile, state.shot);
    } catch {
      return false;
    }
    const cur = Number.isFinite(localAim.angle) ? localAim.angle : state.angle;
    localAim.angle = Math.max(clamp.min, Math.min(clamp.max, Math.round(cur) + delta));
    requestSync();
    draw();
    return true;
  }

  /**
   * B116: ←/→ face the mobile and move it — a turn:move intent the server
   * bounds by the movement bar (stamina) and answers with the server's
   * facing; they are not an aim nudge.
   */
  function moveFromKeyboard(direction) {
    if (!keyboardBattleActive()) return false;
    // B129: only the client whose turn it is may move its mobile.
    if (!isMyTurnNow()) return false;
    try {
      const message = createMessage("turn:move", { direction });
      if (net && typeof net.sendIntent === "function") net.sendIntent(message);
    } catch (err) {
      if (globalThis) globalThis.__mjolnirIntentError = String(err?.message ?? err);
      return false;
    }
    return true;
  }

  /**
   * B116: F1–F6 use the six item slots, through the same onItemSelect path
   * as the HUD's item buttons (the selected item rides the next shot).
   */
  function useItemSlot(index) {
    if (!keyboardBattleActive()) return false;
    const state = battleState();
    const items = Array.isArray(state.items) ? state.items : [];
    const entry = items[index];
    if (entry) battleHandlers.onItemSelect(entry);
    return true;
  }
  /** B115: the live aim widget of the mounted battle screen (null absent). */
  function mountedBattleWidget() {
    const screen = mounted.battleScreen;
    const widget = screen && screen.hud ? screen.hud.aim : null;
    return widget && typeof widget.endHold === "function" ? widget : null;
  }

  /**
   * B115: the hold begins — the charge is anchored at this instant and the
   * widget charges from 0 while the control is held (spec.md §4.1: the bar
   * fills from 0 to the mobile's maximum while the key is held).
   */
  function beginHold(source) {
    if (!keyboardBattleActive()) return false;
    // B129: the Fire control is live only on the local player's own turn.
    if (!isMyTurnNow()) return false;
    // B117: Dragshot draws the power with the mouse drag instead of a hold.
    if (currentShootingMode() === "dragshot") return false;
    localAim.holdStartMs = Date.now();
    // B115: the hold's source decides which release fires it. A keyboard
    // hold ("key") releases on the key's keyup ONLY — a mouse click
    // elsewhere (a pointerup) must not fire it. A pointer hold ("pointer",
    // the Fire button) releases on the pointerup.
    localAim.holdSource = source;
    requestSync();
    return true;
  }

  /**
   * B115: the release — the shot fires at the power the bar showed at the
   * moment of release (the widget's own last-ticked value), and the slit
   * moves to that power so the shot can be repeated.
   */
  function releaseHold() {
    if (!keyboardBattleActive()) return false;
    // B129: an out-of-turn release never fires.
    if (!isMyTurnNow()) {
      cancelActiveHold();
      return false;
    }
    // No hold in progress (e.g. Space tapped in Dragshot, or a hold ended by
    // the option menu) — a keyup/pointerup never fires on its own.
    if (localAim.holdStartMs === null) return false;
    const widget = mountedBattleWidget();
    if (!widget) return false;
    localAim.holdStartMs = null;
    localAim.holdSource = null;
    const message = widget.endHold();
    if (message && Number.isInteger(message.power)) localAim.power = message.power;
    return true;
  }
  /** B117: a hold in progress is ended (never fired) — mode change/overlay. */
  function cancelActiveHold() {
    const widget = mountedBattleWidget();
    if (widget && typeof widget.cancelHold === "function") widget.cancelHold();
    localAim.holdStartMs = null;
    localAim.holdSource = null;
    return true;
  }
  function focusChatInput() {
    const input = doc?.querySelector?.('[data-screen="chat"] input');
    if (input && typeof input.focus === "function") input.focus();
  }
  function keyboardChat() {
    const st = flow.getState();
    if (st.overlay === "chat") {
      focusChatInput();
      return true;
    }
    const ok = flow.openOverlay("chat");
    if (!ok) return false;
    const pending = navigate(() => {});
    Promise.resolve(pending).then(focusChatInput, () => {});
    return true;
  }
  function keyboardHelp() {
    const st = flow.getState();
    if (st.overlay === "help") return true;
    if (st.screen === "help" && !st.overlay) return true;
    if (st.overlay) {
      const ok = flow.openOverlay("help");
      if (!ok) return false;
      navigate(() => {});
      return true;
    }
    if (st.screen === "title") {
      navigate(() => flow.go("help"));
      return true;
    }
    const ok = flow.openOverlay("help");
    if (ok) {
      navigate(() => {});
      return true;
    }
    navigate(() => flow.go("help"));
    return true;
  }
  function keyboardEscape() {
    const st = flow.getState();
    if (st.overlay) {
      navigate(() => flow.closeOverlay());
      return true;
    }
    if (st.screen === "title") return false;
    if (st.screen === "battle") {
      cancelActiveHold();
      navigate(() => flow.openOverlay("pause"));
      return true;
    }
    if (st.screen === "readyRoom") {
      navigate(() => flow.go("roomList"));
      return true;
    }
    if (st.screen === "results" || st.screen === "store") {
      navigate(() => flow.go("roomList"));
      return true;
    }
    navigate(() => flow.go("title"));
    return true;
  }
  const keyboardHandlers = {
    // B116: ↑/↓ move the angle by 1° (ours), clamped by the mobile's clamp.
    angleUp: () => adjustAimFromKeyboard("angle", 1),
    angleDown: () => adjustAimFromKeyboard("angle", -1),
    // B116: ←/→ face the mobile and move it (server-bounded by stamina).
    moveLeft: () => moveFromKeyboard("left"),
    moveRight: () => moveFromKeyboard("right"),
    item1: () => useItemSlot(0),
    item2: () => useItemSlot(1),
    item3: () => useItemSlot(2),
    item4: () => useItemSlot(3),
    item5: () => useItemSlot(4),
    item6: () => useItemSlot(5),
    // B115: the fire key is a HOLD — keydown charges, keyup releases.
    // Default key is Space (B116: the original's charge-and-shoot key).
    // Auto-repeat keydowns do not restart the charge.
    fire: (event) => {
      if (event && event.repeat) return undefined;
      // B117: in Dragshot the shot is the mouse drag, not a held key.
      if (currentShootingMode() === "dragshot") return true;
      return beginHold("key");
    },
    fireRelease: () => releaseHold(),
    chat: () => keyboardChat(),
    help: () => keyboardHelp(),
    pause: () => keyboardEscape(),
  };

  /**
   * The room's state as the screens read it: the players with the names
   * the room screen shows, and the local player's slot. Every number of
   * it comes from the server's "turn:state" — the client computes none.
   */
  function roomStateFor(shellState) {
    const players = (shellState.players ?? []).map((player) => ({
      ...player,
      name: player.displayName ?? player.name ?? "?",
    }));
    return {
      ...shellState,
      players,
      localSlot: localSlotOf(players),
    };
  }

  async function mountInto(containerId, id, state, extra = {}) {
    const container =
      id === "battle" && battleOverlay
        ? battleOverlay
        : doc?.getElementById
          ? doc.getElementById(containerId)
          : null;
    if (!container || !id) return;
    try {
      // B55: the out-of-match screens render the server's payload as given.
      // Any payload field the server has sent reaches the screen; none is
      // invented here when absent.
      const shellState = shell.getState();
      const serverExtras = {};
      if (id === "title") {
        serverExtras.creditsOpen = titleCreditsOpen;
        serverExtras.exited = titleExited;
      }
      if (id === "serverSelect") {
        serverExtras.servers = Array.isArray(shellState.servers) ? shellState.servers : [];
        serverExtras.signedInAs = shellState.account?.ourName ?? displayName;
        // Server select's Join opens the lobby (roomList), not a room.
        serverExtras.onJoin = () => navigate(() => flow.go("roomList"));
      }
      if (id === "roomList") {
        if (Array.isArray(shellState.rooms)) serverExtras.rooms = shellState.rooms;
        if (Array.isArray(shellState.friends)) serverExtras.friends = shellState.friends;
        if (Array.isArray(shellState.chat)) serverExtras.chat = shellState.chat;
        if (shellState.serverName !== undefined) serverExtras.serverName = shellState.serverName;
        if (shellState.gold !== undefined) serverExtras.gold = shellState.gold;
      }
      if (id === "readyRoom") {
        if (shellState.turnTime !== undefined) serverExtras.turnTime = shellState.turnTime;
        if (Array.isArray(shellState.items)) serverExtras.items = shellState.items;
        if (Array.isArray(shellState.chat)) serverExtras.chat = shellState.chat;
      }
      if (id === "results") {
        // B47: the results screen renders the server's result payload — the
        // one enterResults stored on the flow (falling back to the shell's
        // last serverResult). Without this the screen mounts with no payload.
        const payload = state && typeof state === "object" && state.result
          ? state.result
          : shellState.serverResult;
        if (payload !== undefined) serverExtras.payload = payload;
      }
      if (id === "store") {
        if (shellState.gold !== undefined) serverExtras.gold = shellState.gold;
        if (shellState.pearls !== undefined) serverExtras.pearls = shellState.pearls;
        if (shellState.catalogue !== undefined) serverExtras.catalogue = shellState.catalogue;
        serverExtras.onBack = () => navigate(() => flow.go("roomList"));
      }
      if (id === "notice") {
        // B53: the connection-loss notice is shown through the notice overlay
        // (the server's own notices ride shellState.notices in arrival order).
        const notices = connectionNotice
          ? [connectionNotice]
          : Array.isArray(shellState.notices)
            ? shellState.notices
            : [];
        if (notices.length > 0) serverExtras.notices = notices;
      }
      if (id === "pause") {
        // B117: the battle's option menu needs the current match state for
        // the gated quit and the current settings for its controls.
        serverExtras.matchTurn = Number.isInteger(shellState.turn) ? shellState.turn : 0;
        serverExtras.teamSize = Array.isArray(shellState.players)
          ? Math.max(1, shellState.players.length)
          : 1;
      }
      const screenSettings =
        id === "battle" || id === "help" || id === "pause" ? currentSettings() : null;
      const screen = await instantiateScreen(id, {
        state,
        roomState: roomStateFor(shell.getState()),
        handlers,
        flow,
        shell,
        ...(screenSettings ? { settings: screenSettings } : {}),
        ...handlers,
        ...extra,
        ...serverExtras,
      });
      // B115: keep the live battle screen (and its aim widget) so the
      // hold's release fires through the mounted widget; any other
      // room-mount screen retires it.
      if (containerId === "room-mount") {
        mounted.battleScreen = id === "battle" ? screen : null;
      }
      const element = screen.render(doc);
      // B94: the menu background (design §5.6) covers the WHOLE viewport,
      // not only the frame — hoist it to the viewport-level backdrop and let
      // the frame's own root stay transparent so the one scene shows through.
      // B130: EXCEPT the settings screen opened over a live match: there the
      // menu must be opaque over the game screen, so its background stays
      // owned by the screen root (fill.near) instead of being hoisted behind
      // the stage where the battle HUD used to show through it.
      if (
        containerId === "room-mount" &&
        id !== "battle" &&
        id !== "notice" &&
        element &&
        !(id === "settings" && mounted.inGameSettings)
      ) {
        if (adoptMenuBackground(doc, element) && typeof stage?.fit === "function") stage.fit();
      }
      if (id === "battle" && element?.style) {
        element.style.position = "absolute";
        element.style.left = "0";
        element.style.top = "0";
        element.style.height = "100%";
      }
      if (id === "notice" && element?.style) {
        // B53: the failure notice is an overlay on the current view, not a
        // panel below the fold — it must be visible where the player is.
        element.style.position = "fixed";
        element.style.inset = "0";
        element.style.zIndex = "1000";
        element.style.display = "flex";
        element.style.flexDirection = "column";
        element.style.alignItems = "center";
        element.style.justifyContent = "center";
        element.style.background =
          "color-mix(in srgb, var(--mjolnir-design-night) 72%, transparent)";
        element.style.pointerEvents = "auto";
      }
      container.replaceChildren(element);
    } catch (err) {
      // A screen that cannot be built must not take the page down with it.
      container.replaceChildren();
      if (globalThis) globalThis.__mjolnirScreenError = String(err?.message ?? err);
    }
  }

  /**
   * Move the flow as far as the server's news allows.
   *
   * The title screen waits for the player: the client joins the room the
   * moment the socket opens, so the room's state is already known when
   * PLAY is pressed, and a flow that followed the messages alone would
   * walk past the title screen before the player ever saw it.
   */
  function reconcile() {
    const screen = flow.screen;
    if (screen === "title") return;
    if (screen === "loading" && roomKnown) {
      advanceTo("readyRoom");
      return;
    }
    if (screen === "readyRoom" && matchStarted) {
      advanceTo("battle");
      return;
    }
    // B47: the original's path is title -> lobby -> room -> battle ->
    // results -> lobby. The client joins the room the moment the socket
    // opens, so the lobby (room list) is traversed between loading and
    // the room (advanceTo walks it); the server's `result` event — a typed
    // entry in battle:damage's open events — carries the match result and
    // the flow enters the results screen on it when the match is decided.
    const result = shell.getState().serverResult;
    if (screen === "battle" && result) {
      flow.enterResults(result);
    }
  }

  async function syncScreens() {
    const flowState = flow.getState();
    const screenChanged = flowState.screen !== mounted.screen;
    if (screenChanged) {
      const previousScreen = mounted.screen;
      mounted.screen = flowState.screen;
      // B130: the settings screen opened from the battle's pause menu is an
      // IN-GAME menu: the HUD must be hidden and the menu opaque over the
      // game screen. Leaving settings (or entering it from the title) clears
      // the flag.
      mounted.inGameSettings =
        flowState.screen === "settings" && previousScreen === "battle";
      if (flowState.screen !== "title") {
        titleCreditsOpen = false;
        mounted.titleCreditsOpen = false;
        titleExited = false;
        mounted.titleExited = false;
      }
      // The canvas IS the battle's view. Every other screen is the view.
      if (canvas && canvas.style) {
        canvas.style.display = flowState.screen === "battle" ? "block" : "none";
      }
      // B131: the in-game screen fills the viewport (cover canvas, no padding);
      // menu screens keep the contained 1280 × 720 stage.
      if (typeof stage?.setBattleMode === "function") {
        stage.setBattleMode(flowState.screen === "battle");
      }
      // B94: the viewport-level menu scene stays behind the frame; during a
      // battle its loops freeze so the live canvas keeps the frame budget.
      doc?.getElementById?.("menu-backdrop")?.setAttribute?.(
        "data-mode",
        flowState.screen === "battle" ? "battle" : "screen",
      );
      // The battle screen lives in the overlay ON the canvas, so the screen
      // that was in the room mount (the ready room) must be taken down —
      // otherwise the player sees the waiting room UNDER the battle.
      if (flowState.screen === "battle" && doc?.getElementById) {
        doc.getElementById("room-mount")?.replaceChildren();
      }
    }
    // B130: the battle HUD is HIDDEN — removed from layout, not merely
    // covered — while an in-game menu is open: the pause/option overlay over
    // the battle, or the settings screen opened from it. The battle overlay
    // stays mounted so resume restores the same match, but it cannot bleed
    // through an opaque (or even translucent) menu.
    const hideBattleHud =
      flowState.screen !== "battle" || flowState.overlay === "pause";
    if (battleOverlay) {
      if (battleOverlay.style) battleOverlay.style.display = hideBattleHud ? "none" : "";
      if (hideBattleHud) {
        battleOverlay.setAttribute?.("data-hud-hidden", "true");
        battleOverlay.setAttribute?.("aria-hidden", "true");
      } else {
        battleOverlay.removeAttribute?.("data-hud-hidden");
        battleOverlay.removeAttribute?.("aria-hidden");
      }
    }
    const titleCreditsChanged =
      flowState.screen === "title" && titleCreditsOpen !== mounted.titleCreditsOpen;
    const titleExitedChanged =
      flowState.screen === "title" && titleExited !== mounted.titleExited;
    // The battle HUD re-renders from the server state on every server
    // message (turn, delay, HP, roster), not only when the screen changes.
    // B73: the ready room re-renders from the server's turn:state too — a
    // room:team pick (or the balance intent) changes the roster, the team
    // line and the selected team control for both players. The title
    // re-renders when its Credits panel toggles (B61) and when Exit shows
    // the exit notice (B52).
    if (
      screenChanged ||
      flowState.screen === "readyRoom" ||
      flowState.screen === "battle" ||
      titleCreditsChanged ||
      titleExitedChanged
    ) {
      if (flowState.screen === "title") {
        mounted.titleCreditsOpen = titleCreditsOpen;
        mounted.titleExited = titleExited;
      }
      const battle = flowState.screen === "battle";
      await mountInto(
        "room-mount",
        flowState.screen,
        battle ? battleState() : flowState,
        battle ? battleHandlers : {},
      );
      if (battle) decorateSuperShotLock();
      if (flowState.screen === "readyRoom") decorateStageScreen();
    }
    if (flowState.overlay !== mounted.overlay) {
      mounted.overlay = flowState.overlay;
      if (!flowState.overlay) {
        // An overlay that closed must leave the DOM, not linger above the view.
        doc?.getElementById?.("hud-mount")?.replaceChildren();
      } else {
        await mountInto("hud-mount", flowState.overlay, flowState);
      }
    }
  }

  let syncChain = Promise.resolve();
  function requestSync() {
    syncChain = syncChain.then(syncScreens, syncScreens);
    return syncChain;
  }

  // The server drives the flow, by the messages it ACTUALLY sends.
  //
  // The client sends intent (room:join, room:ready) and the server answers
  // with STATE: "turn:state" carries the room's players, teams, ready flags
  // and the turn order, and "turn:order" means the match is running. The
  // client never receives "room:join" or "room:ready" back — those are
  // client->server types, and the client's guard rightly rejects a server
  // that sends one.
  const FLOW_BY_MESSAGE = {
    "turn:state": "readyRoom",
    "turn:order": "battle",
  };

  // What the server has told us. The client joins the room as soon as the
  // socket opens, so the room's state arrives BEFORE the player has
  // pressed PLAY — the flow must not move on that alone, or the title
  // screen is skipped and the player never sees it.
  let roomKnown = false;
  let matchStarted = false;

  /** The shortest path between two screens, over the flow's own edges. */
  function pathBetween(from, to) {
    if (from === to) return [to];
    const queue = [[from]];
    const seen = new Set([from]);
    while (queue.length) {
      const path = queue.shift();
      const head = path[path.length - 1];
      for (const next of FLOW_TRANSITIONS[head] ?? []) {
        if (seen.has(next)) continue;
        if (next === to) return [...path, next];
        seen.add(next);
        queue.push([...path, next]);
      }
    }
    return [];
  }

  /**
   * Walk the flow to a screen. The flow only allows its own edges, so a
   * jump from "title" to "battle" is walked through the screens in between
   * — the state machine is the contract, and it is not bypassed.
   */
  function advanceTo(target) {
    const path = pathBetween(flow.screen, target);
    if (!path.length) return false;
    for (const step of path.slice(1)) flow.go(step);
    return true;
  }


  const messages = [];
  let lastRendered = null;
  let lastRenderError = null;

  const draw = () => {
    if (!canvas || !renderer.instance || typeof renderer.instance.render !== "function") {
      return;
    }
    try {
      const aim =
        localAim.mobile !== null && localAim.angle !== null
          ? { typeId: localAim.mobile, angle: localAim.angle }
          : null;
      const fallOverrides = currentFallOverrides();
      const moveMobiles = currentMoveOverrides();
      const fallMobiles = fallOverrides?.mobiles ?? null;
      const mobileOverrides =
        fallMobiles || Object.keys(moveMobiles).length > 0
          ? { ...(fallMobiles ?? {}), ...moveMobiles }
          : null;
      lastRendered = buildRenderState(shell.getState(), {
        ...(mobileOverrides ? { mobiles: mobileOverrides } : {}),
        aim,
        shotFx,
        flight: flightPlayback ? { seconds: flightPlayback.seconds } : null,
        warden: wardenPlayback
          ? { event: wardenPlayback.event, elapsed: wardenPlayback.elapsed }
          : null,
      });
      renderer.instance.render(lastRendered);
      if (lastRendered && Array.isArray(lastRendered.mobiles) && movePlayback.size > 0) {
        for (const mobile of lastRendered.mobiles) {
          const entry = movePlayback.get(String(mobile.id));
          if (entry) {
            entry.prevX = mobile.x;
            entry.prevY = mobile.y;
          }
        }
      }
      lastRenderError = null;
    } catch (err) {
      lastRenderError = String(err?.message ?? err);
    }
  };
  drawNow = draw;
  const publishConnection = () => {
    if (canvas && canvas.dataset) {
      canvas.dataset.connection = shell.getState().connection;
    }
  };

  // B53: cache the notice module while the server is still reachable — when
  // the page is served by the same host as the match, a lost server would
  // also refuse the dynamic import the failure notice needs.
  await preloadScreen("notice");

  let net = null;
  if (connect) {
    net = new NetClient({
      url,
      WebSocketImpl,
      roomId,
      displayName,
      onState: (message) => {
        messages.push(message);
        const beforePlayers = shell.getState().players;
        shell.receive(message);
        const afterPlayers = shell.getState().players;
        publishConnection();
        if (message?.type === "turn:order") {
          stopMovePlayback();
        } else if (Array.isArray(beforePlayers) && Array.isArray(afterPlayers)) {
          // B132: walk any mobile whose server x/y actually changed.
          startMoveAnimations(beforePlayers, afterPlayers);
        }
        if (message?.type === "battle:damage" && Array.isArray(message.events)) {
          const falls = message.events
            .filter((event) => event?.type === "fall" && Array.isArray(event.falls))
            .flatMap((event) => event.falls);
          if (falls.length > 0) startFallAnimation(falls);
          const shotEvent = message.events.find(
            (event) =>
              event?.type === "shot" &&
              Array.isArray(event.path) &&
              event.path.length >= 2,
          );
          if (shotEvent) startFlightPlayback(shotEvent);
          // B112: the server's Warden strike event is played back after the
          // shell lands; the client computes nothing about the strike.
          const wardenEvent = message.events.find((event) => event?.type === "warden");
          if (wardenEvent) startWardenPlayback(wardenEvent);
        }
        if (message?.type === "turn:state") {
          // B82: a new turn (or a new active player) starts the turn window
          // again: reset the client's countdown to the full window.
          const timerKey = `${message.turn}:${message.activeSlot}`;
          if (timerKey !== lastTimerTurnKey) {
            lastTimerTurnKey = timerKey;
            localTick = 0;
            startLocalTickTimer();
          }
          roomKnown = true;
          if (!matchStarted && net && typeof net.sendIntent === "function") {
            const intent = balanceTeamIntent(message.players);
            if (intent) {
              const key = message.players
                .map((p) => `${p?.id ?? p?.slot}:${p?.team}`)
                .join("|");
              if (key !== lastBalanceKey) {
                lastBalanceKey = key;
                try {
                  net.sendIntent(intent);
                } catch {
                  /* not connected any more */
                }
              }
            } else {
              lastBalanceKey = null;
            }
          }
        }
        if (message?.type === "turn:order") matchStarted = true;
        reconcile();
        requestSync();
        draw();
      },
      onError: () => {
        shell.setConnection("error");
        publishConnection();
      },
      onDisconnect: (err) => {
        // B53: the socket closed after join. A server restart discards the
        // in-memory room/match, so there is no same match to rejoin — the
        // honest outcome is to say so: connection disconnected + a notice
        // overlay, with zero console errors.
        connectionError = String(err?.message ?? err);
        shell.setConnection("disconnected");
        publishConnection();
        stopMovePlayback();
        connectionNotice = {
          id: "connection-lost",
          severity: "danger",
          text: "Connection to the server was lost. The match cannot continue.",
        };
        try {
          if (flow.overlay !== "notice") flow.openOverlay("notice");
        } catch {
          // The notice must never take the page down with it.
        }
        requestSync();
      },
    });
    shell.setConnection("connecting");
    publishConnection();
    try {
      await net.connect();
      shell.setConnection("connected");
      publishConnection();
    } catch (err) {
      shell.setConnection("error");
      publishConnection();
      throw err;
    }
  }
  draw();
  await syncScreens();

  // B97: wire the global keyboard dispatcher (client/ui/keyboard.js) — a
  // guarded dynamic import keeps the shell's art-lane boundary.
  let keyboardDispatcher = null;
  try {
    const keyboardMod = await import("./ui/keyboard.js");
    if (keyboardMod && typeof keyboardMod.createKeyDispatcher === "function") {
      keyboardDispatcher = keyboardMod.createKeyDispatcher({
        window: win,
        document: doc,
        getSettings: () => currentSettings() ?? { controls: {} },
        handlers: keyboardHandlers,
      });
      keyboardDispatcher.attach();
    }
  } catch {
    keyboardDispatcher = null;
  }

  // B115: the pointer release — releasing the held shot control (the Fire
  // button) fires at the bar's value. It acts only on a POINTER hold: a
  // keyboard hold (Enter) releases on its own keyup, so a mouse click
  // elsewhere mid-charge (a stray pointerup) must not fire it.
  if (win && typeof win.addEventListener === "function") {
    const onReleasePointer = () => {
      if (localAim.holdStartMs !== null && localAim.holdSource === "pointer") {
        releaseHold();
      }
    };
    win.addEventListener("pointerup", onReleasePointer);
    win.addEventListener("pointercancel", onReleasePointer);
    // B117: hold the tick's HUD re-render while a pointer gesture (a
    // Dragshot drag) is down; flush it on release.
    const onPointerDown = () => {
      pointerHeld = true;
    };
    const onPointerSettled = () => {
      if (!pointerHeld) return;
      pointerHeld = false;
      if (deferredTickSync) {
        deferredTickSync = false;
        requestSync();
      }
    };
    win.addEventListener("pointerdown", onPointerDown, true);
    win.addEventListener("pointerup", onPointerSettled, true);
    win.addEventListener("pointercancel", onPointerSettled, true);
  }

  const api = {
    shell,
    flow,
    renderer,
    net,
    canvas,
    messages,
    aim: localAim,
    render: draw,
    getLastRendered: () => lastRendered,
    getLastRenderError: () => lastRenderError,
    getConnectionNotice: () => connectionNotice,
    getConnectionError: () => connectionError,
    keyboard: keyboardDispatcher,
  };
  if (typeof globalThis === "object" && globalThis) {
    globalThis.__mjolnir = api;
  }
  return api;
}

export default boot;

// Browser auto-boot: only when a real DOM exists (never at import in node).
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const start = () => {
    boot().catch((err) => {
      // A failed boot leaves the explicit error state; no clock/random branch.
      globalThis.__mjolnirBootError = String(err?.stack ?? err);
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    queueMicrotask(start);
  }
}
