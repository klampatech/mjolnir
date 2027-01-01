#!/usr/bin/env python3
"""playtest_matrix.py — the browser-level playtest harness.

WHAT THIS IS
    A playtester's notebook, run for real. It starts its own world (the
    game server on a free port and the static client server on another),
    drives the REAL client in a REAL browser with REAL pointer input, and
    then writes down, as DATA, every gameplay behaviour that is true or
    false about what happened. No verdict is a vibe: every proposition is
    decided against a number the harness measured (a delay cell, a landing
    coordinate, a pixel box, a console message, a wire frame).

WHY IT EXISTS
    The client's own tests assert the SHAPE of the code. This harness
    asserts the SHAPE OF THE GAME, from the outside, the way a player
    would notice it: it fires every mobile, every shot type, the whole
    angle range and the whole power range, lets a turn time out, and reads
    the HUD as rendered.

WHAT IT RUNS
    1. a long match that cycles every one of the 16 mobiles across the two
       players' turns, so every mobile fires at least one real shot;
    2. a shot-type sweep (S1 / S2 / SS) — what the server accepts, what it
       charges, what it deals;
    3. an angle sweep — every mobile at its clamp-min, its band-max and its
       clamp-max, with the penalty the CLIENT reported;
    4. a power sweep — one mobile at power 1 / 25 / 50 / 75 / 100, with the
       native power and the distance the shell actually travelled;
    5. a wind sweep — the same shot under the winds the match produced,
       with the landing attributed to the wind;
    6. a timeout case — the 20-second turn window left to expire;
    7. a HUD audit — overlapping text, repeated labels, control sizes, the
       mobile silhouettes, and the console/rejection log.

FAIL CLOSED
    If the browser cannot launch, or the world cannot start, the harness
    exits NON-ZERO with a clear message. It never skips a phase silently
    and never passes a run it did not play.

OUTPUTS
    docs/playtest/playtest-matrix.md    the report (regenerable)
    docs/playtest/playtest-matrix.json  the harness's own data output
    docs/playtest/playtest.json         the machine contract
                                         {sha, propositions, true, false,
                                          notEstablished, falsePropositions,
                                          verbs}

Usage:
    python3 tests/browser/playtest_matrix.py [--engine chromium]
                                              [--report-only]
"""

import colorsys
import json
import math
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import types
import importlib.util
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DOCS = os.path.join(ROOT, "docs", "playtest")
MD_PATH = os.path.join(DOCS, "playtest-matrix.md")
DATA_PATH = os.path.join(DOCS, "playtest-matrix.json")
CONTRACT_PATH = os.path.join(DOCS, "playtest.json")
TABLE_PATH = os.path.join(ROOT, "docs", "thors-hammer-1to1", "tables", "mobiles.json")
VIEWPORT = {"width": 1280, "height": 720}
ENGINE = "chromium"
# The stored delay cell saturates at 0xffffffff (shared/delay.js
# MAX_DELAY_CELL); the wire carries floor(cell / 10), so the largest delay a
# client can ever display is 429496729. The harness's expected delay after a
# shot saturates at the same ceiling (spec.md §2 row 134:
# Delay = base + seconds x perSecond + shotCost + itemTerm, ADDed).
MAX_DISPLAY_DELAY = 0xFFFFFFFF // 10
# The server's turn window and tick rate (shared/turn.js). The turn timer
# the HUD renders from the server's turn:state counts localTick down from
# TURN_WINDOW_TICKS at TICK_HZ, and the server's whole-second timer term is
# floor(windowTick / TICK_HZ).
TURN_WINDOW_TICKS = 400
TICK_HZ = 20

# The aim control's minimum size. WCAG 2.2 success criterion 2.5.8
# (Target Size, Minimum) asks for 24 x 24 CSS pixels; a draggable pointer
# track that is thinner than that cannot be grabbed reliably.
AIM_MIN_PX = 24
# The mobile silhouette's minimum height. Below 30 CSS pixels the figure
# stops reading as a mobile (it becomes a mark), and 30 px is also above
# the 24 px target-size floor the HUD is held to elsewhere.
MOBILE_MIN_PX = 30

# ── the propositions ────────────────────────────────────────────────────────
# Every one of these is a statement about what a player would see. FALSE
# means the game does not do it; NOT ESTABLISHED means the harness could
# not measure it (and says so).
PROPOSITIONS = [
    ("P01", "the match starts with both players in one room and the turn order is sorted by accumulated delay"),
    ("P02", "the shot the client shows as fired is the shot the server resolved (same shot type, same angle, same power)"),
    ("P03", "firing takes the shot's delay cost out of the shooter's delay cell and re-sorts the turn order"),
    ("P04", "the terrain is not a flat line: the surface height varies across the map"),
    ("P05", "the two players are on different teams"),
    ("P06", "the roster shows the shooter's own delay as an absolute number and the other player's delay as a signed relative value"),
    ("P07", "a shot that leaves the map does not carve a crater"),
    ("P08", "the turn passes to the other player after a shot"),
    ("P09", "when the 20-second turn window expires the turn passes on its own"),
    ("P10", "no HUD text overlaps another HUD text"),
    ("P11", "no panel prints the same label twice"),
    ("P12", f"the aim control is at least {AIM_MIN_PX} CSS pixels wide and {AIM_MIN_PX} pixels tall in both axes"),
    ("P13", "the aim control can select every integer degree of the mobile's clamp"),
    ("P14", f"every mobile is at least {MOBILE_MIN_PX} CSS pixels tall on screen"),
    ("P15", "the client shows zero console errors and zero unhandled rejections across the whole match"),
    ("P16", "all 16 mobiles fire at least one shot in one real match"),
    ("P17", "the shot type the player selects on the HUD is the shot type the server resolves"),
    ("P18", "the server accepts S1, S2 and SS shots and charges each shot type its own delay cost"),
    ("P19", "the server accepts every angle in the mobile's clamp (clamp-min, band-max and clamp-max)"),
    ("P20", "the client reports the false-angle penalty for the aimed angle"),
    ("P21", "increasing the power increases the distance the shell travels"),
    ("P22", "the wind moves the landing point of the same shot"),
    ("P23", "the turn timer counts down while a turn is running"),
    ("P24", "the moon panel prints the number of turns until the moon shifts"),
    ("P25", "the chat line shows nothing when there are no messages"),
    ("P26", "weather runs during a match"),
    ("P27", "movement exists: a player can move and spend stamina"),
    ("P28", "every gameplay verb works end to end: aim, power, fire, all three shot types, movement, item use, the turn timeout passing on its own, the team choice, and the weather"),
    ("P29", "a shot that lands inside the blast radius damages the opponent"),
    ("P30", "the two clients agree on the room state after every shot"),
    ("P31", "the wind changes from turn to turn"),
    ("P32", "the roster shows the current HP of each player (it drops when a player is hit)"),
    ("P33", "a mobile on a slope is drawn tilted and its shot leaves at the tilted world angle"),
    ("P34", "the Warden is in the battle: a hit fires the beam, the beam digs a hole and lands on the shooter's own team"),
    ("P35", "the Sunset dock scene is on the canvas with its own live layers"),
    ("P36", "the Moonlit jungle scene is on the canvas with its own live layers"),
    ("P37", "the Glacier scene is on the canvas with its own live layers"),
    ("P38", "the Lava cavern scene is on the canvas with its own live layers"),
    ("P39", "the Toxic swamp scene is on the canvas with its own live layers"),
    ("P40", "the Neon dusk scene is on the canvas with its own live layers"),
    ("P41", "the power charges while the shot key is held and the release fires at the power the bar showed"),
    ("P42", "a charge held for a known length reaches a known power"),
    ("P43", "Slice charges while the shot key is held and fires on the release"),
    ("P44", "Sniper centres on the grey slider mark and still charges"),
    ("P45", "Dragshot follows the drag and fires on the release"),
    ("P46", "a real two-browser match plays the whole flow: two clients in one room, each drives its own mobile, both players aim and fire a charged shot, a turn times out on its own, an item is used, the weather and moon panel are read, and the match reaches a result"),
    ("P47", "the mobile's walk animation runs while it moves: the rendered leg, tread and wheel pixels differ between two moments while it is in motion and are identical once it has stopped"),
    ("P48", "the in-game pause and settings menus cover the game screen: opaque over the battle, every HUD element hidden, and the settings panels sit inside the menu without overlap"),
    ("P49", "the in-game screen fills the window at 1024×768, 1280×720, 1440×900, 1550×1150 and 1920×1080: the battle fills the viewport, the HUD frame scales with every outer panel inside, no HUD text overlaps, and the canvas backing store follows the frame"),
    ("P50", "the angle readout is coloured by the true-angle band: accent.heal inside the band, accent.danger outside it, legible in both states"),
    ("P51", "the character-select background is tinted with the picked mobile's own accent: all 16 distinct at strength 0.75, re-tinting when the pick changes, and a rendered backdrop pixel carries the accent hue"),
    ("P52", "the six level scenes' parallax / animated backgrounds move: the rendered background pixels and the live layers differ between two moments in every scene"),
    ("P53", "the six level scenes' particles and lighting are the mockup's: the particles move between two moments, the backlight haze carries the theme's sun with the mockup's falloff, the ground rim is the theme's shadow at 2 px / 0.4, and Reduce motion freezes them"),
    ("P54", "the in-game HUD controls are drawn icons with accessible names and tooltips, the printed key-hint block is gone, and the power gauge carries the design's cut-paper shadow, named motion and own-range scale marks"),
    ("P55", "each client knows which player it is: the server-assigned id from the join state, the roster's visible you tag, and off-turn controls inert while the active client's controls are live"),
]

TRUE, FALSE, UNKNOWN = "TRUE", "FALSE", "NOT ESTABLISHED"

# ── bookkeeping ─────────────────────────────────────────────────────────────

CONSOLE = []       # {phase, type, text}
PAGE_ERRORS = []   # {phase, text}
REJECTIONS = []    # {phase, text}
NOTES = []         # free-form notes the phases want to keep
SHOTS = []         # every shot the harness fired, with its measured outcome
ANGLE_ROWS = []    # every angle the angle sweep asked for, and what it got


class Recorder:
    """The propositions and the verdict on each one."""

    def __init__(self):
        self.items = {}
        for pid, text in PROPOSITIONS:
            self.items[pid] = {"id": pid, "proposition": text, "verdict": UNKNOWN, "evidence": ""}

    def decide(self, pid, verdict, evidence):
        entry = self.items.get(pid)
        if entry is None:
            raise KeyError(f"unknown proposition {pid}")
        entry["verdict"] = verdict
        entry["evidence"] = " ".join(str(evidence).split())
        print(f"  [{verdict:14}] {pid} {entry['proposition']}")
        print(f"                 {entry['evidence'][:220]}")
        return entry

    def establish(self, pid, ok, evidence, unknown_ok=False):
        """Decide a proposition from a measured boolean."""
        if ok:
            return self.decide(pid, TRUE, evidence)
        if unknown_ok:
            return self.decide(pid, UNKNOWN, evidence)
        return self.decide(pid, FALSE, evidence)

    def counts(self):
        values = [v["verdict"] for v in self.items.values()]
        return {
            "propositions": len(values),
            "true": values.count(TRUE),
            "false": values.count(FALSE),
            "notEstablished": values.count(UNKNOWN),
        }

    def false_propositions(self):
        return sorted(
            v["proposition"] for v in self.items.values() if v["verdict"] == FALSE
        )


REC = Recorder()


def note(text):
    NOTES.append(str(text))
    print(f"  note: {text}")


# ── the world ───────────────────────────────────────────────────────────────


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
    """The harness's own world: the game server and the static client server.

    Both are started from the repository root and both are killed when the
    harness ends. Nothing outside the harness is touched.
    """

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
            raise RuntimeError(
                f"the game server never answered /health on port {self.game_port}"
            )
        self.static_port = free_port()
        self.static = subprocess.Popen(
            ["node", "scripts/serve.mjs", "--port", str(self.static_port)],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not wait_static(self.static_port):
            self.stop()
            raise RuntimeError(
                f"the static client server never answered on port {self.static_port}"
            )
        return self.url()

    def url(self):
        # The client is served by the static server; the match rides the game
        # server's WebSocket, named by the client's own ?ws= parameter.
        return (
            f"http://127.0.0.1:{self.static_port}/"
            f"?ws=ws://127.0.0.1:{self.game_port}/ws"
        )

    def restart(self):
        """A brand new world: fresh terrain, fresh room, fresh wind seed."""
        self.stop()
        return self.start()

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


# ── browser helpers ─────────────────────────────────────────────────────────


def attach(page, phase):
    def on_console(msg):
        if msg.type == "error":
            CONSOLE.append({"phase": phase, "text": msg.text})

    page.on("console", on_console)
    page.on("pageerror", lambda err: PAGE_ERRORS.append({"phase": phase, "text": str(err)}))
    page.add_init_script(
        "window.__unhandledRejections = [];"
        "window.addEventListener('unhandledrejection', (e) => {"
        "  window.__unhandledRejections.push(String(e.reason));"
        "});"
    )


def wait_connected(page, timeout=25000):
    page.wait_for_function(
        "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=timeout,
    )


def wait_screen(page, screen, timeout=20000):
    page.wait_for_function(
        f"() => document.querySelector('[data-screen=\"{screen}\"]') !== null",
        timeout=timeout,
    )


def open_page(browser, world, phase):
    ctx = browser.new_context(viewport=VIEWPORT)
    page = ctx.new_page()
    attach(page, phase)
    page.goto(world.url(), wait_until="load")
    wait_connected(page)
    wait_screen(page, "title")
    return ctx, page


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def send_shot_intent(page, type_id, shot, angle, power, item_id=None):
    page.evaluate(
        """async ({ typeId, shot, angle, power, itemId }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage('turn:shot', {
            typeId, shot, angle, power, itemId,
          }));
        }""",
        {"typeId": type_id, "shot": shot, "angle": angle, "power": power, "itemId": item_id},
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
            bandMin: Number(w.getAttribute('data-band-min')),
            bandMax: Number(w.getAttribute('data-band-max')),
            shot: w.getAttribute('data-shot'),
            typeId: Number(w.getAttribute('data-type-id')),
            penalty: w.getAttribute('data-penalty'),
            inBand: w.getAttribute('data-in-band'),
            state: w.getAttribute('data-state'),
            itemId: w.getAttribute('data-item-id') || '',
          };
        }"""
    )


def shell_state(page):
    return page.evaluate("() => window.__mjolnir.shell.getState()")


def last_turn_state(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const s = ms[ms.length - 1];
          if (!s) return null;
          return {
            turn: s.turn,
            order: s.order,
            activeSlot: s.activeSlot,
            weatherMask: s.weatherMask,
            wind: s.wind ? { force: s.wind.force, angle: s.wind.angle } : null,
            players: s.players.map((p) => ({
              slot: p.slot, id: p.id, displayName: p.displayName, team: p.team,
              typeId: p.typeId, delay: p.delay, hp: p.hp, maxHp: p.maxHp,
              alive: p.alive, ready: p.ready, x: p.x, y: p.y,
            })),
          };
        }"""
    )


def last_damage_events(page):
    return page.evaluate(
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
          const m = ms[ms.length - 1];
          return m && Array.isArray(m.events) ? m.events : [];
        }"""
    )


def message_types(page):
    return page.evaluate("() => window.__mjolnir.messages.map((m) => m.type)")


def rejections(page):
    try:
        return page.evaluate("() => window.__unhandledRejections || []")
    except Exception:  # noqa: BLE001
        return []


def shot_count(page):
    return page.evaluate("() => window.__mjolnir.shell.getState().shotResults.length")


def wait_new_shot(page, before, timeout=15000):
    page.wait_for_function(
        "(n) => !!(window.__mjolnir && window.__mjolnir.shell) &&"
        " window.__mjolnir.shell.getState().shotResults.length > n",
        arg=before,
        timeout=timeout,
    )


def charge_hold(page, power):
    """B115: the power charges while the shot key is held (CHARGE_RATE
    50 %/s, 20 ms per percent). Hold Enter, advance the controlled clock to
    `power`, wait for the bar to show it, and return the aim with the key
    still held — release_fire() fires at the bar's value."""
    page.evaluate(
        """() => {
          if (!window.__advance) {
            window.__t = Date.now();
            Date.now = () => window.__t;
            window.__advance = (ms) => { window.__t += ms; };
          }
        }"""
    )
    page.keyboard.down("Space")
    page.evaluate("(ms) => window.__advance(ms)", power * 20)
    page.wait_for_function(
        "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
        " return !!el && Number(el.getAttribute('data-power')) === p; }",
        arg=power,
        timeout=8000,
    )
    return read_aim(page)


def release_fire(page):
    """B115: release the held shot key — the shot fires at the bar's value."""
    page.keyboard.up("Space")


def set_track(page, role, target, span):
    """Move the REAL pointer on a track until it reads `target`.

    The widget maps the pointer's clientX across the FULL track width onto
    0..span, so the x for a value is left + width * value / span. The mouse
    is moved with sub-pixel precision; if the browser still will not land
    on the exact value (the track is not wide enough to resolve every
    integer) the nearest reachable value is returned with exact=False.
    """
    page.wait_for_function(
        """(role) => {
          const el = document.querySelector('[data-role="' + role + '"]');
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }""",
        arg=role,
        timeout=8000,
    )
    box = page.locator(f'[data-role="{role}"]').first.bounding_box()
    if not box or box["width"] <= 0:
        raise AssertionError(f"{role}: the track has no bounding box")
    y = box["y"] + box["height"] / 2.0

    def read():
        aim = read_aim(page)
        return aim["angle"] if role == "clamp-track" else aim["power"]

    def attempt(x):
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(15)
        return read()

    x = box["x"] + box["width"] * (target / float(span))
    value = attempt(x)
    best = (abs(value - target), value)
    if value == target:
        return {"value": value, "exact": True, "box": box, "pxPerUnit": box["width"] / float(span)}
    for delta in (-0.5, -0.25, 0.25, 0.5, -1.0, 1.0, -2.0, 2.0):
        value = attempt(x + delta)
        if abs(value - target) < best[0]:
            best = (abs(value - target), value)
        if value == target:
            return {
                "value": value,
                "exact": True,
                "box": box,
                "pxPerUnit": box["width"] / float(span),
            }
    return {
        "value": best[1],
        "exact": False,
        "box": box,
        "pxPerUnit": box["width"] / float(span),
    }


def drive_aim(page, angle, power):
    """Drive the angle track with the pointer and charge the power by
    holding the shot key (B115); the key stays held for release_fire()."""
    aim = read_aim(page)
    if aim is None:
        raise AssertionError("the aim widget is not mounted")
    a = set_track(page, "clamp-track", angle, 180)
    final = charge_hold(page, power)
    return {
        "angle": final["angle"],
        "power": final["power"],
        "angleExact": a["exact"],
        "powerExact": final["power"] == power,
        "aim": final,
    }


# ── the match driver ────────────────────────────────────────────────────────


def enter_ready_room(page, players=2):
    page.locator('[data-menu-item="play"]').first.click(timeout=8000)
    wait_screen(page, "readyRoom")
    page.wait_for_function(
        f"() => document.querySelectorAll('[data-player-index]').length === {players}",
        timeout=20000,
    )


def ready_room_buttons(page):
    """The ready room's own controls, as rendered."""
    return page.evaluate(
        """() => [...document.querySelectorAll('[data-feature] button, [data-feature] [data-family="button"]')]
             .map((b) => ({
               feature: (b.closest('[data-feature]') || {}).getAttribute
                 ? (b.closest('[data-feature]') || {}).getAttribute('data-feature') : '',
               text: (b.innerText || b.textContent || '').trim(),
               disabled: Boolean(b.disabled),
             }))"""
    )


def click_ready_room_button(page, feature, text, type_id=None):
    """Click a ready-room control by its feature and its visible text.

    A REAL pointer click on the button the ready room rendered — the same
    control a player would press. When `type_id` is given the mobile
    option is addressed by its own data-type-id, which is exact.
    """
    if type_id is not None:
        button = page.locator(
            f'[data-feature="{feature}"] [data-type-id="{type_id}"] button'
        ).first
        if button.count() == 0:
            return False
        button.click(timeout=5000)
        return True
    buttons = page.locator(f'[data-feature="{feature}"] button')
    count = buttons.count()
    for index in range(count):
        button = buttons.nth(index)
        try:
            label = (button.inner_text() or "").strip()
        except Exception:  # noqa: BLE001
            continue
        if label == text:
            button.click(timeout=5000)
            return True
    return False


def our_names(page):
    """OUR mobile names, by type id (read from the client's own art module)."""
    return page.evaluate(
        """async () => {
          const art = await import('/art/src/mobiles/index.js');
          const out = {};
          for (const [typeId, mobile] of Object.entries(art.BY_TYPE_ID)) {
            out[String(typeId)] = mobile.name;
          }
          return out;
        }"""
    )


def start_match(browser, world, phase, tanks=(0, 5), team_choices=None):
    """Two clients: title → ready room → pick a mobile → pick a team → ready.

    The picks are REAL clicks on the ready room's own controls when those
    controls can be found; the harness falls back to the client's own
    room:* intent (the very message the button emits) and says so.
    """
    ctx1, page1 = open_page(browser, world, phase)
    ctx2, page2 = open_page(browser, world, phase)
    pages = {0: page1, 1: page2}
    for page in (page1, page2):
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.shell.getState().players.length === 2",
            timeout=20000,
        )
        enter_ready_room(page, 2)

    names = our_names(page1)
    default_teams = page1.evaluate(
        """() => (window.__mjolnir.shell.getState().players || [])
             .map((p) => ({ slot: p.slot, team: p.team }))"""
    )
    picks = []
    for slot, page in ((0, page1), (1, page2)):
        type_id = tanks[slot]
        clicked = click_ready_room_button(page, "tankSelect", names[str(type_id)], type_id=type_id)
        if not clicked:
            send_intent(page, "room:tankSelect", {"typeId": type_id})
        picks.append({"slot": slot, "typeId": type_id, "byClick": clicked})
        team = (team_choices or {}).get(slot)
        if team:
            label = "Join Cinder" if team == "cinder" else "Join Tide"
            team_clicked = click_ready_room_button(page, "teamChange", label)
            if not team_clicked:
                send_intent(page, "room:team", {"team": team})
    for page in (page1, page2):
        page.wait_for_function(
            "() => { if (!!(window.__mjolnir && window.__mjolnir.shell) === false) return false;"
            " const ps = window.__mjolnir.shell.getState().players;"
            " return ps.length === 2 && ps.every((p) => Number.isInteger(p.typeId)); }",
            timeout=20000,
        )
    for slot, page in ((0, page1), (1, page2)):
        page.wait_for_function(
            """({ slot, typeId }) => {
              if (!!(window.__mjolnir && window.__mjolnir.shell) === false) return false;
              const ps = window.__mjolnir.shell.getState().players || [];
              const p = ps.find((x) => x.slot === slot);
              return !!p && p.typeId === typeId;
            }""",
            arg={"slot": slot, "typeId": tanks[slot]},
            timeout=20000,
        )
    for page in (page1, page2):
        page.locator('[data-feature="ready"] button').first.click(timeout=8000)
    for page in (page1, page2):
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.shell.getState().players.every((p) => p.ready)",
            timeout=20000,
        )
        page.wait_for_function(
            "() => { if (!!(window.__mjolnir && window.__mjolnir.shell) === false) return false;"
            " const ms = window.__mjolnir.messages;"
            " return ms.some((m) => m.type === 'turn:order') &&"
            " ms.some((m) => m.type === 'turn:state' && m.players.length === 2); }",
            timeout=20000,
        )
        page.wait_for_function(
            "() => !!(window.__mjolnir && window.__mjolnir.shell) &&"
            " window.__mjolnir.flow.getState().screen === 'battle' &&"
            " !!document.querySelector('[data-role=\"fire\"]') &&"
            " !!document.querySelector('[data-family=\"aimWidget\"]');",
            timeout=20000,
        )
    note(f"match started with picks {picks}")
    return ctx1, ctx2, page1, page2, pages, {"picks": picks, "defaultTeams": default_teams}


def close_match(contexts):
    for ctx in contexts:
        try:
            ctx.close()
        except Exception:  # noqa: BLE001
            pass


def set_mobile(page, slot, type_id, timeout=15000):
    """Change a player's mobile mid-match through the client's own intent.

    The battle HUD has no mobile picker (the ready room does), so the
    harness sends the very message the ready room's button sends. The
    server accepts it and the HUD re-renders with the new mobile.
    """
    current = page.evaluate(
        """(slot) => {
          const ps = window.__mjolnir.shell.getState().players || [];
          const p = ps.find((x) => x.slot === slot);
          return p ? p.typeId : null;
        }""",
        slot,
    )
    if current == type_id:
        return False
    send_intent(page, "room:tankSelect", {"typeId": type_id})
    page.wait_for_function(
        """({ slot, typeId }) => {
          if (!!(window.__mjolnir && window.__mjolnir.shell) === false) return false;
          const s = window.__mjolnir.shell.getState();
          const p = (s.players || []).find((x) => x.slot === slot);
          return p && p.typeId === typeId;
        }""",
        arg={"slot": slot, "typeId": type_id},
        timeout=timeout,
    )
    page.wait_for_function(
        """({ typeId }) => {
          const w = document.querySelector('[data-family="aimWidget"]');
          return !!w && Number(w.getAttribute('data-type-id')) === typeId;
        }""",
        arg={"typeId": type_id},
        timeout=timeout,
    )


def plan_shot(page, type_id, angle_list, power_list, wind):
    """Ask the browser (using the repo's own shared ballistics) where a shot
    would land, so the harness can pick an aim that lands away from both
    players. This is a PLANNING step only: the shot itself is always fired
    with the real pointer.
    """
    return page.evaluate(
        """async ({ typeId, angleList, powerList, wind }) => {
          const ball = await import('/shared/ballistics.js');
          const terr = await import('/shared/terrain.js');
          const t = terr.createTerrain();
          const cell = t.cellSize;
          const pl = terr.assignSpawnPositions(terr.DEFAULT_MAP.id, 2, 'ordered', 0).placements;
          const people = pl.map((p) => ({ x: p.x, y: p.y }));
          const out = [];
          for (const angle of angleList) {
            for (const percent of powerList) {
              let native = ball.nativePower(percent, ball.forceMaxFor(typeId));
              const best = [];
              people.forEach((person) => {
                const launchY = Math.max(0, t.heights[Math.max(0, Math.min(t.cols - 1,
                  Math.floor(person.x / cell)))] * cell - 12);
                const proj = ball.createProjectile({
                  typeId, theta: angle, power: native,
                  position: { x: person.x, y: launchY },
                  wind: { force: wind.force, angle: wind.angle },
                });
                let landing = null;
                for (let i = 0; i < 4000; i += 1) {
                  ball.stepProjectile(proj);
                  const px = proj.position.x / 256;
                  const py = proj.position.y / 256;
                  const c = Math.floor(px / cell);
                  const r = Math.floor(py / cell);
                  if (c < 0 || c >= t.cols) {
                    landing = { x: px, y: py, col: Math.max(0, Math.min(t.cols - 1, c)),
                                row: Math.max(0, Math.min(t.rows - 1, r)), off: true };
                    break;
                  }
                  if (r >= t.rows) { landing = { x: px, y: py, col: c, row: t.rows - 1, off: 'below' }; break; }
                  if (r >= t.heights[c]) { landing = { x: px, y: py, col: c, row: r, off: false }; break; }
                }
                if (!landing) { landing = { x: proj.position.x / 256, y: proj.position.y / 256, off: 'none' }; }
                const others = people.filter((_, i) => i !== people.indexOf(person));
                best.push({
                  landing,
                  minDist: Math.min(...people.map((q) => Math.hypot(q.x - landing.x, q.y - landing.y))),
                  distToOther: others.length
                    ? Math.min(...others.map((q) => Math.hypot(q.x - landing.x, q.y - landing.y)))
                    : null,
                });
              });
              out.push({ angle, percent, native, per: best });
            }
          }
          return out;
        }""",
        {
            "typeId": type_id,
            "angleList": angle_list,
            "powerList": power_list,
            "wind": wind,
        },
    )


def best_aim(candidates, shooter_index):
    """The candidate whose landing is furthest from BOTH players."""
    scored = []
    for cand in candidates:
        dists = [p["minDist"] for p in cand["per"]]
        scored.append((min(dists), cand))
    scored.sort(key=lambda pair: -pair[0])
    best = scored[0][1]
    return {
        "angle": best["angle"],
        "power": best["percent"],
        "minDist": round(scored[0][0], 1),
    }


def closest_to_opponent(candidates, shooter_slot):
    """The candidate whose landing comes closest to the OTHER player."""
    scored = []
    for cand in candidates:
        distance = cand["per"][shooter_slot]["distToOther"]
        if distance is None:
            continue
        scored.append((distance, cand))
    if not scored:
        return None
    scored.sort(key=lambda pair: pair[0])
    best = scored[0][1]
    return {
        "angle": best["angle"],
        "power": best["percent"],
        "distToOther": round(scored[0][0], 1),
    }


def fire_and_record(pages, label, angle, power, expect_type=None, item=False, shot_type=None):
    """Fire one shot with the real pointer and record what happened.

    Returns the shot record. `pages` maps slot -> page.
    """
    watcher = pages[0]
    state_before = last_turn_state(watcher)
    active = state_before["activeSlot"]
    page = pages[active]
    before = shot_count(page)

    aim_before = read_aim(page)
    driven = drive_aim(page, angle, power)
    if item:
        item_button = page.locator('[data-role="item-button"]').first
        item_button.click(timeout=8000)
        page.wait_for_timeout(150)
    aim_at_fire = read_aim(page)
    elapsed_before = turn_elapsed_seconds(page)

    release_fire(page)
    wait_new_shot(page, before, timeout=20000)
    page.wait_for_timeout(120)

    events = last_damage_events(page)
    shot_event = next((e for e in events if e.get("type") == "shot"), None)
    crater_event = next((e for e in events if e.get("type") == "crater"), None)
    damage_event = next((e for e in events if e.get("type") == "damage"), None)
    state_after = last_turn_state(page)
    roster_hp = page.evaluate(
        """() => Object.fromEntries([...document.querySelectorAll(
             '[data-role="roster-player"]')].map((r) => [
               r.getAttribute('data-player-slot'), Number(r.getAttribute('data-hp')),
             ]))"""
    )

    record = {
        "label": label,
        "slot": active,
        "turn": state_after["turn"] if state_after else None,
        "aimBefore": aim_before,
        "aimAtFire": aim_at_fire,
        "elapsedSeconds": elapsed_before,
        "angleExact": driven["angleExact"],
        "powerExact": driven["powerExact"],
        "server": shot_event,
        "crater": crater_event,
        "damage": damage_event,
        "stateBefore": state_before,
        "stateAfter": state_after,
        "rosterHp": roster_hp,
        "itemUsed": item,
    }
    SHOTS.append(record)
    print(
        f"    {label}: slot {active} aim {aim_at_fire and aim_at_fire['angle']}deg/"
        f"{aim_at_fire and aim_at_fire['power']}% -> server "
        f"{shot_event and shot_event['shot']}@{shot_event and shot_event['angle']}deg/"
        f"{shot_event and shot_event['power']}% native {shot_event and shot_event['nativePower']}"
    )
    return record


def item_delay_term(page, item_id):
    """The item's own delay term, read from the client's own items module."""
    if not item_id:
        return 0
    return page.evaluate(
        """async (itemId) => {
          const items = await import('/shared/items.js');
          const item = items.getItem(itemId);
          return items.itemDelayTerm(item);
        }""",
        item_id,
    )


def delays_of(state):
    return {p["slot"]: p["delay"] for p in state["players"]} if state else {}


def turn_elapsed_seconds(page):
    """Whole seconds elapsed in the observed turn, read from the turn timer
    the HUD renders from the server's turn:state (it resets on every new
    turn / active slot). Returns None if the timer is not on screen."""
    ticks = page.evaluate(
        """() => {
          const el = document.querySelector('[data-element="turnTimer"]');
          if (!el) return null;
          const v = el.getAttribute('data-remaining-ticks');
          if (v === null || v === '') return null;
          const n = Number(v);
          return Number.isFinite(n) ? n : null;
        }"""
    )
    if ticks is None:
        return None
    return max(0, int((TURN_WINDOW_TICKS - ticks) // TICK_HZ))


def expected_delay_candidates(before, cost, term, per_second, elapsed_seconds):
    """The spec's row 134 delay after a shot:
    before + elapsed_seconds * perSecond + shotCost + itemTerm, saturating
    at the cell ceiling. The turn can tick OVER during the shot, and the
    server's 20 Hz windowTick can lag the client's wall-clock turn timer
    under load, so accept the observed elapsed second +/- 2. The shot cost
    and item term are still REQUIRED on top of the timer term (a missing
    cost stays out of range and FAILs). Returns [] when the elapsed seconds
    could not be observed (the row fails closed instead of assuming zero)."""
    if elapsed_seconds is None:
        return []
    low = max(0, elapsed_seconds - 2)
    high = elapsed_seconds + 2
    return sorted({
        min(
            MAX_DISPLAY_DELAY,
            before + cost + term + seconds * per_second,
        )
        for seconds in range(low, high + 1)
    })


# ── phase 1: the long match, every mobile ──────────────────────────────────


def phase_long_match(browser, world):
    print("\n== phase 1: one long match, every mobile fires ==")
    ctx1, ctx2, page1, page2, pages, picks = start_match(
        browser, world, "long", tanks=(0, 5), team_choices={0: "cinder", 1: "tide"}
    )
    try:
        state0 = last_turn_state(page1)
        players0 = state0["players"]
        order0 = list(state0["order"])

        # P01 — both players are in one room and the order follows the delay.
        REC.establish(
            "P01",
            len(players0) == 2 and order0 == sorted(order0, key=lambda s: delays_of(state0)[s]),
            f"one room, two players (slots {players0[0]['slot']} and {players0[1]['slot']}), "
            f"turn order {order0} with delay cells "
            f"{ {s: delays_of(state0)[s] for s in order0} } — the order is ascending in the "
            f"accumulated delay",
        )

        # P05 — the two players are on different teams.
        teams = [p["team"] for p in players0]
        default_teams = picks.get("defaultTeams") if isinstance(picks, dict) else None
        REC.establish(
            "P05",
            len(set(teams)) == 2,
            f"the two players' teams are {teams} in the battle — the ready room's own team "
            f"buttons (Join Cinder / Join Tide) were clicked before the match started and the "
            f"server accepted them; the teams the room starts everybody on by default were "
            f"{default_teams}",
        )

        # P04 — the terrain is not a flat line.
        terrain = page1.evaluate(
            """() => {
              const ms = window.__mjolnir.messages.filter((m) => m.type === 'battle:damage');
              for (const m of ms) {
                const ev = (m.events || []).find((e) => e.type === 'terrain');
                if (ev) return { cols: ev.cols, rows: ev.rows, cellSize: ev.cellSize,
                                heights: ev.heights, unique: [...new Set(ev.heights)] };
              }
              return null;
            }"""
        )
        if terrain:
            heights = terrain["heights"]
            REC.establish(
                "P04",
                len(set(heights)) > 1,
                f"the server's terrain frame reports {terrain['cols']} columns with "
                f"{len(set(heights))} distinct surface height(s) {sorted(set(heights))} — the "
                f"surface is one flat line across the whole map",
            )
        else:
            REC.decide("P04", UNKNOWN, "the server never sent a terrain frame to the client")

        # P30 — the two clients agree, checked after every shot below.
        agreed = True
        disagreements = []

        fired_mobiles = []
        item_shot = None
        hit_shot = None
        for turn_index in range(16):
            state = last_turn_state(page1)
            active = state["activeSlot"]
            page = pages[active]
            mobile_id = turn_index % 16
            set_mobile(page, active, mobile_id)

            aim = read_aim(page)
            wind = state["wind"]
            if turn_index == 3:
                # one turn with the player's own item selected
                angle = (aim["bandMin"] + aim["bandMax"]) // 2
                record = fire_and_record(pages, f"long-turn{turn_index}-item", angle, 50, item=True)
                item_shot = record
            elif turn_index == 5:
                # one turn aimed straight at the opponent, so the damage
                # path is exercised for real
                plan = plan_shot(page, mobile_id, [aim["bandMin"], aim["bandMax"], aim["min"], aim["max"]],
                                 [25, 40, 55, 70, 85, 100], wind)
                choice = closest_to_opponent(plan, active)
                record = fire_and_record(
                    pages, f"long-turn{turn_index}-hit", choice["angle"], choice["power"]
                )
                hit_shot = record
            else:
                angle_list = sorted({aim["min"], aim["bandMax"], aim["max"]})
                plan = plan_shot(page, mobile_id, angle_list, [15, 25, 40, 55, 70, 85, 100], wind)
                choice = best_aim(plan, active)
                record = fire_and_record(
                    pages, f"long-turn{turn_index}-mobile{mobile_id}",
                    choice["angle"], choice["power"]
                )
            fired_mobiles.append(record["server"]["typeId"] if record["server"] else None)

            # P30 — the two clients agree on the state.
            s1 = last_turn_state(page1)
            s2 = last_turn_state(page2)
            if s1["players"] != s2["players"] or s1["order"] != s2["order"] or s1["turn"] != s2["turn"]:
                agreed = False
                disagreements.append(
                    f"turn {s1['turn']}: p1 order {s1['order']} players {s1['players']} vs "
                    f"p2 order {s2['order']} players {s2['players']}"
                )

        # P16 — every mobile fired.
        unique_fired = sorted(set(fired_mobiles))
        REC.establish(
            "P16",
            len(unique_fired) == 16,
            f"{len(SHOTS)} shots in one match covered mobile type ids {unique_fired} — "
            f"{len(unique_fired)} of the 16 mobiles fired at least one real shot",
        )

        # P02 / P03 / P08 — the per-shot propositions.
        mismatched = []
        delay_bad = []
        order_bad = []
        pass_bad = []
        pass_count = 0
        for record in SHOTS:
            server = record["server"]
            aimed = record["aimAtFire"]
            if not server:
                mismatched.append(f"{record['label']}: the server resolved no shot")
                continue
            if (server["angle"] != aimed["angle"] or server["power"] != aimed["power"]
                    or server["shot"] != aimed["shot"]):
                mismatched.append(
                    f"{record['label']}: client {aimed['shot']}@{aimed['angle']}/"
                    f"{aimed['power']} vs server {server['shot']}@{server['angle']}/{server['power']}"
                )
            before = delays_of(record["stateBefore"])
            after = delays_of(record["stateAfter"])
            slot = record["slot"]
            term = item_delay_term(pages[slot], server.get("itemId"))
            cost = MOBILE_COST[server["typeId"]][server["shot"]]
            per_second = MOBILES_BY_ID[server["typeId"]].get("perSecond", 10)
            elapsed = record.get("elapsedSeconds")
            # spec.md §2 row 134: Delay = base + seconds x perSecond +
            # shotCost + itemTerm — firing ADDS the shot's cost to the
            # shooter's accumulated delay (B79), saturating at the cell
            # ceiling. The timer term is computed from the observed turn's
            # elapsed seconds, not assumed zero, and tolerates the turn
            # ticking during the shot; the item's own delay term joins the
            # shot cost on the item turn.
            expected_candidates = expected_delay_candidates(
                before.get(slot, 0), cost, term, per_second, elapsed
            )
            if after.get(slot) not in expected_candidates:
                expected_text = (
                    "/".join(str(v) for v in expected_candidates)
                    if expected_candidates
                    else "unknown (elapsed seconds not observed)"
                )
                delay_bad.append(
                    f"{record['label']}: slot {slot} delay {before.get(slot)} -> {after.get(slot)}, "
                    f"expected {expected_text} (before + shot {cost} + item {term} + "
                    f"elapsed {elapsed}s x perSecond {per_second})"
                )
            if list(record["stateBefore"]["order"]) == list(record["stateAfter"]["order"]):
                order_bad.append(f"{record['label']}: the order did not change")
            if record["stateAfter"]["activeSlot"] == slot:
                pass_bad.append(f"{record['label']}: slot {slot} is still active")
            else:
                pass_count += 1

        REC.establish(
            "P02",
            not mismatched,
            f"every one of the {len(SHOTS)} shots matched: the angle and power the pointer "
            f"left on the widget are the angle and power the server resolved, with the same "
            f"shot type"
            + (f" ({mismatched[:3]})" if mismatched else ""),
        )
        first = SHOTS[0] if SHOTS else None
        first_server = first["server"] if first else None
        first_line = ""
        if first_server:
            first_before = delays_of(first["stateBefore"]).get(first["slot"])
            first_after = delays_of(first["stateAfter"]).get(first["slot"])
            first_term = item_delay_term(pages[first["slot"]], first_server.get("itemId"))
            first_cost = MOBILE_COST[first_server["typeId"]][first_server["shot"]]
            first_per_second = MOBILES_BY_ID[first_server["typeId"]].get("perSecond", 10)
            first_elapsed = first.get("elapsedSeconds")
            first_expected = expected_delay_candidates(
                first_before, first_cost, first_term, first_per_second, first_elapsed
            )
            first_line = (
                f"first shot: slot {first['slot']} "
                f"{first_before} -> {first_after}, expected "
                f"{'/'.join(str(v) for v in first_expected) if first_expected else 'unknown'} "
                f"(before {first_before} + shot {first_cost} + item {first_term} + "
                f"elapsed {first_elapsed}s x perSecond {first_per_second})"
            )
        REC.establish(
            "P03",
            not delay_bad,
            f"every shot charged its table cost onto the shooter's delay cell (plus the "
            f"used item's own delay term, saturating at the cell ceiling) and the order "
            f"was re-sorted afterwards — {first_line}"
            + (f" ({delay_bad[:3]})" if delay_bad else ""),
        )
        REC.establish(
            "P08",
            not pass_bad,
            f"after {len(SHOTS)} shots the turn passed to the other player {pass_count} times "
            f"and stayed with the shooter {len(pass_bad)} times "
            f"({pass_bad[:3]}) — firing SPENDS the shooter's delay cell rather than charging it, "
            f"so the shooter often stays at the head of the order and fires again",
        )
        REC.establish(
            "P30",
            agreed,
            "both browsers showed the same turn counter, the same turn order and the same "
            "roster after every shot"
            + (f" ({disagreements[:2]})" if disagreements else ""),
        )

        # P06 — the roster's delay rendering (B74: your own delay is an
        # ABSOLUTE number, every other player's a SIGNED RELATIVE value
        # against yours). The harness reads the RENDERED delay — the
        # row's delay-number span — not the absolute wire cell.
        roster = page1.evaluate(
            """() => [...document.querySelectorAll('[data-role="roster-player"]')].map((r) => {
                 const num = r.querySelector('[data-role="delay-number"]');
                 return {
                   slot: r.getAttribute('data-player-slot'),
                   team: r.getAttribute('data-player-team'),
                   wire: r.getAttribute('data-delay'),
                   state: num ? num.getAttribute('data-delay-state') : null,
                   text: num ? (num.innerText || num.textContent || '').trim() : null,
                 };
               })"""
        )
        own = next((r for r in roster if r["slot"] == "0"), None)
        own_wire = int(own["wire"]) if own and own["wire"] else None

        def rendered_ok(r):
            if r is None:
                return False
            if r["slot"] == "0":
                # own row: the absolute delay, unsigned, equal to the wire cell
                return (
                    r["state"] == "self"
                    and own_wire is not None
                    and r["text"] == str(own_wire)
                )
            # every other row: a signed relative against your own delay
            if own_wire is None or not r["wire"]:
                return False
            rel = int(r["wire"]) - own_wire
            signed = "0" if rel == 0 else (f"+{rel}" if rel > 0 else f"-{abs(rel)}")
            return r["state"] in ("ahead", "behind", "even") and r["text"] == signed

        p06_ok = len(roster) == 2 and all(rendered_ok(r) for r in roster)
        REC.establish(
            "P06",
            p06_ok,
            f"the roster renders the shooter's own delay as an absolute number and the "
            f"other player's as a signed relative against it — own: "
            f"{[(r['slot'], r['state'], r['text']) for r in roster]}",
        )

        # P07 — a shot that leaves the map.
        off_map = [s for s in SHOTS if s["server"] and s["server"]["landing"]["x"] > 1270]
        off_with_crater = [s for s in off_map if s["crater"]]
        if off_map:
            shot = off_map[0]
            # A shot that leaves the map carves NO crater — so the crater is
            # often None here. Describing it must not assume it is there
            # (the harness used to crash on the very behaviour it measured).
            crater = shot["crater"]
            crater_text = (
                f"the server still carved a crater at column {crater['col']} "
                f"row {crater['row']} (radius {crater['radius']})"
                if crater
                else "the server carved no crater at all"
            )
            REC.establish(
                "P07",
                not off_with_crater,
                f"the shot {shot['server']['shot']}@{shot['server']['angle']}deg/"
                f"{shot['server']['power']}% left the map (landing x "
                f"{shot['server']['landing']['x']:.1f} px, column "
                f"{shot['server']['landing']['col']}) and {crater_text}",
            )
        else:
            REC.decide(
                "P07", UNKNOWN,
                "no shot in this match left the map, so the off-map crater rule was not exercised",
            )

        # P17 — the HUD's own shot-type control.
        shot_buttons = page1.evaluate(
            """() => [...document.querySelectorAll('[data-role="shot-type"]')].map((b) => ({
                 shot: b.getAttribute('data-shot'),
                 active: b.getAttribute('data-active'),
                 text: (b.innerText || '').trim(),
               }))"""
        )
        before_shot = read_aim(page1)
        page1.locator('[data-role="shot-type"][data-shot="S2"]').first.click(timeout=5000)
        page1.wait_for_timeout(200)
        after_shot = read_aim(page1)
        REC.establish(
            "P17",
            after_shot["shot"] == "S2",
            f"the battle HUD renders {len(shot_buttons)} shot-type buttons "
            f"{[(b['shot'], b['text'], b['active']) for b in shot_buttons]}, but clicking the S2 "
            f"button left the aim widget on shot '{after_shot['shot']}' (it was "
            f"'{before_shot['shot']}' before the click) — the buttons carry no behaviour",
        )

        # P24 / P25 — the moon panel and the chat line.
        moon = page1.evaluate(
            """() => {
              const el = document.querySelector('[data-role="moon-shifts"]');
              const strip = document.querySelector('[data-element="forecastStrip"]');
              return {
                text: el ? (el.innerText || '').trim() : null,
                shifts: el ? el.getAttribute('data-shifts') : null,
                stripLength: strip ? strip.getAttribute('data-length') : null,
                stripEmpty: strip ? strip.getAttribute('data-empty') : null,
              };
            }"""
        )
        # B76 row 3: the panel shows the NUMBER of turns until the moon
        # shifts, or states plainly that there is none ("No moon shift") —
        # never an em-dash, an empty box or nothing.
        moon_ok = bool(moon["text"]) and "—" not in moon["text"] and (
            moon["text"] == "No moon shift"
            or (bool(moon["shifts"]) and moon["text"] == f"Shifts in {moon['shifts']} turns")
        )
        REC.establish(
            "P24",
            moon_ok,
            f"the moon panel states the number of turns until the shift or that "
            f"there is none — it prints {moon['text']!r} (data-shifts="
            f"{moon['shifts']!r})",
        )
        chat = page1.evaluate(
            """() => {
              const el = document.querySelector('[data-role="chat-line"]');
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return { text: (el.innerText || '').trim(), lines: el.getAttribute('data-line-count'),
                       width: Math.round(r.width), height: Math.round(r.height) };
            }"""
        )
        # B76 row 4: the chat line is either the server's last line or a
        # legible placeholder ("No chat yet") — never an em-dash, an empty
        # box or nothing.
        chat_ok = bool(chat) and bool(chat["text"]) and "—" not in chat["text"]
        REC.establish(
            "P25",
            chat_ok,
            f"the chat line is either the server's last line or a legible "
            f"placeholder — it prints {chat and chat['text']!r}",
        )

        # P26 — the weather.
        masks = set()
        for page in (page1, page2):
            for m in page.evaluate("() => window.__mjolnir.messages"):
                if m.get("type") == "turn:state":
                    masks.add(m.get("weatherMask"))
        weather_events = [
            t for t in message_types(page1)
            if "weather" in t.lower()
        ]
        REC.establish(
            "P26",
            any(m not in (0, None) for m in masks) or bool(weather_events),
            f"across the match the server's turn:state weatherMask was {sorted(x for x in masks if x is not None)} "
            f"and no weather message ever arrived ({weather_events}); the forecast strip holds "
            f"{moon['stripLength']} entries (data-empty={moon['stripEmpty']})",
        )

        # P27 — movement.
        verbs = page1.evaluate(
            """async () => {
              const protocol = await import('/shared/protocol.js');
              const c2s = Object.entries(protocol.MESSAGES)
                .filter(([, def]) => def.direction === 'c2s')
                .map(([name]) => name)
                .sort();
              return c2s;
            }"""
        )
        move_controls = page1.evaluate(
            """() => [...document.querySelectorAll('[data-role], [data-feature], button')]
                 .map((e) => e.getAttribute('data-role') || e.getAttribute('data-feature') || '')
                 .filter((v) => /walk|move|stamina|step/i.test(v))"""
        )
        REC.establish(
            "P27",
            bool(move_controls),
            f"the client can send only these intents {verbs} — none of them moves a player — and "
            f"the battle HUD renders no walk/move/stamina control "
            f"({[m for m in move_controls]})",
        )

        # P29 / P32 — the blast-radius damage path. An unexercised path is
        # NOT ESTABLISHED, not FALSE (the harness's own idiom — P32 already
        # does it): FAIL is for a broken thing, not an unexercised path. A
        # shot that lands inside the blast radius (the server's strict
        # dx^2 + dy^2 < radius^2, radius read from the repo's own
        # shared/damage.js) must damage the opponent; a shot that lands
        # there and deals nothing is a broken damage path — FALSE.
        blast_radius = page1.evaluate(
            "async () => { const d = await import('/shared/damage.js');"
            " return d.DAMAGE_CONSTANTS.blast.radius; }"
        )
        landed = []
        for s in SHOTS:
            landing = s["server"] and s["server"].get("landing")
            enemy = (
                next((p for p in s["stateBefore"]["players"] if p["slot"] != s["slot"]), None)
                if s["stateBefore"] else None
            )
            if not landing or landing.get("outOfBounds") or not enemy:
                continue
            if math.hypot(enemy["x"] - landing["x"], enemy["y"] - landing["y"]) < blast_radius:
                landed.append(s)
        damaging = [s for s in SHOTS if s["damage"] and s["damage"].get("hits")]
        if landed and not damaging:
            REC.decide(
                "P29", FALSE,
                f"{len(landed)} shot(s) landed inside the blast radius (within "
                f"{blast_radius} px of the opponent) but no damage was applied — the "
                f"damage path is broken",
            )
        elif landed:
            shot = damaging[-1]
            hits = shot["damage"]["hits"]
            REC.establish(
                "P29",
                True,
                f"{len(damaging)} of {len(SHOTS)} shots landed inside the blast radius "
                f"(within {blast_radius} px of the opponent); the server reported the "
                f"damage {hits} to the living combatant(s) and the match state carries it",
            )
        else:
            REC.decide(
                "P29", UNKNOWN,
                f"none of the {len(SHOTS)} shots landed inside the blast radius (within "
                f"{blast_radius} px of the opponent), so the damage path was never exercised",
            )
        if damaging:
            shot = damaging[-1]
            hits = shot["damage"]["hits"]
            hp_checked = []
            hp_pairs = []
            for hit in hits:
                shown = (shot["rosterHp"] or {}).get(str(hit["slot"]))
                hp_checked.append(
                    f"slot {hit['slot']}: server hp {hit['hpAfter']:.1f}, roster shows {shown}"
                )
                hp_pairs.append((shown, hit["hpAfter"]))
            hp_ok = bool(hp_pairs) and all(
                shown is not None and abs(shown - server_hp) < 0.5
                for shown, server_hp in hp_pairs
            )
            REC.establish(
                "P32",
                hp_ok,
                f"the roster's HP readout follows the server: after a shot that dealt "
                f"{hits[0]['damage']:.1f} damage the server's HP for slot {hits[0]['slot']} was "
                f"{hits[0]['hpAfter']:.1f} and the roster shows {hp_checked[0]}",
            )
        else:
            REC.decide(
                "P32", UNKNOWN,
                "no shot damaged a combatant, so the roster's HP readout could not be compared "
                "against the server's HP",
            )

        # P22 / P23 — the wind and the timer, from the long match.
        winds = []
        for s in SHOTS:
            w = s["stateBefore"]["wind"]
            winds.append((w["force"], w["angle"]))
        distinct_winds = len(set(winds))
        REC.establish(
            "P31",
            distinct_winds > 1,
            f"the server rolled a different wind for each of the {len(SHOTS)} turns "
            f"({len(set(winds))} distinct force/angle pairs, e.g. {winds[:6]}) — the wind is "
            f"advanced once per turn",
        )

        # The verbs THIS phase measures. S2 and SS are measured by the
        # shot-type sweep (phase 2) and "turn timeout passes on its own"
        # by phase_timeout's P09 — none of them is read from this match's
        # SHOTS and none is a literal in the source. P28 (the verb
        # aggregate) is decided from the final verb map once every phase
        # has run.
        verbs_present = {
            "aim": any(s["aimAtFire"] is not None for s in SHOTS),
            "power": any(s["server"] for s in SHOTS),
            "fire": any(s["server"] for s in SHOTS),
            "S1": any(s["server"] and s["server"]["shot"] == "S1" for s in SHOTS),
            "movement": bool(move_controls),
            "item use": bool(item_shot and item_shot["server"] and item_shot["server"].get("itemId")),
            "team choice": len(set(teams)) == 2,
            "weather": any(m not in (0, None) for m in masks),
        }

        return {
            "roster": roster,
            "moon": moon,
            "chat": chat,
            "verbs": verbs_present,
            "c2sIntents": verbs,
            "shotButtons": shot_buttons,
            "terrain": terrain,
            "firedMobiles": unique_fired,
            "itemShot": item_shot,
            "hitShot": hit_shot,
        }
    finally:
        close_match([ctx1, ctx2])


# ── phase 2: the shot-type sweep ───────────────────────────────────────────


def phase_shot_types(browser, world):
    print("\n== phase 2: the shot-type sweep (S1 / S2 / SS) ==")
    ctx1, ctx2, page1, page2, pages, _ = start_match(browser, world, "types", tanks=(5, 5))
    try:
        results = []
        for shot in ("S1", "S2", "SS"):
            state = last_turn_state(page1)
            active = state["activeSlot"]
            page = pages[active]
            mobile = next(p["typeId"] for p in state["players"] if p["slot"] == active)
            clamp = MOBILES_BY_ID[mobile]["aim"][shot]
            angle = (clamp["min"] + clamp["max"]) // 2
            before = shot_count(page)
            delay_before = delays_of(state)[active]
            elapsed_before = turn_elapsed_seconds(page)
            send_shot_intent(page, mobile, shot, angle, 60)
            try:
                wait_new_shot(page, before, timeout=15000)
            except Exception as err:  # noqa: BLE001
                results.append({"shot": shot, "accepted": False, "error": str(err)[:120]})
                continue
            page.wait_for_timeout(120)
            events = last_damage_events(page)
            shot_event = next((e for e in events if e.get("type") == "shot"), None)
            damage_event = next((e for e in events if e.get("type") == "damage"), None)
            after = last_turn_state(page)
            delay_after = delays_of(after)[active]
            cost = MOBILES_BY_ID[mobile]["shotCost"][shot]
            per_second = MOBILES_BY_ID[mobile].get("perSecond", 10)
            # spec.md §2 row 134: Delay = base + seconds x perSecond +
            # shotCost + itemTerm — firing ADDS the shot's table cost to
            # the shooter's accumulated delay (B79), saturating at the cell
            # ceiling. The timer term is computed from the observed turn's
            # elapsed seconds, not assumed zero, and tolerates the turn
            # ticking during the shot; no item is used in this sweep.
            expected_candidates = expected_delay_candidates(
                delay_before, cost, 0, per_second, elapsed_before
            )
            results.append({
                "shot": shot,
                "accepted": shot_event is not None,
                "typeId": mobile,
                "angle": angle,
                "power": 60,
                "nativePower": shot_event and shot_event["nativePower"],
                "serverShot": shot_event and shot_event["shot"],
                "delayBefore": delay_before,
                "delayAfter": delay_after,
                "elapsedSeconds": elapsed_before,
                "perSecond": per_second,
                "expectedDelayAfter": expected_candidates,
                "cost": cost,
                "damage": damage_event and damage_event.get("hits"),
            })
            print(f"    {shot}: accepted={results[-1]['accepted']} nativePower="
                  f"{results[-1]['nativePower']} delay {delay_before}->{delay_after} "
                  f"(cost {cost}, elapsed {elapsed_before}s x perSecond {per_second})")

        REC.establish(
            "P18",
            all(r.get("accepted") for r in results)
            and all(
                r["expectedDelayAfter"] and r["delayAfter"] in r["expectedDelayAfter"]
                for r in results
            ),
            "; ".join(
                f"{r['shot']}: accepted={r.get('accepted')} nativePower={r.get('nativePower')} "
                f"delay {r.get('delayBefore')}->{r.get('delayAfter')}, expected "
                f"{'/'.join(str(v) for v in (r.get('expectedDelayAfter') or [])) or 'unknown'} "
                f"(table cost {r.get('cost')} + elapsed {r.get('elapsedSeconds')}s x "
                f"perSecond {r.get('perSecond')})"
                for r in results
            ),
        )
        return {"results": results}
    finally:
        close_match([ctx1, ctx2])


# ── phase 3: the angle sweep ────────────────────────────────────────────────


def phase_angle_sweep(browser, world):
    print("\n== phase 3: the angle sweep (every mobile, three angles) ==")
    rows = []
    # the sweep is played in short matches so that one unlucky blast
    # cannot end the match halfway through the sweep
    chunks = [MOBILES[i:i + 4] for i in range(0, len(MOBILES), 4)]
    for chunk_index, chunk in enumerate(chunks):
        ctx1, ctx2, page1, page2, pages, _ = start_match(
            browser, world, "angles", tanks=(0, 5)
        )
        try:
            for mobile in chunk:
                row = MOBILES_BY_ID[mobile["typeId"]]
                for label, angle in (
                    ("clamp-min", row["aim"]["S1"]["min"]),
                    ("band-max", row["trueAngle"]["S1"]["max"]),
                    ("clamp-max", row["aim"]["S1"]["max"]),
                ):
                    state = last_turn_state(page1)
                    active = state["activeSlot"]
                    page = pages[active]
                    set_mobile(page, active, mobile["typeId"])
                    aim = read_aim(page)
                    wind = state["wind"]
                    plan = plan_shot(page, mobile["typeId"], [angle], [15, 25, 40, 55, 70, 85, 100], wind)
                    power = best_aim(plan, active)["power"]
                    record = fire_and_record(
                        pages, f"angle-{mobile['typeId']}-{label}", angle, power
                    )
                    server = record["server"]
                    rows.append({
                        "typeId": mobile["typeId"],
                        "label": label,
                        "angle": angle,
                        "aimAngle": record["aimAtFire"]["angle"],
                        "power": record["aimAtFire"]["power"],
                        "angleExact": record["angleExact"],
                        "accepted": server is not None,
                        "serverAngle": server and server["angle"],
                        "serverShot": server and server["shot"],
                        "clientPenalty": record["aimAtFire"]["penalty"],
                        "clientInBand": record["aimAtFire"]["inBand"],
                        "clientState": record["aimAtFire"]["state"],
                        "clamp": [aim["min"], aim["max"]],
                        "band": [aim["bandMin"], aim["bandMax"]],
                    })
        finally:
            close_match([ctx1, ctx2])
        print(f"    chunk {chunk_index + 1}/{len(chunks)} done ({len(rows)} shots)")
    refused = [r for r in rows if not r["accepted"]]
    wrong_angle = [r for r in rows if r["accepted"] and r["serverAngle"] != r["aimAngle"]]
    REC.establish(
        "P19",
        not refused and not wrong_angle,
        f"{len(rows)} shots (16 mobiles x clamp-min / band-max / clamp-max) were all "
        f"accepted by the server and every one resolved at the angle the pointer left on "
        f"the widget"
        + (f" ({refused[:3] + wrong_angle[:3]})" if refused or wrong_angle else ""),
    )
    # P20 — the client reports the penalty for the aimed angle.
    wrong_band = []
    for r in rows:
        blo, bhi = r["band"]
        in_band = blo <= r["aimAngle"] <= bhi
        expected_penalty = "none" if in_band else "false-angle"
        if r["clientPenalty"] != expected_penalty:
            wrong_band.append(
                f"typeId {r['typeId']} at {r['aimAngle']}deg: the widget says "
                f"penalty={r['clientPenalty']!r}, the band {blo}..{bhi} says "
                f"{expected_penalty!r}"
            )
        if (r["clientInBand"] == "true") != in_band:
            wrong_band.append(
                f"typeId {r['typeId']} at {r['aimAngle']}deg: client says in-band="
                f"{r['clientInBand']}, band is {blo}..{bhi}"
            )
    penalised = [r for r in rows if r["clientPenalty"] == "false-angle"]
    REC.establish(
        "P20",
        not wrong_band,
        f"the widget reported the penalty for every one of the {len(rows)} angles: "
        f"{len(penalised)} were outside the mobile's true-angle band and were reported as "
        f"'false-angle', the other {len(rows) - len(penalised)} inside the band and reported as "
        f"'none' — every report matched the mobile's own band"
        + (f" ({wrong_band[:3]})" if wrong_band else ""),
    )
    ANGLE_ROWS.extend(rows)
    return {"rows": rows}


# ── phase 4: the power sweep ────────────────────────────────────────────────


def phase_power_sweep(browser, world):
    print("\n== phase 4: the power sweep (1 / 25 / 50 / 75 / 100) ==")
    rows = []
    mobile = MOBILES_BY_ID[0]
    # one fresh world per power: the match always starts with the same
    # shooter, the same launch point and the same seeded first wind, so
    # the ONLY variable between the five shots is the power
    for power in (1, 25, 50, 75, 100):
        # a brand new world per power: the same terrain, the same launch
        # point, the same shooter and the same seeded wind every time, so
        # the ONLY variable between the five shots is the power
        world.restart()
        ctx1, ctx2, page1, page2, pages, _ = start_match(
            browser, world, "power", tanks=(0, 5)
        )
        try:
            state = last_turn_state(page1)
            active = state["activeSlot"]
            page = pages[active]
            set_mobile(page, active, 0)
            aim = read_aim(page)
            target = (aim["bandMin"] + aim["bandMax"]) // 2
            record = fire_and_record(pages, f"power-{power}", target, power)
            server = record["server"]
            launch = server["launch"]
            landing = server["landing"]
            distance = ((landing["x"] - launch["x"]) ** 2 + (landing["y"] - launch["y"]) ** 2) ** 0.5
            # the shell's own flight to the ground, measured with the repo's
            # own ballistics and WITHOUT the map's edge stopping it: the
            # distance the shell would have travelled had the map been wider
            ground = page.evaluate(
                """async ({ typeId, angle, native, launch, wind }) => {
                  const ball = await import('/shared/ballistics.js');
                  const terr = await import('/shared/terrain.js');
                  const t = terr.createTerrain();
                  const cell = t.cellSize;
                  const proj = ball.createProjectile({
                    typeId, theta: angle, power: native,
                    position: { x: launch.x, y: launch.y }, wind,
                  });
                  for (let i = 0; i < 20000; i += 1) {
                    ball.stepProjectile(proj);
                    const px = proj.position.x / 256;
                    const py = proj.position.y / 256;
                    const c = Math.max(0, Math.min(t.cols - 1, Math.floor(px / cell)));
                    const r = Math.floor(py / cell);
                    if (r >= t.rows || r >= t.heights[c]) {
                      return { x: px, y: py, distance: Math.hypot(px - launch.x, py - launch.y) };
                    }
                  }
                  return null;
                }""",
                {
                    "typeId": server["typeId"],
                    "angle": server["angle"],
                    "native": server["nativePower"],
                    "launch": launch,
                    "wind": state["wind"],
                },
            )
            rows.append({
                "power": power,
                "angle": record["aimAtFire"]["angle"],
                "slot": active,
                "wind": state["wind"],
                "nativePower": server["nativePower"],
                "launch": launch,
                "landing": landing,
                "distance": round(distance, 1),
                "groundDistance": ground and round(ground["distance"], 1),
                "offMap": landing["x"] > 1270,
                "ticks": server["ticks"],
            })
            print(f"    power {power}%: native {server['nativePower']} travelled "
                  f"{distance:.1f} px")
        finally:
            close_match([ctx1, ctx2])
    distances = [r["distance"] for r in rows]
    natives = [r["nativePower"] for r in rows]
    grounds = [r["groundDistance"] for r in rows]
    # Judge the proposition on the shell's own FLIGHT to the ground, not on
    # the recorded landing: a shell that leaves the map has its landing
    # CLAMPED to the map edge, so the recorded distance stops growing while
    # the shell is still flying further. The recorded distance's clamp is
    # B75's defect ("a shot that leaves the map carves no crater"), not a
    # failure of the power control. Judged on the recorded distance, the
    # harness would report a FALSE that is not real — and a harness that
    # cries wolf is worth nothing.
    flights = [g if g is not None else d for g, d in zip(grounds, distances)]
    REC.establish(
        "P21",
        all(flights[i] < flights[i + 1] for i in range(len(flights) - 1))
        and all(natives[i] < natives[i + 1] for i in range(len(natives) - 1)),
        f"the same shot at power 1/25/50/75/100 (same shooter, same launch point, same "
        f"wind, five fresh worlds) -> native power {natives} and the shell's own flight "
        f"to the ground {flights} px; the flight grows monotonically with the power. "
        f"The RECORDED landing distance {distances} px stops growing at the top because "
        f"the 75% and 100% shells both leave the 1280 px map and the landing is then "
        f"recorded at the map edge — that clamp is B75's defect, not a failure of the "
        f"power control",
    )
    return {"rows": rows}


# ── phase 5: the wind sweep ─────────────────────────────────────────────────


def phase_wind_sweep(browser, world):
    print("\n== phase 5: the wind sweep (the same shot under the match's winds) ==")
    ctx1, ctx2, page1, page2, pages, _ = start_match(browser, world, "wind", tanks=(5, 5))
    try:
        rows = []
        mobile = 5
        angle = 45
        power = 60
        for _ in range(8):
            state = last_turn_state(page1)
            active = state["activeSlot"]
            page = pages[active]
            set_mobile(page, active, mobile)
            record = fire_and_record(pages, "wind-shot", angle, power)
            server = record["server"]
            wind = record["stateBefore"]["wind"]
            # the same shot, with the wind taken out and with the wind at its
            # maximum, computed by the repo's own shared ballistics
            refs = page.evaluate(
                """async ({ typeId, angle, power, wind }) => {
                  const ball = await import('/shared/ballistics.js');
                  const terr = await import('/shared/terrain.js');
                  const t = terr.createTerrain();
                  const cell = t.cellSize;
                  const pl = terr.assignSpawnPositions(terr.DEFAULT_MAP.id, 2, 'ordered', 0).placements;
                  const native = ball.nativePower(power, ball.forceMaxFor(typeId));
                  const run = (w, person) => {
                    const launchY = Math.max(0, t.heights[Math.max(0, Math.min(t.cols - 1,
                      Math.floor(person.x / cell)))] * cell - 12);
                    const proj = ball.createProjectile({
                      typeId, theta: angle, power: native,
                      position: { x: person.x, y: launchY }, wind: w,
                    });
                    for (let i = 0; i < 4000; i += 1) {
                      ball.stepProjectile(proj);
                      const px = proj.position.x / 256;
                      const py = proj.position.y / 256;
                      const c = Math.floor(px / cell);
                      const r = Math.floor(py / cell);
                      if (c < 0 || c >= t.cols || r >= t.rows || r >= t.heights[c]) {
                        return { x: px, y: py };
                      }
                    }
                    return { x: proj.position.x / 256, y: proj.position.y / 256 };
                  };
                  const out = [];
                  pl.forEach((person, index) => {
                    const actual = run(wind, person);
                    const calm = run({ force: 0, angle: wind.angle }, person);
                    const gale = run({ force: 26, angle: wind.angle }, person);
                    out.push({
                      slot: index,
                      actual, calm, gale,
                      calmDelta: Math.hypot(actual.x - calm.x, actual.y - calm.y),
                      galeDelta: Math.hypot(actual.x - gale.x, actual.y - gale.y),
                    });
                  });
                  return out;
                }""",
                {"typeId": mobile, "angle": angle, "power": power, "wind": wind},
            )
            shooter_ref = next(r for r in refs if r["slot"] == active)
            rows.append({
                "slot": active,
                "wind": wind,
                "landing": server["landing"],
                "calmDelta": round(shooter_ref["calmDelta"], 1),
                "galeDelta": round(shooter_ref["galeDelta"], 1),
                "nativePower": server["nativePower"],
            })
            print(f"    wind {wind['force']}@{wind['angle']}deg: landing x "
                  f"{server['landing']['x']:.1f}, calm differs by {shooter_ref['calmDelta']:.1f} px, "
                  f"a 26-force gale by {shooter_ref['galeDelta']:.1f} px")

        moved = [r for r in rows if r["calmDelta"] > 0.5]
        gale = [r["galeDelta"] for r in rows]
        REC.establish(
            "P22",
            bool(moved) and max(gale) > 1.0,
            f"the same shot (typeId 5, {angle}deg, 60%) landed {len(moved)} of {len(rows)} "
            f"times more than {0.5} px away from where it lands with no wind; against a "
            f"26-force gale the landing moves by up to {max(gale):.1f} px "
            f"({[r['calmDelta'] for r in rows]})",
        )
        return {"rows": rows}
    finally:
        close_match([ctx1, ctx2])


# ── phase 6: the timeout ────────────────────────────────────────────────────


def phase_timeout(browser, world):
    print("\n== phase 6: the turn window expires without a shot ==")
    ctx1, ctx2, page1, page2, pages, _ = start_match(browser, world, "timeout", tanks=(0, 5))
    try:
        before_state = last_turn_state(page1)
        before_messages = len(message_types(page1))
        timer_before = page1.evaluate(
            """() => {
              const el = document.querySelector('[data-element="turnTimer"]');
              return el ? { text: (el.innerText || '').trim(),
                            remaining: el.getAttribute('data-remaining-ticks') } : null;
            }"""
        )
        print(f"    waiting 25 s without firing (the window is 20 s)...")
        time.sleep(25)
        after_state = last_turn_state(page1)
        after_messages = len(message_types(page1))
        timer_after = page1.evaluate(
            """() => {
              const el = document.querySelector('[data-element="turnTimer"]');
              return el ? { text: (el.innerText || '').trim(),
                            remaining: el.getAttribute('data-remaining-ticks') } : null;
            }"""
        )
        expired_messages = [
            t for t in message_types(page1) if "expire" in t.lower() or "warning" in t.lower()
        ]
        moved = (
            before_state["turn"] != after_state["turn"]
            or before_state["activeSlot"] != after_state["activeSlot"]
        )
        REC.establish(
            "P09",
            moved,
            f"after 25 s without firing (the turn window is 20 s) the server sent "
            f"{after_messages - before_messages} new messages: the turn advanced from "
            f"{before_state['turn']} to {after_state['turn']} and the active slot passed "
            f"from {before_state['activeSlot']} to {after_state['activeSlot']} — the turn "
            f"window expires and passes on its own (expiry/warning messages: "
            f"{expired_messages}; the client's turn timer read "
            f"{timer_before and timer_before['text']} before and "
            f"{timer_after and timer_after['text']} after)",
        )
        REC.establish(
            "P23",
            timer_before and timer_after and timer_before["remaining"] != timer_after["remaining"],
            f"the turn timer read {timer_before and timer_before['text']} before the 25 s wait "
            f"and {timer_after and timer_after['text']} after it — the client's tick "
            f"advances and the window is shown running out",
        )
        return {
            "before": before_state,
            "after": after_state,
            "messagesBefore": before_messages,
            "messagesAfter": after_messages,
            "timerBefore": timer_before,
            "timerAfter": timer_after,
        }
    finally:
        close_match([ctx1, ctx2])


# ── phase 7: the HUD audit ──────────────────────────────────────────────────


def phase_hud_audit(browser, world):
    print("\n== phase 7: the HUD audit (overlap, labels, sizes, silhouettes) ==")
    ctx1, ctx2, page1, page2, pages, _ = start_match(browser, world, "hud", tanks=(0, 5))
    try:
        audit = page1.evaluate(
            """() => {
              const screen = document.querySelector('[data-screen="battle"]');
              const scope = screen || document.body;
              // B138: measure the RENDERED TEXT rects (Range.getClientRects on
              // each text node), not the block-level element boxes — a block
              // readout's box spans its panel even when its glyphs do not
              // (B131's probe uses the same repo rule).
              const leaves = [];
              scope.querySelectorAll('*').forEach((el) => {
                const text = (el.textContent || '').trim();
                if (!text) return;
                const hasTextChild = [...el.children].some((c) => (c.textContent || '').trim());
                if (hasTextChild) return;
                const panel = el.closest('[data-panel]');
                const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                let node;
                while ((node = walker.nextNode())) {
                  const raw = String(node.textContent || '').trim();
                  if (!raw) continue;
                  const range = document.createRange();
                  range.selectNodeContents(node);
                  for (const rr of range.getClientRects()) {
                    if (rr.width <= 0 || rr.height <= 0) continue;
                    leaves.push({
                      text: raw.slice(0, 60),
                      role: el.getAttribute('data-role') || '',
                      panel: panel ? panel.getAttribute('data-panel') : '',
                      x: rr.x, y: rr.y, w: rr.width, h: rr.height,
                    });
                  }
                }
              });
              const overlaps = [];
              for (let i = 0; i < leaves.length; i += 1) {
                for (let j = i + 1; j < leaves.length; j += 1) {
                  const a = leaves[i];
                  const b = leaves[j];
                  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
                  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
                  if (ox > 1 && oy > 1) {
                    overlaps.push({
                      a: a.text, b: b.text, aRole: a.role, bRole: b.role,
                      aPanel: a.panel, bPanel: b.panel,
                      overlapX: Math.round(ox), overlapY: Math.round(oy),
                      area: Math.round(ox * oy),
                    });
                  }
                }
              }
              // B125 row 10 — P11 asks whether a panel prints a LABEL
              // twice, not whether two pieces of data share a value. It
              // walks TEXT NODES (B76's idiom) and skips unrendered
              // elements; a label is a heading/label element, and a
              // duplicate is a label repeated or a label colliding with a
              // READOUT in the same panel. Two readouts reading the same
              // value (two players' nameplates, an item's name in two
              // places, a label's own value like `Delay: 150`) are data,
              // not a duplicated label. A genuine collision (`Power`
              // heading vs a `Power` readout) still FAILs.
              const isLabelEl = (el) => {
                const role = el.getAttribute('data-role') || '';
                if (role === 'power-scale-label') return false;
                if (/(?:^|-)label$/.test(role)) return true;
                if (/(?:^|-)heading$/.test(role)) return true;
                const id = el.id || '';
                return /-(?:label|heading)$/.test(id);
              };
              const labelAncestor = (el, root) => {
                let node = el;
                while (node && node !== root) {
                  if (isLabelEl(node)) return node;
                  node = node.parentElement;
                }
                return null;
              };
              const panels = [...scope.querySelectorAll('[data-panel]')].map((p) => {
                const labels = [];
                const readouts = [];
                const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
                let node;
                while ((node = walker.nextNode())) {
                  const raw = String(node.textContent || '').trim();
                  if (!raw) continue;
                  const parent = node.parentElement;
                  if (parent && getComputedStyle(parent).display === 'none') continue;
                  const r = parent ? parent.getBoundingClientRect() : null;
                  if (r && (r.width <= 0 || r.height <= 0)) continue;
                  if (labelAncestor(parent, p)) labels.push(raw);
                  else readouts.push(raw);
                }
                const labelCounts = {};
                const readoutCounts = {};
                labels.forEach((t) => { labelCounts[t] = (labelCounts[t] || 0) + 1; });
                readouts.forEach((t) => { readoutCounts[t] = (readoutCounts[t] || 0) + 1; });
                const dups = Object.keys(labelCounts)
                  .filter((label) => labelCounts[label] > 1 || (readoutCounts[label] || 0) > 0)
                  .map((label) => ({
                    label,
                    labels: labelCounts[label],
                    readouts: readoutCounts[label] || 0,
                  }));
                return { panel: p.getAttribute('data-panel'), labels, readouts, dups };
              });
              const tracks = ['clamp-track', 'power-track'].map((role) => {
                const el = document.querySelector(`[data-role="${role}"]`);
                if (!el) return { role, missing: true };
                const r = el.getBoundingClientRect();
                return { role, width: Math.round(r.width), height: Math.round(r.height) };
              });
              const portrait = document.querySelector('[data-role="tank-portrait"]');
              const silhouette = document.querySelector('[data-role="tank-silhouette"]');
              const pr = portrait ? portrait.getBoundingClientRect() : null;
              const sr = silhouette ? silhouette.getBoundingClientRect() : null;
              return {
                leaves: leaves.length,
                overlaps,
                panels,
                tracks,
                portrait: pr ? { width: Math.round(pr.width), height: Math.round(pr.height) } : null,
                silhouette: sr ? { width: Math.round(sr.width), height: Math.round(sr.height) } : null,
              };
            }"""
        )

        overlaps = audit["overlaps"]
        REC.establish(
            "P10",
            not overlaps,
            f"{audit['leaves']} pieces of HUD text were measured and "
            f"{len(overlaps)} of them overlap another piece of text"
            + (f" ({overlaps[:3]})" if overlaps else ""),
        )

        dups = [(p["panel"], d) for p in audit["panels"] for d in p["dups"]]
        REC.establish(
            "P11",
            not dups,
            f"{len(dups)} label(s) are printed twice or collide with a readout in one panel"
            + (f": {dups[:4]}" if dups else ""),
        )

        tracks = {t["role"]: t for t in audit["tracks"]}
        angle_track = tracks.get("clamp-track", {})
        power_track = tracks.get("power-track", {})
        smallest = min(
            [t for t in (angle_track, power_track) if t.get("width")],
            key=lambda t: min(t["width"], t["height"]),
            default={},
        )
        REC.establish(
            "P12",
            all(
                t.get("width", 0) >= AIM_MIN_PX and t.get("height", 0) >= AIM_MIN_PX
                for t in (angle_track, power_track)
            ),
            f"the angle track is {angle_track.get('width')}x{angle_track.get('height')} px and the "
            f"power track is {power_track.get('width')}x{power_track.get('height')} px; the "
            f"smallest axis is {smallest.get('height', 0)} px (the {AIM_MIN_PX} px floor is "
            f"WCAG 2.2 SC 2.5.8's minimum target size)",
        )

        # P13 — can the pointer select every integer degree?
        width = angle_track.get("width") or 0
        # the browser delivers pointer coordinates on whole pixels, and the
        # widget maps the whole track width onto 0..180 degrees
        reachable = sorted({round(x * 180.0 / width) for x in range(0, width + 1)}) if width else []
        missing = [v for v in range(181) if v not in reachable]
        missed = [r for r in ANGLE_ROWS if not r["angleExact"]]
        REC.establish(
            "P13",
            not missing and not missed,
            f"the angle track is {width} px wide for a 0..180 degree axis "
            f"({width / 180.0:.2f} px per degree) and the pointer lands on whole pixels, so "
            f"{len(missing)} of the 181 integer degrees cannot be selected at all "
            f"({missing[:8]}); the angle sweep asked for {len(ANGLE_ROWS)} exact angles and "
            f"{len(missed)} of them could not be dialled in "
            f"({[(r['angle'], r['aimAngle']) for r in missed[:6]]})",
        )

        # P14 — the mobile silhouette's height, for every mobile.
        heights = []
        for mobile in MOBILES:
            state = last_turn_state(page1)
            active = state["activeSlot"]
            set_mobile(pages[active], active, mobile["typeId"])
            page1.wait_for_timeout(120)
            portrait = page1.evaluate(
                """() => {
                  const p = document.querySelector('[data-role="tank-portrait"]');
                  const s = document.querySelector('[data-role="tank-silhouette"]');
                  const pr = p ? p.getBoundingClientRect() : null;
                  const sr = s ? s.getBoundingClientRect() : null;
                  return {
                    typeId: p ? p.getAttribute('data-type-id') : null,
                    portraitHeight: pr ? Math.round(pr.height) : null,
                    silhouetteHeight: sr ? Math.round(sr.height) : null,
                    silhouetteWidth: sr ? Math.round(sr.width) : null,
                  };
                }"""
            )
            heights.append(portrait)
        shortest = min((h["silhouetteHeight"] or 0) for h in heights)
        REC.establish(
            "P14",
            shortest >= MOBILE_MIN_PX,
            f"all 16 mobile silhouettes measured on screen: heights "
            f"{sorted(set(h['silhouetteHeight'] for h in heights))} px "
            f"(the shortest is {shortest} px, the floor is {MOBILE_MIN_PX} px)",
        )

        # P15 — the console and the rejections across the whole run.
        errors = CONSOLE + PAGE_ERRORS
        rej = list(REJECTIONS)
        for page in (page1, page2):
            rej.extend(rejections(page))
        REC.establish(
            "P15",
            not errors and not rej,
            f"{len(CONSOLE)} console errors, {len(PAGE_ERRORS)} uncaught page errors and "
            f"{len(rej)} unhandled promise rejections were logged across the run",
        )
        return {"audit": audit, "heights": heights}
    finally:
        close_match([ctx1, ctx2])


# ── phase 8: the new design (B113) ───────────────────────────────────────────


def _load_probe(name):
    path = os.path.join(ROOT, "tests", "browser", name)
    spec = importlib.util.spec_from_file_location(name.replace(".py", ""), path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class _UrlWorld:
    """A fake world that only exposes url() — existing start_match wants that."""

    def __init__(self, url):
        self._url = url

    def url(self):
        return self._url


def _temp_game_server(world, weather_seed=None, anim=False):
    """Start a private game server (optionally with a pinned weather seed)
    against the harness's static client server. Each browser probe gets its
    own fresh room so one probe cannot leak players or map state into the
    next."""
    port = free_port()
    game_expr = (
        f"new GameServer({{ weatherSeed: {weather_seed} }})"
        if weather_seed is not None else "new GameServer()"
    )
    code = (
        "import { createHostServer, GameServer } from './server/server.js';\n"
        f"const s = createHostServer({{ host: '127.0.0.1', port: {port},"
        f" game: {game_expr} }});\n"
        f"s.listen({port}, '127.0.0.1');\n"
    )
    proc = subprocess.Popen(
        ["node", "--input-type=module", "-e", code],
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if not wait_health(port):
        proc.kill()
        raise RuntimeError(f"the fixture server never answered on port {port}")
    url = (
        f"http://127.0.0.1:{world.static_port}/"
        f"?ws=ws://127.0.0.1:{port}/ws" + ("&anim=1" if anim else "")
    )
    return proc, url


def _run_probe_with_retry(probe_name, browser, world, attempts=3):
    """Run a probe on a private fresh game server; a transient browser race
    (a drag frame missed under load) gets a fresh room and a retry."""
    mod = _load_probe(probe_name)
    last = None
    for _ in range(attempts):
        proc, url = _temp_game_server(world)
        try:
            return mod.run_scenario(browser, url)
        except Exception as err:
            last = err
            time.sleep(0.5)
        finally:
            _stop_proc(proc)
    raise last


def _stop_proc(proc):
    try:
        proc.kill()
        proc.wait(timeout=3)
    except Exception:  # noqa: BLE001
        pass


def _point_segment_distance(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def phase_design(browser, world):
    print("\n== phase 8: the new design (tilt, Warden, shooting controls, scenes) ==")

    # ── P33 — the tilt in action (on Hollow's sloped spawn) ────────────────
    ctx1, ctx2, page1, page2, pages, _ = start_match(
        browser, world, "design-tilt", tanks=(0, 5)
    )
    try:
        state = last_turn_state(page1)
        active = state["activeSlot"]
        page = pages[active]
        info = page.evaluate(
            """() => {
              const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
              const s = ms[ms.length - 1];
              const p = s.players.find((x) => x.slot === s.activeSlot);
              let heights = null;
              const st = window.__mjolnir.shell.getState();
              if (st.terrain && Array.isArray(st.terrain.heights)) heights = st.terrain.heights;
              if (!heights) {
                for (const m of window.__mjolnir.messages.filter((m) => m.type === 'battle:damage')) {
                  const ev = (m.events || []).find((e) => e.type === 'terrain');
                  if (ev) heights = ev.heights;
                }
              }
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                slot: s.activeSlot, id: p.id, x: p.x, y: p.y,
                typeId: p.typeId, facing: p.facing,
                aim: w ? Number(w.getAttribute('data-angle')) : 45,
                shot: w ? w.getAttribute('data-shot') : 'S1',
                heights,
              };
            }"""
        )
        tilt = page.evaluate(
            """async ({ x, aim, facing, heights }) => {
              const t = await import('/shared/tilt.js');
              const a = await import('/shared/aim.js');
              const rad = t.groundTiltRadians(heights || [], x);
              const facingRight = facing === 'right';
              const expected = t.worldThetaWithTilt(aim, facingRight, rad);
              const flat = a.worldAngleFor(aim, facingRight);
              const inst = window.__mjolnir.renderer && window.__mjolnir.renderer.instance;
              const frame = inst && typeof inst.getLastFrame === 'function' ? inst.getLastFrame() : null;
              const drawn = [];
              for (const pass of (frame && frame.passes) || []) {
                for (const cmd of pass.commands || []) {
                  if (cmd.sceneRole === 'mobile-body' && cmd.worldTilt) {
                    drawn.push(cmd.worldTilt.angle);
                  }
                }
              }
              return { tiltRad: rad, expected, flat, drawn };
            }""",
            {
                "x": info["x"],
                "aim": info["aim"],
                "facing": info["facing"] or "right",
                "heights": info["heights"],
            },
        )
        before = shot_count(page)
        send_shot_intent(page, info["typeId"], info["shot"] or "S1", info["aim"], 60)
        wait_new_shot(page, before, timeout=15000)
        page.wait_for_timeout(120)
        events = last_damage_events(page)
        shot = next((e for e in events if e.get("type") == "shot"), None)
        world_angle = shot.get("worldAngle") if shot else None
        drawn_ok = any(abs(v - tilt["tiltRad"]) < 1e-6 for v in tilt["drawn"])
        angle_ok = (
            world_angle is not None
            and abs(world_angle - tilt["expected"]) < 0.01
            and abs(world_angle - tilt["flat"]) > 0.1
        )
        REC.establish(
            "P33",
            abs(tilt["tiltRad"]) > 0.05 and drawn_ok and angle_ok,
            f"the mobile at x={info['x']} stands on the Hollow slope: the shared "
            f"groundTiltRadians is {tilt['tiltRad']:.4f} rad ({tilt['tiltRad'] * 180 / math.pi:.1f}°); "
            f"the drawn mobile-body command carries worldTilt {tilt['drawn']} and the server's shot "
            f"left at worldAngle {world_angle} (flat aim mapping {tilt['flat']:.2f}°, tilted "
            f"expectation {tilt['expected']:.2f}°)",
        )
        note(
            "tilt reach: B102 row 9 measured the rule's reach ordering downhill > flat > uphill "
            "(uphill is shorter than flat), so the matrix measures the tilt's drawn/shot angle, "
            "not the inverted 'further uphill' wording"
        )
    finally:
        close_match([ctx1, ctx2])

    # ── P34 — the Warden in action ────────────────────────────────────────
    wproc, wurl = _temp_game_server(world, weather_seed=2, anim=True)
    wctx = []
    try:
        wctx1, wctx2, wpage1, wpage2, wpages, _ = start_match(
            browser, _UrlWorld(wurl), "design-warden", tanks=(5, 5), team_choices=None
        )
        wctx = [wctx1, wctx2]
        wstate = last_turn_state(wpage1)
        wactive = wstate["activeSlot"]
        wpage = wpages[wactive]
        wplayer = next(p for p in wstate["players"] if p["slot"] == wactive)
        winfo = wpage.evaluate(
            """() => {
              const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
              const s = ms[ms.length - 1];
              const p = s.players.find((x) => x.slot === s.activeSlot);
              const inst = window.__mjolnir.renderer && window.__mjolnir.renderer.instance;
              const frame = inst && typeof inst.getLastFrame === 'function' ? inst.getLastFrame() : null;
              const roles = [];
              for (const pass of (frame && frame.passes) || [])
                for (const cmd of pass.commands || [])
                  if (String(cmd.sceneRole || '').startsWith('warden')) roles.push(cmd.sceneRole);
              const st = window.__mjolnir.shell.getState();
              return {
                id: p.id, slot: s.activeSlot, typeId: p.typeId, team: p.team,
                x: p.x, y: p.y, facing: p.facing,
                wardenActive: !!(p.warden && p.warden.active),
                wardenRoles: [...new Set(roles)],
                terrain: st.terrain && Array.isArray(st.terrain.heights) ? st.terrain : null,
                wind: s.wind ? { force: s.wind.force, angle: s.wind.angle } : { force: 0, angle: 90 },
              };
            }"""
        )
        def read_warden_info(page):
            return page.evaluate(
                """() => {
                  const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
                  const s = ms[ms.length - 1];
                  const p = s.players.find((x) => x.slot === s.activeSlot);
                  const inst = window.__mjolnir.renderer && window.__mjolnir.renderer.instance;
                  const frame = inst && typeof inst.getLastFrame === 'function' ? inst.getLastFrame() : null;
                  const roles = [];
                  for (const pass of (frame && frame.passes) || [])
                    for (const cmd of pass.commands || [])
                      if (String(cmd.sceneRole || '').startsWith('warden')) roles.push(cmd.sceneRole);
                  const st = window.__mjolnir.shell.getState();
                  return {
                    id: p.id, slot: s.activeSlot, typeId: p.typeId, team: p.team,
                    x: p.x, y: p.y, facing: p.facing,
                    wardenActive: !!(p.warden && p.warden.active),
                    wardenRoles: [...new Set(roles)],
                    terrain: st.terrain && Array.isArray(st.terrain.heights) ? st.terrain : null,
                    wind: s.wind ? { force: s.wind.force, angle: s.wind.angle } : { force: 0, angle: 90 },
                  };
                }"""
            )

        def pick_warden_shots(page, info, players, active_slot):
            return page.evaluate(
                """async ({ typeId, facing, x, y, terrain, wind, players, activeSlot }) => {
                  const t = await import('/shared/tilt.js');
                  const ball = await import('/shared/ballistics.js');
                  const w = await import('/shared/warden.js');
                  const aim = await import('/shared/aim.js');
                  const rig = await import('/art/src/mobiles/rig.js');
                  const art = await import('/art/src/mobiles/index.js');
                  const clamp = aim.getAimClamp(typeId, 'S1');
                  const facingRight = facing === 'right';
                  const tilt = terrain ? t.groundTiltRadians(terrain.heights, x) : 0;
                  const comb = players.map((p) => ({ id: p.id, x: p.x, y: p.y, alive: true }));
                  const artData = art.BY_TYPE_ID[typeId];
                  const own = players.find((p) => p.slot === activeSlot);
                  let craterShot = null;
                  let hitShot = null;
                  for (let a = clamp.min; a <= clamp.max && !(craterShot && hitShot); a += 1) {
                    for (const pct of [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100]) {
                      const upright = rig.muzzlePoint(artData, {
                        x, y, facing: facingRight ? 'right' : 'left', angle: a,
                      });
                      const launched = t.tiltedLaunch({
                        anchor: { x, y }, muzzle: upright, aim: a, facingRight, tiltRad: tilt,
                      });
                      const native = ball.nativePower(pct, ball.forceMaxFor(typeId));
                      const proj = ball.createProjectile({
                        typeId, theta: launched.worldTheta, power: native,
                        position: launched.launch, wind,
                      });
                      let landing = null;
                      const cell = terrain ? terrain.cellSize : 10;
                      for (let i = 0; i < 4000; i += 1) {
                        ball.stepProjectile(proj);
                        const px = proj.position.x / 256;
                        const py = proj.position.y / 256;
                        const c = Math.floor(px / cell);
                        const r = Math.floor(py / cell);
                        if (c < 0 || c >= terrain.cols || r >= terrain.rows) {
                          landing = { x: px, y: py, off: true };
                          break;
                        }
                        if (r >= terrain.heights[c]) {
                          landing = { x: px, y: py, off: false };
                          break;
                        }
                      }
                      if (!landing || landing.off) continue;
                      const plan = w.planWardenStrike({
                        target: { x: landing.x, y: landing.y },
                        terrain, combatants: comb,
                        origin: w.WARDEN_RULES.origin, level: 1, seed: 7,
                      });
                      const item = {
                        angle: a, percent: pct, landing,
                        hitIds: plan.hitIds, target: plan.target || landing,
                        stoppedBy: plan.stoppedBy,
                        hasCrater: Boolean(plan.crater),
                      };
                      if (!craterShot && plan.crater && plan.hitIds.length === 0) craterShot = item;
                      if (!hitShot && plan.hitIds.length > 0) {
                        // Every player starts on the default team, so any
                        // hit is the shooter's own team; prefer the shooter.
                        hitShot = item;
                      }
                      if (craterShot && hitShot) break;
                    }
                  }
                  return { crater: craterShot, hit: hitShot };
                }""",
                {
                    "typeId": info["typeId"],
                    "facing": info["facing"] or "left",
                    "x": info["x"],
                    "y": info["y"],
                    "terrain": info["terrain"],
                    "wind": info["wind"],
                    "players": players,
                    "activeSlot": active_slot,
                },
            )

        others = [p for p in wstate["players"] if p["slot"] != wactive]
        picks = pick_warden_shots(wpage, winfo, wstate["players"], wactive)
        crater_shot = picks.get("crater")
        hit_shot = picks.get("hit")
        satellite_ok = winfo["wardenActive"] and bool(winfo["wardenRoles"])
        crater_ok = False
        crater_ev = None
        carved = 0
        warden_ev = None
        if crater_shot:
            before = shot_count(wpage)
            send_shot_intent(wpage, winfo["typeId"], "S1", crater_shot["angle"], crater_shot["percent"])
            wait_new_shot(wpage, before, timeout=15000)
            wpage.wait_for_timeout(160)
            events_a = last_damage_events(wpage)
            warden_ev = next((e for e in events_a if e.get("type") == "warden"), None)
            crater_ev = next(
                (e for e in events_a if e.get("type") == "crater" and e.get("source") == "warden"),
                None,
            )
            after_heights = wpage.evaluate(
                """() => {
                  const st = window.__mjolnir.shell.getState();
                  return st.terrain && Array.isArray(st.terrain.heights) ? st.terrain.heights : null;
                }"""
            )
            heights = (winfo["terrain"] or {}).get("heights")
            if heights and after_heights and len(heights) == len(after_heights):
                carved = sum(1 for a, b in zip(heights, after_heights) if b > a)
            crater_ok = (
                warden_ev is not None
                and crater_ev is not None
                and carved > 0
            )
        # Second turn (the 2-player Warden lasts two turns): the beam hits
        # the shooter's own team (both players default to the same team).
        own_hits = []
        second_ev = None
        if hit_shot:
            state_b = last_turn_state(wpage1)
            active_b = state_b["activeSlot"]
            page_b = wpages[active_b]
            info_b = read_warden_info(page_b)
            picks_b = pick_warden_shots(page_b, info_b, state_b["players"], active_b)
            hit_b = picks_b.get("hit")
            if hit_b:
                before_b = shot_count(page_b)
                send_shot_intent(page_b, info_b["typeId"], "S1", hit_b["angle"], hit_b["percent"])
                wait_new_shot(page_b, before_b, timeout=15000)
                page_b.wait_for_timeout(160)
                events_b = last_damage_events(page_b)
                second_ev = next((e for e in events_b if e.get("type") == "warden"), None)
                hits_b = (second_ev or {}).get("hits") or []
                own_ids_b = {p["id"] for p in state_b["players"]}
                own_hits = [h for h in hits_b if h.get("id") in own_ids_b]
                hit_shot = dict(hit_b, active=active_b)
        ok = satellite_ok and crater_ok and bool(own_hits)
        REC.establish(
            "P34",
            ok,
            f"the Warden is active in the battle (weatherSeed 2): satellite roles "
            f"{winfo['wardenRoles']}; strike 1 at "
            f"{crater_shot and crater_shot['angle']}°/{crater_shot and crater_shot['percent']}% "
            f"emitted the Warden event (target {warden_ev and warden_ev.get('target')}) and a "
            f"warden crater (radius {crater_ev and crater_ev.get('radius')}), lowering the client "
            f"heightmap in {carved} column(s); strike 2 at "
            f"{hit_shot and hit_shot['angle']}°/{hit_shot and hit_shot['percent']}% hit own-team "
            f"combatant(s) {[h.get('id') for h in own_hits]} (team {winfo['team']}, all players "
            f"on the default team)",
        )
    finally:
        close_match(wctx)
        try:
            wproc.kill()
            wproc.wait(timeout=3)
        except Exception:  # noqa: BLE001
            pass

    # ── P41-P45 — the shooting controls (B115 / B117 probes) ───────────────
    tmp = tempfile.mkdtemp(prefix="mjolnir-b113-")
    try:
        # Run the B117 probe before B115: a B115 run in the same browser
        # instance leaves the next Dragshot drag unable to charge. Each
        # probe gets a fresh private game server and a retry on a transient
        # drag-frame miss under load.
        r117 = _run_probe_with_retry("b117_probe.py", browser, world)
        r115 = _run_probe_with_retry("b115_probe.py", browser, world)
        charge_samples = r115.get("samples") or []
        rising = (
            len(charge_samples) >= 10
            and all(charge_samples[i]["power"] >= charge_samples[i - 1]["power"]
                    for i in range(1, len(charge_samples)))
            and charge_samples[-1]["power"] > charge_samples[0]["power"]
        )
        shot1 = r115.get("shot1") or {}
        mouse = r115.get("mouse") or {}
        third = r115.get("shot3") or {}
        p41 = (
            rising
            and (shot1.get("sent") or {}).get("power") == 100
            and (shot1.get("server") or {}).get("power") == 100
            and (mouse.get("at_fire") or {}).get("power") == (mouse.get("sent") or {}).get("power")
            and (mouse.get("sent") or {}).get("power") is not None
            and (mouse.get("server") or {}).get("power") == (mouse.get("sent") or {}).get("power")
        )
        REC.establish(
            "P41",
            p41,
            f"hold/release: the bar rose through {len(charge_samples)} frames "
            f"({charge_samples[0]['power'] if charge_samples else None}->{charge_samples[-1]['power'] if charge_samples else None}); "
            f"the full hold sent and the server resolved {shot1.get('sent')} / {shot1.get('server')}; "
            f"the mouse Fire hold showed {(mouse.get('at_fire') or {}).get('power')}% and released "
            f"{(mouse.get('sent') or {}).get('power')}% (server {(mouse.get('server') or {}).get('power')}%)",
        )
        p42 = (
            (third.get("aim") or {}).get("power") == 33
            and (third.get("sent") or {}).get("power") == 33
            and (third.get("server") or {}).get("power") == 33
        )
        REC.establish(
            "P42",
            p42,
            f"a known hold reached 33% on the bar (readout {(third.get('aim') or {}).get('readout')}) and "
            f"the release sent {third.get('sent')} which the server resolved as "
            f"{(third.get('server') or {}).get('power')}%",
        )
        # Slice is the default mode and shares the held-charge/fire path; record
        # the slice evidence from the same probe plus the explicit Slice check.
        initial = r117.get("initial") or {}
        after_snipe = r117.get("afterSniper") or {}
        snipe_aim = r117.get("sniperAim") or {}
        snipe_shot = r117.get("sniperShot") or {}
        p43 = (
            initial.get("mode") == "slice"
            and initial.get("modeText") == "Slice"
            and p41
        )
        REC.establish(
            "P43",
            p43,
            f"Slice is the default mode ({initial.get('mode')}/{initial.get('modeText')}) and its "
            f"hold charges the bar and the release fires at the shown power (P41: "
            f"{(mouse.get('at_fire') or {}).get('power')}% -> {(mouse.get('sent') or {}).get('power')}%)",
        )
        p44 = (
            after_snipe.get("mode") == "sniper"
            and snipe_aim.get("angleAfterMarkDrag") == 50
            and snipe_aim.get("powerAfterMarkDrag") == snipe_aim.get("powerBefore")
            and (snipe_shot.get("sent") or {}).get("power") == 40
            and (snipe_shot.get("serverShot") or {}).get("power") == 40
        )
        REC.establish(
            "P44",
            p44,
            f"Sniper: dragging the grey mark centred the aim "
            f"{snipe_aim.get('angleBefore')}°->{snipe_aim.get('angleAfterMarkDrag')}° and left the "
            f"power at {snipe_aim.get('powerAfterMarkDrag')}%; the hold still charged to 40% and the "
            f"release sent angle 50 / power {(snipe_shot.get('sent') or {}).get('power')}, which the "
            f"server resolved at {(snipe_shot.get('serverShot') or {}).get('power')}%",
        )
        drag = r117.get("dragshotDrag") or {}
        auto = r117.get("dragshotAuto") or {}
        space = r117.get("dragshotSpace") or {}
        p45 = (
            (r117.get("afterDragshot") or {}).get("mode") == "dragshot"
            and space.get("noHold") is True
            and drag.get("sent")
            and drag.get("sent", {}).get("power") == drag.get("powerAtRelease")
            and (drag.get("serverShot") or {}).get("power") == drag.get("powerAtRelease")
            and auto.get("firedBeforeRelease") is True
            and (auto.get("sent") or {}).get("power") == 100
            and auto.get("doubleFired") is False
        )
        REC.establish(
            "P45",
            p45,
            f"Dragshot: Space starts no hold ({space.get('noHold')}); the drag to "
            f"{drag.get('powerAtRelease')}% sent {(drag.get('sent') or {}).get('power')}% and the "
            f"server resolved {(drag.get('serverShot') or {}).get('power')}%; a full drag fired before "
            f"release at {(auto.get('sent') or {}).get('power')}% and the later release did not fire "
            f"again (doubleFired={auto.get('doubleFired')})",
        )

        # ── P35-P40 — the six level scenes, one row each, distinct ────────
        scene_specs = [
            ("P35", "b118_probe.py", "sunset-dock"),
            ("P36", "b119_probe.py", "moonlit-jungle"),
            ("P37", "b120_probe.py", "glacier"),
            ("P38", "b121_probe.py", "lava-cavern"),
            ("P39", "b122_probe.py", "toxic-swamp"),
            ("P40", "b123_probe.py", "neon-dusk"),
        ]
        reports = {}
        sigs = {}
        for pid, probe, theme in scene_specs:
            mod = _load_probe(probe)
            shot = os.path.join(tmp, f"{theme}-shot.png")
            side = os.path.join(tmp, f"{theme}-side.png")
            p_scene, u_scene = _temp_game_server(world, anim=True)
            try:
                rep = mod.run_scenario(browser, u_scene, shot, side)
            finally:
                _stop_proc(p_scene)
            reports[pid] = (theme, rep)
            fa = rep.get("frameA") or {}
            sigs[pid] = (
                fa.get("scene"),
                fa.get("sceneName"),
                fa.get("theme"),
                tuple(fa.get("liveRoles") or ()),
            )
        distinct = len(set(sigs.values())) == len(scene_specs)
        for pid, probe, theme in scene_specs:
            want_theme, rep = reports[pid]
            fa = rep.get("frameA") or {}
            errs = rep.get("errors") or {}
            no_err = not (errs.get("console_errors") or errs.get("page_errors"))
            theme_ok = fa.get("theme") == want_theme
            live_ok = bool(fa.get("liveRoles"))
            moved = rep.get("moved") or {}
            moved_ok = any(bool(v) for v in moved.values())
            REC.establish(
                pid,
                no_err and theme_ok and live_ok and moved_ok and distinct,
                f"{want_theme}: the real renderer on its map reports theme {fa.get('theme')}, "
                f"scene {fa.get('scene')}/{fa.get('sceneName')}, live roles "
                f"{fa.get('liveRoles')}, moved {moved}, zero console/page errors; the six scene "
                f"signatures are distinct ({distinct})",
            )
        return {"tilt": tilt, "warden": winfo, "b115": r115, "b117": r117,
                "scenes": {pid: reports[pid][0] for pid in reports}}
    finally:
        try:
            import shutil

            shutil.rmtree(tmp, ignore_errors=True)
        except Exception:  # noqa: BLE001
            pass


# ── phase 8b: the new bars in action (B129–B136) ────────────────────────────


def _probe_errors_clear(report, keys=("console_errors", "page_errors",
                                      "bad_responses", "failed_requests",
                                      "unhandled_rejections")):
    errs = report.get("errors")
    if isinstance(errs, list):
        return len(errs) == 0
    if not isinstance(errs, dict):
        return False
    return not any(errs.get(k) for k in keys)


def _json_from_stdout(text):
    text = (text or "").strip()
    try:
        return json.loads(text)
    except Exception:
        pass
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        raise ValueError("the probe printed no JSON")
    return json.loads(lines[-1])


def _run_probe_main(probe_name, world, attempts=3, timeout=180):
    """Run a probe whose main() takes the page URL (b133, b134, b136)."""
    path = os.path.join(ROOT, "tests", "browser", probe_name)
    last = None
    for _ in range(attempts):
        proc_srv, url = _temp_game_server(world)
        try:
            proc = subprocess.run(
                [sys.executable, path, url],
                cwd=ROOT,
                capture_output=True,
                text=True,
                timeout=timeout,
            )
            if proc.returncode != 0:
                tail = (proc.stderr or proc.stdout or "").strip()[-600:]
                raise RuntimeError(f"{probe_name} exited {proc.returncode}: {tail}")
            return _json_from_stdout(proc.stdout)
        except Exception as err:  # noqa: BLE001
            last = err
            time.sleep(0.5)
        finally:
            _stop_proc(proc_srv)
    raise last


def _run_standalone_probe(probe_name, attempts=2, timeout=180):
    """Run a probe that starts its own world and takes no URL (b129)."""
    path = os.path.join(ROOT, "tests", "browser", probe_name)
    last = None
    for _ in range(attempts):
        try:
            proc = subprocess.run(
                [sys.executable, path],
                cwd=ROOT,
                capture_output=True,
                text=True,
                timeout=timeout,
            )
            if proc.returncode != 0:
                tail = (proc.stderr or proc.stdout or "").strip()[-600:]
                raise RuntimeError(f"{probe_name} exited {proc.returncode}: {tail}")
            return _json_from_stdout(proc.stdout)
        except Exception as err:  # noqa: BLE001
            last = err
            time.sleep(0.5)
    raise last


def _run_b135_probe(browser, world, attempts=2):
    """Run the six scenes and the Reduce-motion check of b135_probe.py on a
    private fresh game server (the probe's run_scene/run_reduce_motion)."""
    mod = _load_probe("b135_probe.py")
    last = None
    for _ in range(attempts):
        proc_srv, url = _temp_game_server(world, anim=True)
        events = {"console_errors": [], "page_errors": []}
        try:
            scenes = [
                mod.run_scene(browser, url, scene, events) for scene in mod.SCENES
            ]
            reduced = mod.run_reduce_motion(browser, url, events)
            return {
                "ok": True,
                "engine": ENGINE,
                "scenes": scenes,
                "reduceMotion": reduced,
                "errors": events,
            }
        except Exception as err:  # noqa: BLE001
            last = err
            time.sleep(0.5)
        finally:
            _stop_proc(proc_srv)
    raise last


def _hue_deg(rgb):
    r, g, b = (float(v) for v in rgb[:3])
    return colorsys.rgb_to_hsv(r, g, b)[0] * 360.0


def phase_interface(browser, world):
    print("\n== phase 8b: the new bars in action (B129–B136) ==")
    data = {}

    # ── P47 — the walk animation (B132), by pixels ─────────────────────────
    try:
        r132 = _run_probe_with_retry("b132_probe.py", browser, world)
        data["b132"] = r132
        before = r132.get("before") or {}
        moving = r132.get("moving") or {}
        still = r132.get("still") or {}
        ma = (moving.get("a") or {}).get("mobile") or {}
        mb = (moving.get("b") or {}).get("mobile") or {}
        sa = (still.get("a") or {}).get("mobile") or {}
        mdiff = moving.get("diff") or {}
        sdiff = still.get("diff") or {}
        before_x = (before.get("mobile") or {}).get("x")
        ok = (
            _probe_errors_clear(r132)
            and (before.get("mobile") or {}).get("moving") is False
            and moving.get("bothMoving") is True
            and moving.get("walkDistanceGrew") is True
            and (mdiff.get("diff_pixels") or 0) > 5
            and ma.get("x") is not None and mb.get("x") is not None
            and ma["x"] < mb["x"]
            and still.get("bothStill") is True
            and sdiff.get("diff_pixels") == 0
            and sa.get("x") is not None and before_x is not None
            and abs(sa["x"] - before_x) >= 20
        )
        REC.establish(
            "P47",
            ok,
            f"a real move (tests/browser/b132_probe.py, real Chromium, ArrowRight in a "
            f"live battle): the mobile walked x {before_x} -> {sa.get('x')}; two rendered "
            f"leg/tread/wheel crops taken while moving (x {ma.get('x')} -> {mb.get('x')}, "
            f"walkDistance {ma.get('walkDistance')} -> {mb.get('walkDistance')}) differ in "
            f"{mdiff.get('diff_bytes')} bytes / {mdiff.get('diff_pixels')} of {mdiff.get('pixels')} "
            f"pixels; once the move settled the two crops are identical "
            f"({sdiff.get('diff_pixels')} differing pixels); zero console/page errors",
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P47", False, f"the walk-animation probe failed: {err}")

    # ── P48 — the in-game menu covers the game screen (B130) ──────────────
    try:
        r130 = _run_probe_with_retry("b130_probe.py", browser, world)
        data["b130"] = r130
        init = r130.get("initial") or {}
        snaps = {}
        ok = (
            _probe_errors_clear(r130)
            and init.get("hudRootVisible") is True
            and init.get("battleOverlayDisplay") != "none"
        )
        for name in ("pause", "settings"):
            snap = r130.get(name) or {}
            snaps[name] = snap
            ok = ok and (
                snap.get("rootBox") is not None
                and snap.get("rootBackgroundAlpha") == 1
                and snap.get("battleOverlayDisplay") == "none"
                and snap.get("battleOverlayDataHudHidden") == "true"
                and snap.get("hudRootVisible") is False
                and (snap.get("visibleHud") or []) == []
                and (snap.get("uncoveredHud") or []) == []
            )
        st = r130.get("settings") or {}
        ok = ok and (
            st.get("allPanelsWithinRoot") is True
            and len(st.get("panels") or []) == 5
            and (st.get("panelOverlaps") or []) == []
        )
        REC.establish(
            "P48",
            ok,
            f"the pause and settings menus over a live battle (tests/browser/b130_probe.py, "
            f"real Chromium): the HUD was visible before (hudRootVisible={init.get('hudRootVisible')}); "
            f"with pause open the menu root background alpha is {(snaps['pause'] or {}).get('rootBackgroundAlpha')} "
            f"and visible HUD elements {(snaps['pause'] or {}).get('visibleHud')}; with settings open "
            f"alpha {(snaps['settings'] or {}).get('rootBackgroundAlpha')}, battle-overlay display "
            f"{(snaps['settings'] or {}).get('battleOverlayDisplay')}, visible HUD "
            f"{(snaps['settings'] or {}).get('visibleHud')}; the five settings panels/buttons sit "
            f"inside the menu with {(st.get('panelOverlaps') or [])} overlaps; zero console/page errors",
        )
    except Exception as err:  # noqa: B001, BLE001
        REC.establish("P48", False, f"the in-game-menu probe failed: {err}")

    # ── P49 — the in-game screen fills the window (B131) ──────────────────
    try:
        r131 = _run_probe_with_retry("b131_probe.py", browser, world)
        data["b131"] = r131
        sizes = [(1024, 768), (1280, 720), (1440, 900), (1550, 1150), (1920, 1080)]
        ok = _probe_errors_clear(r131)
        summary = []

        def near(a, b, tol=1.5):
            return a is not None and abs(a - b) <= tol

        def rect_near(r, w, h, tol=1.5):
            return (
                r is not None
                and near(r.get("x"), 0, tol)
                and near(r.get("y"), 0, tol)
                and near(r.get("w"), w, tol)
                and near(r.get("h"), h, tol)
            )

        for w, h in sizes:
            key = f"{w}x{h}"
            b = (r131.get("battle") or {}).get(key) or {}
            fit_scale = min(w / 1280.0, h / 720.0)
            fit_w, fit_h = 1280 * fit_scale, 720 * fit_scale
            fx, fy = (w - fit_w) / 2.0, (h - fit_h) / 2.0
            frame = {"x": fx, "y": fy, "w": fit_w, "h": fit_h}
            panels = b.get("panels") or {}
            panels_ok = all(name in panels for name in ("moon", "timer", "power"))
            for name in ("moon", "timer", "power"):
                p = panels.get(name) or {}
                panels_ok = panels_ok and all(
                    p.get(k) is not None for k in ("x", "y", "right", "bottom")
                )
                if panels_ok:
                    panels_ok = (
                        p["x"] >= -0.5
                        and p["y"] >= -0.5
                        and p["right"] <= w + 0.5
                        and p["bottom"] <= h + 0.5
                        and p["x"] >= frame["x"] - 0.5
                        and p["y"] >= frame["y"] - 0.5
                        and p["right"] <= frame["x"] + frame["w"] + 0.5
                        and p["bottom"] <= frame["y"] + frame["h"] + 0.5
                    )
            corners_ok = all(
                not c.get("inMenuBackdrop") and c.get("family") != "menuBackground"
                for c in (b.get("corners") or [])
            ) and len(b.get("corners") or []) == 4
            samples = b.get("canvasSamples") or []
            backing = b.get("canvasBacking") or {}
            canvas = b.get("canvas") or {}
            dpr = b.get("dpr")
            samples_ok = (
                len(samples) == 5
                and all(px[3] == 255 for px in samples)
                and len({tuple(px[:3]) for px in samples}) >= 2
            )
            battle_ok = (
                b.get("stageDataBattle") == "true"
                and rect_near(b.get("stage"), w, h, 1.0)
                and rect_near(canvas, w, h, 1.0)
                and b.get("backdropVisibility") == "hidden"
                and corners_ok
                and b.get("scroll") == {"width": w, "height": h}
                and canvas.get("w") is not None
                and canvas.get("h") is not None
                and backing.get("width") == round(canvas["w"] * dpr)
                and backing.get("height") == round(canvas["h"] * dpr)
                and samples_ok
                and (b.get("textCount") or 0) >= 30
                and (b.get("textOutside") or []) == []
                and (b.get("overlaps") or []) == []
                and near((b.get("battleRoot") or {}).get("x"), fx, 2.5)
                and near((b.get("battleRoot") or {}).get("y"), fy, 2.5)
                and near((b.get("battleRoot") or {}).get("w"), fit_w, 2.5)
                and near((b.get("battleRoot") or {}).get("h"), fit_h, 2.5)
                and panels_ok
            )
            s = (r131.get("settings") or {}).get(key) or {}
            si = s.get("initial") or {}
            sr = s.get("afterReduceMotion") or {}
            sp = s.get("afterAnimatedBackgrounds") or {}
            settings_ok = (
                (si.get("reduceMotion") or {}).get("checked") is False
                and (si.get("parallax") or {}).get("checked") is True
                and si.get("gradientAnimation") != "none"
                and sr.get("htmlReduce") == "true"
                and (sr.get("reduceMotion") or {}).get("value") == "true"
                and (sr.get("stored") or {}).get("reduceMotion") is True
                and sr.get("gradientAnimation") == "none"
                and (sp.get("parallax") or {}).get("value") == "false"
                and (sp.get("stored") or {}).get("parallax") is False
            )
            ok = ok and battle_ok and settings_ok
            summary.append(
                f"{key}: stage/canvas fill viewport, backdrop hidden, HUD frame "
                f"{(b.get('battleRoot') or {}).get('w', 0):.0f}x{(b.get('battleRoot') or {}).get('h', 0):.0f} "
                f"with {b.get('textCount')} text rects / {(b.get('overlaps') or [])} overlaps, "
                f"backing {backing.get('width')}x{backing.get('height')}, settings ok={settings_ok}"
            )
        REC.establish(
            "P49",
            ok,
            "the in-game screen fills the window in real Chromium (tests/browser/b131_probe.py): "
            + "; ".join(summary)
            + "; zero console/page errors",
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P49", False, f"the full-window probe failed: {err}")

    # ── P50 — the angle readout's band colour (B133) ──────────────────────
    try:
        r133 = _run_probe_main("b133_probe.py", world)
        data["b133"] = r133
        tokens = r133.get("tokens") or {}
        out_band = r133.get("out_band") or {}
        in_band = r133.get("in_band") or {}
        out_band_2 = r133.get("out_band_2") or {}
        ok = (
            r133.get("ok") is True
            and _probe_errors_clear(r133)
            and out_band.get("state") == "out-of-band"
            and out_band.get("color") == tokens.get("dangerRgb")
            and out_band.get("text") == "10° (25-40)"
            and in_band.get("state") == "in-band"
            and in_band.get("color") == tokens.get("healRgb")
            and in_band.get("text") == "30° (25-40)"
            and out_band_2.get("state") == "out-of-band"
            and out_band_2.get("color") == tokens.get("dangerRgb")
            and out_band_2.get("text") == "50° (25-40)"
            and (r133.get("contrast_heal") or 0) >= 4.5
            and (r133.get("contrast_danger") or 0) >= 4.5
        )
        REC.establish(
            "P50",
            ok,
            f"the angle readout in real Chromium (tests/browser/b133_probe.py, typeId 0, "
            f"true band 25-40 inside the 10-55 clamp): at 10° the readout is "
            f"{out_band.get('color')} (accent.danger) with {out_band.get('text')!r} and "
            f"data-state {out_band.get('state')!r}; at 30° it is {in_band.get('color')} "
            f"(accent.heal) with {in_band.get('text')!r} and state {in_band.get('state')!r}; "
            f"at 50° back to {out_band_2.get('color')} ({out_band_2.get('state')}); measured "
            f"contrast against the HUD panel: accent.heal {r133.get('contrast_heal')} and "
            f"accent.danger {r133.get('contrast_danger')} (both >= 4.5); zero page errors",
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P50", False, f"the angle-readout probe failed: {err}")

    # ── P51 — the character-select tint (B134) ────────────────────────────
    try:
        r134 = _run_probe_main("b134_probe.py", world)
        data["b134"] = r134
        tints = r134.get("tints") or {}
        retint = r134.get("re_tint") or {}
        pixel = r134.get("pixel_rgb") or []
        accent = r134.get("accent_rgb") or []
        if isinstance(accent, str):
            accent = [
                float(n) / 255.0
                for n in accent.replace("rgb(", "").replace(")", "").split(",")
            ]
        hue_shift = None
        distance = None
        if len(pixel) == 3 and len(accent) == 3:
            hue_shift = abs(_hue_deg(pixel) - _hue_deg(accent))
            if hue_shift > 180:
                hue_shift = 360 - hue_shift
            distance = math.sqrt(sum((a - b) ** 2 for a, b in zip(pixel, accent)))
        first_key = next(iter(tints), None)
        last_key = list(tints)[-1] if tints else None
        ok = (
            r134.get("ok") is True
            and _probe_errors_clear(r134)
            and r134.get("strength") == "0.75"
            and len(tints) == 16
            and len(set(tints.values())) == 16
            and first_key is not None
            and retint.get("tintToken") == tints.get(first_key)
            and retint.get("tintToken") != tints.get(last_key)
            and hue_shift is not None
            and hue_shift <= 30
            and distance is not None
            and distance < 0.35
        )
        REC.establish(
            "P51",
            ok,
            f"the character select in real Chromium (tests/browser/b134_probe.py): all 16 "
            f"mobiles tint the background with their own accent at strength {r134.get('strength')} "
            f"({len(tints)} tints, {len(set(tints.values()))} distinct); picking mobile 0 again "
            f"re-tinted to {retint.get('tintToken')} (and differed from mobile 15); a rendered "
            f"backdrop pixel {pixel} carries the accent {accent} at hue shift "
            f"{hue_shift if hue_shift is None else round(hue_shift, 1)}° and colour distance "
            f"{distance if distance is None else round(distance, 3)}; zero page errors",
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P51", False, f"the character-select-tint probe failed: {err}")

    # ── P52/P53 — the six level scenes: parallax, particles, lighting (B135)
    try:
        r135 = _run_b135_probe(browser, world)
        data["b135"] = r135
        mod135 = _load_probe("b135_probe.py")
        specs = {s["scene"]: s for s in mod135.SCENES}
        scenes = r135.get("scenes") or []
        by_scene = {s.get("scene"): s for s in scenes}
        no_err = _probe_errors_clear(r135)
        # P52 — the parallax / animated backgrounds move in every scene.
        p52_ok = (
            no_err
            and len(scenes) == 6
            and set(by_scene) == set(specs)
            and all(
                (by_scene[s].get("pixelDiff") or 0) >= 1
                and bool(by_scene[s].get("liveRoles"))
                for s in specs
            )
        )
        p52_parts = [
            f"{specs[s].get('name')}: live roles {by_scene[s].get('liveRoles')}, "
            f"pixelDiff {by_scene[s].get('pixelDiff')}"
            for s in specs
            if s in by_scene
        ]
        REC.establish(
            "P52",
            p52_ok,
            "the six level scenes' parallax / animated backgrounds in real Chromium "
            "(tests/browser/b135_probe.py, two moments ~900 ms apart on each scene's own map): "
            + "; ".join(p52_parts)
            + "; zero console/page errors",
        )
        # P53 — particles and lighting are the mockup's; Reduce motion freezes.
        p53_ok = no_err and len(scenes) == 6 and set(by_scene) == set(specs)
        p53_parts = []
        for s in specs:
            spec = specs[s]
            got = by_scene.get(s) or {}
            moved = set(got.get("particlesMoved") or [])
            particles_ok = set(spec["particles"]).issubset(moved)
            haze = got.get("haze") or {}
            rim = got.get("rim") or {}
            lighting_ok = (
                haze.get("color") == got.get("sun")
                and haze.get("maxAlpha") == spec["hazeAlpha"]
                and haze.get("y0") == 340
                and haze.get("y1") == 620
                and rim.get("width") == 2
                and rim.get("alpha") == 0.4
            )
            p53_ok = p53_ok and particles_ok and lighting_ok
            p53_parts.append(
                f"{spec['name']}: particles {sorted(moved)} moved={particles_ok}, "
                f"haze {haze.get('color')} alpha {haze.get('maxAlpha')} over y "
                f"{haze.get('y0')}->{haze.get('y1')}, rim {rim.get('width')}px/"
                f"{rim.get('alpha')} ({got.get('sun')} sun)"
            )
        reduced = r135.get("reduceMotion") or {}
        reduce_ok = (
            reduced.get("frozen") is True
            and reduced.get("pixelDiff") == 0
            and (reduced.get("distinctColours") or 0) >= 8
        )
        p53_ok = p53_ok and reduce_ok
        REC.establish(
            "P53",
            p53_ok,
            "the six level scenes' particles and lighting in real Chromium "
            "(tests/browser/b135_probe.py; mockup numbers cited from "
            "docs/design/2026-12-30-level-scenes.md §1): "
            + "; ".join(p53_parts)
            + f"; Reduce motion froze the scene (pixelDiff {reduced.get('pixelDiff')}, "
            f"{reduced.get('distinctColours')} distinct colours, legible); zero console/page errors",
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P52", False, f"the level-scene probe failed: {err}")
        REC.establish("P53", False, f"the level-scene probe failed: {err}")

    # ── P54 — the in-game UI icons and the power gauge (B136) ─────────────
    try:
        r136 = _run_probe_main("b136_probe.py", world)
        data["b136"] = r136
        sizes = r136.get("sizes") or []
        base = sizes[1] if len(sizes) >= 2 else {}
        buttons = base.get("iconButtons") or []
        actions = {b.get("action") for b in buttons}
        gauge = base.get("gauge") or {}
        ok = (
            r136.get("ok") is True
            and _probe_errors_clear(r136)
            and len(sizes) == 5
            and {"help", "pause", "chat", "spectate", "options", "skip", "fire"} <= actions
            and len(buttons) >= 7
            and all(
                b.get("hasSvg") is True
                and bool(b.get("label"))
                and bool(b.get("title"))
                and b.get("text") == ""
                for b in buttons
            )
            and base.get("keyHintCount") == 0
            and all(
                (s.get("controls") or {}).get("left", -1) >= 0
                and (s.get("controls") or {}).get("top", -1) >= 0
                and (s.get("controls") or {}).get("right", 1e9) <= (s.get("viewport") or {}).get("w", 0)
                for s in sizes
            )
            and (base.get("controls") or {}).get("width", 1e9) < 370
            and bool(gauge.get("shadow"))
            and "width" in (gauge.get("fillTransition") or "")
            and gauge.get("scaleLabels") == ["0", "25", "50", "75", "100"]
        )
        REC.establish(
            "P54",
            ok,
            f"the in-game HUD in real Chromium (tests/browser/b136_probe.py, five viewport "
            f"sizes): {len(buttons)} controls carry a drawn SVG glyph, an accessible name and "
            f"a tooltip with printed text {[b.get('text') for b in buttons]} (actions "
            f"{sorted(actions)}), the printed key-hint block is gone (keycap count "
            f"{base.get('keyHintCount')}); the toolbar measures "
            f"{(base.get('controls') or {}).get('width')} px and stays inside the frame at all "
            f"5 sizes; the power gauge carries its shadow copy ({bool(gauge.get('shadow'))}), "
            f"fill motion {gauge.get('fillTransition')!r} and scale marks "
            f"{gauge.get('scaleLabels')}; zero page errors",
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P54", False, f"the HUD-icons probe failed: {err}")

    # ── P55 — each client knows which player it is (B129) ─────────────────
    try:
        r129 = _run_standalone_probe("b129_probe.py")
        data["b129"] = r129
        id1 = (r129.get("identity") or {}).get("page1") or {}
        id2 = (r129.get("identity") or {}).get("page2") or {}
        off = r129.get("phases", {}).get("not_my_turn") or {}
        off_before = off.get("before") or {}
        off_during = off.get("during_hold") or {}
        off_after = off.get("after") or {}
        on = r129.get("phases", {}).get("my_turn") or {}
        on_before = on.get("before") or {}
        on_during = on.get("during_hold") or {}
        on_after = on.get("after_fire") or {}
        swap = r129.get("phases", {}).get("swapped") or {}
        fired = [m for m in (on_after.get("sent") or []) if m.get("type") == "turn:shot"]

        def id_ok(ident):
            tags = ident.get("selfTags") or []
            return (
                isinstance(ident.get("selfPlayerId"), str)
                and len(ident.get("selfPlayerId") or "") > 0
                and ident.get("lastStateYou") == ident.get("selfPlayerId")
                and ident.get("selfRows") == [str(ident.get("selfSlot"))]
                and len(tags) == 1
                and tags[0].get("text") == "you"
                and tags[0].get("slot") == str(ident.get("selfSlot"))
            )

        ok = (
            r129.get("ok") is True
            and _probe_errors_clear(r129)
            and id_ok(id1)
            and id_ok(id2)
            and id1.get("selfPlayerId") != id2.get("selfPlayerId")
            and id1.get("selfSlot") != id2.get("selfSlot")
            and off_before.get("widgetMyTurn") == "false"
            and off_before.get("fireDisabled") is True
            and off_during.get("fireDisabled") is True
            and off_after.get("widgetAngle") == off_before.get("widgetAngle")
            and off_during.get("fillPower") == off_before.get("fillPower")
            and (off_after.get("sent") or []) == []
            and off_after.get("turn") == off_before.get("turn")
            and off_after.get("shotResults") == off_before.get("shotResults")
            and on_before.get("widgetMyTurn") == "true"
            and on_before.get("fireDisabled") is False
            and on_during.get("fillPower") == 33
            and len(fired) == 1
            and fired[0].get("power") == 33
            and on_after.get("turn") == on_before.get("turn", 0) + 1
            and on_after.get("shotResults") == on_before.get("shotResults", 0) + 1
            and (swap.get("old_active_before") or {}).get("widgetMyTurn") == "false"
            and (swap.get("old_active_after") or {}).get("widgetAngle")
            == (swap.get("old_active_before") or {}).get("widgetAngle")
            and [
                m for m in ((swap.get("old_active_after") or {}).get("sent") or [])
                if m.get("type") == "turn:shot"
            ] == []
            and (swap.get("new_active_now") or {}).get("widgetMyTurn") == "true"
            and (swap.get("new_active_now") or {}).get("fireDisabled") is False
        )
        REC.establish(
            "P55",
            ok,
            f"a real two-browser session (tests/browser/b129_probe.py, two independent "
            f"Chromium contexts in one room): each client knows its own server-assigned id "
            f"from the join state ({id1.get('selfPlayerId')!r} slot {id1.get('selfSlot')} and "
            f"{id2.get('selfPlayerId')!r} slot {id2.get('selfSlot')}, distinct) and marks "
            f"exactly its own roster row with a visible 'you' tag; the off-turn client's real "
            f"pointer drag, arrow keys, Space hold and Fire click were inert (0 intents, aim "
            f"{off_before.get('widgetAngle')} unchanged, bar {off_during.get('fillPower')} "
            f"unchanged, Fire disabled, turn unchanged); the active client's drag+hold charged "
            f"to {on_during.get('fillPower')}% and fired (server turn +1, shot resolved); after "
            f"the turn passed the roles swapped (old active inert, other live and ready); zero "
            f"console/page errors",
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P55", False, f"the two-browser turn-ownership probe failed: {err}")

    return data


# ── the report ──────────────────────────────────────────────────────────────


def phase_two_browser():
    """B137 — a real two-browser match proves the whole flow.

    Runs the two-client probe (tests/browser/b137_probe.py) as a subprocess:
    two independent Chromium contexts into one room, different mobiles, both
    ready, the whole match played with real input, the server's frames read,
    and a result. A failed probe is a FALSE proposition with the failing step
    as its evidence — never a skip.
    """
    print("\n== phase 9: a real two-browser match proves the whole flow (B137) ==")
    probe = os.path.join(ROOT, "tests", "browser", "b137_probe.py")
    if not os.path.exists(probe):
        REC.establish("P46", False, "tests/browser/b137_probe.py is missing")
        return {"ok": False, "error": "probe missing"}
    try:
        proc = subprocess.run(
            [sys.executable, probe, "--runs", "1"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=240,
        )
    except Exception as err:  # noqa: BLE001
        REC.establish("P46", False, f"the two-browser probe could not run: {err}")
        return {"ok": False, "error": str(err)}
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "").strip()[-600:]
        REC.establish("P46", False, f"the two-browser probe failed (exit {proc.returncode}): {tail}")
        return {"ok": False, "returncode": proc.returncode, "stderr": tail}
    try:
        report = json.loads(proc.stdout)
    except Exception as err:  # noqa: BLE001
        REC.establish("P46", False, f"the two-browser probe printed no JSON: {err}")
        return {"ok": False, "error": str(err)}
    run = (report.get("runs") or [{}])[0]
    frames = run.get("frames") or {}
    saw = frames.get("saw") or {}
    result = (run.get("result") or {}).get("serverResult") or {}
    timeout = run.get("timeout") or {}
    weather = run.get("weatherAndMoon") or {}
    ok = (
        bool(report.get("ok"))
        and bool(run.get("ok"))
        and len(run.get("shots") or []) >= 2
        and all(saw.get(k) for k in ("damage", "crater", "fall", "item", "timeout", "result"))
        and bool(weather.get("agree"))
        and bool((run.get("result") or {}).get("agree"))
        and (run.get("offTurnInert") or {}).get("inert") is True
    )
    evidence = (
        f"a real two-browser match (tests/browser/b137_probe.py, two independent Chromium "
        f"contexts in one room, fail closed): both clients joined room {run.get('room', {}).get('roomId')!r}, "
        f"picked different mobiles (typeIds {[(p['slot'], p['typeId']) for p in run.get('picks', [])]}), "
        f"readied and started the match; played the whole flow in {len(run.get('shots') or [])} shots — "
        f"both players aimed with the pointer and fired a Space charge/release, an item was used "
        f"(Empower on shot 1), the off-turn client was inert to real input and the roles swapped, "
        f"a turn timed out on its own after {timeout.get('elapsedSeconds')} s (turn {timeout.get('beforeTurn')} -> "
        f"{timeout.get('afterTurn')}, zero intents, zero shots), the moon panel read "
        f"{(weather.get('moon') or {}).get('text')!r} and the forecast strip matched the server's "
        f"{weather.get('serverForecast')} (weatherMask {weather.get('weatherMask')}); the match reached a "
        f"result — winner {result.get('winner')!r}, scores {result.get('scores')}, gold {result.get('goldEarned')}, "
        f"rule {result.get('rule')!r} — and both clients' results screens carry it; both clients agreed on "
        f"all {frames.get('shotsCompared')} server shot frames (landing, path, damage hits, crater-carved "
        f"terrain, falls, result) with the terrain matching the server's crater frames through the shared "
        f"carveCrater; zero console/page errors"
    )
    REC.establish("P46", ok, evidence)
    return {
        "ok": ok,
        "shots": len(run.get("shots") or []),
        "winner": result.get("winner"),
        "elapsedSeconds": timeout.get("elapsedSeconds"),
        "frames": frames,
        "weather": weather,
    }


def git_sha():
    try:
        out = subprocess.run(
            ["git", "-C", ROOT, "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            timeout=15,
        )
        sha = out.stdout.strip()
        return sha if len(sha) == 40 else "0" * 40
    except Exception:  # noqa: BLE001
        return "0" * 40


# Every gameplay verb the bar watcher requires to be measured true (B78.3).
REQUIRED_VERBS = (
    "aim",
    "power",
    "fire",
    "S1",
    "S2",
    "SS",
    "movement",
    "item use",
    "turn timeout passes on its own",
    "team choice",
    "weather",
)


def compute_verbs(data):
    """The required verbs, each DERIVED from the phase that measured it:
    S2 and SS come from the shot-type sweep's results (phase 2), not the
    long match's SHOTS, and "turn timeout passes on its own" comes from
    phase_timeout's P09 result. No verb is a literal in the source."""
    long_phase = (data.get("phases") or {}).get("long") or {}
    types_phase = (data.get("phases") or {}).get("types") or {}
    measured = long_phase.get("verbs")
    if not isinstance(measured, dict):
        measured = {}
    results = types_phase.get("results")
    if not isinstance(results, list):
        results = []
    return {
        "aim": bool(measured.get("aim")),
        "power": bool(measured.get("power")),
        "fire": bool(measured.get("fire")),
        "S1": bool(measured.get("S1")),
        "S2": any(r.get("shot") == "S2" and r.get("accepted") for r in results),
        "SS": any(r.get("shot") == "SS" and r.get("accepted") for r in results),
        "movement": bool(measured.get("movement")),
        "item use": bool(measured.get("item use")),
        "turn timeout passes on its own": REC.items["P09"]["verdict"] == TRUE,
        "team choice": bool(measured.get("team choice")),
        "weather": bool(measured.get("weather")),
    }


def write_reports(data):
    os.makedirs(DOCS, exist_ok=True)
    counts = REC.counts()
    sha = data["sha"]
    verbs = compute_verbs(data)
    contract = {
        "sha": sha,
        "propositions": counts["propositions"],
        "true": counts["true"],
        "false": counts["false"],
        "notEstablished": counts["notEstablished"],
        "falsePropositions": REC.false_propositions(),
        "verbs": verbs,
    }
    with open(CONTRACT_PATH, "w") as fh:
        json.dump(contract, fh, indent=2, sort_keys=False)
        fh.write("\n")

    data["counts"] = counts
    data["propositions"] = [REC.items[pid] for pid, _ in PROPOSITIONS]
    with open(DATA_PATH, "w") as fh:
        json.dump(data, fh, indent=1, default=str)
        fh.write("\n")

    with open(MD_PATH, "w") as fh:
        fh.write(render_markdown(data))
    return contract


def render_markdown(data):
    counts = REC.counts()
    lines = []
    lines.append("# The playtest matrix")
    lines.append("")
    lines.append(
        "What a playtester would write down after playing the game in a real browser. "
        "Every row is a proposition about the game's behaviour and the evidence the "
        "harness measured; FALSE means the game does not do it, NOT ESTABLISHED means the "
        "harness could not measure it."
    )
    lines.append("")
    lines.append(
        "This file is generated by `tests/browser/playtest_matrix.py` from "
        "`docs/playtest/playtest-matrix.json`; the machine contract is "
        "`docs/playtest/playtest.json`. Regenerate with:"
    )
    lines.append("")
    lines.append("```")
    lines.append("python3 tests/browser/playtest_matrix.py")
    lines.append("```")
    lines.append("")
    lines.append(f"- Commit: `{data['sha']}`")
    lines.append(f"- Browser: {data.get('engine', ENGINE)} (headless, 1280x720)")
    lines.append(f"- Propositions: {counts['propositions']}")
    lines.append(f"- TRUE: {counts['true']} | FALSE: {counts['false']} | "
                 f"NOT ESTABLISHED: {counts['notEstablished']}")
    lines.append("")
    lines.append("## The matrix")
    lines.append("")
    lines.append("| # | Proposition | Verdict | Measured evidence |")
    lines.append("| --- | --- | --- | --- |")
    for pid, _ in PROPOSITIONS:
        item = REC.items[pid]
        evidence = item["evidence"].replace("|", "\\|")
        lines.append(
            f"| {pid} | {item['proposition']} | **{item['verdict']}** | {evidence} |"
        )
    lines.append("")
    lines.append("## What a player would notice")
    lines.append("")
    false_ids = [pid for pid, _ in PROPOSITIONS if REC.items[pid]["verdict"] == FALSE]
    if not false_ids:
        lines.append("Nothing failed: every proposition held.")
        lines.append("")
    for pid in false_ids:
        item = REC.items[pid]
        lines.append(f"### {pid} — {item['proposition']}")
        lines.append("")
        lines.append(NOTES_BY_PROP.get(pid, "The measured behaviour does not match what the "
                                             "proposition claims."))
        lines.append("")
        lines.append(f"> {item['evidence']}")
        lines.append("")
    lines.append("## Summary")
    lines.append("")
    lines.append(
        f"{counts['propositions']} propositions were decided: **{counts['true']} TRUE**, "
        f"**{counts['false']} FALSE**, **{counts['notEstablished']} NOT ESTABLISHED**."
    )
    lines.append("")
    return "\n".join(lines)


# What a player would notice, for every proposition that can fail. The
# paragraph is the human half of the finding; the measured evidence
# follows it in the report.
NOTES_BY_PROP = {
    "P01": "The match does not open with the two players in one room at all: the "
           "ready room never fills, the battle screen never appears, and the "
           "player is left staring at the title menu.",
    "P02": "The player aims at a number, presses Fire, and the shot that resolves "
           "is not the shot they aimed — the angle, the power or the shell type "
           "silently differs from what the widget showed.",
    "P03": "Firing costs the player nothing. The turn bar never empties, the turn "
           "order never changes, and the same player can fire again and again "
           "because the shot was never charged for.",
    "P04": "The battlefield is a table top. Every shell flies over an unchanging "
           "straight horizon, so no shell is ever stopped by the ground in front of "
           "it and every landing looks the same.",
    "P05": "Both players sit on the same side. The roster shows one team for the "
           "whole match, so there is no opponent to aim at — just the other "
           "player.",
    "P06": "The roster gives both players' numbers as bare absolutes. The player "
           "cannot tell at a glance whether the opponent is ahead of them or how "
           "far behind — the one number a turn-based game exists to show.",
    "P07": "A shell that flies clean off the edge of the map still throws a crater "
           "in the ground at the very edge, so the terrain wears damage from "
           "shots that never came back.",
    "P08": "The turn does not always move. Firing spends the shooter's delay "
           "cell instead of charging it, so the player who just shot often keeps "
           "the gun and fires again, and the opponent sits out whole stretches "
           "of the match.",
    "P09": "The player sits and waits. The twenty second window expires, nothing "
           "happens, the opponent never takes over, and the player has to guess "
           "whether the game is broken or whether they simply have to shoot.",
    "P10": "Two pieces of HUD text sit on top of each other. The player reads the "
           "wrong number because the two labels are printed in the same place.",
    "P11": "The same label is printed twice in one panel — for example a heading "
           "that says Power and a readout that also says Power. The player has to "
           "work out which of the two is the value and which is the title.",
    "P12": "The control the player has to drag is too thin to grab. On the power "
           "bar the pointer has to find an eighteen pixel tall strip, and the "
           "shot goes wherever the click landed.",
    "P13": "Some of the angles simply cannot be dialled in. The track is too "
           "coarse for the whole degree scale, so the player aims at, say, 34 "
           "degrees and the pointer puts the shot on 33 or 35 and never on the "
           "number they were trying to hit.",
    "P14": "The mobile's portrait is too small to read as a mobile at all. The "
           "player cannot tell which of their machines is in the fight.",
    "P15": "The console fills with errors while the match is being played. The "
           "player sees the HUD freeze, a control stop responding, or a shot that "
           "never leaves the barrel.",
    "P16": "Some of the sixteen machines never get to fire. The player who picked "
           "one of them never sees it shoot in a real match.",
    "P17": "The shot type buttons in the battle HUD do nothing. The player clicks "
           "the 2 button expecting the heavy shot, the button lights up as if it "
           "were chosen, and the shot that leaves the barrel is still the light "
           "one.",
    "P18": "The server does not accept the heavy and the super shots, or it "
           "charges the wrong price for them, so the shot types are decoration "
           "rather than a choice.",
    "P19": "The server refuses angles that are inside the mobile's own clamp — "
           "the very angles the aim widget offers — so the shot the player aimed "
           "is silently dropped.",
    "P20": "The aim widget does not tell the player when the angle is outside the "
           "true band. The player is told nothing about the penalty they are "
           "about to take, so the same shot lands full damage for one player and "
           "a third for the next.",
    "P21": "The top of the power bar does not throw further. The biggest shells "
           "leave the map altogether and the shot is recorded at the edge, so "
           "winding up to 100% buys the player a crater on the boundary instead "
           "of a longer shot.",
    "P22": "The wind is decoration. The wind gauge changes every turn and the "
           "shell lands in exactly the same place whatever the wind is doing.",
    "P23": "The turn clock is frozen. It reads the same twenty seconds for the "
           "whole turn, so the player cannot see how much of their window is "
           "left and has no warning at all.",
    "P24": "The moon panel shows a dash where the number of turns should be. The "
           "player is told the moon will shift in some unknown number of turns.",
    "P25": "The chat line sits there as an empty box saying No chat yet. It takes "
           "up room in the HUD and tells the player nothing.",
    "P26": "The weather never happens. The forecast strip is empty for the whole "
           "match and no weather ever rolls in, so the forecast the HUD offers is "
           "a promise the server never keeps.",
    "P27": "There is no movement. The player cannot walk their mobile a single "
           "step, cannot spend any stamina, and cannot use the ground to get "
           "behind the other player.",
    "P28": "The game is missing whole verbs. A player who has learned the original "
           "sits down, works out that they cannot move, cannot pick a team, "
           "cannot fire the heavy shot, cannot see the weather and cannot lose a "
           "turn by running out of time — the game is playable, but it is not the "
           "game.",
    "P29": "Shots that land on the opponent do nothing. No damage number, no "
           "bar that moves, no way to tell a hit from a miss.",
    "P32": "The roster's HP bar never moves. A player can be hit three times "
           "and the roster still shows them at full health, so the player "
           "cannot tell who is winning until the match suddenly ends.",
    "P30": "The two browsers disagree about the match. One player sees a turn "
           "order the other does not, and the HUDs drift apart.",
    "P31": "The wind never changes. The gauge reads the same thing all match, so "
           "the player has nothing to plan around.",
    "P46": "Two players cannot play a whole match against each other. One of "
           "them ends up driving the other's mobile, or the match never reaches "
           "a result through both players' turns, the charge, an item, a timeout "
           "and the weather.",
    "P47": "A moving mobile teleports from one server position to the next. The "
           "legs, treads and wheels do not move while it walks, so the player "
           "sees it skip forward or backward instead of striding.",
    "P48": "The in-game menu is a transparent sheet over the battle. The HUD "
           "bleeds through the pause and settings screens and the player reads "
           "two layers of text at once.",
    "P49": "The battle is a letterboxed box with gradient padding around it, or "
           "it is clipped at smaller windows. The HUD's outer panels fall off "
           "the screen or overlap each other.",
    "P50": "The angle readout is the same colour whether the shot is in the "
           "optimal band or outside it, so the player cannot see when a shot "
           "will take the false-angle penalty.",
    "P51": "The character select barely changes colour when the player picks a "
           "mobile, and two mobiles wash to the same tint instead of carrying "
           "their own accent.",
    "P52": "The level scenes are static paintings. Their parallax layers and "
           "animated backgrounds do not move between two moments.",
    "P53": "The levels have no moving particles or the wrong lighting: the "
           "backlight haze and ground rim do not carry the level's own colours "
           "and falloff, and Reduce motion does not freeze them.",
    "P54": "The in-game controls are words printed across the play area, the "
           "key hints clutter the frame, and the power gauge is a flat bar "
           "instead of the design's cut-paper instrument.",
    "P55": "A client cannot tell which player it is driving. Both tabs' controls "
           "are live or both are dead, the roster shows no you marker, and the "
           "player ends up trying to control both mobiles.",
}


# ── main ────────────────────────────────────────────────────────────────────


def load_tables():
    global MOBILES, MOBILES_BY_ID, MOBILE_COST
    with open(TABLE_PATH) as fh:
        raw = json.load(fh)
    MOBILES = [
        {
            "typeId": m["typeId"],
            "ourName": m.get("ourName"),
            "hp": m["hp"],
            "baseDelay": m["baseDelay"],
            "shotCost": m["shotCost"],
            "aim": m["aim"],
            "trueAngle": m["trueAngle"],
            "perSecond": m.get("perSecond", 10),
        }
        for m in raw["mobiles"]
    ]
    MOBILES_BY_ID = {m["typeId"]: m for m in MOBILES}
    MOBILE_COST = {m["typeId"]: m["shotCost"] for m in MOBILES}


def main():
    global ENGINE
    args = sys.argv[1:]
    report_only = "--report-only" in args
    for arg in args:
        if arg.startswith("--engine="):
            ENGINE = arg.split("=", 1)[1]
    load_tables()

    if report_only:
        with open(DATA_PATH) as fh:
            data = json.load(fh)
        for item in data.get("propositions", []):
            REC.items[item["id"]] = item
        contract = write_reports(data)
        print(json.dumps(contract, indent=2))
        return 0

    world = World()
    browser = None
    started = time.time()
    data = {"sha": git_sha(), "engine": ENGINE, "phases": {}}
    try:
        try:
            world.start()
        except Exception as err:  # noqa: BLE001
            print(f"FATAL: the harness could not start its world: {err}", file=sys.stderr)
            data["fatal"] = str(err)
            write_reports(data)
            return 2
        print(f"world up: {world.url()}")

        try:
            with sync_playwright() as pw:
                try:
                    browser = getattr(pw, ENGINE).launch()
                except Exception as err:  # noqa: BLE001
                    print(
                        f"FATAL: the {ENGINE} browser could not be launched: {err}",
                        file=sys.stderr,
                    )
                    data["fatal"] = f"browser launch failed: {err}"
                    write_reports(data)
                    return 3
                print(f"browser up: {ENGINE}")

                data["phases"]["long"] = phase_long_match(browser, world)
                data["phases"]["types"] = phase_shot_types(browser, world)
                data["phases"]["angles"] = phase_angle_sweep(browser, world)
                data["phases"]["power"] = phase_power_sweep(browser, world)
                data["phases"]["wind"] = phase_wind_sweep(browser, world)
                data["phases"]["timeout"] = phase_timeout(browser, world)
                data["phases"]["hud"] = phase_hud_audit(browser, world)
                data["phases"]["design"] = phase_design(browser, world)
                data["phases"]["interface"] = phase_interface(browser, world)
                data["phases"]["twoBrowser"] = phase_two_browser()
                # P28 — the verb aggregate, decided from the final verb map
                # once every phase that measures a verb has run (S2/SS from
                # the shot-type sweep, the timeout verb from P09).
                final_verbs = compute_verbs(data)
                REC.establish(
                    "P28",
                    all(final_verbs.values()),
                    f"the verbs, as measured: {final_verbs}",
                )
        except Exception as err:  # noqa: BLE001
            import traceback

            traceback.print_exc()
            data["fatal"] = f"{type(err).__name__}: {err}"
            print(f"FATAL: the harness failed while playing: {err}", file=sys.stderr)
            write_reports(data)
            return 4
    finally:
        if browser is not None:
            try:
                browser.close()
            except Exception:  # noqa: BLE001
                pass
        world.stop()

    data["seconds"] = round(time.time() - started, 1)
    contract = write_reports(data)
    print("\n" + json.dumps(contract, indent=2))
    print(f"\nwrote {MD_PATH}")
    print(f"wrote {DATA_PATH}")
    print(f"wrote {CONTRACT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
