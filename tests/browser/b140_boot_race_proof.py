#!/usr/bin/env python3
"""B140 criterion 2 — behavioural proof that the B81 probe survives the boot
race: a predicate that reads `window.__mjolnir` before the client has defined
it must WAIT (Playwright retries a false predicate) instead of aborting the
wait_for_function call with a TypeError.

Three measurements against the real committed predicates in b81_probe.py:

  (a) the OLD unguarded predicates run against a page with no
      `window.__mjolnir`: each raises a TypeError out of wait_for_function
      immediately (it never waits);
  (b) the NEW guarded predicates run against the same never-booted page:
      each retries until the timeout and raises TimeoutError — never a
      TypeError;
  (c) the NEW guarded predicates run against a page whose boot is delayed
      (window.__mjolnir and the roster appear ~700 ms after load): each
      waits through the undefined window and returns truthy, and the run
      continues to read the live state.

Usage: python3 tests/browser/b140_boot_race_proof.py
Fail-closed: if Playwright/Chromium cannot launch it exits non-zero and
prints the error. Prints one JSON object on stdout.
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from playwright.sync_api import sync_playwright

import b81_probe as probe

BOOT_DELAY_MS = 700
SHORT_TIMEOUT_MS = 400


def booted_page_body(delay_ms):
    return f"""<!doctype html><html><body>
<script>
  setTimeout(() => {{
    for (const slot of [0, 1]) {{
      const row = document.createElement("div");
      row.setAttribute("data-role", "roster-player");
      row.setAttribute("data-player-slot", String(slot));
      row.setAttribute("data-hp", "1000");
      row.setAttribute("data-delay", slot === 0 ? "520" : "480");
      document.body.appendChild(row);
    }}
    const fire = document.createElement("button");
    fire.setAttribute("data-role", "fire");
    document.body.appendChild(fire);
    window.__mjolnir = {{
      shell: {{
        getState: () => ({{
          connection: "connected",
          players: [{{ slot: 0, typeId: 0 }}, {{ slot: 1, typeId: 5 }}],
          shotResults: [{{}}],
          turn: 1,
        }}),
      }},
      flow: {{ getState: () => ({{ screen: "battle" }}) }},
      messages: [
        {{
          type: "turn:state",
          players: [
            {{ slot: 0, hp: 1000, delay: 520 }},
            {{ slot: 1, hp: 1000, delay: 480 }},
          ],
        }},
      ],
    }};
  }}, {delay_ms});
</script></body></html>"""


# The pre-B140 predicates, verbatim (the ones that dereferenced
# window.__mjolnir with no null-check).
OLD_PREDICATES = {
    "shot_results": (
        "n => { const s = window.__mjolnir.shell.getState();"
        " return (s.shotResults || []).length >= n && s.turn >= n; }",
        {"arg": 1},
    ),
    "roster_synced": (
        """() => {
          const ms = window.__mjolnir.messages.filter((m) => m.type === 'turn:state');
          const st = ms.length ? ms[ms.length - 1] : null;
          if (!st) return false;
          const rows = [...document.querySelectorAll('[data-role="roster-player"]')];
          if (rows.length !== st.players.length) return false;
          return st.players.every((pl) => {
            const row = rows.find(
              (r) => r.getAttribute('data-player-slot') === String(pl.slot)
            );
            return (
              !!row &&
              row.getAttribute('data-delay') === String(pl.delay) &&
              row.getAttribute('data-hp') === String(pl.hp)
            );
          });
        }""",
        {},
    ),
    "players_two": (
        "() => window.__mjolnir.shell.getState().players.length === 2",
        {},
    ),
    "tank_select": (
        "() => { const ps = window.__mjolnir.shell.getState().players;"
        " return ps.some(p => p.slot === 0 && p.typeId === 0) &&"
        " ps.some(p => p.slot === 1 && p.typeId === 5); }",
        {},
    ),
    "battle_screen": (
        "() => window.__mjolnir.flow.getState().screen === 'battle' &&"
        " !!document.querySelector('[data-role=\"fire\"]') &&"
        " document.querySelectorAll('[data-role=\"roster-player\"]').length === 2;",
        {},
    ),
}

NEW_PREDICATES = {
    "shot_results": (probe.SHOT_RESULTS_PREDICATE, {"arg": 1}),
    "roster_synced": (probe.ROSTER_SYNCED_PREDICATE, {}),
    "players_two": (probe.PLAYERS_TWO_PREDICATE, {}),
    "tank_select": (probe.TANK_SELECT_PREDICATE, {}),
    "battle_screen": (probe.BATTLE_SCREEN_PREDICATE, {}),
}


def attempt(page, predicate, kwargs, timeout):
    start = time.monotonic()
    try:
        page.wait_for_function(predicate, timeout=timeout, **kwargs)
        return {"outcome": "returned", "ms": int((time.monotonic() - start) * 1000)}
    except Exception as err:  # noqa: BLE001 — we classify the failure here
        msg = str(err)
        kind = "TimeoutError" if "Timeout" in type(err).__name__ else type(err).__name__
        if "TypeError" in msg:
            kind = "TypeError"
        return {
            "outcome": "raised",
            "kind": kind,
            "ms": int((time.monotonic() - start) * 1000),
            "sample": msg.splitlines()[0][:180],
        }


def main():
    out = {}
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:  # noqa: BLE001 — fail closed, never skip
            print(json.dumps({"error": f"chromium could not launch: {err}"}))
            return 1
        try:
            # (a) old unguarded predicates on a page with no window.__mjolnir
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.set_content("<!doctype html><html><body></body></html>")
            old = {name: attempt(page, pred, kw, SHORT_TIMEOUT_MS)
                   for name, (pred, kw) in OLD_PREDICATES.items()}
            out["old_unguarded_never_booted"] = old

            # (b) new guarded predicates on the same never-booted page
            new = {name: attempt(page, pred, kw, SHORT_TIMEOUT_MS)
                   for name, (pred, kw) in NEW_PREDICATES.items()}
            out["new_guarded_never_booted"] = new
            page.close()

            # (c) new guarded predicates through a delayed boot: each gets its
            # own freshly-loading page so it independently waits through the
            # undefined window and then proceeds
            delayed = {}
            for name, (pred, kw) in NEW_PREDICATES.items():
                page = browser.new_page(viewport={"width": 1280, "height": 720})
                page.set_content(booted_page_body(BOOT_DELAY_MS))
                delayed[name] = attempt(page, pred, kw, 5000)
                page.close()
            out["new_guarded_delayed_boot"] = delayed
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.set_content(booted_page_body(0))
            page.wait_for_function(
                "() => !!(window.__mjolnir && window.__mjolnir.shell)", timeout=5000
            )
            out["continues"] = {
                "turn": page.evaluate("() => window.__mjolnir.shell.getState().turn"),
                "roster_rows": page.evaluate(
                    "() => document.querySelectorAll('[data-role=\"roster-player\"]').length"
                ),
                "screen": page.evaluate("() => window.__mjolnir.flow.getState().screen"),
            }
            page.close()
        finally:
            browser.close()
    print(json.dumps(out))

    old_ok = all(
        r["outcome"] == "raised"
        and r["kind"] == "TypeError"
        and r["ms"] < SHORT_TIMEOUT_MS
        for r in out["old_unguarded_never_booted"].values()
    )
    new_timeout_ok = all(
        r["outcome"] == "raised"
        and r["kind"] == "TimeoutError"
        and r["ms"] >= SHORT_TIMEOUT_MS - 100
        for r in out["new_guarded_never_booted"].values()
    )
    delayed_ok = all(
        r["outcome"] == "returned" and r["ms"] >= BOOT_DELAY_MS - 150
        for r in out["new_guarded_delayed_boot"].values()
    )
    cont = out["continues"]
    cont_ok = cont["turn"] == 1 and cont["roster_rows"] == 2 and cont["screen"] == "battle"
    if not (old_ok and new_timeout_ok and delayed_ok and cont_ok):
        print("b140 boot-race proof: FAILED", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
