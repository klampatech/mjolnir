// A behavioural harness for the lane watchdog.
//
// The tests in ops-watchdog.test.mjs that read the watchdog's SOURCE prove
// it contains the right words. This harness proves it makes the right
// DECISION: it runs the real script, in a sandbox, and reads what it decided.
//
// The harness is hermetic. `herdr` and `curl` are shadowed by bash FUNCTIONS
// injected through BASH_ENV (a function beats a PATH lookup), so the test
// never touches the real herdr server, the real lanes, or the real pool. The
// watchdog's own STATE_DIR comes from $HOME, which points at the sandbox, so
// the route file, the wait clock and the Pi agent dir are the test's own.
//
//   bash <watchdog>     -> the script under test
//   MJOLNIR_TONE_WINDOW -> 1 = inside Tone's window, 0 = outside
//   HARNESS_PAIRINGS    -> the policy file the lane resolves its pairing from
//   MJOLNIR_HARNESS     -> a pinned pairing (harness:model:effort)
//   the route file       -> what the lane is currently using
//   route_switch_since  -> when the lane first wanted to switch routes
//
// It returns the watchdog's log lines, which is where its decisions land.
//
// THE TWO HARNESSES ARE NOT THE SAME SHAPE. Claude Code reports a session id
// to herdr, so the watchdog resolves it to a file under ~/.claude/projects.
// Pi reports NO session id at all, so the watchdog finds the file in the
// lane's own agent dir by the cwd the session recorded. A harness that
// only knows one of those shapes silently reads no output at all - which
// looks exactly like a lane that never speaks.

import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, utimesSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The lane worktree the watchdog drives, when a test wants the LIVE one.
// The simulation builds its own (see makeLaneRepo) - the live queue changes
// under the lanes, and a test that reads it flakes when a lane picks up a
// bead.
const LANE_REPO = "/home/kyle/Development/mjolnir-lane-art";

// NOTE: this is a JS template literal, so every bash `${...}` is written
// `\${...}` — JS turns that into a literal `${...}` for bash to expand.
const HERDR_FN = `
herdr() {
  case "\${1:-}" in
    agent)
      if [ "\${2:-}" = "list" ]; then
        if [ -n "\$SIM_SESSION" ]; then
          printf '{"result":{"agents":[{"pane_id":"wXE:p1","workspace_id":"ws1","agent":"%s","agent_status":"%s","agent_session":{"value":"%s"}}]}}\\n' "\$SIM_AGENT" "\$SIM_STATUS" "\$SIM_SESSION"
        else
          printf '{"result":{"agents":[{"pane_id":"wXE:p1","workspace_id":"ws1","agent":"%s","agent_status":"%s"}]}}\\n' "\$SIM_AGENT" "\$SIM_STATUS"
        fi
      fi
      if [ "\${2:-}" = "prompt" ]; then
        echo '{"result":{"type":"agent_prompted"}}'
      fi
      ;;
    pane)
      if [ "\${2:-}" = "list" ]; then
        echo '{"result":{"panes":[{"pane_id":"wXE:p1","workspace_id":"ws1","cwd":"${LANE_REPO}","foreground_cwd":"${LANE_REPO}"}]}}'
      fi
      if [ "\${2:-}" = "process-info" ]; then
        echo '{"result":{"pid":1234}}'
      fi
      ;;
    workspace)
      echo '{"result":{"workspaces":[{"workspace_id":"ws1","label":"mjolnir-art"}]}}'
      ;;
  esac
  return 0
}

curl() {
  url=""
  while [ \$# -gt 0 ]; do
    case "\$1" in
      -o) shift 2 ;;
      -w) shift 2 ;;
      -d) shift 2 ;;
      -H) shift 2 ;;
      *) url="\$1" ;;
    esac
    shift
  done
  case "\$url" in
    *quota*|*keys*) echo '{"keys":[{"quota_interval_remaining_pct":85,"locked_for_seconds":0}]}' ;;
    *) echo '{"code":200}' ;;
  esac
  return 0
}
`;

// A synthetic LANE REPO. The watchdog's queue, scorecards and briefs are read
// out of git (origin/main), so a simulation that points at the LIVE lane
// worktree is a test that depends on what the lanes are doing RIGHT NOW:
// its queue changes under them, and a test that reads it flakes the moment
// a lane picks up a bead.
//
// So the simulation gets its own repo, with one open bead for the art lane
// and a fake "origin" (the repo itself) so the watchdog's origin/main
// lookups resolve INSIDE the sandbox.
function makeLaneRepo(root, { withBead = true } = {}) {
  const repo = join(root, "lane-repo");
  // A REUSED sandbox already has its lane repo (and its "origin" remote,
  // which is the repo itself). Re-initialising it would fail on the second
  // tick, so the repo is only built the first time.
  const built = existsSync(join(repo, ".git"));
  mkdirSync(join(repo, "queue", "scorecards"), { recursive: true });
  if (withBead) {
    writeFileSync(
      join(repo, "queue", "b999-the-simulated-bead.md"),
      "# B999 - the simulated bead\n\n" +
        "**Lane:** art - **Tier:** 2 - **Depends on:** -\n" +
        "**Scorecard:** `queue/scorecards/b999-the-simulated-bead-scorecard.md`\n",
    );
    writeFileSync(
      join(repo, "queue", "scorecards", "b999-the-simulated-bead-scorecard.md"),
      "# B999 scorecard - the simulated bead\n\n" +
        "**Bead:** `queue/b999-the-simulated-bead.md`\n" +
        "bead: B999\n\n" +
        "| # | Criterion | Status | Evidence |\n|---|---|---|---|\n",
    );
  }
  const git = (...args) =>
    execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  if (!built) {
  git("init", "-q", "-b", "main");
  git("config", "user.email", "sim@example.invalid");
  git("config", "user.name", "the simulation");
  git("add", "-A");
  // The empty-queue fixture commits nothing, so the commit may be empty: the
  // ref still has to EXIST, because the picker reads the queue from it and
  // an empty queue is a real state, not a missing one.
  git("commit", "-qm", "the simulated bead", "--allow-empty");
  git("remote", "add", "origin", repo);
  }
  return repo;
}

// A Pi session file, in the shape Pi writes it: a session row that records
// the cwd, then one row per message, with the assistant's stop reason in
// `stopReason` (normalised) and `rawStopReason` (the provider's).
export function piSessionRows(turn = {}, cwd = LANE_REPO) {
  const {
    stopReason = "stop",
    rawStopReason = "end_turn",
    text = "",
    input = 100,
    cacheRead = 0,
  } = turn;
  return [
    JSON.stringify({
      type: "session",
      version: 3,
      id: "01a2d2c8-11c1-74eb-89f0-269f9ecded27",
      timestamp: "2027-01-01T19:44:16.834Z",
      cwd,
    }),
    JSON.stringify({
      type: "message",
      id: "d1121d4a",
      timestamp: "2027-01-01T19:44:24.139Z",
      message: {
        role: "assistant",
        content: text ? [{ type: "text", text }] : [],
        api: "anthropic-messages",
        provider: "minimax",
        model: "DeepSeek-Flash",
        usage: { input, output: 12, cacheRead, cacheWrite: 0, totalTokens: input + cacheRead + 12 },
        stopReason,
        rawStopReason,
      },
    }),
  ].join("\n") + "\n";
}

// Run the real watchdog against a sandboxed lane and return its decisions.
//
//   window    1 = inside Tone's window (the Mac mini is Tone's)
//   route     what the lane is currently using
//   pending   seconds the lane has already been waiting to switch routes
//   harness   pi | claude  (which harness the lane is driving)
//   pairings  a policy file to resolve the pairing from
//   pin       a pinned pairing: harness:model:effort
//   piTurn    the last Pi turn, in Pi's own row shape
//   dryRun    false lets the script act (it never touches the real lanes:
//             herdr and curl are shadowed, and $HOME is the sandbox)
export function decide({
  watchdog,
  window,
  route = "macmini",
  pending = 0,
  status = "working",
  harness = "claude",
  running = null,
  pairings = null,
  pin = null,
  piTurn = null,
  dryRun = true,
  keepSandbox = false,
  emptyQueue = false,
  // Reuse an existing sandbox, so a test can drive the watchdog TWICE and
  // see what the first tick left behind. Two ticks in one sandbox are the
  // only way to prove that a rotation actually changes what the next tick
  // resolves - and that is exactly the bug this harness now covers.
  sandbox = null,
}) {
  const own = sandbox === null;
  const sand = own ? mkdtempSync(join(tmpdir(), "mj-watchdog-sim-")) : sandbox;
  try {
    const state = join(sand, ".hermes/state/mjolnir-art");
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, "route"), route);
    if (pending > 0) {
      writeFileSync(join(state, "route_switch_since"), String(Date.now() / 1000 - pending));
    }

    const laneRepo = makeLaneRepo(sand, { withBead: !emptyQueue });

    let simSession = "";
    if (harness === "pi") {
      // Pi keeps its session in the lane's OWN agent dir, and reports no
      // session id to herdr at all.
      const agentDir = join(state, "agent");
      const slug = join(agentDir, "sessions", "--home-kyle--");
      mkdirSync(slug, { recursive: true });
      const sessionFile = join(
        slug,
        "2027-01-01T19-44-16-834Z_01a2d2c8-11c1-74eb-89f0-269f9ecded27.jsonl",
      );
      writeFileSync(sessionFile, piSessionRows(piTurn || {}, laneRepo));
      // The settle window is measured from the session file's MTIME, so a
      // file written "now" would hold the lane for 45 s and the turn state
      // would never be read. Backdate it: the turn happened ten minutes ago.
      const ten = new Date(Date.now() - 600_000);
      utimesSync(sessionFile, ten, ten);
    } else {
      const session = join(sand, "session.jsonl");
      writeFileSync(
        session,
        JSON.stringify({
          type: "assistant",
          timestamp: new Date(Date.now() - 10_000).toISOString().replace(/\.\d+Z$/, "Z"),
        }) + "\n",
      );
      simSession = session;
    }

    const envFile = join(sand, "bashenv.sh");
    writeFileSync(envFile, HERDR_FN);

    const env = {
      ...process.env,
      HOME: sand,
      BASH_ENV: envFile,
      SIM_STATUS: status,
      SIM_SESSION: simSession,
      // WHICH harness is running in the pane. It defaults to the harness
      // under test; set it to the other one to simulate a policy change
      // landing under a live agent.
      SIM_AGENT: running || harness,
      MJOLNIR_LANE: "art",
      // The synthetic lane repo, NOT the live one: the queue the watchdog
      // reads must be the sandbox's, or the test depends on what the lanes
      // are doing right now.
      MJOLNIR_LANE_REPO: laneRepo,
      MJOLNIR_TONE_WINDOW: String(window),
    };
    if (dryRun) env.WW_DRYRUN = "1";
    else delete env.WW_DRYRUN;
    if (pairings) env.HARNESS_PAIRINGS = pairings;
    if (pin) env.MJOLNIR_HARNESS = pin;

    const r = spawnSync("bash", [watchdog], {
      encoding: "utf8",
      timeout: 120_000,
      cwd: "/tmp",
      env,
    });
    const logPath = join(state, "watchdog.log");
    let log = "";
    try {
      log = readFileSync(logPath, "utf8");
    } catch {
      log = "";
    }
    return {
      log,
      stdout: (r.stdout || "") + (r.stderr || ""),
      stateDir: state,
      sandbox: sand,
    };
  } finally {
    // A caller that wants to READ what the script wrote needs the sandbox to
    // still be there; everything else gets it cleaned up. A sandbox the
    // CALLER supplied is the caller's to clean up.
    if (!keepSandbox && own) rmSync(sand, { recursive: true, force: true });
  }
}
