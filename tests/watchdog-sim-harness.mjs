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
// the route file and the wait clock the script reads are the test's own.
//
//   bash <watchdog>     -> the script under test
//   MJOLNIR_TONE_WINDOW -> 1 = inside Tone's window, 0 = outside
//   the route file       -> what the lane is currently using
//   route_switch_since  -> when the lane first wanted to switch routes
//
// It returns the watchdog's log lines, which is where its decisions land.

import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// NOTE: this is a JS template literal, so every bash `${...}` is written
// `\${...}` — JS turns that into a literal `${...}` for bash to expand.
const HERDR_FN = `
herdr() {
  case "\${1:-}" in
    agent)
      if [ "\${2:-}" = "list" ]; then
        printf '{"result":{"agents":[{"pane_id":"wXE:p1","workspace_id":"ws1","agent_status":"%s","agent_session":{"value":"%s"}}]}}\\n' "\$SIM_STATUS" "\$SIM_SESSION"
      fi
      ;;
    pane)
      if [ "\${2:-}" = "list" ]; then
        echo '{"result":{"panes":[{"pane_id":"wXE:p1","workspace_id":"ws1","cwd":"/home/kyle/Development/mjolnir-lane-art","foreground_cwd":"/home/kyle/Development/mjolnir-lane-art"}]}}'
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

// Run the real watchdog against a sandboxed lane and return its decisions.
//
//   window   1 = inside Tone's window (the Mac mini is Tone's)
//   route    what the lane is currently using
//   pending  seconds the lane has already been waiting to switch routes
export function decide({
  watchdog,
  window,
  route = "macmini",
  pending = 0,
  status = "working",
}) {
  const sand = mkdtempSync(join(tmpdir(), "mj-watchdog-sim-"));
  try {
    const state = join(sand, ".hermes/state/mjolnir-art");
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, "route"), route);
    if (pending > 0) {
      writeFileSync(join(state, "route_switch_since"), String(Date.now() / 1000 - pending));
    }
    const session = join(sand, "session.jsonl");
    writeFileSync(
      session,
      JSON.stringify({
        type: "assistant",
        timestamp: new Date(Date.now() - 10_000).toISOString().replace(/\.\d+Z$/, "Z"),
      }) + "\n",
    );
    const envFile = join(sand, "bashenv.sh");
    writeFileSync(envFile, HERDR_FN);

    const r = spawnSync("bash", [watchdog], {
      encoding: "utf8",
      timeout: 120_000,
      cwd: "/tmp",
      env: {
        ...process.env,
        HOME: sand,
        BASH_ENV: envFile,
        SIM_STATUS: status,
        SIM_SESSION: session,
        MJOLNIR_LANE: "art",
        WW_DRYRUN: "1", // decide and log; touch nothing
        MJOLNIR_TONE_WINDOW: String(window),
      },
    });
    const logPath = join(state, "watchdog.log");
    let log = "";
    try {
      log = readFileSync(logPath, "utf8");
    } catch {
      log = "";
    }
    return { log, stdout: (r.stdout || "") + (r.stderr || "") };
  } finally {
    rmSync(sand, { recursive: true, force: true });
  }
}
