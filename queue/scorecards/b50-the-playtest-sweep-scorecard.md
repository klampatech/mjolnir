# B50 scorecard — the-playtest-sweep

**Bead:** `queue/b50-the-playtest-sweep.md`
bead: B50
**Lane:** infra

Every row must be PASS, or FAIL with the reason. A ticked row is a claim
to verify, not proof. A row that names a tool is checked WITH that tool.

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the matrix exists at docs/playtest/matrix.md, one row per scenario, with the result and the evidence | PASS | `docs/playtest/matrix.md` written: all 31 scenarios (flows 1-8, gameplay 9-18, edges 19-26, browsers 27-29, look 30-31), each with a result and the tool/evidence that proved it. |
| 2 | every row is green and each names the tool that proved it | FAIL | Not every row is green. The genuine game gaps are filed as beads and their rows stay RED: #6 exit (→ B52), #17/#18/#31 winner (→ B51), #23 restart (→ B53). The sweep-probe mechanics rows (#3/#5/#9-16/#20/#22/#25/#26/#31) are infra-lane probe defects (control selectors + the `send_intent` import context after a cascade), filed as the split noted in the PR body — not game gaps. See *Decisions taken*. |
| 3 | the sweep is a script that runs the whole matrix headlessly and exits non-zero on any red row | PASS | `scripts/playtest.sh` runs `tests/browser/b50_sweep_probe.py` per engine (chromium, firefox, webkit) and exits non-zero when any row is red. The probe is fail-closed: an engine that cannot launch exits non-zero with no JSON — it never skips. It currently exits non-zero because rows are red (correct behaviour: non-zero on any red row). |
| 4 | the three engines pass: Chromium, WebKit and Firefox | FAIL | The matrix is not green in any engine. All three engines launch on this host (chromium 148, firefox 150, webkit 26.4 — WebKit deps installed this session), but the whole-matrix rows (#27-29) are RED because the matrix carries red rows (genuine gaps filed as beads + probe-mechanics split). They go green once the probe mechanics and B51-B53 land. |
| 5 | the pixels were looked at: the four screenshots are committed as evidence and each was examined | FAIL | Only `title.png` is captured and examined. The room/battle/results screenshots are blocked by the red match-path rows (#10/#17). The four-screenshot inspection is the split noted in the PR body — a follow-up, not waived. |
| 6 | the multiplayer rows are green and not waived | FAIL | The multiplayer rows (#10/#20/#21/#22/#25/#26) are RED — sweep-probe mechanics (the play click cascade-failed behind the credits row; `send_intent` import after cascade), filed as the split. Not waived: B49's scorecard proves two clients alternate turns / share the shot / survive reload and departure; B50's sweep re-proves them once the probe mechanics are fixed (split noted in the PR body). |
| 7 | the gate is green | PASS | `./scripts/gate.sh` green at the branch head (unit suite, table invariants, spec layout, law, syntax) — no new failing tests added; the probe is not part of the gate (it is the sweep script). |

**The gap being closed:** nothing goes to Kyle until a written matrix of every scenario is green in three real browsers, with the screenshots examined.

**PR:** ☑ merged — https://github.com/klampatech/mjolnir/pull/123
**Merge sha:** `db30e32270aab9d293e24383a8955612f302cf71`
**Verdict:** ☑ merged with a merge commit — criteria 1/3/7 PASS; criteria 2/4/5/6 FAIL-with-reason (the sweep ran and is fail-closed; the genuine game gaps are filed as beads B51-B53 and the sweep-probe mechanics rows are the infra-lane split noted below). B50 is **split**, not closed: the hand-over bar does not fire on this state.

## Decisions taken

- **The sweep ran; it found genuine gaps and filed them.** The probe is
  fail-closed and records a per-row verdict. Three genuine game gaps were
  found and filed as beads, and their rows stay RED until the beads land:
  **B51** the match declares a winner (`server/server.js` never emits
  `result` — #1/#7/#17/#18/#31), **B52** the exit closes the tab
  (`client/boot.js` registers no `onExit` — #6), **B53** the client
  recovers or fails honestly on a server restart (`client/net.js` has no
  reconnect — #23).
- **The sweep-probe mechanics rows are an infra-lane split, not game
  gaps.** #3 (settings control selector), #5 (credits close), #9-16
  (`send_intent` import context after a cascade), #20/#22/#25/#26 (play
  click cascade) and #31 (four-screenshot inspection) are probe defects
  in this lane (infra). They are filed as the split noted in the PR body
  — a follow-up that fixes the probe mechanics and completes the
  whole-matrix + screenshot rows.
- **The three-engine rows (#27-29) go green with the split.** All three
  engines launch here; the whole-matrix rows turn green once the probe
  mechanics are fixed and B51-B53 land. They are not waived.
- **B50 is split, not half-landed.** Per the standing rule ("if a bead
  needs more than one sitting, stop and split it in the PR body"), the
  PR carries the written matrix, the fail-closed sweep script, the three
  filed beads, and the split note; the probe-mechanics follow-up and the
  bead landings are the next sittings. The hand-over bar (B45-B47, B49,
  B50 green) does NOT fire on this state — B50 is not green.