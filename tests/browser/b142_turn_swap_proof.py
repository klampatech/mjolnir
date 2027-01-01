#!/usr/bin/env python3
"""B142 criteria 1–3 — proof that the B137 probe measures the element it proved.

Two kinds of evidence:

  audit      — an AST audit of tests/browser/b137_probe.py: every
               wait_for_function predicate that reads window.__mjolnir is
               null-guarded first; set_track resolves its box through
               wait_box() (one round trip) and calls no locator().bounding_box();
               no set_track call site sits inside a try/except that swallows
               the failure; every call site checks the returned value.
  behaviour  — real headless Chromium (fail closed):
               (a) the OLD two-round-trip pattern: a predicate proves element A
                   (200x40), the element is replaced synchronously as the box is
                   read, and locator(...).bounding_box() then measures the new
                   element B (60x10) — a different element from the one proved;
               (b) wait_box() on the same page returns A's box, the box the
                   predicate measured in the same round trip, never B's;
               (c) a clamp-track that is 0x0 and replaced with a laid-out one
                   after 250 ms is waited for and returns the real box.

Usage: python3 tests/browser/b142_turn_swap_proof.py
Fail-closed: if Playwright/Chromium cannot launch it exits non-zero and
prints the error. Prints one JSON object on stdout.
"""
import ast
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import b137_probe as probe

PROBE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "b137_probe.py")
GUARD_RE = re.compile(r"window\.__mjolnir\s*&&|!\s*window\.__mjolnir")


def audit_source(path):
    src = open(path, encoding="utf-8").read()
    tree = ast.parse(src)
    parents = {}
    for node in ast.walk(tree):
        for child in ast.iter_child_nodes(node):
            parents[child] = node

    predicates = []
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr == "wait_for_function"
        ):
            seg = ast.get_source_segment(src, node.args[0]) or ""
            reads_mjolnir = "__mjolnir" in seg
            guarded = (not reads_mjolnir) or bool(GUARD_RE.search(seg))
            predicates.append(
                {"line": node.lineno, "reads_mjolnir": reads_mjolnir, "guarded": guarded}
            )
    predicates.sort(key=lambda p: p["line"])

    set_track_def = next(
        n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name == "set_track"
    )
    set_track_body = ast.get_source_segment(src, set_track_def) or ""
    uses_wait_box = "wait_box(" in set_track_body
    set_track_bounding_box = "bounding_box" in set_track_body
    bounding_box_calls = sum(
        1
        for n in ast.walk(tree)
        if isinstance(n, ast.Attribute) and n.attr == "bounding_box"
    )

    call_sites = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "set_track":
            in_try = False
            in_swallowing_try = False
            parent = parents.get(node)
            assigned = None
            if isinstance(parent, ast.Assign) and len(parent.targets) == 1 and isinstance(parent.targets[0], ast.Name):
                assigned = parent.targets[0].id
            cur = node
            while cur in parents:
                cur = parents[cur]
                if isinstance(cur, ast.Try):
                    in_try = True
                    for handler in cur.handlers:
                        if any(isinstance(stmt, ast.Pass) for stmt in handler.body):
                            in_swallowing_try = True
            checked = bool(
                assigned
                and re.search(re.escape(f'{assigned}["value"] is not None'), src)
            )
            call_sites.append(
                {
                    "line": node.lineno,
                    "in_try": in_try,
                    "in_swallowing_try": in_swallowing_try,
                    "assigned": assigned,
                    "return_checked": checked,
                }
            )
    call_sites.sort(key=lambda c: c["line"])

    audit = {
        "wait_for_function_count": len(predicates),
        "predicates": predicates,
        "all_mjolnir_predicates_guarded": all(
            p["guarded"] for p in predicates if p["reads_mjolnir"]
        ),
        "set_track_uses_wait_box": uses_wait_box,
        "set_track_has_bounding_box": set_track_bounding_box,
        "bounding_box_calls": bounding_box_calls,
        "set_track_call_sites": call_sites,
    }
    assert audit["all_mjolnir_predicates_guarded"], "an unguarded window.__mjolnir predicate remains"
    assert uses_wait_box and not set_track_bounding_box, "set_track does not resolve its box atomically"
    assert bounding_box_calls == 0, "a separate locator bounding_box measurement remains"
    assert len(call_sites) == 3, f"expected 3 set_track call sites, found {len(call_sites)}"
    for site in call_sites:
        assert not site["in_swallowing_try"], (
            f"set_track call at line {site['line']} is inside a try/except that swallows the failure"
        )
        assert site["return_checked"], f"set_track call at line {site['line']} does not check its return"
    return audit


SWAP_PAGE = """<!doctype html><html><body>
<div data-role="clamp-track" class="proved" id="proved"></div>
<style>
  .proved { position: absolute; left: 10px; top: 20px; width: 200px; height: 40px; }
  .replacement { position: absolute; left: 300px; top: 20px; width: 60px; height: 10px; }
</style>
<script>
  window.__swapArmed = true;
  window.__swapRan = false;
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    const rect = original.call(this);
    if (window.__swapArmed && this.getAttribute('data-role') === 'clamp-track') {
      window.__swapArmed = false;
      window.__swapRan = true;
      const replacement = document.createElement('div');
      replacement.setAttribute('data-role', 'clamp-track');
      replacement.className = 'replacement';
      this.parentNode.replaceChild(replacement, this);
    }
    return rect;
  };
</script>
</body></html>"""

OLD_PATTERN_PREDICATE = """() => {
  const el = document.querySelector('[data-role="clamp-track"]');
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}"""

LAZY_PAGE = """<!doctype html><html><body>
<div data-role="clamp-track" id="lazy" style="position:absolute;left:5px;top:6px;width:0;height:0"></div>
<script>
  setTimeout(() => {
    const old = document.getElementById('lazy');
    const el = document.createElement('div');
    el.setAttribute('data-role', 'clamp-track');
    el.style.cssText = 'position:absolute;left:40px;top:50px;width:200px;height:20px';
    old.parentNode.replaceChild(el, old);
  }, 250);
</script>
</body></html>"""


def run_behaviour():
    from playwright.sync_api import sync_playwright

    out = {}
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(headless=True)
        except Exception as exc:  # noqa: BLE001
            raise SystemExit(f"B142 proof: chromium could not launch: {exc}")

        try:
            # (a) OLD two-round-trip pattern measures a different element.
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.set_content(SWAP_PAGE)
            page.wait_for_function(OLD_PATTERN_PREDICATE, timeout=5000)
            swapped = page.evaluate("() => window.__swapRan")
            old_box = page.locator('[data-role="clamp-track"]').first.bounding_box()
            old_measured_rect = page.evaluate(
                """() => {
                  const el = document.querySelector('[data-role="clamp-track"]');
                  const r = el.getBoundingClientRect();
                  return { x: r.x, y: r.y, width: r.width, height: r.height };
                }"""
            )
            out["old_pattern"] = {
                "swap_ran_between_round_trips": bool(swapped),
                "proved_box": {"x": 10, "y": 20, "width": 200, "height": 40},
                "measured_box": old_box,
                "current_element_box": old_measured_rect,
            }
            assert swapped, "the swap did not run during the old predicate"
            assert old_box is not None, "old locator measured None instead of the replacement"
            assert abs(old_box["x"] - 300) < 1 and abs(old_box["width"] - 60) < 1, (
                f"old pattern did not measure the replacement: {old_box}"
            )

            # (b) wait_box returns the box measured by the predicate itself.
            page2 = browser.new_page(viewport={"width": 1280, "height": 720})
            page2.set_content(SWAP_PAGE)
            new_box = probe.wait_box(page2, probe.TRACK_SELECTOR, timeout=5000)
            new_swapped = page2.evaluate("() => window.__swapRan")
            replacement_box = page2.evaluate(
                """() => {
                  const el = document.querySelector('[data-role="clamp-track"]');
                  const r = el.getBoundingClientRect();
                  return { x: r.x, y: r.y, width: r.width, height: r.height };
                }"""
            )
            out["atomic_pattern"] = {
                "swap_ran_during_predicate": bool(new_swapped),
                "wait_box": new_box,
                "current_element_box": replacement_box,
            }
            assert new_swapped, "the swap did not run during wait_box's predicate"
            assert abs(new_box["x"] - 10) < 1 and abs(new_box["width"] - 200) < 1, (
                f"wait_box did not return the proven element's box: {new_box}"
            )
            assert abs(new_box["width"] - replacement_box["width"]) > 1, (
                "wait_box measured the replacement element"
            )

            # (c) an unlaid / rebuilt widget is waited for, not measured early.
            page3 = browser.new_page(viewport={"width": 1280, "height": 720})
            page3.set_content(LAZY_PAGE)
            started = time.monotonic()
            lazy_box = probe.wait_box(page3, probe.TRACK_SELECTOR, timeout=5000)
            elapsed = time.monotonic() - started
            out["lazy_widget"] = {"elapsed_seconds": round(elapsed, 3), "box": lazy_box}
            assert elapsed >= 0.2, f"wait_box did not wait for the replacement: {elapsed:.3f}s"
            assert abs(lazy_box["x"] - 40) < 1 and abs(lazy_box["width"] - 200) < 1, (
                f"wait_box did not measure the laid-out replacement: {lazy_box}"
            )

            page.close()
            page2.close()
            page3.close()
        finally:
            browser.close()
    return out


def main():
    audit = audit_source(PROBE)
    try:
        from playwright.sync_api import sync_playwright  # noqa: F401
    except ImportError:
        print("B142 proof FAILED: playwright is not installed — fail closed", file=sys.stderr)
        return 1
    try:
        behaviour = run_behaviour()
    except SystemExit as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except Exception as exc:  # noqa: BLE001
        print(f"B142 proof FAILED: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    output = {"proof": "b142-turn-swap", "audit": audit, "behaviour": behaviour, "ok": True}
    print(json.dumps(output, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
