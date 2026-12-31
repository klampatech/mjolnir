#!/usr/bin/env python3
"""B43 — a human can take a turn, in headless Chromium against the real server.

Usage: python3 tests/browser/b43_probe.py <page-url>

Opens the served page (with `?ws=` naming the game server), captures the
title screen, joins two clients, starts the match, checks the in-battle HUD
is visibly on the canvas frame with values from the server state, drives the
aim widget's angle and power with the mouse, clicks Fire, and reports the
server's crater, the client-rendered terrain, the HUD after the shot and the
canvas pixel hashes before/after.

Prints one JSON object on stdout. The node test asserts on it. If Playwright
or Chromium cannot launch, this exits non-zero — it never skips.
"""

import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SLOT0_TANK = 0
SLOT1_TANK = 5
SHOT_POWER = 60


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


def wait_connected(page):
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=15000,
    )


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def canvas_hash(page):
    return page.evaluate(
        """() => {
          const canvas = document.getElementById('game-canvas');
          const ctx = canvas.getContext('2d');
          const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let h = 2166136261 >>> 0;
          for (let i = 0; i < d.length; i += 4) {
            h ^= d[i]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 1]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 2]; h = Math.imul(h, 16777619) >>> 0;
            h ^= d[i + 3]; h = Math.imul(h, 16777619) >>> 0;
          }
          return h;
        }"""
    )


def snapshot_hud(page):
    return page.evaluate(
        """() => {
          const q = (s) => document.querySelector(s);
          const qa = (s) => [...document.querySelectorAll(s)];
          const canvas = document.getElementById('game-canvas');
          const cr = canvas.getBoundingClientRect();
          const selectors = {
            turn: '[data-role="turn"]',
            delay: '[data-element="delayReadout"]',
            wind: '[data-element="windGauge"]',
            hp: '[data-kind="hp"]',
            itemSlots: '[data-role="item-slots"]',
            roster: '[data-role="roster"]',
            aimTrack: '[data-role="clamp-track"]',
            powerTrack: '[data-role="power-track"]',
            fire: '[data-role="fire"]',
          };
          const panes = {};
          for (const [key, sel] of Object.entries(selectors)) {
            const el = q(sel);
            if (!el) { panes[key] = null; continue; }
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            panes[key] = {
              text: (el.textContent || '').trim(),
              rect: { x: r.x, y: r.y, w: r.width, h: r.height },
              visible: r.width > 0 && r.height > 0 && cs.display !== 'none' &&
                cs.visibility !== 'hidden' && Number(cs.opacity) !== 0,
              insideCanvas: r.x >= cr.x - 1 && r.y >= cr.y - 1 &&
                r.x + r.width <= cr.right + 1 && r.y + r.height <= cr.bottom + 1,
            };
          }
          window.scrollTo(0, 0);
          return {
            screen: q('[data-screen]')?.getAttribute('data-screen') || null,
            source: q('[data-screen]')?.getAttribute('data-source') || null,
            canvas: { x: cr.x, y: cr.y, w: cr.width, h: cr.height },
            turn: q('[data-role="turn"]')?.textContent || null,
            turnAttr: q('[data-role="turn"]')?.getAttribute('data-turn') || null,
            delay: q('[data-element="delayReadout"]')?.textContent || null,
            delayAttr: q('[data-element="delayReadout"]')?.getAttribute('data-delay') || null,
            windForce: q('[data-element="windGauge"]')?.getAttribute('data-force') || null,
            windDirection: q('[data-element="windGauge"]')?.getAttribute('data-direction') || null,
            windDirectionText: q('[data-role="wind-direction"]')?.textContent || null,
            windText: q('[data-element="windGauge"]')?.textContent || null,
            hp: q('[data-kind="hp"]')?.getAttribute('data-value') || null,
            hpMax: q('[data-kind="hp"]')?.getAttribute('data-max') || null,
            hpText: q('[data-kind="hp"]')?.textContent || null,
            itemSlotsCount: q('[data-role="item-slots"]')?.getAttribute('data-count') || null,
            itemSlotsEmpty: qa('[data-role="item-slot"][data-filled="false"]').length,
            itemSlotsText: q('[data-role="item-slots"]')?.textContent || null,
            roster: qa('[data-role="roster-player"]').map((e) => ({
              text: e.textContent,
              slot: e.getAttribute('data-player-slot'),
              team: e.getAttribute('data-player-team'),
              typeId: e.getAttribute('data-player-type-id'),
              delay: e.getAttribute('data-delay'),
              hp: e.getAttribute('data-hp'),
              active: e.getAttribute('data-active'),
            })),
            panes,
          };
        }"""
    )


def title_metrics(page, screenshot_path):
    dom = page.evaluate(
        """() => {
          const title = document.querySelector('[data-screen="title"]');
          const r = title ? title.getBoundingClientRect() : null;
          const bg = document.querySelector('[data-family="menuBackground"]');
          const h1 = document.querySelector('[data-screen="title"] h1');
          const h1s = h1 ? getComputedStyle(h1) : null;
          const panel = document.querySelector('[data-panel="login"]');
          const ps = panel ? getComputedStyle(panel) : null;
          const login = document.querySelector('[data-action="login"]');
          const create = document.querySelector('[data-action="create-account"]');
          const silhouettes = [...document.querySelectorAll('[data-mobile-silhouette]')];
          return {
            screen: title ? title.getAttribute('data-screen') : null,
            thesis: title ? title.getAttribute('data-thesis') : null,
            rect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null,
            backgroundIcon: title ? title.getAttribute('data-background-icon') : null,
            backgroundFamily: bg ? bg.getAttribute('data-family') : null,
            backgroundModeIcon: bg ? bg.getAttribute('data-icon') : null,
            wordmark: h1 ? {
              text: h1.textContent,
              fontFamily: h1s.fontFamily,
              fontSize: h1s.fontSize,
              fontWeight: h1s.fontWeight,
            } : null,
            loginPanel: panel ? {
              clipPath: ps.clipPath,
              borderTopWidth: ps.borderTopWidth,
              borderTopColor: ps.borderTopColor,
              background: ps.backgroundColor,
            } : null,
            inputs: document.querySelectorAll('[data-panel="login"] input').length,
            loginButton: login ? {
              text: login.textContent,
              variant: login.getAttribute('data-variant'),
              fill: getComputedStyle(login).backgroundColor,
              ink: getComputedStyle(login).color,
            } : null,
            createButton: create ? {
              text: create.textContent,
              variant: create.getAttribute('data-variant'),
              fill: getComputedStyle(create).backgroundColor,
              ink: getComputedStyle(create).color,
            } : null,
            // B89: the flanking designs are the character rigs at rest —
            // a hard drop shadow (first child, up-and-right offset), the
            // near-black hull, the character's own accent.
            silhouettes: silhouettes.map((svg) => {
              const shadow = svg.children[0];
              const live = svg.children[1];
              const fills = live
                ? [...live.querySelectorAll('path')].map((p) => p.getAttribute('fill')).filter((f) => f && f !== 'none')
                : [];
              return {
                key: svg.getAttribute('data-mobile-silhouette'),
                id: svg.getAttribute('data-mobile-id'),
                shadowTransform: shadow ? shadow.getAttribute('transform') : null,
                shadowFill: shadow ? shadow.querySelector('path')?.getAttribute('fill') : null,
                hullFill: fills.includes('#140806') ? '#140806' : null,
                accentFills: [...new Set(fills.filter((f) => f !== '#140806'))],
                width: svg.getBoundingClientRect().width,
              };
            }),
          };
        }"""
    )
    page.screenshot(path=screenshot_path)
    metrics = {
        "dom": dom,
        "screenshot": screenshot_path,
        "screenshot_bytes": os.path.getsize(screenshot_path),
        "pixels": None,
    }
    try:
        from PIL import Image

        img = Image.open(screenshot_path).convert("RGB")
        counts = {
            "night": 0,
            "sand": 0,
            "sun": 0,
            "coral": 0,
            "shadow": 0,
            "accent_player": 0,
            "other": 0,
        }
        # B89: the hull rides fill.near #140806; the drop shadow is the
        # pack's first theme shadow #ffd978 (no rim copy any more).
        targets = {
            (0x14, 0x08, 0x06): "night",
            (0xFF, 0xE6, 0xC4): "sand",
            (0xF7, 0xBB, 0x3D): "sun",
            (0xC4, 0x16, 0x1C): "coral",
            (0xFF, 0xD9, 0x78): "shadow",
            (0xFF, 0x4D, 0x4D): "accent_player",
            (0x4D, 0xA6, 0xFF): "accent_player",
        }
        for px in img.getdata():
            key = targets.get(px)
            if key:
                counts[key] += 1
            else:
                counts["other"] += 1
        metrics["pixels"] = counts
        metrics["size"] = {"w": img.width, "h": img.height}
    except Exception as err:  # pragma: no cover - Pillow is present here
        metrics["pixels_error"] = str(err)
    return metrics


def run_scenario(browser, url):
    events = {
        "console_messages": [],
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    out_dir = Path(os.environ.get("MJOLNIR_B43_SCREENSHOTS") or "/tmp")
    out_dir.mkdir(parents=True, exist_ok=True)
    title_path = str(out_dir / "mjolnir-b43-title.png")
    battle_path = str(out_dir / "mjolnir-b43-battle.png")
    context = browser.new_context(viewport={"width": 1280, "height": 720})
    try:
        page1 = context.new_page()
        attach_events(page1, events)
        page1.goto(url, wait_until="load")
        wait_connected(page1)
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"title\"]') &&"
            " document.querySelector('[data-role=\"title-art\"]')",
            timeout=15000,
        )
        page1.wait_for_timeout(300)
        title = title_metrics(page1, title_path)

        # A player presses Play (the title waits for the player now), which
        # brings up the ready room; then the room intents start the match.
        page1.locator('[data-menu-item="play"]').click()
        page1.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )

        page2 = context.new_page()
        attach_events(page2, events)
        page2.goto(url, wait_until="load")
        wait_connected(page2)
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        page2.locator('[data-menu-item="play"]').click()
        page2.wait_for_function(
            "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null",
            timeout=15000,
        )

        send_intent(page1, "room:tankSelect", {"typeId": SLOT0_TANK})
        send_intent(page2, "room:tankSelect", {"typeId": SLOT1_TANK})
        for page in (page1, page2):
            page.wait_for_function(
                f"() => {{ const ps = window.__mjolnir.shell.getState().players;"
                f" return ps.some(p => p.slot === 0 && p.typeId === {SLOT0_TANK}) &&"
                f" ps.some(p => p.slot === 1 && p.typeId === {SLOT1_TANK}); }}",
                timeout=15000,
            )

        send_intent(page1, "room:ready", {"ready": True})
        send_intent(page2, "room:ready", {"ready": True})
        for page in (page1, page2):
            page.wait_for_function(
                "() => { const ms = window.__mjolnir.messages;"
                " return ms.some(m => m.type === 'turn:order') &&"
                " ms.some(m => m.type === 'turn:state' && m.players &&"
                " m.players.length === 2 && m.players.some(p => p.delay === 480)); }",
                timeout=15000,
            )
            page.wait_for_function(
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-screen=\"battle\"]') &&"
                " !!document.querySelector('[data-role=\"turn\"]') &&"
                " !!document.querySelector('[data-role=\"roster\"]')",
                timeout=15000,
            )

        hud_before = snapshot_hud(page2)
        # The last turn:state the client holds (the server's authoritative state).
        last_state = page2.evaluate(
            """() => {
              const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
              return ms[ms.length - 1];
            }"""
        )
        hash_before = canvas_hash(page2)

        # ── pointer drives angle and power on the mounted aim widget ────────
        clamp_info = page2.evaluate(
            """() => {
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                min: Number(w.getAttribute('data-clamp-min')),
                max: Number(w.getAttribute('data-clamp-max')),
                angle: Number(w.getAttribute('data-angle')),
                power: Number(w.getAttribute('data-power')),
              };
            }"""
        )
        target_angle = min(clamp_info["max"], max(clamp_info["min"], 60))
        track = page2.locator('[data-role="clamp-track"]').bounding_box()
        tx = track["x"] + track["width"] * (target_angle / 180.0)
        ty = track["y"] + track["height"] / 2.0
        page2.mouse.move(track["x"] + 2, ty)
        page2.mouse.move(tx, ty)
        page2.mouse.down()
        page2.mouse.up()

        # B115: the power charges while the shot key is held; the release
        # fires at the bar's value. Control the clock so the charge is
        # deterministic: hold the fire key, advance 1200 ms (CHARGE_RATE
        # 50 %/s => 60 %), let the bar settle, then release to fire.
        page2.evaluate(
            """() => {
              window.__t = Date.now();
              Date.now = () => window.__t;
              window.__advance = (ms) => { window.__t += ms; };
            }"""
        )
        page2.keyboard.down("Space")
        page2.evaluate("() => window.__advance(1200)")
        page2.wait_for_function(
            "() => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) >= 60; }",
            timeout=8000,
        )
        aim_after_pointer = page2.evaluate(
            """() => {
              const w = document.querySelector('[data-family="aimWidget"]');
              return {
                angle: w.getAttribute('data-angle'),
                power: w.getAttribute('data-power'),
                readout: document.querySelector('[data-role="angle"]')?.textContent,
                powerReadout: document.querySelector('[data-role="power-readout"]')?.textContent,
                local: { ...window.__mjolnir.aim },
              };
            }"""
        )
        hash_after_aim = canvas_hash(page2)

        # Capture the exact outbound intent and the client's local state at the
        # instant Fire sends it: no crater, no shot result, no turn change yet.
        page2.evaluate(
            """() => {
              window.__b43Capture = {};
              const orig = window.__mjolnir.net.sendIntent.bind(window.__mjolnir.net);
              window.__mjolnir.net.sendIntent = (message) => {
                const s = window.__mjolnir.shell.getState();
                window.__b43Capture.sent = message;
                window.__b43Capture.atSend = {
                  craters: s.craters.length,
                  shotResults: s.shotResults.length,
                  turn: s.turn,
                  hp: document.querySelector('[data-kind="hp"]')?.getAttribute('data-value') || null,
                };
                return orig(message);
              };
            }"""
        )
        # B115: the release fires at the bar's value (60).
        page2.keyboard.up("Space")

        for page in (page1, page2):
            page.wait_for_function(
                "() => { const s = window.__mjolnir.shell.getState();"
                " return s.turn >= 1 && s.craters.length >= 1 &&"
                " s.shotResults.length >= 1; }",
                timeout=15000,
            )
        # Let the re-render of the HUD from the server's cycle settle.
        page2.wait_for_timeout(150)
        hash_after = canvas_hash(page2)
        hud_after = snapshot_hud(page2)
        page2.screenshot(path=battle_path)

        after = page2.evaluate(
            """() => {
              const mj = window.__mjolnir;
              const s = mj.shell.getState();
              const rendered = mj.getLastRendered();
              return {
                capture: window.__b43Capture,
                turn: s.turn,
                activeSlot: s.activeSlot,
                turnOrder: s.turnOrder,
                craters: s.craters,
                shotResults: s.shotResults,
                renderedTerrainHeights: rendered && rendered.terrain
                  ? rendered.terrain.heights
                  : null,
                messageTypes: mj.messages.map((m) => m.type),
                battleDamageEvents: mj.messages
                  .filter((m) => m.type === 'battle:damage')
                  .flatMap((m) => m.events.map((e) => e.type)),
              };
            }"""
        )

        unhandled = []
        for page in (page1, page2):
            unhandled.extend(page.evaluate("window.__unhandledRejections || []"))

        return {
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled,
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "title": title,
            "hud_before": hud_before,
            "last_state": last_state,
            "hud_after": hud_after,
            "aim_after_pointer": aim_after_pointer,
            "target_angle": target_angle,
            "clamp": clamp_info,
            "hash_before": hash_before,
            "hash_after_aim": hash_after_aim,
            "hash_after": hash_after,
            "after": after,
            "battle_screenshot": battle_path,
            "battle_screenshot_bytes": os.path.getsize(battle_path),
        }
    finally:
        context.close()


def main():
    if len(sys.argv) != 2:
        print("usage: b43_probe.py <url>", file=sys.stderr)
        return 2
    url = sys.argv[1]
    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        try:
            report = run_scenario(browser, url)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
