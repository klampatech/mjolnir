// tests/b41-client-logs-in.test.mjs
//
// B41 — the client logs in: the world server up, the client connected, a
// window on screen.
//
// Pins the runtime surface of the R4 capture: the world server was listening
// before the client started, the emulator's own log records the login and
// its acceptance, the game window is GunBound's (not the CComm helper
// windows and not an error dialog), the stage ladder advanced to logged_in,
// and a DirectX-7 failure would be classified with the exact Wine error.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  classifyEvidence,
  deriveWorldServer,
  STAGES,
} from "../tools/oracle/classify.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const CAPTURE = join(
  REPO,
  "tools",
  "oracle",
  "captures",
  "r4-client-logs-in-2026-12-28.json",
);
const EXPECTED_GME_SHA =
  "4af6283dfd151f5256b9bc0da8d07fff16384950c00da3b2baae825f5fc0fcde";
const VALID_CREDENTIAL = "A".repeat(96);

function loadCapture() {
  assert.ok(existsSync(CAPTURE), "the B41 R4 capture exists");
  return JSON.parse(readFileSync(CAPTURE, "utf8"));
}

// ── 1. the capture's stage ladder advanced to logged_in ──────────────────
test("B41.1 the R4 capture reaches logged_in and records failure_kind none", () => {
  const cap = loadCapture();
  assert.equal(cap.schema, "mjolnir/oracle/capture/1");
  assert.equal(cap.route, "R4");
  assert.match(cap.date, /^\d{4}-\d{2}-\d{2}$/);

  const v = cap.value;
  assert.match(v.status, /^measured;/);
  assert.equal(v.stage, "logged_in");
  assert.equal(v.deepest_stage, "logged_in");
  assert.deepEqual(v.stages_reached, STAGES.slice(0, 4));
  assert.deepEqual(v.stage_ladder, STAGES);
  assert.equal(v.failure_kind, "none");
  assert.equal(v.login_state, "accepted");
  assert.equal(v.credential_vs_initialisation, "none");

  assert.equal(v.exit_status_detail.before_credential, 0);
  assert.equal(typeof v.exit_status_detail.terminated_by_harness, "boolean");
  assert.equal(cap.artifact.copied_into_repo, false);
  assert.equal(cap.artifact.sha256, EXPECTED_GME_SHA);
});

// ── 2. world server ready before the client, logs beside the client's ────
test("B41.2 the world server was up before the client and its log sits beside the client's", () => {
  const cap = loadCapture();
  const v = cap.value;
  assert.equal(cap.world_server.started, true);
  assert.equal(cap.world_server.ready_before_client_start, true);
  assert.equal(v.world_server_ready_before_client, true);
  assert.match(
    cap.world_server.ready_line || "",
    /WORLD READY broker=127\.0\.0\.1:8372 game=127\.0\.0\.1:8370/,
  );
  const log = cap.world_server.log.join("\n");
  assert.match(log, /Broker TCP Bound/);
  assert.match(log, /BS: Listening on/);
  assert.match(log, /GS: Listening on/);
  assert.match(log, /WORLD READY broker=127\.0\.0\.1:8372 game=127\.0\.0\.1:8370/);
  assert.ok(
    cap.world_server.derived.connections >= 1,
    "the emulator saw the client's connection arrive",
  );

  // The client's own output is captured beside the emulator log.
  assert.ok(v.client_output.some((l) => /launcher: spawned pid=\d+ cmdline_chars=96/.test(l)));
  assert.ok(v.client_output.some((l) => /wined3d|d3d/i.test(l)));
  assert.equal(v.stage_evidence.world_server_ready_before_client_start, true);

  // The run configured the registry hive the real binary opens (HKLM) and
  // Wine's x11 driver with no virtual desktop.
  const cmds = cap.method.registry_seed_commands.join("\n");
  assert.match(cmds, /HKLM\\Software\\Softnyx\\GunBound/);
  assert.match(cmds, /HKCU\\Software\\Wine\\Drivers.*Display.*x11/);
  assert.match(cmds, /HKCU\\Software\\Wine\\Drivers.*Desktop.*reg delete|reg delete HKCU\\Software\\Wine\\Drivers \/v Desktop/);
  assert.equal(cap.method.wine_drivers_display, "x11");
  assert.equal(cap.method.virtual_desktop, "cleared");
  assert.equal(cap.method.xvfb_screen, "800x600x16");
});

// ── 3. the server confirms the credential was accepted ───────────────────
test("B41.3 the server-side log shows the login session and that the credential was accepted", () => {
  const cap = loadCapture();
  const v = cap.value;
  const log = cap.world_server.log.join("\n");
  assert.match(log, /RECV> SVC_LOGIN\/ADMIN/);
  assert.match(
    log,
    /Username: testusername RX Password: testpassword DB Password: testpassword/,
  );
  assert.match(log, /Fresh login, routing to channel 1/);

  assert.equal(v.world_server.derived.login_accepted, true);
  assert.equal(v.world_server.derived.login_refused, false);
  assert.equal(v.world_server.derived.username, "testusername");
  assert.equal(v.world_server.derived.password_matched, true);
  assert.ok(v.stage_evidence.session_log_lines.some((l) => /Fresh login/.test(l)));

  assert.equal(v.credential_accepted, true);
  assert.equal(v.credential_rejected, false);
  assert.equal(v.credential_acceptance.outcome, "accepted");
  assert.equal(v.credential_acceptance.accepted, true);
  assert.equal(v.credential_acceptance.rejected, false);
  assert.equal(v.credential_acceptance.rejection_reason, null);
  assert.equal(v.credential_acceptance.username, "testusername");
  assert.equal(v.credential_acceptance.password_matched, true);
  assert.ok(
    v.credential_acceptance.server_response_evidence.some((l) =>
      /Fresh login, routing to channel 1/.test(l),
    ),
  );

  // The UI interaction that triggered the connection is recorded.
  const calls = cap.method.interaction || [];
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.tool === "xdotool" && c.exit_status === 0));
});

// ── 4. the window is the game's own, not a helper or error dialog ────────
test("B41.4 the capture names the GunBound window title and geometry from xwininfo and excludes the helper windows", () => {
  const cap = loadCapture();
  const v = cap.value;
  const win = v.game_window;
  assert.ok(win, "a game window was found");
  assert.equal(win.title, "GunBound");
  assert.match(win.class || "", /gunbound\.gme/i);
  assert.match(win.geometry || "", /^800x600\+\d+\+\d+/);
  assert.equal(win.exit_status, 0);
  assert.match(win.command || "", /^DISPLAY=:\d+ xwininfo -id 0x[0-9a-f]+$/);
  assert.match(win.raw || "", /Width:\s+800/);
  assert.match(win.raw || "", /Height:\s+600/);
  assert.match(win.raw || "", /Map State:\s+IsViewable/);
  assert.match(v.windows.command, /^DISPLAY=:\d+ xwininfo -root -tree$/);

  const helperTitles = v.helper_windows.map((w) => w.title);
  assert.ok(helperTitles.includes("CCommEngine Notify Window"));
  assert.ok(helperTitles.includes("CCommP2P<> Notify Window"));
  assert.ok(!helperTitles.includes("GunBound"));
  assert.deepEqual(v.error_windows, []);
  assert.ok(!/Running Error/i.test(v.game_window.title));
  assert.ok(!/CCommEngine|CCommP2P/.test(v.game_window.title));
  assert.match(v.window_evidence.xwininfo_command, /xwininfo -root -tree/);
  assert.equal(v.window_evidence.game_window.title, "GunBound");

  assert.equal(v.directx7.passed, true);
  assert.equal(v.directx7.blocked, false);
  assert.equal(v.directx7.primary_wine_error, null);
});

// ── 5. the classifier records rejected credentials with the reason ───────
test("B41.5 the world-server classifier records rejection reason from the server response", () => {
  const accepted = deriveWorldServer(
    [
      "RECV>>  0x1010 deadbeef",
      "Username: testusername RX Password: testpassword DB Password: testpassword",
      "SEND>>  0x1012 0000abcd",
      "RECV>>  0x2000 FFFF",
      "Fresh login, routing to channel 1 0xffff",
    ].join("\n"),
  );
  assert.equal(accepted.login_state, "accepted");
  assert.equal(accepted.login_accepted, true);
  assert.equal(accepted.login_refused, false);
  assert.equal(accepted.rejection_reason, null);

  const badPasswordLog = [
    "RECV>>  0x1010 deadbeef",
    "Username: testusername RX Password: wrong DB Password: testpassword",
    "SEND>>  0x1012 1100",
  ].join("\n");
  const badPassword = deriveWorldServer(badPasswordLog);
  assert.equal(badPassword.login_state, "refused");
  assert.equal(badPassword.login_refused, true);
  assert.equal(badPassword.login_accepted, false);
  assert.equal(badPassword.rejection_reason, "incorrect_password");
  assert.equal(badPassword.password_matched, false);

  const unknownLog = [
    "RECV>>  0x1010 deadbeef",
    "Queried user could not be found, disconnecting socket",
    "SEND>>  0x1012 1000",
  ].join("\n");
  const unknown = deriveWorldServer(unknownLog);
  assert.equal(unknown.login_state, "refused");
  assert.equal(unknown.rejection_reason, "unknown_user");

  const classified = classifyEvidence({
    credential_value: VALID_CREDENTIAL,
    before_credential: {},
    after_credential: {
      exit_status: 0,
      alive_during_observation: false,
      windows: { entries: [], titles: [], raw: "" },
      client_output: [],
    },
    world_log: badPasswordLog,
  });
  assert.equal(classified.failure_kind, "rejected_credential");
  assert.equal(classified.credential_outcome, "rejected");
  assert.equal(classified.credential_rejected, true);
  assert.equal(classified.credential_accepted, false);
  assert.equal(classified.credential_rejection_reason, "incorrect_password");
});

// ── 6. a DirectX 7 failure is classified with the exact Wine error ───────
test("B41.6 classifyEvidence records failed_directx7 with the exact Wine error quoted", () => {
  const wineError = "0124:err:d3d:wined3d_caps_gl_ctx_create Failed to create a window.";
  const classified = classifyEvidence({
    credential_value: VALID_CREDENTIAL,
    before_credential: {
      exit_status: 0,
      windows: { entries: [], titles: [], raw: "" },
    },
    after_credential: {
      exit_status: 0,
      alive_during_observation: false,
      windows: { entries: [], titles: [], raw: "" },
      client_output: [
        "launcher: spawned pid=1 cmdline_chars=96",
        wineError,
        "0124:err:d3d:wined3d_adapter_gl_init Failed to get a GL context for adapter 1.",
      ],
    },
    world_log: "Broker TCP Bound\nWORLD READY\n",
  });
  assert.equal(classified.failure_kind, "failed_directx7");
  assert.equal(classified.credential_outcome, "unknown");
  assert.equal(classified.directx7.blocked, true);
  assert.equal(classified.directx7.passed, false);
  assert.equal(classified.directx7.primary_wine_error, wineError);
  assert.ok(classified.basis.some((b) => b.includes(wineError)));
});

// ── 7. no original binary is tracked in the repo ─────────────────────────
test("B41.7 no original executable or data binary is tracked in git", () => {
  const ls = spawnSync("git", ["ls-files"], { cwd: REPO, encoding: "utf8" });
  assert.equal(ls.status, 0);
  for (const file of ls.stdout.split("\n").filter(Boolean)) {
    assert.doesNotMatch(file, /\.(?:gme|exe|dat|xfs)$/i, `binary tracked: ${file}`);
    assert.doesNotMatch(file, /(^|\/)refs\//i, `refs path tracked: ${file}`);
  }
});
