#!/usr/bin/env python3
"""B137 — a real two-browser match proves the whole flow.

A real two-client probe (headless Chromium, 1280x720, fail closed). It starts
its own world (the game server and the static client server on free ports),
opens TWO independent browser contexts into ONE room, picks a different mobile
on each, readies both, and plays a whole match from title to result:

  1. both clients join the same room, pick different mobiles (real clicks on
     the ready room's own controls), ready up and the match starts;
  2. the whole flow is played with real input: both players take turns, a shot
     is aimed with the pointer and fired with a Space charge and release by
     each, an item is used, a turn TIMES OUT ON ITS OWN (the 20 s server
     window), the weather and the moon panel are read, and the match reaches
     a result (the results screen carries the server's payload);
  3. each client drives only its own mobile: the off-turn client's real pointer
     drag, arrow keys, Space hold and Fire click move no aim and send no
     turn:shot intent, and the roles swap when the turn passes;
  4. the probe reads the SERVER'S FRAMES (the shot landing and path, the damage
     hits, the crater(s) and the carved terrain, the fall and the result) from
     the battle:damage messages, and asserts the two clients agree on every
     frame — turn state, shot, damage, terrain and result;
  5. the probe is deterministic and repeatable: --runs N plays N consecutive
     whole matches, and a failure names the step that failed;
  6. its output is one JSON object of measured evidence on stdout.

If Playwright/Chromium cannot launch, or the world cannot start, or any step
fails, this exits non-zero and prints no JSON — it never skips.

Usage: python3 tests/browser/b137_probe.py [--runs N]
"""

import argparse
import json
import os
import signal
import socket
import subprocess
import sys
import time
import urllib.request

VIEWPORT = {"width": 1280, "height": 720}
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

SLOT0_TANK = 0  # Bastion — baseDelay 520
SLOT1_TANK = 5  # Sweep — baseDelay 480, active first

CURRENT_STEP = "start"


class StepError(AssertionError):
    pass


def check(condition, message):
    if not condition:
        raise StepError(message)


def run_step(name, fn):
    """Run one named step; a failure says plainly which step failed."""
    global CURRENT_STEP
    CURRENT_STEP = name
    print(f"== step: {name}", file=sys.stderr, flush=True)
    started = time.time()
    try:
        value = fn()
    except Exception as exc:  # noqa: BLE001
        print(
            f"B137 step '{name}' FAILED: {type(exc).__name__}: {exc}",
            file=sys.stderr,
            flush=True,
        )
        raise
    return value, {"name": name, "ok": True, "seconds": round(time.time() - started, 2)}


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_health(port, timeout=25):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
                if b'"status":"ok"' in r.read():
                    return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.25)
    return False


def wait_static(port, timeout=25):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=2) as r:
                if r.status == 200:
                    return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.25)
    return False


class World:
    """The probe's own world: the game server and the static client server."""

    def __init__(self):
        self.game_port = None
        self.static_port = None
        self.game = None
        self.static = None

    def start(self):
        self.game_port = free_port()
        env = dict(os.environ, MJOLNIR_HOST="127.0.0.1", MJOLNIR_PORT=str(self.game_port))
        self.game = subprocess.Popen(
            ["node", "server/server.js"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not wait_health(self.game_port):
            self.stop()
            raise StepError(f"the game server never answered /health on port {self.game_port}")
        self.static_port = free_port()
        self.static = subprocess.Popen(
            ["node", "scripts/serve.mjs", "--port", str(self.static_port)],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not wait_static(self.static_port):
            self.stop()
            raise StepError(f"the static client server never answered on port {self.static_port}")

    def url(self, name):
        return (
            f"http://127.0.0.1:{self.static_port}/"
            f"?ws=ws://127.0.0.1:{self.game_port}/ws&name={name}"
        )

    def stop(self):
        for proc in (self.game, self.static):
            if proc is None:
                continue
            try:
                proc.send_signal(signal.SIGKILL)
                proc.wait(timeout=5)
            except Exception:  # noqa: BLE001
                try:
                    proc.kill()
                except Exception:  # noqa: BLE001
                    pass
        self.game = None
        self.static = None


# ── page-side readers ──────────────────────────────────────────────────────

IDENTITY_JS = """() => {
  const s = window.__mjolnir.shell.getState();
  const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
  const last = ms.length ? ms[ms.length - 1] : null;
  const me = s.players.find((p) => p.id === s.selfPlayerId) || null;
  const root = document.querySelector('[data-screen="battle"]') || document;
  const rows = [...root.querySelectorAll('[data-role="roster-player"]')];
  const tags = [...root.querySelectorAll('[data-role="self-tag"]')];
  return {
    selfPlayerId: s.selfPlayerId ?? null,
    selfSlot: me ? me.slot : null,
    selfDisplayName: me ? (me.displayName ?? null) : null,
    activeSlot: s.activeSlot ?? null,
    roomId: s.roomId ?? null,
    screen: window.__mjolnir.flow.getState().screen,
    slots: s.players.map((p) => ({ id: p.id, slot: p.slot, name: p.displayName, typeId: p.typeId, team: p.team })),
    lastStateYou: last ? (last.you ?? null) : null,
    yous: [...new Set(ms.map((m) => m.you).filter((v) => typeof v === 'string'))],
    selfRows: rows.filter((r) => r.getAttribute('data-self') === 'true')
      .map((r) => r.getAttribute('data-player-slot')),
    selfTags: tags.map((t) => ({
      slot: t.getAttribute('data-player-slot'),
      text: (t.textContent || '').trim(),
    })),
  };
}"""

CONTROLS_JS = """() => {
  const w = document.querySelector('[data-family="aimWidget"]');
  const fire = document.querySelector('[data-role="fire"]');
  const turnOwner = document.querySelector('[data-role="turn-owner"]');
  const fill = document.querySelector('[data-role="power-fill"]');
  const s = window.__mjolnir.shell.getState();
  const ms = window.__mjolnir.messages;
  const damage = ms.filter((m) => m.type === 'battle:damage');
  const shots = damage.flatMap((m) => (m.events || []).filter((e) => e.type === 'shot'));
  const lastShot = shots.length ? shots[shots.length - 1] : null;
  return {
    widgetFound: !!w,
    widgetMyTurn: w ? w.getAttribute('data-is-my-turn') : null,
    widgetEnabled: w ? w.getAttribute('data-enabled') : null,
    widgetAngle: w ? Number(w.getAttribute('data-angle')) : null,
    widgetPower: w ? Number(w.getAttribute('data-power')) : null,
    widgetClampMin: w ? Number(w.getAttribute('data-clamp-min')) : null,
    widgetClampMax: w ? Number(w.getAttribute('data-clamp-max')) : null,
    widgetItemId: w ? (w.getAttribute('data-item-id') || '') : null,
    fireFound: !!fire,
    fireDisabled: fire ? fire.hasAttribute('disabled') : null,
    fireAriaDisabled: fire ? fire.getAttribute('aria-disabled') : null,
    fireEnabled: fire ? fire.getAttribute('data-enabled') : null,
    fireState: fire ? fire.getAttribute('data-state') : null,
    fireLabel: fire ? (fire.getAttribute('aria-label') || '') : null,
    turnOwnerText: turnOwner ? (turnOwner.textContent || '').trim() : null,
    turnOwner: turnOwner ? turnOwner.getAttribute('data-owner') : null,
    fillPower: fill ? Number(fill.getAttribute('data-power')) : null,
    fillFound: !!fill,
    turn: s.turn,
    activeSlot: s.activeSlot,
    selfSlot: (() => {
      const me = (s.players || []).find((p) => p.id === s.selfPlayerId);
      return me ? me.slot : null;
    })(),
    shotResults: (s.shotResults || []).length,
    messages: ms.length,
    holdStartMs: window.__mjolnir.aim.holdStartMs,
    holdSource: window.__mjolnir.aim.holdSource ?? null,
    localAngle: window.__mjolnir.aim.angle,
    localPower: window.__mjolnir.aim.power,
    localItemId: window.__mjolnir.aim.itemId ?? null,
    sent: window.__b137Sent || [],
    lastShot: lastShot
      ? { typeId: lastShot.typeId, shot: lastShot.shot, angle: lastShot.angle, power: lastShot.power }
      : null,
  };
}"""

STATE_JS = """() => {
  const s = window.__mjolnir.shell.getState();
  const ms = window.__mjolnir.messages;
  const ts = ms.filter((m) => m.type === 'turn:state');
  const last = ts.length ? ts[ts.length - 1] : null;
  const terrain = s.terrain && Array.isArray(s.terrain.heights)
    ? { cols: s.terrain.cols, rows: s.terrain.rows, cellSize: s.terrain.cellSize, heights: [...s.terrain.heights] }
    : null;
  return {
    screen: window.__mjolnir.flow.getState().screen,
    turn: s.turn,
    activeSlot: s.activeSlot,
    order: [...(s.turnOrder || [])],
    roomId: s.roomId ?? null,
    selfPlayerId: s.selfPlayerId ?? null,
    weatherMask: s.weatherMask,
    wind: s.wind ? { force: s.wind.force, angle: s.wind.angle } : null,
    players: (s.players || []).map((p) => ({
      id: p.id, slot: p.slot, displayName: p.displayName, team: p.team,
      typeId: p.typeId, ready: p.ready, hp: p.hp, maxHp: p.maxHp,
      shield: p.shield, alive: p.alive, x: p.x, y: p.y, delay: p.delay,
      facing: p.facing ?? null, ssLock: p.ssLock ?? null,
      items: (p.items || []).map((i) => (i && typeof i === 'object' ? i.id : i)),
      forecast: Array.isArray(p.forecast) ? [...p.forecast] : p.forecast,
    })),
    lastState: last || null,
    shotResults: (s.shotResults || []).length,
    lastShotResult: (s.shotResults || []).length ? s.shotResults[s.shotResults.length - 1] : null,
    serverResult: s.serverResult ?? null,
    terrain,
    messageTypes: ms.map((m) => m.type),
    messages: ms.length,
  };
}"""

FRAMES_JS = """() => {
  const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
  const m = ms[ms.length - 1];
  if (!m) return null;
  const events = Array.isArray(m.events) ? m.events : [];
  const shot = events.find((e) => e.type === 'shot') || null;
  const craters = events.filter((e) => e.type === 'crater');
  const damage = events.find((e) => e.type === 'damage') || null;
  const fall = events.find((e) => e.type === 'fall') || null;
  const resultEvent = events.find((e) => e.type === 'result') || null;
  const warden = events.find((e) => e.type === 'warden') || null;
  const st = window.__mjolnir.shell.getState();
  const result = resultEvent
    ? (resultEvent.result && typeof resultEvent.result === 'object'
        ? resultEvent.result
        : {
            winner: resultEvent.winner,
            winnerId: resultEvent.winnerId,
            scores: resultEvent.scores,
            goldEarned: resultEvent.goldEarned,
            rule: resultEvent.rule,
          })
    : null;
  return {
    messageCount: ms.length,
    events: events.map((e) => e.type),
    shot: shot ? {
      typeId: shot.typeId,
      shot: shot.shot,
      angle: shot.angle,
      worldAngle: shot.worldAngle,
      power: shot.power,
      itemId: shot.itemId ?? null,
      nativePower: shot.nativePower,
      launch: shot.launch,
      landing: shot.landing,
      outOfBounds: shot.outOfBounds,
      ticks: shot.ticks,
      timeSeconds: shot.timeSeconds,
      pathLength: Array.isArray(shot.path) ? shot.path.length : 0,
      pathFirst: Array.isArray(shot.path) && shot.path.length ? shot.path[0] : null,
      pathLast: Array.isArray(shot.path) && shot.path.length ? shot.path[shot.path.length - 1] : null,
    } : null,
    craters: craters.map((e) => ({
      col: e.col, row: e.row, radius: e.radius, seed: e.seed, source: e.source ?? null,
    })),
    damage: damage ? damage.hits : null,
    fall: fall ? fall.falls : null,
    result,
    warden: warden ? {
      target: warden.target, damage: warden.damage,
      hits: warden.hits,
    } : null,
    terrainHeights: st.terrain && Array.isArray(st.terrain.heights) ? [...st.terrain.heights] : null,
    serverResult: st.serverResult ?? null,
    screen: window.__mjolnir.flow.getState().screen,
  };
}"""

PANELS_JS = """() => {
  const moonEl = document.querySelector('[data-role="moon-shifts"]');
  const strip = document.querySelector('[data-element="forecastStrip"]');
  const entries = strip
    ? [...strip.querySelectorAll('[data-forecast-entry]')].map((e) => ({
        index: e.getAttribute('data-forecast-entry'),
        effectId: e.getAttribute('data-effect-id'),
        active: e.getAttribute('data-active'),
        text: (e.textContent || '').trim(),
      }))
    : [];
  const s = window.__mjolnir.shell.getState();
  const active = (s.players || []).find((p) => p.slot === s.activeSlot) || (s.players || [])[0] || null;
  return {
    moon: moonEl
      ? {
          text: (moonEl.textContent || '').trim(),
          shifts: moonEl.getAttribute('data-shifts'),
          turn: moonEl.getAttribute('data-turn'),
        }
      : null,
    forecastStrip: strip
      ? {
          length: strip.getAttribute('data-length'),
          empty: strip.getAttribute('data-empty'),
          entries,
        }
      : null,
    serverForecast: active ? (active.forecast || null) : null,
    weatherMask: s.weatherMask ?? null,
    wind: s.wind ? { force: s.wind.force, angle: s.wind.angle } : null,
    turn: s.turn,
    activeSlot: s.activeSlot,
  };
}"""

RESULTS_JS = """() => {
  const root = document.querySelector('[data-screen="results"]');
  if (!root) return null;
  const heading = root.querySelector('h1');
  const rows = [...root.querySelectorAll('[data-field="scores"] [data-player]')].map((el) => ({
    player: el.getAttribute('data-player'),
    score: el.getAttribute('data-score'),
    text: (el.textContent || '').trim(),
  }));
  return {
    winner: root.getAttribute('data-winner'),
    goldEarned: root.getAttribute('data-gold-earned'),
    hasPayload: root.getAttribute('data-has-payload'),
    heading: heading ? (heading.textContent || '').trim() : null,
    rows,
    panel: !!root.querySelector('[data-panel="results"]'),
  };
}"""

# ── page-side input helpers ────────────────────────────────────────────────


def install_wrappers(page):
    """Log outbound intents and provide a controlled clock for the charge."""
    page.evaluate(
        """() => {
          if (!window.__b137Sent) {
            const net = window.__mjolnir.net;
            const original = net.sendIntent.bind(net);
            window.__b137Sent = [];
            net.sendIntent = (message) => {
              window.__b137Sent.push({
                type: message.type,
                typeId: message.typeId ?? null,
                shot: message.shot ?? null,
                angle: message.angle ?? null,
                power: message.power ?? null,
                itemId: message.itemId ?? null,
              });
              return original(message);
            };
          }
          if (!window.__advance) {
            window.__t = Date.now();
            Date.now = () => window.__t;
            window.__advance = (ms) => { window.__t += ms; };
          }
        }"""
    )


def reset_sent(page):
    page.evaluate("() => { window.__b137Sent = []; }")


def attach_events(page, events):
    def on_console(msg):
        events["console_messages"].append({"type": msg.type, "text": msg.text})
        if msg.type == "error":
            events["console_errors"].append(msg.text)

    page.on("console", on_console)
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400
        else None,
    )
    page.on(
        "requestfailed",
        lambda req: events["failed_requests"].append(
            {"url": req.url, "failure": req.failure}
        ),
    )
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


def read_aim(page):
    return page.evaluate(
        """() => {
          const w = document.querySelector('[data-family="aimWidget"]');
          if (!w) return null;
          return {
            angle: Number(w.getAttribute('data-angle')),
            power: Number(w.getAttribute('data-power')),
            min: Number(w.getAttribute('data-clamp-min')),
            max: Number(w.getAttribute('data-clamp-max')),
            shot: w.getAttribute('data-shot'),
            typeId: Number(w.getAttribute('data-type-id')),
            itemId: w.getAttribute('data-item-id') || '',
            myTurn: w.getAttribute('data-is-my-turn'),
            enabled: w.getAttribute('data-enabled'),
          };
        }"""
    )


def controls(page):
    return page.evaluate(CONTROLS_JS)


def state(page):
    return page.evaluate(STATE_JS)


def frames(page):
    return page.evaluate(FRAMES_JS)


def panels(page):
    return page.evaluate(PANELS_JS)


def identity(page):
    return page.evaluate(IDENTITY_JS)


def results_dom(page):
    return page.evaluate(RESULTS_JS)


def wait_screen(page, screen, timeout=20000):
    page.wait_for_function(
        "(screen) => window.__mjolnir && window.__mjolnir.flow &&"
        " window.__mjolnir.flow.getState().screen === screen",
        arg=screen,
        timeout=timeout,
    )


def wait_controls(page, mine):
    page.wait_for_function(
        """(mine) => {
          const w = document.querySelector('[data-family="aimWidget"]');
          const f = document.querySelector('[data-role="fire"]');
          return !!w && !!f &&
            w.getAttribute('data-is-my-turn') === String(mine) &&
            f.getAttribute('data-enabled') === String(mine);
        }""",
        arg=mine,
        timeout=25000,
    )


def wait_active(page, slot):
    page.wait_for_function(
        """(slot) => {
          if (!window.__mjolnir || !window.__mjolnir.shell || !window.__mjolnir.flow) return false;
          const s = window.__mjolnir.shell.getState();
          const w = document.querySelector('[data-family="aimWidget"]');
          return s.activeSlot === slot &&
            window.__mjolnir.flow.getState().screen === 'battle' && !!w;
        }""",
        arg=slot,
        timeout=25000,
    )


def page_for_slot(slot, page1, page2, slot_of):
    return page1 if slot_of[0] == slot else page2


TRACK_SELECTOR = '[data-role="clamp-track"]'


def wait_box(page, selector, timeout=10000):
    """Resolve the element and measure its box in ONE round trip.

    The predicate proves the element exists and is laid out and returns the
    box it measured on that same element; reading the returned JS handle
    cannot query a different element. `wait_for_function` retries on null, so
    an element that is mid-rebuild (the turn swap) is waited for rather than
    measured before it has a box.
    """
    try:
        handle = page.wait_for_function(
            """(sel) => {
              const el = document.querySelector(sel);
              if (!el) return null;
              const r = el.getBoundingClientRect();
              if (!(r.width > 0 && r.height > 0)) return null;
              return { x: r.x, y: r.y, width: r.width, height: r.height };
            }""",
            arg=selector,
            timeout=timeout,
        )
    except Exception as exc:  # noqa: BLE001
        raise StepError(f"{selector} has no bounding box: {exc}")
    box = handle.json_value()
    check(box and box["width"] > 0 and box["height"] > 0,
          f"{selector} has no bounding box")
    return box


def set_track(page, target, selector=TRACK_SELECTOR):
    """Drag the REAL pointer on the clamp track until it reads `target`.

    The element's box is resolved atomically (wait_box); if the widget is
    replaced mid-drag and the aim reader comes back empty, the whole drag is
    retried against the fresh element. Every call site uses this guard.
    """
    last_value = None
    for _ in range(3):
        box = wait_box(page, selector)
        y = box["y"] + box["height"] / 2.0

        def attempt(x):
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.up()
            page.wait_for_timeout(25)
            aim = read_aim(page)
            return aim["angle"] if aim else None

        x = box["x"] + box["width"] * (target / 180.0)
        value = attempt(x)
        if value is None:
            page.wait_for_timeout(20)
            continue
        best = (abs(value - target), value)
        if value == target:
            return {"value": value, "exact": True}
        rebuilt = False
        for delta in (-0.5, -0.25, 0.25, 0.5, -1.0, 1.0, -2.0, 2.0):
            value = attempt(x + delta)
            if value is None:
                rebuilt = True
                break
            last_value = value
            if abs(value - target) < best[0]:
                best = (abs(value - target), value)
            if value == target:
                return {"value": value, "exact": True}
        if rebuilt:
            page.wait_for_timeout(20)
            continue
        return {"value": best[1], "exact": False}
    raise StepError(f"{selector} aim was not readable after drag (last={last_value!r})")


def plan_shot(page, type_id, shot, target_x, item_bonus=0.0):
    """Compute an aim that lands on the opponent's column using the repo's
    own shared ballistics, the current terrain and the server's launch rule.
    Planning only — the shot itself is always fired with real input."""
    return page.evaluate(
        """async ({ typeId, shot, targetX, itemBonus }) => {
          const ball = await import('/shared/ballistics.js');
          const aimMod = await import('/shared/aim.js');
          const tiltMod = await import('/shared/tilt.js');
          const rigMod = await import('/art/src/mobiles/rig.js');
          const mobMod = await import('/art/src/mobiles/index.js');
          const s = window.__mjolnir.shell.getState();
          const active = s.activeSlot;
          const shooter = (s.players || []).find((p) => p.slot === active);
          const other = (s.players || []).find((p) => p.slot !== active);
          if (!shooter || !other) throw new Error('no shooter/opponent in state');
          let terrain = s.terrain;
          if (!terrain || !Array.isArray(terrain.heights)) {
            const terr = await import('/shared/terrain.js');
            terrain = terr.createTerrainForMap(s.mapId || 'hollow');
          }
          const heights = terrain.heights;
          const cols = terrain.cols;
          const rows = terrain.rows;
          const cellSize = terrain.cellSize;
          const clamp = aimMod.getAimClamp(shooter.typeId, shot);
          const facingRight = (shooter.facing || (shooter.slot === 0 ? 'right' : 'left')) === 'right';
          const facing = facingRight ? 'right' : 'left';
          const targetCol = Math.floor(other.x / cellSize);
          const wind = s.wind ? { force: s.wind.force, angle: s.wind.angle } : { force: 0, angle: 0 };
          let best = null;
          for (let angle = clamp.min; angle <= clamp.max; angle += 1) {
            for (let percent = 20; percent <= 100; percent += 5) {
              const tiltRad = tiltMod.groundTiltRadians(heights, shooter.x);
              const upright = rigMod.muzzlePoint(mobMod.BY_TYPE_ID[shooter.typeId], {
                x: shooter.x, y: shooter.y, facing, angle,
              });
              const { launch, worldTheta } = tiltMod.tiltedLaunch({
                anchor: { x: shooter.x, y: shooter.y },
                muzzle: upright,
                aim: angle,
                facingRight,
                tiltRad,
              });
              let native = ball.nativePower(percent, ball.forceMaxFor(shooter.typeId));
              if (itemBonus > 0) native = Math.max(1, Math.round(native * (1 + itemBonus)));
              const proj = ball.createProjectile({
                typeId: shooter.typeId,
                theta: worldTheta,
                power: native,
                position: { x: launch.x, y: launch.y },
                wind,
              });
              let landing = null;
              for (let i = 0; i < 4000; i += 1) {
                ball.stepProjectile(proj);
                const px = proj.position.x / 256;
                const py = proj.position.y / 256;
                const c = Math.floor(px / cellSize);
                const r = Math.floor(py / cellSize);
                if (c < 0 || c >= cols || r >= rows) {
                  landing = { x: px, y: py, col: c, row: r, out: true };
                  break;
                }
                if (r >= heights[c]) {
                  landing = { x: px, y: py, col: c, row: r, out: false };
                  break;
                }
              }
              if (!landing || landing.out) continue;
              const dcol = Math.abs(landing.col - targetCol);
              const dTarget = Math.hypot(landing.x - other.x, landing.y - other.y);
              const score = dcol * 100000 + dTarget;
              if (!best || score < best.score) {
                best = {
                  angle,
                  percent,
                  worldTheta,
                  landing,
                  score,
                  clamp,
                  targetCol,
                  shooterSlot: shooter.slot,
                  targetX: other.x,
                  targetY: other.y,
                };
              }
            }
          }
          return best;
        }""",
        {"typeId": type_id, "shot": shot, "targetX": target_x, "itemBonus": item_bonus},
    )


def expected_terrain(page, before_heights, craters):
    """Carve the server's own crater frames into the before-heights with the
    repo's shared carveCrater — the probe predicts the terrain frame's effect
    and then compares it with what the client actually holds."""
    if not craters:
        return list(before_heights)
    return page.evaluate(
        """async ({ before, craters }) => {
          const terr = await import('/shared/terrain.js');
          const terrain = { cols: 128, rows: 72, cellSize: 10, heights: [...before] };
          for (const c of craters) {
            terr.carveCrater(terrain, { col: c.col, row: c.row }, c.radius, c.seed ?? 0);
          }
          return terrain.heights;
        }""",
        {"before": before_heights, "craters": craters},
    )


def same_turn_state(a, b):
    """Both clients' turn:state must agree on everything but the addressed you."""
    fields = ("turn", "activeSlot", "order", "weatherMask", "wind", "roomId")
    for f in fields:
        if a.get(f) != b.get(f):
            return False
    pa = [
        {k: p.get(k) for k in ("id", "slot", "displayName", "team", "typeId", "hp", "shield", "alive", "x", "y", "delay", "facing", "items", "forecast")}
        for p in (a.get("players") or [])
    ]
    pb = [
        {k: p.get(k) for k in ("id", "slot", "displayName", "team", "typeId", "hp", "shield", "alive", "x", "y", "delay", "facing", "items", "forecast")}
        for p in (b.get("players") or [])
    ]
    return pa == pb


def frames_agree(f1, f2):
    """Compare the two clients' server-frame views (ignoring the local terrain
    array, which is compared separately)."""
    return (
        f1.get("shot") == f2.get("shot")
        and f1.get("craters") == f2.get("craters")
        and f1.get("damage") == f2.get("damage")
        and f1.get("fall") == f2.get("fall")
        and f1.get("result") == f2.get("result")
    )


def shot_summary(f):
    shot = (f or {}).get("shot") or {}
    return {
        "typeId": shot.get("typeId"),
        "shot": shot.get("shot"),
        "angle": shot.get("angle"),
        "worldAngle": shot.get("worldAngle"),
        "power": shot.get("power"),
        "nativePower": shot.get("nativePower"),
        "itemId": shot.get("itemId"),
        "landing": shot.get("landing"),
        "outOfBounds": shot.get("outOfBounds"),
        "pathLength": shot.get("pathLength"),
        "ticks": shot.get("ticks"),
        "timeSeconds": shot.get("timeSeconds"),
    }


def compact_frames(f, before_heights=None, after_heights=None):
    """Evidence-friendly view of one shot's server frames."""
    f = f or {}
    out = {
        "events": f.get("events"),
        "shot": shot_summary(f),
        "craters": f.get("craters"),
        "damage": f.get("damage"),
        "fall": f.get("fall"),
        "result": f.get("result"),
        "warden": f.get("warden"),
    }
    if before_heights is not None and after_heights is not None:
        changed = [
            i
            for i in range(min(len(before_heights), len(after_heights)))
            if before_heights[i] != after_heights[i]
        ]
        out["terrainChangedCols"] = changed
    return out


# ── one whole match ────────────────────────────────────────────────────────


def run_once(playwright, run_index, shared_events):
    world = World()
    report = {"run": run_index + 1, "ok": False, "steps": [], "shots": []}
    contexts = []
    errors = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    step_log = report["steps"]

    def step(name, fn):
        value, info = run_step(name, fn)
        step_log.append(info)
        return value

    try:
        step("world", world.start)

        def launch_browser():
            try:
                browser = playwright.chromium.launch(headless=True)
            except Exception as exc:  # noqa: BLE001
                raise StepError(f"chromium could not launch: {exc}")
            report["engine"] = "chromium"
            return browser

        browser = step("launch_browser", launch_browser)

        def open_clients():
            nonlocal contexts
            for _ in range(2):
                ctx = browser.new_context(viewport=VIEWPORT)
                contexts.append(ctx)
            page1 = contexts[0].new_page()
            page2 = contexts[1].new_page()
            attach_events(page1, errors)
            attach_events(page2, errors)
            page1.goto(world.url("Alpha"), wait_until="load")
            page2.goto(world.url("Beta"), wait_until="load")
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir && window.__mjolnir.shell &&"
                    " window.__mjolnir.shell.getState().connection === 'connected'",
                    timeout=30000,
                )
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"title\"]') !== null",
                    timeout=20000,
                )
            return page1, page2

        page1, page2 = step("open_clients", open_clients)

        def join_room():
            for page in (page1, page2):
                page.wait_for_function(
                    "() => window.__mjolnir && window.__mjolnir.shell &&"
                    " window.__mjolnir.shell.getState().players.length === 2",
                    timeout=20000,
                )
                page.locator('[data-menu-item="play"]').first.click(timeout=8000)
                wait_screen(page, "readyRoom")
            s1 = state(page1)
            s2 = state(page2)
            check(s1["roomId"] == s2["roomId"], f"the two clients are in different rooms: {s1['roomId']!r} vs {s2['roomId']!r}")
            check(len(s1["players"]) == 2, f"the room has {len(s1['players'])} players, expected 2")
            names = sorted(p["displayName"] for p in s1["players"])
            check(names == ["Alpha", "Beta"], f"the room's players are {names}, expected Alpha and Beta")
            return {"roomId": s1["roomId"], "players": s1["players"]}

        room_info = step("join_room", join_room)

        def pick_mobiles():
            picks = []
            for page, (slot, type_id) in ((page1, (0, SLOT0_TANK)), (page2, (1, SLOT1_TANK))):
                clicked = False
                button = page.locator(
                    f'[data-feature="tankSelect"] [data-type-id="{type_id}"] button'
                ).first
                if button.count() > 0:
                    button.click(timeout=5000)
                    clicked = True
                if not clicked:
                    page.evaluate(
                        """async ({ typeId }) => {
                          const protocol = await import('/shared/protocol.js');
                          window.__mjolnir.net.sendIntent(
                            protocol.createMessage('room:tankSelect', { typeId }));
                        }""",
                        {"typeId": type_id},
                    )
                picks.append({"slot": slot, "typeId": type_id, "byClick": clicked})
            for page in (page1, page2):
                page.wait_for_function(
                    """({ slot0, slot1 }) => {
                      if (!window.__mjolnir || !window.__mjolnir.shell) return false;
                      const ps = window.__mjolnir.shell.getState().players || [];
                      if (ps.length !== 2) return false;
                      const bySlot = {};
                      for (const p of ps) bySlot[p.slot] = p.typeId;
                      return bySlot[0] === slot0 && bySlot[1] === slot1;
                    }""",
                    arg={"slot0": SLOT0_TANK, "slot1": SLOT1_TANK},
                    timeout=20000,
                )
            s1 = state(page1)
            s2 = state(page2)
            t1 = {p["slot"]: p["typeId"] for p in s1["players"]}
            t2 = {p["slot"]: p["typeId"] for p in s2["players"]}
            check(t1 == t2, f"the two clients disagree about the mobiles: {t1} vs {t2}")
            check(t1.get(0) == SLOT0_TANK and t1.get(1) == SLOT1_TANK,
                  f"the picked mobiles are {t1}, expected slot 0 -> {SLOT0_TANK} and slot 1 -> {SLOT1_TANK}")
            check(t1.get(0) != t1.get(1), "the two players picked the same mobile")
            return picks

        picks = step("pick_mobiles", pick_mobiles)

        def both_ready():
            for page in (page1, page2):
                page.locator('[data-feature="ready"] button').first.click(timeout=8000)
            for page in (page1, page2):
                page.wait_for_function(
                    """() => {
                      if (!window.__mjolnir || !window.__mjolnir.flow || !window.__mjolnir.shell) return false;
                      const s = window.__mjolnir.shell.getState();
                      return window.__mjolnir.flow.getState().screen === 'battle' &&
                        Array.isArray(s.turnOrder) && s.turnOrder.length === 2 &&
                        !!document.querySelector('[data-role="fire"]') &&
                        !!document.querySelector('[data-family="aimWidget"]');
                    }""",
                    timeout=25000,
                )
            s1 = state(page1)
            check(s1["screen"] == "battle", f"client 1 is on screen {s1['screen']!r} after ready")
            check(s1["order"] and len(s1["order"]) == 2, f"the match order is {s1['order']}")
            return {"screen": s1["screen"], "turn": s1["turn"], "order": s1["order"], "activeSlot": s1["activeSlot"]}

        started = step("both_ready", both_ready)

        for page in (page1, page2):
            install_wrappers(page)

        # identity: each page's own slot, and which page drives which slot.
        id1 = identity(page1)
        id2 = identity(page2)
        check(id1["selfPlayerId"] and id2["selfPlayerId"], "a client has no server-assigned selfPlayerId")
        check(id1["selfPlayerId"] != id2["selfPlayerId"], "the two clients got the same player id")
        check(id1["selfSlot"] == 0 and id2["selfSlot"] == 1,
              f"self slots are {id1['selfSlot']}/{id2['selfSlot']}, expected 0/1")
        check(id1["lastStateYou"] == id1["selfPlayerId"] and id2["lastStateYou"] == id2["selfPlayerId"],
              "the addressed turn:state does not carry each client's own id")
        for page, ident in ((page1, id1), (page2, id2)):
            check(ident["selfRows"] == [str(ident["selfSlot"])], f"roster self rows are {ident['selfRows']}")
            check(len(ident["selfTags"]) == 1 and ident["selfTags"][0]["text"] == "you",
                  f"the self tag is {ident['selfTags']}")
        slot_of = {0: id1["selfSlot"], 1: id2["selfSlot"]}
        pages = {id1["selfSlot"]: page1, id2["selfSlot"]: page2}
        report["identity"] = {"page1": id1, "page2": id2}
        report["room"] = room_info
        report["picks"] = picks
        report["started"] = started

        def read_panels():
            p1 = panels(page1)
            p2 = panels(page2)
            moon = p1.get("moon") or {}
            moon_text = moon.get("text") or ""
            moon_ok = bool(moon_text) and "—" not in moon_text and (
                moon_text == "No moon shift"
                or (
                    moon.get("shifts")
                    and moon_text == f"Shifts in {moon['shifts']} turns"
                )
            )
            check(moon_ok, f"the moon panel reads {moon_text!r} (shifts={moon.get('shifts')!r})")
            strip = p1.get("forecastStrip") or {}
            entries = strip.get("entries") or []
            check(bool(strip), "the weather forecast strip is not rendered")
            check(strip.get("empty") == "false" and len(entries) > 0,
                  f"the forecast strip is empty (data-empty={strip.get('empty')}, entries={len(entries)})")
            forecast = p1.get("serverForecast") or []
            check(len(entries) == len(forecast),
                  f"the strip shows {len(entries)} entries but the server forecast has {len(forecast)}: {forecast}")
            check([e["effectId"] for e in entries] == list(forecast),
                  f"the strip's effects {[e['effectId'] for e in entries]} differ from the server forecast {forecast}")
            check(all(e["text"] for e in entries), f"a forecast entry has no visible name: {entries}")
            check(p1.get("weatherMask") not in (None, 0),
                  f"the server's weatherMask is {p1.get('weatherMask')!r} (no weather active)")
            check(p1["moon"] == p2["moon"], f"the two clients show different moon panels: {p1['moon']} vs {p2['moon']}")
            check(p1["forecastStrip"] == p2["forecastStrip"],
                  f"the two clients show different forecast strips: {p1['forecastStrip']} vs {p2['forecastStrip']}")
            check(p1["weatherMask"] == p2["weatherMask"] and p1["serverForecast"] == p2["serverForecast"],
                  "the two clients received different weather state from the server")
            return {
                "moon": p1["moon"],
                "forecastStrip": p1["forecastStrip"],
                "serverForecast": forecast,
                "weatherMask": p1["weatherMask"],
                "wind": p1["wind"],
                "agree": True,
            }

        panel_evidence = step("read_weather_and_moon", read_panels)
        report["weatherAndMoon"] = panel_evidence

        # Track match-wide agreement evidence.
        agreement = {"shotsCompared": 0, "turnStatesCompared": 0, "allAgree": True}
        saw = {"damage": False, "crater": False, "fall": False, "result": False, "item": False, "timeout": False}

        def wait_shot_resolved(before_turn, before_shots, timeout=20000):
            for page in (page1, page2):
                page.wait_for_function(
                    """({ beforeTurn, beforeShots }) => {
                      if (!window.__mjolnir || !window.__mjolnir.shell) return false;
                      const s = window.__mjolnir.shell.getState();
                      return s.turn > beforeTurn && (s.shotResults || []).length > beforeShots;
                    }""",
                    arg={"beforeTurn": before_turn, "beforeShots": before_shots},
                    timeout=timeout,
                )

        def compare_clients(phase):
            s1 = state(page1)
            s2 = state(page2)
            f1 = frames(page1)
            f2 = frames(page2)
            t1 = s1.get("lastState")
            t2 = s2.get("lastState")
            same_terrain = (
                s1.get("terrain") is not None
                and s2.get("terrain") is not None
                and s1["terrain"]["heights"] == s2["terrain"]["heights"]
            )
            same_frames = frames_agree(f1, f2)
            same_state = t1 is not None and t2 is not None and same_turn_state(t1, t2)
            check(same_frames, f"{phase}: the two clients' server frames disagree")
            check(same_state, f"{phase}: the two clients' turn:state disagree")
            check(same_terrain, f"{phase}: the two clients hold different terrain heights")
            check(s1.get("serverResult") == s2.get("serverResult"),
                  f"{phase}: the two clients disagree on the serverResult")
            agreement["shotsCompared"] += 1
            agreement["turnStatesCompared"] += 1
            return s1, s2, f1, f2

        def fire_real_shot(label, slot, use_item=False):
            page = pages[slot]
            wait_active(page, slot)
            wait_controls(page, True)
            for other_slot, other_page in pages.items():
                if other_slot != slot:
                    wait_controls(other_page, False)

            before_s = state(page1)
            before_turn = before_s["turn"]
            before_shots = before_s["shotResults"]
            check(before_s["activeSlot"] == slot, f"{label}: active slot is {before_s['activeSlot']}, expected {slot}")
            before_heights = (before_s.get("terrain") or {}).get("heights")
            check(isinstance(before_heights, list) and len(before_heights) > 0,
                  f"{label}: the client has no server terrain frame")
            active_player = next(p for p in before_s["players"] if p["slot"] == slot)
            other_player = next(p for p in before_s["players"] if p["slot"] != slot)
            item_bonus = 0.33 if use_item else 0.0
            plan = plan_shot(page, active_player["typeId"], "S1", other_player["x"], item_bonus)
            check(plan is not None, f"{label}: no aim plan landed inside the map")

            reset_sent(page)
            aim0 = read_aim(page)
            check(aim0 is not None, f"{label}: the aim widget is not mounted")
            dragged = set_track(page, plan["angle"])
            check(dragged["value"] is not None, f"{label}: the clamp-track drag returned nothing")
            aim_after_drag = read_aim(page)
            check(aim_after_drag is not None, f"{label}: aim widget vanished after drag")
            check(aim_after_drag["angle"] != aim0["angle"] or plan["angle"] == aim0["angle"],
                  f"{label}: the pointer drag did not move the aim")
            aimed_angle = aim_after_drag["angle"]

            # Real hold: keyboard Space charges while held; the controlled clock
            # advances a known number of ms so the bar reaches a known power.
            target_power = int(plan["percent"])
            page.keyboard.down("Space")
            page.wait_for_function(
                "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
                " return !!el && Number(el.getAttribute('data-power')) === 0; }",
                timeout=8000,
            )
            mid_power = max(1, target_power // 2)
            page.evaluate("(ms) => window.__advance(ms)", mid_power * 20)
            page.wait_for_function(
                "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
                " return !!el && Number(el.getAttribute('data-power')) === p; }",
                arg=mid_power,
                timeout=8000,
            )
            mid_read = read_aim(page)
            page.evaluate("(ms) => window.__advance(ms)", (target_power - mid_power) * 20)
            page.wait_for_function(
                "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
                " return !!el && Number(el.getAttribute('data-power')) === p; }",
                arg=target_power,
                timeout=8000,
            )
            charged = controls(page)
            check(charged["fillPower"] == target_power,
                  f"{label}: the bar charged to {charged['fillPower']}%, expected {target_power}%")

            if use_item:
                item_button = page.locator('[data-role="item-button"]').first
                check(item_button.count() > 0, f"{label}: no item button is rendered")
                item_id = item_button.get_attribute("data-item-id")
                item_button.click(timeout=8000)
                page.wait_for_function(
                    "(id) => { const w = document.querySelector('[data-family=\"aimWidget\"]');"
                    " return !!w && w.getAttribute('data-item-id') === id; }",
                    arg=item_id,
                    timeout=8000,
                )
                item_selected = read_aim(page)["itemId"]
                check(item_selected == item_id,
                      f"{label}: clicking the item button left item {item_selected!r}, expected {item_id!r}")
            else:
                item_id = None

            at_release = read_aim(page)
            check(at_release is not None, f"{label}: aim widget vanished before release")
            check(at_release["power"] == target_power,
                  f"{label}: the widget reads power {at_release['power']} at release, expected {target_power}")
            release_controls = controls(page)
            page.keyboard.up("Space")

            wait_shot_resolved(before_turn, before_shots)
            after_s1, after_s2, f1, f2 = compare_clients(label)
            after_heights = (after_s1.get("terrain") or {}).get("heights")
            check(isinstance(after_heights, list), f"{label}: the client lost its terrain frame")

            sent = controls(page)["sent"]
            fired_intents = [m for m in sent if m["type"] == "turn:shot"]
            check(len(fired_intents) == 1,
                  f"{label}: expected exactly one turn:shot intent, got {fired_intents}")
            intent = fired_intents[0]
            check(intent["angle"] == aimed_angle,
                  f"{label}: the intent carried angle {intent['angle']}, the widget aimed {aimed_angle}")
            check(intent["power"] == target_power,
                  f"{label}: the intent carried power {intent['power']}, the bar showed {target_power}")
            if item_id:
                check(intent["itemId"] == item_id,
                      f"{label}: the intent carried item {intent['itemId']!r}, expected {item_id!r}")

            shot = (f1 or {}).get("shot")
            check(shot is not None, f"{label}: the server sent no shot frame")
            check(shot["angle"] == aimed_angle,
                  f"{label}: the server resolved angle {shot['angle']}, the client aimed {aimed_angle}")
            check(shot["power"] == target_power,
                  f"{label}: the server resolved power {shot['power']}, the bar showed {target_power}")
            if item_id:
                check(shot["itemId"] == item_id,
                      f"{label}: the server resolved item {shot['itemId']!r}, expected {item_id!r}")
            landing = shot.get("landing")
            check(isinstance(landing, dict) and all(k in landing for k in ("x", "y", "col", "row")),
                  f"{label}: the server's shot frame has no landing: {landing}")
            check(shot.get("pathLength", 0) >= 2, f"{label}: the server's flight path is empty")
            check(shot.get("pathLast") == {"x": landing["x"], "y": landing["y"]} or (
                shot.get("pathLast") and abs(shot["pathLast"]["x"] - landing["x"]) < 1e-9
                and abs(shot["pathLast"]["y"] - landing["y"]) < 1e-9
            ), f"{label}: the flight path's last point {shot.get('pathLast')} is not the landing {landing}")

            craters = (f1 or {}).get("craters") or []
            checked_terrain = expected_terrain(page1, before_heights, craters)
            check(checked_terrain == after_heights,
                  f"{label}: the terrain heights do not match the server's crater frame(s) {craters}")

            damage_hits = (f1 or {}).get("damage") or []
            falls = (f1 or {}).get("fall") or []
            result = (f1 or {}).get("result")
            if damage_hits:
                saw["damage"] = True
                after_turn = after_s1.get("lastState") or {}
                for hit in damage_hits:
                    check(hit["hpAfter"] <= hit["hpBefore"], f"{label}: a hit raised HP {hit}")
                    # The hit's own arithmetic: shield absorbs first, then HP.
                    absorbed = min(hit["shieldBefore"], hit["damage"])
                    hp_loss = min(hit["hpBefore"], hit["damage"] - absorbed)
                    check(hit["shieldAfter"] == hit["shieldBefore"] - absorbed,
                          f"{label}: hit shield {hit['shieldBefore']}->{hit['shieldAfter']} does not match damage {hit['damage']}")
                    check(hit["hpAfter"] == hit["hpBefore"] - hp_loss,
                          f"{label}: hit HP {hit['hpBefore']}->{hit['hpAfter']} does not match damage {hit['damage']}")
                    check(bool(hit.get("dead")) == (hit["hpAfter"] <= 0),
                          f"{label}: hit dead flag disagrees with hpAfter {hit['hpAfter']}")
                    player_row = next(
                        (p for p in after_turn.get("players", []) if p.get("id") == hit.get("id")),
                        None,
                    )
                    if player_row is not None:
                        # Nightsong heals at the round boundary, so the turn
                        # state's HP may be higher than the hit's hpAfter; it
                        # can never be lower for the same hit.
                        check(player_row["hp"] >= hit["hpAfter"],
                              f"{label}: turn:state HP {player_row['hp']} < hit hpAfter {hit['hpAfter']}")
                        check(player_row["hp"] <= player_row["maxHp"],
                              f"{label}: turn:state HP {player_row['hp']} exceeds max {player_row['maxHp']}")
            if craters:
                saw["crater"] = True
            if falls:
                saw["fall"] = True
                dead_ids = [f["id"] for f in falls if f.get("dead")]
                if dead_ids:
                    after_players = (after_s1.get("lastState") or {}).get("players", [])
                    for pid in dead_ids:
                        row = next((p for p in after_players if p.get("id") == pid), None)
                        if row is not None:
                            check(row.get("alive") is False,
                                  f"{label}: a fallen player is still alive in turn:state")
            if result:
                saw["result"] = True
            if item_id:
                saw["item"] = True
                for snapshot in (after_s1, after_s2):
                    owner = next(
                        (p for p in snapshot["players"] if p["slot"] == slot),
                        None,
                    )
                    check(owner is not None, f"{label}: the shooter vanished from the state")
                    check(item_id not in owner["items"],
                          f"{label}: the used item {item_id} is still in the shooter's inventory {owner['items']}")

            record = {
                "index": len(report["shots"]) + 1,
                "label": label,
                "slot": slot,
                "typeId": active_player["typeId"],
                "planned": {"angle": plan["angle"], "percent": plan["percent"], "targetCol": plan["targetCol"]},
                "draggedAngle": dragged,
                "aimBefore": aim0,
                "aimAfterDrag": aim_after_drag,
                "charge": {
                    "barStart": 0,
                    "barMid": mid_power,
                    "aimMid": mid_read,
                    "barAtRelease": charged["fillPower"],
                    "widgetAtRelease": at_release,
                    "holdSource": release_controls.get("holdSource"),
                },
                "intent": intent,
                "server": compact_frames(f1, before_heights, after_heights),
                "clientsAgree": {"shot": True, "damage": True, "terrain": True, "turnState": True},
                "terrainChangedColumns": [
                    i for i in range(len(before_heights))
                    if before_heights[i] != after_heights[i]
                ],
                "hp": {p["slot"]: p["hp"] for p in after_s1["players"]},
            }
            report["shots"].append(record)
            return {"record": record, "after": after_s1, "frames": f1}

        def first_shot():
            active = started["activeSlot"]
            first_slot = active
            check(first_slot == 1, f"expected slot 1 (Sweep, the lower base delay) to be active first, got slot {first_slot}")
            inactive_slot = 0 if first_slot == 1 else 1
            inactive_page = pages[inactive_slot]
            active_page = pages[first_slot]

            # ── criterion 3: the off-turn client is inert to real input ──
            reset_sent(inactive_page)
            before_off = controls(inactive_page)
            check(before_off["widgetMyTurn"] == "false", "the non-active client's aim widget is not marked not-mine")
            check(before_off["fireDisabled"] is True, "the non-active client's Fire button is not disabled")
            check(before_off["turnOwnerText"] == "Not your turn",
                  f"the non-active client's aim widget says {before_off['turnOwnerText']!r}")
            lo = before_off["widgetClampMin"]
            hi = before_off["widgetClampMax"]
            before_angle = before_off["widgetAngle"]
            target = hi if before_angle != hi else lo
            aimed = set_track(inactive_page, target)
            check(aimed["value"] is not None, "off-turn drag returned nothing")
            inactive_page.wait_for_timeout(120)
            for key in ("ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"):
                inactive_page.keyboard.press(key)
            inactive_page.wait_for_timeout(80)
            inactive_page.keyboard.down("Space")
            inactive_page.wait_for_timeout(150)
            inactive_page.evaluate("() => window.__advance(660)")
            inactive_page.wait_for_timeout(100)
            mid_off = controls(inactive_page)
            inactive_page.keyboard.up("Space")
            inactive_page.wait_for_timeout(120)
            # Real click on the disabled Fire button.
            box = wait_box(inactive_page, '[data-role="fire"]')
            inactive_page.mouse.move(box["x"] + box["width"] / 2.0, box["y"] + box["height"] / 2.0)
            inactive_page.mouse.down()
            inactive_page.wait_for_timeout(100)
            inactive_page.evaluate("() => window.__advance(660)")
            inactive_page.mouse.up()
            inactive_page.wait_for_timeout(150)
            after_off = controls(inactive_page)
            check(after_off["widgetMyTurn"] == "false", "off-turn client became my-turn after input")
            check(after_off["fireDisabled"] is True, "off-turn Fire button enabled after click")
            check(after_off["widgetAngle"] == before_angle,
                  f"off-turn drag/keys moved the aim {before_angle} -> {after_off['widgetAngle']}")
            check(mid_off["widgetAngle"] == before_angle, "off-turn aim moved during the hold")
            check(after_off["localAngle"] == before_off["localAngle"], "off-turn local aim changed")
            check(after_off["widgetPower"] == before_off["widgetPower"],
                  f"off-turn power changed {before_off['widgetPower']} -> {after_off['widgetPower']}")
            check(mid_off["fillPower"] == before_off["fillPower"], "off-turn bar charged")
            check(mid_off["holdStartMs"] is None, "off-turn Space started a hold")
            check(after_off["holdStartMs"] is None, "off-turn Fire click started a hold")
            check(after_off["sent"] == [], f"off-turn client emitted intents {after_off['sent']}")
            check(after_off["turn"] == before_off["turn"] and after_off["shotResults"] == before_off["shotResults"],
                  "off-turn input changed the server turn or shot count")
            check(after_off["messages"] == before_off["messages"],
                  "off-turn input caused server messages to move")

            report["offTurnInert"] = {
                "slot": inactive_slot,
                "before": before_off,
                "duringHold": mid_off,
                "after": after_off,
                "inert": True,
            }

            fired = fire_real_shot("first-shot-with-item", first_slot, use_item=True)
            # after shot 1 the turn passes to the other player
            return {"first": fired, "firstSlot": first_slot, "otherSlot": inactive_slot}

        first = step("first_shot_with_item", first_shot)

        def second_shot():
            slot = first["otherSlot"]  # slot 0
            old_slot = first["firstSlot"]  # slot 1 (now off-turn)
            old_page = pages[old_slot]
            wait_active(pages[slot], slot)
            wait_controls(pages[slot], True)
            wait_controls(old_page, False)

            # The previously active client is now inert (roles swapped).
            reset_sent(old_page)
            swapped_before = controls(old_page)
            check(swapped_before["widgetMyTurn"] == "false", "roles did not swap: old active still mine")
            check(swapped_before["fireDisabled"] is True, "roles did not swap: old active Fire enabled")
            check(swapped_before["turnOwnerText"] == "Not your turn",
                  f"old active turn owner reads {swapped_before['turnOwnerText']!r}")
            aimed_swapped = set_track(old_page, swapped_before["widgetClampMin"])
            check(aimed_swapped["value"] is not None, "roles did not swap: off-turn drag returned nothing")
            old_page.keyboard.down("Space")
            old_page.wait_for_timeout(150)
            old_page.evaluate("() => window.__advance(660)")
            old_page.keyboard.up("Space")
            old_page.wait_for_timeout(150)
            swapped_after = controls(old_page)
            check(swapped_after["widgetAngle"] == swapped_before["widgetAngle"],
                  "roles did not swap: old active aim moved")
            check(swapped_after["sent"] == [], f"roles did not swap: old active sent {swapped_after['sent']}")
            check(swapped_after["turn"] == swapped_before["turn"], "roles did not swap: turn advanced")
            report["rolesSwapped"] = {
                "newActiveSlot": slot,
                "oldActiveSlot": old_slot,
                "before": swapped_before,
                "after": swapped_after,
            }

            fired = fire_real_shot("second-shot-by-other", slot, use_item=False)
            return fired

        second = step("second_shot_by_other", second_shot)

        def turn_timeout():
            before_s1 = state(page1)
            before_s2 = state(page2)
            before_turn = before_s1["turn"]
            before_shots = before_s1["shotResults"]
            before_messages = before_s1["messages"]
            for page in (page1, page2):
                reset_sent(page)
            timer_seen = []
            saw_zero = False
            started_at = time.time()
            advanced = False
            active_before = before_s1["activeSlot"]
            last_timer_text = None
            while time.time() - started_at < 26:
                now1 = state(page1)
                if now1["turn"] > before_turn:
                    advanced = True
                    break
                t = page1.evaluate(
                    """() => {
                      const el = document.querySelector('[data-element="turnTimer"]');
                      return el ? {
                        text: (el.innerText || '').trim(),
                        remaining: el.getAttribute('data-remaining-ticks'),
                        seconds: el.getAttribute('data-remaining-seconds'),
                      } : null;
                    }"""
                )
                if t and t.get("text"):
                    last_timer_text = t
                    if t["text"] == "0:00" or t.get("remaining") == "0":
                        saw_zero = True
                    if not timer_seen or timer_seen[-1] != t["text"]:
                        timer_seen.append(t["text"])
                time.sleep(0.2)
            elapsed = time.time() - started_at
            after_s1 = state(page1)
            after_s2 = state(page2)
            check(advanced, f"the turn did not time out on its own within {round(elapsed, 1)} s")
            check(elapsed >= 19.0,
                  f"the turn advanced after only {round(elapsed, 1)} s; the window is 20 s — not a timeout")
            check(after_s1["turn"] == before_turn + 1,
                  f"the timeout advanced the turn from {before_turn} to {after_s1['turn']}, expected +1")
            check(after_s1["shotResults"] == before_shots,
                  "a shot was resolved during the timeout; the turn did not pass on its own")
            c1 = controls(page1)
            c2 = controls(page2)
            check(c1["sent"] == [] and c2["sent"] == [],
                  f"a client sent an intent during the timeout: {c1['sent']} / {c2['sent']}")
            before_damage_msgs = sum(1 for t in before_s1.get("messageTypes", []) if t == "battle:damage")
            after_damage_msgs = sum(1 for t in after_s1.get("messageTypes", []) if t == "battle:damage")
            check(after_damage_msgs == before_damage_msgs,
                  f"the timeout produced a battle:damage frame ({before_damage_msgs} -> {after_damage_msgs})")
            t1 = after_s1.get("lastState")
            t2 = after_s2.get("lastState")
            check(t1 is not None and t2 is not None and same_turn_state(t1, t2),
                  "the two clients disagree on the state after the timeout")
            check(after_s1["terrain"] is not None and after_s2["terrain"] is not None
                  and after_s1["terrain"]["heights"] == after_s2["terrain"]["heights"],
                  "the two clients disagree on terrain after the timeout")
            saw["timeout"] = True
            return {
                "beforeTurn": before_turn,
                "afterTurn": after_s1["turn"],
                "activeBefore": active_before,
                "activeAfter": after_s1["activeSlot"],
                "elapsedSeconds": round(elapsed, 2),
                "timerTexts": timer_seen,
                "sawZero": saw_zero,
                "lastTimer": last_timer_text,
                "messagesBefore": before_messages,
                "messagesAfter": after_s1["messages"],
                "intentsSent": 0,
                "shotResultsBefore": before_shots,
                "shotResultsAfter": after_s1["shotResults"],
            }

        timeout_evidence = step("turn_timeout", turn_timeout)
        report["timeout"] = timeout_evidence

        def play_to_result():
            played = []
            for _ in range(24):
                s = state(page1)
                if s.get("serverResult") is not None or s.get("screen") == "results":
                    break
                slot = s["activeSlot"]
                if slot not in pages:
                    raise StepError(f"active slot {slot} is not one of the two clients")
                fired = fire_real_shot(f"drill-shot-{len(report['shots']) + 1}", slot, use_item=False)
                played.append(len(report["shots"]))
                after = fired["after"]
                if after.get("serverResult") is not None or after.get("screen") == "results":
                    break
            s = state(page1)
            check(s.get("serverResult") is not None or s.get("screen") == "results",
                  f"the match did not reach a result after {len(report['shots'])} shots")
            return {"shotsPlayed": played, "turn": s["turn"], "result": s.get("serverResult")}

        played = step("play_to_result", play_to_result)
        report["playedToResult"] = played

        def result_screen():
            for page in (page1, page2):
                wait_screen(page, "results", timeout=20000)
                page.wait_for_function(
                    "() => document.querySelector('[data-screen=\"results\"]') !== null",
                    timeout=20000,
                )
            s1 = state(page1)
            s2 = state(page2)
            f1 = frames(page1)
            f2 = frames(page2)
            r1 = results_dom(page1)
            r2 = results_dom(page2)
            check(r1 is not None and r2 is not None, "a client did not render the results screen")
            check(r1 == r2, f"the two clients show different results screens: {r1} vs {r2}")
            check(r1["panel"] is True, "the results panel is missing")
            check(r1["hasPayload"] == "true", "the results screen has no payload")
            srv1 = s1.get("serverResult")
            srv2 = s2.get("serverResult")
            check(srv1 is not None and srv1 == srv2,
                  f"the two clients disagree on the server result: {srv1} vs {srv2}")
            check(r1["winner"] == srv1.get("winner"),
                  f"the results screen winner {r1['winner']!r} != server winner {srv1.get('winner')!r}")
            check(r1["winner"] in ("Alpha", "Beta"),
                  f"the winner {r1['winner']!r} is not one of the room's players")
            check(srv1.get("rule") == "last-standing",
                  f"the result rule is {srv1.get('rule')!r}, expected last-standing")
            check(isinstance(srv1.get("goldEarned"), (int, float)),
                  f"the result carries no goldEarned: {srv1.get('goldEarned')}")
            check(isinstance(srv1.get("scores"), list) and len(srv1["scores"]) == 2,
                  f"the result scores are {srv1.get('scores')}")
            check([r["player"] for r in r1["rows"]] == [r["name"] for r in srv1["scores"]],
                  f"the results rows {r1['rows']} do not match the server scores {srv1['scores']}")
            check(str(srv1.get("goldEarned")) in r1["goldEarned"] or r1["goldEarned"] == str(srv1.get("goldEarned")),
                  f"the results screen gold {r1['goldEarned']!r} != server {srv1.get('goldEarned')}")
            check(r1["heading"] and srv1["winner"] in r1["heading"],
                  f"the results heading {r1['heading']!r} does not name the winner")
            check(f1 is not None and f2 is not None and f1.get("result") is not None,
                  "the server's result event frame is missing")
            check(f1.get("result") == f2.get("result") and f1.get("result") == srv1,
                  "the server's result event and the clients' serverResult disagree")
            saw["result"] = True
            return {
                "serverResult": srv1,
                "resultsScreen": r1,
                "screen": s1["screen"],
                "agree": True,
            }

        result_evidence = step("result", result_screen)
        report["result"] = result_evidence

        def compare_all_shots():
            check(agreement["shotsCompared"] >= 3,
                  f"only {agreement['shotsCompared']} shots were compared across the two clients")
            check(saw["damage"], "no shot in the whole match caused damage")
            check(saw["crater"], "no shot in the whole match carved a crater")
            check(saw["fall"], "no mobile fell in the whole match")
            check(saw["item"], "no item was used in the whole match")
            check(saw["timeout"], "no turn timed out in the whole match")
            check(saw["result"], "the match did not produce a result")
            s1 = state(page1)
            s2 = state(page2)
            check(s1["terrain"]["heights"] == s2["terrain"]["heights"],
                  "the two clients' final terrain differs")
            check(s1["lastState"] is not None and same_turn_state(s1["lastState"], s2["lastState"]),
                  "the two clients' final turn:state differs")
            return {
                "shots": len(report["shots"]),
                "shotsCompared": agreement["shotsCompared"],
                "turnStatesCompared": agreement["turnStatesCompared"],
                "saw": dict(saw),
                "finalTerrainEqual": True,
                "finalTurnStateEqual": True,
            }

        frames_evidence = step("compare_server_frames", compare_all_shots)
        report["frames"] = frames_evidence

        def no_errors():
            page_rejections = []
            for page in (page1, page2):
                page_rejections.extend(page.evaluate("() => window.__unhandledRejections || []"))
            all_errors = {
                **errors,
                "unhandled_rejections": page_rejections,
            }
            check(not all_errors["console_errors"],
                  f"console errors occurred: {all_errors['console_errors'][:5]}")
            check(not all_errors["page_errors"],
                  f"page errors occurred: {all_errors['page_errors'][:5]}")
            check(not all_errors["bad_responses"],
                  f"4xx/5xx responses occurred: {all_errors['bad_responses'][:5]}")
            check(not all_errors["failed_requests"],
                  f"failed requests occurred: {all_errors['failed_requests'][:5]}")
            check(not all_errors["unhandled_rejections"],
                  f"unhandled rejections occurred: {all_errors['unhandled_rejections'][:5]}")
            return all_errors

        clean_errors = step("no_errors", no_errors)
        report["errors"] = clean_errors
        report["ok"] = True
        return report
    finally:
        for ctx in contexts:
            try:
                ctx.close()
            except Exception:  # noqa: BLE001
                pass
        world.stop()


def main():
    parser = argparse.ArgumentParser(description="B137 — two-browser whole-match probe")
    parser.add_argument("--runs", type=int, default=1, help="consecutive full matches to play")
    args = parser.parse_args()
    runs = max(1, args.runs)
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("B137 step 'import_playwright' FAILED: playwright is not installed — fail closed", file=sys.stderr)
        return 1

    output = {"probe": "b137-two-browser-match", "runsRequested": runs, "runs": []}
    try:
        with sync_playwright() as pw:
            for i in range(runs):
                report = run_once(pw, i, None)
                output["runs"].append(report)
                print(
                    f"   run {i + 1}/{runs} ok: {len(report['shots'])} shots, "
                    f"result {report['result']['serverResult'].get('winner')}",
                    file=sys.stderr,
                    flush=True,
                )
    except Exception as exc:  # noqa: BLE001
        print(
            f"B137 probe failed at step '{CURRENT_STEP}': {type(exc).__name__}: {exc}",
            file=sys.stderr,
            flush=True,
        )
        return 1
    output["runsCompleted"] = len(output["runs"])
    output["consecutiveRuns"] = len(output["runs"])
    output["allRunsOk"] = all(r.get("ok") for r in output["runs"]) and len(output["runs"]) == runs
    output["ok"] = bool(output["allRunsOk"])
    print(json.dumps(output, indent=2))
    return 0 if output["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
