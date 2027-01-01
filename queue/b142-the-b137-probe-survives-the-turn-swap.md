# B142 — the B137 probe survives the turn swap

**Lane:** infra · **Tier:** 2 · **Depends on:** B137
**Scorecard:** `queue/scorecards/b142-the-b137-probe-survives-the-turn-swap-scorecard.md`
**Filed by:** Evo, 2027-01-01, from a red local gate on PR #333.

## The flake

`node --test tests/` fails intermittently on

```
not ok 182 - B137.3: a real two-browser match plays the whole flow live
(one run, real Chromium, fail-closed)
```

with the probe's own message:

```
B137 step 'second_shot_by_other' FAILED: StepError: clamp-track has no bounding box
B137 probe failed at step 'second_shot_by_other': StepError: clamp-track has no bounding box
```

It is **pre-existing** — it has bitten the gate on four recorded runs:

| CI log | PR |
|---|---|
| `pr-316-d1f537b.log` | #316 |
| `pr-322-1a9b52f.log` | #322 |
| `pr-323-6ee345a.log` | #323 |
| `pr-333-660217e.log` | #333 (twice) |

**This is a different probe from B140.** B140 covers
`tests/browser/b81_probe.py`; `grep -c b137 queue/b140-*.md` is **0** —
B140 never mentions this file. The two fail for different reasons and
neither fix covers the other.

## The cause — the aim widget is re-created under the probe

`tests/browser/b137_probe.py`'s `set_track` waits for the aim widget and
then measures it:

```python
def set_track(page, target):
    """Drag the REAL pointer on the clamp track until it reads `target`."""
    page.wait_for_function(
        """() => {
          const el = document.querySelector('[data-role="clamp-track"]');
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }""",
        timeout=10000,
    )
    box = page.locator('[data-role="clamp-track"]').first.bounding_box()
    check(box and box["width"] > 0, "clamp-track has no bounding box")
```

The predicate and the measurement are **two separate round trips**. Between
them the widget can be torn down and rebuilt, so the `wait_for_function`
passes on the *old* element and the `locator(...).bounding_box()` measures
the *new* one — which may not have been laid out yet, so it returns
`None`.

That happens at the turn swap, which is exactly where the failing step
sits. `second_shot` calls `set_track(old_page, ...)` at
`tests/browser/b137_probe.py:1301` — on the client that has just **lost**
the turn, whose aim widget is mid-rebuild. The same unguarded pattern is
at `:1024` and `:1228`.

The calls at `:1228` and `:1301` are wrapped in `try/except: pass`, so a
failure there is swallowed — but `:1301` is *outside* the swallow in the
failing path, and the unwrapped `check` at `:554` raises `StepError`,
which `step()` turns into a hard failure.

## What the bead must fix

- The predicate and the measurement must be **one** round trip: resolve the
  element handle once (or read the box **inside** the same `evaluate` that
  proves the width), and measure that handle.
- Every `set_track` call site must be guarded the same way — the two
  `except Exception: pass` blocks are hiding real failures rather than
  making the probe robust.
- `tests/browser/b137_probe.py` has **15** `wait_for_function` calls; the
  same read-then-measure race is likely in more than one of them.
- The probe must pass **five consecutive times** in a row, as B140's does
  for `b81_probe.py`.
- The gate is fail-closed, so an intermittently red `main` blocks every
  lane's merge. This is the **fourth** recorded occurrence.
