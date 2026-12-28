// tests/b37-credential.test.mjs
//
// B37 — the credential is solved; the client runs under Wine.
//
// The credential the original client wants as its only command line is a
// plain string computed by three AES-128-ECB blocks (username zero-padded
// to 16, password zero-padded to 16, sixteen zero bytes; concatenated,
// hex-uppercased — 96 characters). These tests pin it to the string
// recorded in unknowns.md, pin the tool's CLI, and pin the R4 capture's
// machine-readable surface: the deepest stage reached, the exit status,
// the xwininfo window list, the client output, and the derived
// credential-vs-initialisation distinction.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { computeCredential, CREDENTIAL_KEY_HEX } from "../tools/oracle/credential.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const UNKNOWNS = join(REPO, "docs", "thors-hammer-1to1", "unknowns.md");
const CREDENTIAL_TOOL = join(REPO, "tools", "oracle", "credential.mjs");
const CAPTURE = join(REPO, "tools", "oracle", "captures", "r4-client-run-2026-12-28.json");

const STAGE_LADDER = [
  "credential_computed",
  "process_launched",
  "window_created",
  "logged_in",
  "in_room",
  "shot_fired",
  "hp_delta_captured",
];

// ── 1. the tool computes exactly the string recorded in unknowns.md ──────
test("B37.1 the credential tool prints exactly the 96-char string recorded in unknowns.md", () => {
  const text = readFileSync(UNKNOWNS, "utf8");
  const recorded = text.match(/\b([0-9A-F]{96})\b/);
  assert.ok(recorded, "unknowns.md records a 96-char uppercase-hex credential");
  const expected = recorded[1];

  // The recorded credentials are testusername / testpassword.
  const computed = computeCredential("testusername", "testpassword");
  assert.equal(computed, expected, "the tool produces exactly the recorded string");
  assert.equal(computed.length, 96);
  assert.match(computed, /^[0-9A-F]{96}$/);

  // The tool's CLI prints the same string.
  const cli = spawnSync(process.execPath, [CREDENTIAL_TOOL, "testusername", "testpassword"], {
    encoding: "utf8",
  });
  assert.equal(cli.status, 0, `credential.mjs failed: ${cli.stderr}`);
  assert.equal(cli.stdout.trim(), expected);

  // Missing arguments: usage, exit 2, nothing computed.
  const usage = spawnSync(process.execPath, [CREDENTIAL_TOOL], { encoding: "utf8" });
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /usage: credential\.mjs <username> <password>/);

  // The key is the one written down in the launcher's source.
  assert.equal(CREDENTIAL_KEY_HEX, "FAEE85F24073D9161390197F6E562A67");
});

// ── 2. the R4 capture is complete and machine-readable ───────────────────
test("B37.2 the R4 client-run capture names the stage, exit status, window list and client output", () => {
  assert.ok(existsSync(CAPTURE), "the R4 client-run capture exists");
  const cap = JSON.parse(readFileSync(CAPTURE, "utf8"));
  assert.equal(cap.schema, "mjolnir/oracle/capture/1");
  assert.equal(cap.route, "R4");
  assert.match(cap.date, /^\d{4}-\d{2}-\d{2}$/);

  const v = cap.value;
  assert.match(v.status, /^measured;/);
  assert.ok(STAGE_LADDER.includes(v.stage), `stage is on the ladder: ${v.stage}`);
  assert.equal(v.deepest_stage, v.stage);
  assert.deepEqual(v.stages_reached, STAGE_LADDER.slice(0, v.stages_reached.length));
  assert.deepEqual(v.stage_ladder, STAGE_LADDER);

  // Exit status: the client's own exit is recorded, not guessed.
  assert.equal(typeof v.exit_status_detail.before_credential, "number");
  assert.equal(v.exit_status_detail.child_exit_status, 0);
  assert.equal(typeof v.exit_status_detail.terminated_by_harness, "boolean");

  // The window list is the real xwininfo output.
  assert.equal(v.windows.command, expectDisplayCommand(v.windows.command));
  assert.ok(Array.isArray(v.window_list));
  assert.ok(v.windows.raw.includes("xwininfo"));

  // The client's own output is captured: the launcher's lines and the
  // wine/d3d diagnostics that stopped it.
  assert.ok(v.client_output.some((l) => /launcher: spawned pid=\d+ cmdline_chars=96/.test(l)));
  assert.ok(v.client_output.some((l) => /launcher: child exit=0/.test(l)));
  assert.ok(v.client_output.some((l) => /wined3d.*Failed to create a window/i.test(l)));
});

// ── 3. the capture distinguishes a rejected credential from a failed init ─
test("B37.3 the capture carries the derived credential-vs-initialisation field", () => {
  const cap = JSON.parse(readFileSync(CAPTURE, "utf8"));
  const v = cap.value;
  const kinds = ["rejected_credential", "failed_initialisation", "failed_before_window", "not_launched"];
  assert.ok(kinds.includes(v.failure_kind), `failure_kind is derived: ${v.failure_kind}`);
  assert.equal(v.credential_vs_initialisation, v.failure_kind);
  assert.equal(typeof v.credential_rejected, "boolean");
  assert.equal(typeof v.credential_accepted, "boolean");

  // The evidence is the before/after behaviour plus the world server log:
  // before — exit 0, no windows; after — launched with the 96-char command
  // line, d3d init failed, no GunBound window; world server saw no login.
  assert.equal(v.before_credential.exit_status, 0);
  assert.equal(v.before_credential.window_count, 0);
  assert.equal(cap.probes.after_credential.credential_supplied, true);
  assert.equal(cap.probes.after_credential.gunbound_window_observed, false);
  assert.equal(v.classification.after_credential_behaviour.gunbound_window, false);
  assert.equal(v.login_state, "never_arrived");
  assert.equal(v.credential_rejected, false);

  // The capture says which, in one field, derived from the evidence.
  assert.ok(v.classification.basis.some((b) => /world_server:/.test(b)));
  assert.equal(v.world_server.started, true);
  assert.ok(v.world_server.log.some((l) => /Broker TCP Bound|WORLD READY/.test(l)));

  // The credential itself is recorded beside the run.
  assert.equal(cap.credential.value, computeCredential("testusername", "testpassword"));
  assert.equal(cap.credential.length, 96);
  assert.equal(cap.credential.tool, "tools/oracle/credential.mjs");
});

// ── 4. provenance: artefact, tool, command, date — one file ──────────────
test("B37.4 the capture records artefact, tool, command and date in one machine-readable file", () => {
  const cap = JSON.parse(readFileSync(CAPTURE, "utf8"));
  assert.equal(cap.artifact.copied_into_repo, false);
  assert.match(cap.artifact.sha256, /^[0-9a-f]{64}$/);
  assert.equal(cap.artifact.expected_sha256, cap.artifact.sha256);
  assert.match(cap.method.tool, /wine/i);
  assert.match(cap.method.command, /r4-harness\.mjs/);
  assert.match(cap.method.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(cap.method.display, /^:\d+$/);
});

function expectDisplayCommand(command) {
  assert.match(command, /^DISPLAY=\S+ xwininfo -root -tree$/);
  return command;
}