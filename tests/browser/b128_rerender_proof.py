#!/usr/bin/env python3
"""B128 criterion 2 — behavioural proof of the re-render race and its fix.

The page re-renders the power track on a 20 ms cycle: the node is torn down
for 10 ms of each cycle (ABSENT) and rebuilt with a fresh `data-power`. That
is the HUD's behaviour — it re-renders whenever the shell state changes, and
the power fill's `data-power` updates every frame.

  (a) the OLD implementation (wait_for_function, then a SEPARATE locator
      read) run 200 times across the storm: it raises
      "<role> has no box" — the failure mode is real and reproducible;
  (b) the NEW implementation (wait AND read in ONE polled evaluate) run 200
      times across the same storm: every trial returns a real box, zero
      failures, and the run continues to its next step.

Usage: python3 tests/browser/b128_rerender_proof.py
Fail-closed: if Playwright/Chromium cannot launch it exits non-zero and
prints the error. Prints one JSON object on stdout.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from playwright.sync_api import sync_playwright

import b117_probe as probe

PAGE = """<!doctype html><html><body>
<div id="host"></div>
<script>
  let n = 0;
  function mount() {
    const el = document.createElement("div");
    el.setAttribute("data-role", "power-track");
    el.style.width = "200px";
    el.style.height = "28px";
    el.setAttribute("data-power", String(++n));
    document.getElementById("host").replaceChildren(el);
  }
  // the HUD re-render: tear the node down, rebuild it 10ms later, every 20ms
  setInterval(() => {
    document.getElementById("host").replaceChildren();
    setTimeout(mount, 10);
  }, 20);
  mount();
</script></body></html>"""


def old_one_shot(page, role, timeout):
    """The pre-B128 implementation, verbatim."""
    page.wait_for_function(
        """(role) => {
          const el = document.querySelector('[data-role="' + role + '"]');
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }""",
        arg=role,
        timeout=timeout,
    )
    box = page.locator(f'[data-role="{role}"]').first.bounding_box()
    if not box or not (box["width"] > 0) or not (box["height"] > 0):
        raise AssertionError(f"{role} has no box")
    return box


def run_trials(fn, trials, timeout):
    boxes, errors = [], []
    for _ in range(trials):
        try:
            boxes.append(fn(timeout))
        except Exception as err:
            errors.append(f"{type(err).__name__}: {err}")
    return boxes, errors


def main():
    out = {}
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as err:
            print(json.dumps({"error": f"chromium could not launch: {err}"}))
            return 1
        try:
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.set_content(PAGE)
            page.wait_for_timeout(150)

            old_boxes, old_errors = run_trials(
                lambda t: old_one_shot(page, "power-track", t), 200, 1500
            )
            out["old_one_shot_under_storm"] = {
                "trials": 200,
                "boxes": len(old_boxes),
                "errors": len(old_errors),
                "error_kinds": sorted({e.split(":")[0] for e in old_errors}),
                "sample_error": old_errors[0] if old_errors else None,
            }

            new_boxes, new_errors = run_trials(
                lambda t: probe.wait_for_box(page, "power-track", timeout=t),
                200,
                2000,
            )
            out["new_wait_and_read_under_storm"] = {
                "trials": 200,
                "boxes": len(new_boxes),
                "errors": len(new_errors),
                "sample_error": new_errors[0] if new_errors else None,
                "all_real": all(
                    b["width"] > 0 and b["height"] > 0 for b in new_boxes
                ),
                "sample": new_boxes[0] if new_boxes else None,
            }

            # the run CONTINUES: the step after the read still works. The
            # storm keeps tearing the node down, so read it null-safely and
            # retry — exactly what a probe step does after wait_for_box.
            page.wait_for_timeout(60)
            present = power = None
            for _ in range(50):
                present = page.evaluate(
                    "() => document.querySelectorAll('[data-role=\"power-track\"]').length"
                )
                if present:
                    power = page.evaluate(
                        "() => { const el = document.querySelector('[data-role=\"power-track\"]');"
                        " return el ? Number(el.getAttribute('data-power')) : null; }"
                    )
                    break
                page.wait_for_timeout(20)
            out["continues"] = {"track_present": present, "power_attribute": power}
        finally:
            browser.close()
    print(json.dumps(out))

    old = out["old_one_shot_under_storm"]
    new = out["new_wait_and_read_under_storm"]
    cont = out["continues"]
    ok = (
        old["errors"] > 0
        and old["sample_error"] == "AssertionError: power-track has no box"
        and new["boxes"] == 200
        and new["errors"] == 0
        and new["all_real"]
        and isinstance(cont["track_present"], int)
        and cont["track_present"] >= 1
        and isinstance(cont["power_attribute"], int)
        and cont["power_attribute"] > 0
    )
    if not ok:
        print("b128 proof: FAILED", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
