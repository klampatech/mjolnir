// tests/ops-harness-agent-pid.test.mjs
//
// The rotation must kill the lane's AGENT process - the one that is RUNNING -
// and nothing else.
//
// WHY THIS IS A SEPARATE FILE. The decision is "which process is the lane's
// agent", and it is the decision that kills a process. It was made inside
// the watchdog, where it could not be exercised: the real /proc cannot be
// staged, and a decision that cannot be exercised drifts. It now lives in
// ops/watchdog/harness-agent-pid.sh, which takes a proc root as an argument,
// so a fake /proc can drive it.
//
// THE TRAP THIS PINS. On a HARNESS CHANGE the wanted harness and the running
// harness are different processes, and the wanted one does not exist yet. So
// a rotation that looked for the WANTED harness found nothing, the old
// agent stayed in the pane, and the new one could not start (the pane is
// not at a shell prompt) - so the lane spun: it wanted to rotate every tick
// and never could, and the escalation repeated.
//
// THE OTHER TRAP. The match is on the FIRST argv token, never on a substring
// of the whole command line: "pi" is inside "pipe", inside "pid" and inside
// half the paths on this box. A rotation that kills the wrong process is
// worse than no rotation at all.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const HELPER = join(REPO, "ops", "watchdog", "harness-agent-pid.sh");
const WATCHDOG = join(REPO, "ops", "watchdog", "mjolnir-watchdog.sh");

// A fake /proc: one directory per pid, a `cwd` symlink and a `cmdline` file.
function fakeProc(entries) {
  const root = mkdtempSync(join(tmpdir(), "mj-fakeproc-"));
  for (const { pid, cwd, argv } of entries) {
    const dir = join(root, String(pid));
    mkdirSync(dir, { recursive: true });
    symlinkSync(cwd, join(dir, "cwd"));
    writeFileSync(join(dir, "cmdline"), argv.map((a) => `${a}\0`).join(""));
  }
  return root;
}

function pidOf(helper, repo, kind, procRoot) {
  const r = spawnSync("bash", [helper, repo, kind, procRoot], { encoding: "utf8" });
  return { pid: r.stdout.trim(), status: r.status };
}

const LANE = "/home/kyle/Development/mjolnir-lane-art";

test("the running agent's pid is found by its FIRST argv token", () => {
  const root = fakeProc([
    { pid: 111, cwd: LANE, argv: ["claude", "--permission-mode", "bypassPermissions"] },
    { pid: 222, cwd: LANE, argv: ["node", "/tmp/serve.mjs"] },
  ]);
  try {
    assert.equal(pidOf(HELPER, LANE, "claude", root).pid, "111");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a 'pi' agent is found, and 'claude' does not find it", () => {
  // Pi overwrites its process title, so the whole cmdline is "pi".
  const root = fakeProc([{ pid: 333, cwd: LANE, argv: ["pi"] }]);
  try {
    assert.equal(pidOf(HELPER, LANE, "pi", root).pid, "333");
    assert.equal(pidOf(HELPER, LANE, "claude", root).pid, "", "the claude match must not find pi");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("'pi' NEVER matches a process whose command line merely CONTAINS pi", () => {
  // "pipe", "pid" and every path on this box contain "pi". A rotation that
  // kills one of those is worse than no rotation at all.
  const root = fakeProc([
    { pid: 444, cwd: LANE, argv: ["pipe", "--out"] },
    { pid: 555, cwd: LANE, argv: ["node", "/home/kyle/bin/pipette.js"] },
    { pid: 666, cwd: LANE, argv: ["bash", "-c", "run /opt/clipi/thing"] },
  ]);
  try {
    assert.equal(pidOf(HELPER, LANE, "pi", root).pid, "", "a substring must never match");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an agent in ANOTHER worktree is never found", () => {
  // Three lanes, three worktrees, one box: the lane must kill its own agent
  // and nobody else's.
  const root = fakeProc([
    { pid: 777, cwd: "/home/kyle/Development/mjolnir-lane-art", argv: ["claude"] },
    { pid: 888, cwd: "/home/kyle/Development/mjolnir-lane-logic", argv: ["claude"] },
  ]);
  try {
    assert.equal(pidOf(HELPER, LANE, "claude", root).pid, "777");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the rotation kills the RUNNING harness, not the WANTED one", () => {
  // The bug this pins: on a harness change the wanted harness is not running
  // yet, so looking for IT finds nothing, the old agent stays in the pane,
  // and the new one cannot start.
  const src = readFileSync(WATCHDOG, "utf8");
  const fn = src.slice(src.indexOf("rotate_agent() {"));
  const body = fn.slice(0, fn.indexOf("\n}\n"));
  assert.match(body, /AGENT_RUNNING/, "the rotation must know what is RUNNING");
  assert.match(
    body,
    /find_agent_pid "\$kind"/,
    "the kill target must be the running harness",
  );
});

test("the helper and the watchdog both parse", () => {
  for (const f of [HELPER, WATCHDOG]) {
    const r = spawnSync("bash", ["-n", f], { encoding: "utf8" });
    assert.equal(r.status, 0, `${f} must parse: ${r.stderr}`);
  }
});
