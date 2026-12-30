#!/usr/bin/env python3
"""B55 — the out-of-match screens, in a real headless browser.

Usage: python3 tests/browser/b55_probe.py <page-url> <screenshot-dir>

Mounts the four screens (title/log-in, serverSelect, lobby, readyRoom) with
our own server payloads inside a real Chromium page, waits for the fonts,
takes a screenshot of each at 1280 × 720, and reports each panel's real
bounding box and computed colour/type. Fails non-zero if Chromium cannot
launch — it never skips.
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

SERVERS = [
    {"id": "lantern-rock", "name": "Lantern Rock", "subtitle": "Beginners", "populationPercent": 42, "full": False},
    {"id": "calm-harbor", "name": "Calm Harbor", "subtitle": "Open to all", "populationPercent": 65, "full": False},
    {"id": "quiet-dunes", "name": "Quiet Dunes", "subtitle": "Avatar off", "populationPercent": 88, "full": False},
    {"id": "ochre-shoals", "name": "Ochre Shoals", "subtitle": "Guild battles", "populationPercent": 100, "full": True},
    {"id": "mist-cove", "name": "Mist Cove", "subtitle": "Open to all", "populationPercent": 51, "full": False},
    {"id": "high-tide", "name": "High Tide", "subtitle": "Beginners", "populationPercent": 33, "full": False},
]

ROOMS = [
    {"id": "r1", "name": "Hollow welcome", "mode": "Solo", "stageName": "Hollow", "players": 3, "max": 4, "state": "waiting"},
    {"id": "r2", "name": "Serenity night", "mode": "Tag", "stageName": "Serenity", "players": 8, "max": 8, "state": "playing"},
    {"id": "r3", "name": "Skyline skirmish", "mode": "Score", "stageName": "Skyline", "players": 5, "max": 8, "state": "waiting"},
    {"id": "r4", "name": "Deeproot duel", "mode": "Solo", "stageName": "Deeproot", "players": 1, "max": 2, "state": "waiting"},
    {"id": "r5", "name": "Starfall practice", "mode": "Jewel", "stageName": "Starfall", "players": 6, "max": 8, "state": "waiting"},
    {"id": "r6", "name": "Warmtower club", "mode": "Solo", "stageName": "Warmtower", "players": 4, "max": 4, "state": "playing"},
]

FRIENDS = [
    {"name": "Mako", "presence": "In lobby"},
    {"name": "PalmReader", "presence": "In game"},
    {"name": "Tiki", "presence": "In lobby"},
    {"name": "Barnacle", "presence": "In shop"},
]

CHAT = [
    {"from": "PalmReader", "text": "anyone for 4v4?"},
    {"from": "Kiko", "text": "wind is wild today"},
]

ROOM_STATE = {
    "roomId": 14,
    "roomName": "Room 14: Driftwood",
    "players": [
        {"slot": 0, "name": "Kiko", "team": "cinder", "ready": True, "typeId": 4},
        {"slot": 1, "name": "Mako", "team": "cinder", "ready": True, "typeId": 5},
        {"slot": 2, "name": "Tiki", "team": "tide", "ready": False, "typeId": 0},
    ],
    "localSlot": 0,
    "itemLock": False,
    "selectedTank": 4,
    "mapId": "serenity",
    "turnTime": 20,
    "items": ["Volley", "Displace", "Salvo", "Toll", "Windfall", "Surge"],
    "chat": [{"from": "Mako", "text": "ready when you are"}],
}

MOUNT_JS = """
async ({ screenId, options }) => {
  const mod = await import(`/ui/${screenId}.js`);
  const screen = mod.createScreen(options);
  const old = document.getElementById('b55-mount');
  if (old) old.remove();
  const app = document.getElementById('app');
  if (app) app.style.display = 'none';
  const holder = document.createElement('div');
  holder.id = 'b55-mount';
  holder.style.position = 'absolute';
  holder.style.left = '0';
  holder.style.top = '0';
  holder.style.width = '100%';
  holder.style.height = '720px';
  holder.style.zIndex = '9999';
  holder.style.overflow = 'hidden';
  document.body.appendChild(holder);
  const root = screen.render(document);
  holder.appendChild(root);
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  window.scrollTo(0, 0);
  return screen.namespace;
}
"""

MEASURE_JS = """
() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  const style = (el) => {
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight,
      backgroundColor: s.backgroundColor, color: s.color,
      clipPath: s.clipPath, borderTopWidth: s.borderTopWidth,
      borderTopColor: s.borderTopColor,
    };
  };
  const scope = document.getElementById('b55-mount');
  const q = (s) => scope.querySelector(s);
  const qa = (s) => [...scope.querySelectorAll(s)];
  const root = scope.querySelector(':scope > main');
  return {
    screen: root ? root.getAttribute('data-screen') : null,
    backgroundIcon: root ? root.getAttribute('data-background-icon') : null,
    backgroundFamily: q('[data-family="menuBackground"]')?.getAttribute('data-family') || null,
    backgroundModeIcon: q('[data-family="menuBackground"]')?.getAttribute('data-icon') || null,
    backgroundGradient: q('[data-layer="gradient"]') ? getComputedStyle(q('[data-layer="gradient"]')).backgroundImage : null,
    wordmark: q('[data-screen="title"] h1') ? {
      text: q('[data-screen="title"] h1').textContent,
      style: style(q('[data-screen="title"] h1')),
      rect: rect(q('[data-screen="title"] h1')),
    } : null,
    loginPanel: q('[data-panel="login"]') ? {
      rect: rect(q('[data-panel="login"]')),
      style: style(q('[data-panel="login"]')),
      inputs: qa('[data-panel="login"] input').length,
    } : null,
    loginButton: q('[data-action="login"]') ? {
      rect: rect(q('[data-action="login"]')),
      style: style(q('[data-action="login"]')),
      text: q('[data-action="login"]').textContent,
    } : null,
    createButton: q('[data-action="create-account"]') ? {
      rect: rect(q('[data-action="create-account"]')),
      style: style(q('[data-action="create-account"]')),
      text: q('[data-action="create-account"]').textContent,
    } : null,
    // B89: the flanking designs are the character rigs at rest — a hard
    // drop shadow (first child, up-and-right), the near-black hull, the
    // character's own accent.
    silhouettes: qa('[data-mobile-silhouette]').map((svg) => ({
      key: svg.getAttribute('data-mobile-silhouette'),
      id: svg.getAttribute('data-mobile-id'),
      shadowTransform: svg.children[0]?.getAttribute('transform') || null,
      shadowFill: svg.children[0]?.querySelector('path')?.getAttribute('fill') || null,
      hullFill: [...svg.children[1]?.querySelectorAll('path') || []].some((p) => p.getAttribute('fill') === '#140806') ? '#140806' : null,
      accentFills: [...new Set([...svg.children[1]?.querySelectorAll('path') || []].map((p) => p.getAttribute('fill')).filter((f) => f && f !== '#140806' && f !== 'none'))],
      rect: rect(svg),
    })),
    titleBar: q('[data-panel="title-bar"]') ? { rect: rect(q('[data-panel="title-bar"]')), text: q('[data-panel="title-bar"]').innerText } : null,
    serverCards: qa('[data-full]').filter((n) => n.hasAttribute('data-server-id')).map((card) => ({
      id: card.getAttribute('data-server-id'),
      rect: rect(card),
      full: card.getAttribute('data-full'),
      percent: card.querySelector('[data-role="population-label"]')?.textContent || null,
      fillWidth: card.querySelector('[data-role="population-fill"]')?.style.width || null,
      joinDisabled: card.querySelector('[data-action="join"]')?.hasAttribute('disabled') || false,
    })),
    roomCards: qa('[data-room-id]').filter((n) => n.hasAttribute('data-max-players')).map((card) => ({
      id: card.getAttribute('data-room-id'),
      rect: rect(card),
      locked: card.getAttribute('data-locked'),
      style: style(card),
    })),
    friendsPanel: q('[data-panel="friends"]') ? { rect: rect(q('[data-panel="friends"]')), text: q('[data-panel="friends"]').innerText } : null,
    chatPanel: q('[data-panel="chat"]') ? { rect: rect(q('[data-panel="chat"]')), text: q('[data-panel="chat"]').innerText } : null,
    actionBoxes: Object.fromEntries(
      ['create', 'quick-join', 'avatar-shop', 'settings', 'exit', 'prev', 'next']
        .map((key) => [key, rect(q(`[data-action="${key}"]`))])
    ),
    slots: qa('[data-ready-slot]').map((slot) => ({
      index: slot.getAttribute('data-slot-index'),
      kind: slot.getAttribute('data-ready-slot'),
      rect: rect(slot),
      plate: slot.querySelector('[data-team-plate]') ? {
        bg: getComputedStyle(slot.querySelector('[data-team-plate]')).backgroundColor,
        text: slot.querySelector('[data-team-plate]').textContent,
      } : null,
      text: slot.innerText,
    })),
    stagePanel: q('[data-panel="stage"]') ? { rect: rect(q('[data-panel="stage"]')), text: q('[data-panel="stage"]').innerText } : null,
    mobilePanel: q('[data-panel="mobile"]') ? { rect: rect(q('[data-panel="mobile"]')), text: q('[data-panel="mobile"]').innerText } : null,
    readyChatPanel: q('[data-panel="chat"]') ? { rect: rect(q('[data-panel="chat"]')) } : null,
    turnPanel: q('[data-panel="turn-time"]') ? { rect: rect(q('[data-panel="turn-time"]')), text: q('[data-panel="turn-time"]').innerText } : null,
    itemsPanel: q('[data-panel="items"]') ? { rect: rect(q('[data-panel="items"]')), text: q('[data-panel="items"]').innerText } : null,
    readyButton: qa('[data-family="button"]').find((b) => /^Ready$/.test(b.textContent)) ? {
      rect: rect(qa('[data-family="button"]').find((b) => /^Ready$/.test(b.textContent))),
      style: style(qa('[data-family="button"]').find((b) => /^Ready$/.test(b.textContent))),
    } : null,
    leaveButton: q('[data-action="leave"]') ? { rect: rect(q('[data-action="leave"]')), text: q('[data-action="leave"]').textContent } : null,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  };
}
"""


def attach_events(page, events):
    page.on("console", lambda msg: events["console_errors"].append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda err: events["page_errors"].append(str(err)))
    page.on(
        "response",
        lambda res: events["bad_responses"].append({"status": res.status, "url": res.url})
        if res.status >= 400 else None,
    )


def mount_and_measure(page, screen_id, options, shot_path):
    page.evaluate(MOUNT_JS, {"screenId": screen_id, "options": options})
    page.wait_for_timeout(120)
    data = page.evaluate(MEASURE_JS)
    page.screenshot(path=shot_path)
    data["screenshot_bytes"] = os.path.getsize(shot_path)
    return data


def main():
    url = sys.argv[1]
    shot_dir = sys.argv[2] if len(sys.argv) > 2 else "/tmp"
    events = {"console_errors": [], "page_errors": [], "bad_responses": []}
    report = {"screens": {}, "events": events, "layout": {}}

    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(viewport={"width": 1280, "height": 720})
        page = context.new_page()
        attach_events(page, events)
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => document.documentElement.style.getPropertyValue('--mjolnir-design-night') !== ''",
            timeout=15000,
        )
        report["screens"]["title"] = mount_and_measure(
            page, "title", {"language": "en"}, os.path.join(shot_dir, "mjolnir-b55-title.png")
        )
        report["screens"]["serverSelect"] = mount_and_measure(
            page,
            "serverSelect",
            {"language": "en", "servers": SERVERS, "signedInAs": "Kiko"},
            os.path.join(shot_dir, "mjolnir-b55-server-select.png"),
        )
        report["screens"]["roomList"] = mount_and_measure(
            page,
            "roomList",
            {
                "language": "en",
                "rooms": ROOMS,
                "friends": FRIENDS,
                "chat": CHAT,
                "serverName": "Lantern Rock",
                "gold": 4210,
            },
            os.path.join(shot_dir, "mjolnir-b55-lobby.png"),
        )
        report["screens"]["readyRoom"] = mount_and_measure(
            page,
            "readyRoom",
            {"language": "en", "roomState": ROOM_STATE},
            os.path.join(shot_dir, "mjolnir-b55-ready-room.png"),
        )

        # The layout holds at 1920 × 1080 too: no horizontal scroll, every
        # screen inside the viewport.
        page.set_viewport_size({"width": 1920, "height": 1080})
        for screen_id, options in [
            ("title", {"language": "en"}),
            ("serverSelect", {"language": "en", "servers": SERVERS}),
            ("roomList", {"language": "en", "rooms": ROOMS, "friends": FRIENDS, "chat": CHAT}),
            ("readyRoom", {"language": "en", "roomState": ROOM_STATE}),
        ]:
            page.evaluate(MOUNT_JS, {"screenId": screen_id, "options": options})
            page.wait_for_timeout(80)
            report["layout"][screen_id] = page.evaluate(
                """() => {
                  const root = document.querySelector('#b55-mount > main');
                  const r = root.getBoundingClientRect();
                  return {
                    x: r.x, y: r.y, w: r.width, h: r.height,
                    scrollWidth: document.documentElement.scrollWidth,
                    innerWidth: window.innerWidth,
                    innerHeight: window.innerHeight,
                    overflowX: getComputedStyle(root).overflowX,
                  };
                }"""
            )
        browser.close()

    print(json.dumps(report))


if __name__ == "__main__":
    main()
