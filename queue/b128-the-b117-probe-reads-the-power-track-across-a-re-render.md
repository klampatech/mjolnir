# B128 — the B117 probe reads the power track across a re-render

**Lane:** art · **Tier:** 2 · **Depends on:** B117
**Scorecard:** `queue/scorecards/b128-the-b117-probe-reads-the-power-track-across-a-re-render-scorecard.md`
**Filed by:** Evo, 2026-12-31, from a red full-suite run on `main`.

## The flake

`node --test tests/` on pristine `origin/main` (`29c7efe`) fails **one** test
— `not ok 91 - B117.6 real browser: option menu (top-left button + Esc),
Slice/Sniper/Dragshot, mouse speed, volumes/background, charge cancelled on
mode change, persistence`:

```
File "tests/browser/b117_probe.py", line 484, in run_scenario
  pbox = wait_for_box(page, "power-track")
File "tests/browser/b117_probe.py", line 87, in wait_for_box
  raise AssertionError(f"{role} has no box")
AssertionError: power-track has no box
```

It is **intermittent, and it is pre-existing** — the same test failed on
older heads (`pr-287-e24b037`, `pr-288-8e604db`, `pr-286-714fa40`) and
passed on others (`pr-286-2c59b97`, `pr-300-28c59a3`) with no code change in
between. The repo's own gate is fail-closed, so an intermittently red `main`
blocks merges intermittently.

## The cause — the wait is not the read

`wait_for_box()` already waits for a laid-out element before reading it,
and its own docstring says why:

```python
def wait_for_box(page, role, timeout=8000):
    """Wait until the element has been laid out with a real box, then read it
    once. A one-shot bounding_box() read that asserts on a missing box is a
    race (the element can be absent for a frame while the screen mounts);
    the fix is to WAIT for the element to have a box."""
    page.wait_for_function(... r.width > 0 && r.height > 0 ..., timeout=timeout)
    box = page.locator(f'[data-role="{role}"]').first.bounding_box()
    if not box or not (box["width"] > 0) or not (box["height"] > 0):
        raise AssertionError(f"{role} has no box")
    return box
```

⇒ **The failure is NOT the wait.** A timeout would raise `TimeoutError`;
this raises the probe's own `AssertionError`, which is only reachable
**after** the wait succeeded. So the element had a real, non-zero box at
wait time, and the `bounding_box()` read on the very next line returned
nothing.

⇒ **The battle HUD re-mounts.** The HUD re-renders whenever the shell
state changes (the power fill's `data-power` attribute updates every
frame), so the element the wait found is **replaced** between the wait and
the read. The locator then resolves to a node that is detached or absent,
and `bounding_box()` returns `None`.

⇒ **The fix is to WAIT AND READ TOGETHER, in one retry loop.** The wait and
the read must be the same operation, retried until the element that the
wait saw is still the element the read sees. Fixing it in `wait_for_box()`
fixes every caller — the probe uses it for the power track, the aim track
and the wind dial.

⇒ **This is the probe's bug, not the game's.** The game renders a
laid-out power track; the measurement is what raced.

## The criteria

1. `wait_for_box()` **retries the read inside the same timeout** — if the
   element is re-rendered between the wait and the read, the pair is
   repeated instead of raising `<role> has no box`.
2. The failure mode is **proved by BEHAVIOUR**: a probe run in which the
   power track is re-rendered between the wait and the read still gets its
   box and the probe continues.
3. `tests/browser/b117_probe.py` completes **five consecutive times** on the
   current build in a real browser, with no `has no box` failure.
4. The repo's full suite is **green at the PR's head sha** — this bead does
   not weaken any assertion to get there.

⇒ **This bead is NOT a bar item.** The bar's definition of done is the two
generated reports (the conformance matrix at zero violations and the
browser playtest matrix at zero false propositions), the deployed sha and
the closed gameplay beads. A race in the harness's own suite does not
change whether the game plays like the original, so it must not reopen a
met bar — it must simply be fixed, because an intermittently red `main`
blocks every lane's merge.
