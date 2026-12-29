#!/usr/bin/env python3
"""B73 — the room lets you pick a team (real browser, two live clients).

Usage: python3 tests/browser/b73_probe.py <page-url>

Opens two independent browser contexts against the live host, presses Play
on both to reach the ready room, and proves:

  1. after both clients joined, the room's server state has the two players
     on DIFFERENT teams (the client balance intent went through room:team
     and the server applied it);
  2. each ready room offers a team control for cinder and tide, with that
     page's own team marked selected (`data-selected`, `aria-pressed`, the
     team plate colour), the 'Team Cinder vs Team Tide' line names the real
     teams, and each slot's name plate carries its server team;
  3. picking a team on page 1 sends room:team; the server decides and the
     room is still on two different teams, with each page's own team
     selected;
  4. the battle frame's name plate carries the team from the server state;
  5. the results screen mounted with the server's result payload and the
     last turn:state shows each player's team and the winner's team.

Prints one JSON object on stdout. Fails non-zero (no JSON) when Chromium
cannot launch — never skips.
"""

import json
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1280, "height": 720}

MEASURE_ROOM_JS = """
() => {
  const root = document.querySelector('[data-screen="readyRoom"]');
  const q = (sel) => (root ? root.querySelector(sel) : null);
  const qa = (sel) => (root ? [...root.querySelectorAll(sel)] : []);
  const s = window.__mjolnir.shell.getState();
  return {
    readyRoom: !!root,
    state: {
      players: s.players.map((p) => ({
        slot: p.slot, id: p.id, displayName: p.displayName, team: p.team,
      })),
      teams: s.teams,
    },
    controls: qa('[data-team-control]').map((el) => ({
      team: el.getAttribute('data-team'),
      selected: el.getAttribute('data-selected'),
      pressed: el.getAttribute('aria-pressed'),
      text: el.textContent.trim(),
      background: getComputedStyle(el).backgroundColor,
    })),
    teamVs: {
      text: q('[data-role="team-vs"]')?.textContent || null,
      teamA: q('[data-role="team-vs"]')?.getAttribute('data-team-a') || null,
      teamB: q('[data-role="team-vs"]')?.getAttribute('data-team-b') || null,
    },
    plates: qa('[data-team-plate="true"]').map((el) => ({
      slot: el.closest('[data-ready-slot="occupied"]')?.getAttribute('data-slot-index') || null,
      team: el.getAttribute('data-team'),
      background: getComputedStyle(el).backgroundColor,
      text: el.textContent.trim(),
    })),
  };
}
"""

MEASURE_BATTLE_JS = """
() => {
  const s = window.__mjolnir.shell.getState();
  const root = document.querySelector('[data-screen="battle"]');
  const rows = root
    ? [...root.querySelectorAll('[data-role="roster-player"]')].map((row) => {
        const np = row.querySelector('[data-role="name-plate"]');
        const tp = row.querySelector('[data-role="team-plate"]');
        return {
          slot: row.getAttribute('data-player-slot'),
          team: row.getAttribute('data-player-team'),
          text: row.textContent,
          namePlate: !!np,
          namePlateTeam: np ? np.getAttribute('data-player-team') : null,
          teamPlate: tp
            ? {
                team: tp.getAttribute('data-team'),
                text: tp.textContent.trim(),
                background: getComputedStyle(tp).backgroundColor,
              }
            : null,
        };
      })
    : [];
  return {
    state: {
      players: s.players.map((p) => ({
        slot: p.slot, id: p.id, displayName: p.displayName, team: p.team,
      })),
    },
    rows,
  };
}
"""

MOUNT_RESULTS_JS = """
async () => {
  const mod = await import('/ui/results.js');
  const s = window.__mjolnir.shell.getState();
  const players = s.players.map((p) => ({ ...p }));
  const payload = {
    winner: players[0].displayName,
    winnerId: players[0].id,
    scores: players.map((p, i) => ({ name: p.displayName, score: 100 - i * 10 })),
    goldEarned: 25,
    rule: 'last-standing',
  };
  const screen = mod.createScreen({
    language: 'en',
    payload,
    roomState: { players },
  });
  const old = document.getElementById('b73-mount');
  if (old) old.remove();
  const holder = document.createElement('div');
  holder.id = 'b73-mount';
  holder.style.position = 'absolute';
  holder.style.left = '0';
  holder.style.top = '0';
  holder.style.width = '100%';
  holder.style.height = '720px';
  holder.style.zIndex = '9999';
  document.body.appendChild(holder);
  const root = screen.render(document);
  holder.appendChild(root);
  const rows = [...root.querySelectorAll('[data-role="result-team-plate"]')].map((el) => ({
    player: el.getAttribute('data-for-player'),
    team: el.getAttribute('data-team'),
    text: el.textContent.trim(),
    background: getComputedStyle(el).backgroundColor,
  }));
  const wt = root.querySelector('[data-field="winnerTeam"]');
  return {
    rows,
    winnerTeam: wt
      ? {
          team: wt.getAttribute('data-team'),
          text: wt.textContent.trim(),
          background: getComputedStyle(wt).backgroundColor,
        }
      : null,
  };
}
"""


def wait_title(page):
    page.wait_for_function(
        "() => !!document.querySelector('[data-screen=\"title\"]')",
        timeout=20000,
    )
    page.wait_for_function(
        "() => window.__mjolnir && window.__mjolnir.shell &&"
        " window.__mjolnir.shell.getState().connection === 'connected'",
        timeout=20000,
    )


def send_intent(page, message_type, payload):
    page.evaluate(
        """async ({ messageType, payload }) => {
          const protocol = await import('/shared/protocol.js');
          window.__mjolnir.net.sendIntent(protocol.createMessage(messageType, payload));
        }""",
        {"messageType": message_type, "payload": payload},
    )


def main():
    if len(sys.argv) < 2:
        print("usage: b73_probe.py <page-url>", file=sys.stderr)
        sys.exit(2)
    url = sys.argv[1]
    report = {
        "engine": "chromium",
        "viewport": VIEWPORT,
        "events": {"console_errors": [], "page_errors": [], "bad_responses": []},
    }
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(f"b73 probe: chromium could not launch: {err}", file=sys.stderr)
            sys.exit(1)
        pages = []
        try:
            for _ in range(2):
                ctx = browser.new_context(viewport=VIEWPORT)
                page = ctx.new_page()
                page.on(
                    "console",
                    lambda msg: report["events"]["console_errors"].append(msg.text)
                    if msg.type == "error"
                    else None,
                )
                page.on(
                    "pageerror",
                    lambda err: report["events"]["page_errors"].append(str(err)),
                )
                page.on(
                    "response",
                    lambda res: report["events"]["bad_responses"].append(
                        {"status": res.status, "url": res.url}
                    )
                    if res.status >= 400
                    else None,
                )
                page.goto(url, wait_until="load")
                wait_title(page)
                pages.append((ctx, page))

            page1 = pages[0][1]
            page2 = pages[1][1]
            for pg in (page1, page2):
                pg.locator('[data-menu-item="play"]').first.click(timeout=8000)
                pg.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"readyRoom\"]')",
                    timeout=15000,
                )
            for pg in (page1, page2):
                pg.wait_for_function(
                    "() => document.querySelectorAll('[data-team-control]').length === 2 &&"
                    " window.__mjolnir.shell.getState().players.length === 2 &&"
                    " (() => { const ps = window.__mjolnir.shell.getState().players;"
                    " return ps[0].team !== ps[1].team; })()",
                    timeout=15000,
                )
            page1.wait_for_timeout(250)
            report["initial"] = {
                "page1": page1.evaluate(MEASURE_ROOM_JS),
                "page2": page2.evaluate(MEASURE_ROOM_JS),
            }

            # Pick a team on page 1 (Tide): the server applies room:team and
            # the balance intent keeps the room on two different teams.
            page1.locator('[data-screen="readyRoom"] [data-team-control][data-team="tide"]').click(
                timeout=8000
            )
            for pg in (page1, page2):
                pg.wait_for_function(
                    "() => { const ps = window.__mjolnir.shell.getState().players;"
                    " return ps.length === 2 && ps[0].team === 'tide' && ps[1].team === 'cinder'; }",
                    timeout=15000,
                )
            page1.wait_for_function(
                "() => { const el = document.querySelector('[data-team-control][data-team=\"tide\"]');"
                " return !!el && el.getAttribute('data-selected') === 'true'; }",
                timeout=10000,
            )
            page2.wait_for_function(
                "() => { const el = document.querySelector('[data-team-control][data-team=\"cinder\"]');"
                " return !!el && el.getAttribute('data-selected') === 'true'; }",
                timeout=10000,
            )
            page1.wait_for_timeout(150)
            report["afterPick"] = {
                "page1": page1.evaluate(MEASURE_ROOM_JS),
                "page2": page2.evaluate(MEASURE_ROOM_JS),
            }

            # Start the match and measure the battle frame's name plates.
            for pg in (page1, page2):
                send_intent(pg, "room:ready", {"ready": True})
            for pg in (page1, page2):
                pg.wait_for_function(
                    "() => !!document.querySelector('[data-screen=\"battle\"]') &&"
                    " document.querySelectorAll('[data-screen=\"battle\"] [data-role=\"roster-player\"]').length === 2",
                    timeout=15000,
                )
            page1.wait_for_timeout(150)
            report["battle"] = page1.evaluate(MEASURE_BATTLE_JS)

            # The results screen with the server's result payload and the last
            # turn:state (roomState): every row and the winner line show team.
            report["results"] = page1.evaluate(MOUNT_RESULTS_JS)
        finally:
            for ctx, _ in pages:
                try:
                    ctx.close()
                except Exception:  # noqa: BLE001
                    pass
            browser.close()
    print(json.dumps(report))


if __name__ == "__main__":
    main()
