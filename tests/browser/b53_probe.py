#!/usr/bin/env python3
"""B53 — the client recovers or fails honestly on a server restart.

Usage: python3 tests/browser/b53_probe.py

Starts its own game host (`node server/server.js` on a free port), opens two
real headless Chromium clients, walks them into a live battle, then KILLS the
host process and restarts it on the same port mid-session.

Proves:
  1. before the restart both clients are connected and on the battle screen;
  2. after the restart neither client is frozen on stale state reporting
     'connected': each reports an honest failure (connection 'disconnected',
     a visible notice overlay whose text says the connection was lost);
  3. zero console errors / page errors / unhandled rejections / failed
     requests / 4xx-5xx responses across the whole restart;
  4. dismissing the notice works cleanly and a post-loss Fire intent is
     refused without an unhandled error.

Fail-closed: if Playwright/Chromium cannot launch this exits non-zero and
prints no JSON. Prints one JSON object on stdout.
"""

import json
import os
import signal
import socket
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
VIEWPORT = {"width": 1280, "height": 720}
SLOT0_TANK = 0  # Bastion
SLOT1_TANK = 5  # Sweep


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_health(port, timeout=20):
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


class Host:
    def __init__(self):
        self.proc = None
        self.port = None

    def start(self, port=None):
        self.stop()
        self.port = port or free_port()
        env = dict(os.environ, MJOLNIR_HOST="127.0.0.1", MJOLNIR_PORT=str(self.port))
        self.proc = subprocess.Popen(
            ["node", "server/server.js"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not wait_health(self.port):
            self.stop()
            raise RuntimeError(f"the fixture host never answered /health on port {self.port}")
        return f"http://127.0.0.1:{self.port}/"

    def stop(self, sig=signal.SIGKILL):
        proc = self.proc
        self.proc = None
        if proc is None:
            return
        try:
            proc.send_signal(sig)
            proc.wait(timeout=5)
        except Exception:  # noqa: BLE001
            try:
                proc.kill()
            except Exception:  # noqa: BLE001
                pass


def attach_events(page, events):
    def on_console(msg):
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


def snapshot(page):
    return page.evaluate(
        """() => {
          const j = window.__mjolnir;
          const s = j.shell.getState();
          const notice = document.querySelector('[data-overlay="notice"], [data-screen="notice"]');
          const textEl = notice ? notice.querySelector('[data-role="notice-text"]') : null;
          let visible = false;
          if (notice) {
            const rect = notice.getBoundingClientRect();
            const cs = getComputedStyle(notice);
            visible = rect.width > 0 && rect.height > 0 &&
              rect.right > 0 && rect.bottom > 0 &&
              rect.left < window.innerWidth && rect.top < window.innerHeight &&
              cs.display !== 'none' && cs.visibility !== 'hidden' &&
              Number(cs.opacity) !== 0;
          }
          return {
            screen: j.flow.getState().screen,
            overlay: j.flow.getState().overlay,
            connection: s.connection,
            canvasConnection: document.getElementById('game-canvas')?.dataset.connection ?? null,
            messages: j.messages.length,
            turn: s.turn,
            players: s.players.length,
            notice: notice !== null,
            noticeVisible: visible,
            noticeText: textEl ? textEl.textContent.trim() : null,
            noticeSeverity: notice ? notice.getAttribute('data-notice-severity') : null,
            noticeId: notice ? notice.getAttribute('data-notice-id') : null,
            connectionError: typeof j.getConnectionError === 'function' ? j.getConnectionError() : null,
          };
        }"""
    )



def charge_fire(page, power=60):
    """B115: the power charges while the shot key is held (CHARGE_RATE
    50 %/s, 20 ms per percent). Hold Enter, advance the controlled clock to
    `power`, wait for the bar to show it, then release — the shot fires at
    the bar's value."""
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
    try:
        page.wait_for_function(
            "(p) => { const el = document.querySelector('[data-role=\"power-fill\"]');"
            " return !!el && Number(el.getAttribute('data-power')) === p; }",
            arg=power,
            timeout=8000,
        )
    finally:
        page.keyboard.up("Space")

def run_scenario(browser):
    events = {
        "console_errors": [],
        "page_errors": [],
        "bad_responses": [],
        "failed_requests": [],
    }
    host = Host()
    ctx1 = browser.new_context(viewport=VIEWPORT)
    ctx2 = browser.new_context(viewport=VIEWPORT)
    try:
        url = host.start()
        page1 = ctx1.new_page()
        page2 = ctx2.new_page()
        for page in (page1, page2):
            attach_events(page, events)
            page.goto(url, wait_until="load")
            wait_connected(page)
            page.wait_for_function(
                "() => document.querySelector('[data-screen=\"title\"]') !== null",
                timeout=15000,
            )
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().players.length === 2",
                timeout=15000,
            )
        for page in (page1, page2):
            page.locator('[data-menu-item="play"]').click()
        for page in (page1, page2):
            page.wait_for_function(
                "() => document.querySelector('[data-screen=\"readyRoom\"]') !== null &&"
                " document.querySelectorAll('[data-player-index]').length === 2",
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
                "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
                " !!document.querySelector('[data-role=\"fire\"]');",
                timeout=15000,
            )
        page1.wait_for_timeout(120)

        before = {"page1": snapshot(page1), "page2": snapshot(page2)}

        # ── the server restarts mid-session ─────────────────────────────────
        port = host.port
        host.stop()
        time.sleep(0.3)
        host.start(port=port)
        # Both clients must surface an honest failure rather than freeze on
        # stale state reporting 'connected'.
        for page in (page1, page2):
            page.wait_for_function(
                "() => window.__mjolnir.shell.getState().connection !== 'connected' &&"
                " document.querySelector('[data-overlay=\"notice\"]') !== null",
                timeout=10000,
            )
        page1.wait_for_timeout(300)

        after = {"page1": snapshot(page1), "page2": snapshot(page2)}

        # Dismiss the notice on page 1 and prove the overlay closes cleanly.
        page1.locator('[data-overlay="notice"] [data-action="dismiss"]').click(timeout=8000)
        page1.wait_for_function(
            "() => document.querySelector('[data-overlay=\"notice\"]') === null",
            timeout=8000,
        )
        dismissed = {
            "overlay": page1.evaluate("() => window.__mjolnir.flow.getState().overlay"),
            "notice": page1.evaluate(
                "() => document.querySelector('[data-overlay=\"notice\"]') !== null"
            ),
        }

        # A Fire intent after the loss is refused by the network layer without
        # an unhandled error (boot catches it and records the named error).
        # B129: Fire is live only on the active player's page — drive the
        # active client (slot 1, page2), dismissing its notice first so the
        # battle keyboard is active there.
        active_slot = page1.evaluate(
            "() => window.__mjolnir.shell.getState().activeSlot"
        )
        fire_page = page2 if active_slot == 1 else page1
        if fire_page is page2:
            page2.locator('[data-overlay="notice"] [data-action="dismiss"]').click(timeout=8000)
            page2.wait_for_function(
                "() => document.querySelector('[data-overlay=\"notice\"]') === null",
                timeout=8000,
            )
        charge_fire(fire_page, 60)
        page1.wait_for_timeout(200)
        post_loss_fire = fire_page.evaluate(
            """() => ({
              intentError: window.__mjolnirIntentError || null,
              screen: window.__mjolnir.flow.getState().screen,
            })"""
        )

        unhandled = {}
        for key, page in (("page1", page1), ("page2", page2)):
            unhandled[key] = page.evaluate("() => window.__unhandledRejections || []")

        return {
            "url": url,
            "errors": {
                "console_errors": list(events["console_errors"]),
                "page_errors": list(events["page_errors"]),
                "unhandled_rejections": unhandled["page1"] + unhandled["page2"],
                "bad_responses": list(events["bad_responses"]),
                "failed_requests": list(events["failed_requests"]),
            },
            "before": before,
            "after": after,
            "dismissed": dismissed,
            "post_loss_fire": post_loss_fire,
        }
    finally:
        try:
            ctx1.close()
        except Exception:  # noqa: B001
            pass
        try:
            ctx2.close()
        except Exception:  # noqa: B001
            pass
        host.stop()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()  # headless by default
        try:
            report = run_scenario(browser)
        finally:
            browser.close()
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
