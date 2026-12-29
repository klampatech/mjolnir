// tests/b66-lobby-join.test.mjs — B66: the lobby's Join button does not sit on
// the count.
//
// Criteria 1-4 name a real browser and a screenshot: this runs the real lobby
// screen in headless Chromium (tests/browser/b66_probe.py) at 1280 × 720,
// measures every room card's name, mode line, count and Join control,
// hit-tests the text, and checks the committed live-lobby screenshot. The
// probe FAILS (non-zero, no JSON) when Chromium cannot launch; it never skips.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createHostServer } from "../server/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const PROBE = join(REPO, "tests", "browser", "b66_probe.py");
const SHOT = join(REPO, "docs", "playtest", "lobby.png");
const VERDICTS = join(REPO, "docs", "playtest", "screenshot-verdicts.md");

const EXPECTED = [
  { id: "r1", name: "Hollow welcome", summary: "Solo, Hollow", count: "3/4 Waiting", playing: false },
  { id: "r2", name: "Serenity night", summary: "Tag, Serenity", count: "8/8 Playing", playing: true },
  { id: "r3", name: "Skyline skirmish", summary: "Score, Skyline", count: "5/8 Waiting", playing: false },
  { id: "r4", name: "Deeproot duel", summary: "Solo, Deeproot", count: "1/2 Waiting", playing: false },
  { id: "r5", name: "Starfall practice", summary: "Jewel, Starfall", count: "6/8 Waiting", playing: false },
  { id: "r6", name: "Warmtower club", summary: "Solo, Warmtower", count: "4/4 Playing", playing: true },
];

async function startGameServer() {
  const server = createHostServer({ host: "127.0.0.1", port: 0, turnClock: false });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}

async function stopGameServer(server) {
  await new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

function runProbe(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
      reject(new Error(`b66 browser probe timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function pngSize(path) {
  const buf = readFileSync(path);
  assert.ok(buf.length > 24, "PNG has a header");
  assert.equal(buf.toString("ascii", 1, 4), "PNG", "file is a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test("B66.1 real browser: every room card shows its name, mode line and count clear of the Join control", async () => {
  const server = await startGameServer();
  const dir = mkdtempSync(join(tmpdir(), "b66-lobby-"));
  const shot = join(dir, "lobby.png");
  try {
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/`;
    const probe = await runProbe([PROBE, url, shot], 60000);
    assert.equal(
      probe.status,
      0,
      `b66 browser probe failed (${probe.status}):\n${probe.stdout}\n${probe.stderr}`,
    );
    const report = JSON.parse(probe.stdout.trim().split("\n").filter(Boolean).pop());

    assert.deepEqual(report.events.console_errors, [], "zero console errors");
    assert.deepEqual(report.events.page_errors, [], "zero page errors");
    assert.deepEqual(report.events.bad_responses, [], "no failed asset requests");

    assert.equal(report.cards.length, 6, "all six room cards rendered");
    assert.ok(report.screenshot_bytes > 10000, "a real 1280x720 lobby frame was captured");
    assert.deepEqual(pngSize(shot), { width: 1280, height: 720 }, "screenshot is 1280×720");

    for (const expected of EXPECTED) {
      const card = report.cards.find((c) => c.id === expected.id);
      assert.ok(card, `room card ${expected.id} exists`);
      assert.deepEqual(
        { x: card.rect.x, y: card.rect.y, w: card.rect.w, h: card.rect.h },
        { x: card.rect.x, y: card.rect.y, w: 406, h: 110 },
        `${expected.id}: card keeps its 406×110 design box`,
      );

      // Criterion 1: name, mode line and count all present and fully readable.
      assert.equal(card.fields.name.text, expected.name, `${expected.id}: room name`);
      assert.equal(card.fields.summary.text, expected.summary, `${expected.id}: mode line`);
      assert.equal(card.fields.count.text, expected.count, `${expected.id}: count text`);
      for (const field of ["name", "summary", "count"]) {
        assert.ok(card.fields[field].boxes.length >= 1, `${expected.id}: ${field} has text boxes`);
        assert.equal(
          card.fields[field].insideCard,
          true,
          `${expected.id}: ${field} is fully inside the card (not clipped)`,
        );
        for (const h of card.fields[field].hitTests) {
          assert.equal(
            h.control,
            null,
            `${expected.id}: ${field} is not covered by a control (hit ${h.control})`,
          );
          assert.equal(h.owner, expected.id, `${expected.id}: ${field} hit resolves to its card`);
        }
      }
      assert.deepEqual(
        card.textOverlapsEachOther,
        [],
        `${expected.id}: name, mode line and count do not overlap each other`,
      );
      assert.deepEqual(
        card.controlsOverText,
        [],
        `${expected.id}: no control overlaps any text`,
      );
      assert.deepEqual(
        card.textHitControls,
        [],
        `${expected.id}: hit-testing the text never lands on a control`,
      );

      // Criterion 2: the Join control lives in its own place, unclipped.
      const join = card.controls.find((c) => c.action === "join");
      assert.ok(join, `${expected.id}: the card keeps its Join control`);
      assert.ok(join.rect.w > 20 && join.rect.h > 20, `${expected.id}: Join has a real box`);
      assert.equal(card.joinInsideCard, true, `${expected.id}: Join is inside the card`);
      assert.equal(card.joinInsideViewport, true, `${expected.id}: Join is inside 1280×720`);
      for (const field of ["name", "summary", "count"]) {
        for (const box of card.fields[field].boxes) {
          const overlap =
            box.x < join.rect.x + join.rect.w &&
            box.x + box.w > join.rect.x &&
            box.y < join.rect.y + join.rect.h &&
            box.y + box.h > join.rect.y;
          assert.equal(overlap, false, `${expected.id}: Join does not overlap ${field}`);
        }
      }

      // Criterion 3: a playing room is dimmed and locked; its count reads.
      if (expected.playing) {
        assert.equal(card.locked, "true", `${expected.id}: playing room is locked`);
        assert.equal(card.dimmed, "true", `${expected.id}: playing room is dimmed`);
        assert.ok(card.opacity < 1, `${expected.id}: playing card opacity < 1 (${card.opacity})`);
        assert.equal(join.disabled, true, `${expected.id}: playing room Join is disabled`);
        assert.equal(join.ariaDisabled, "true", `${expected.id}: playing room Join is aria-disabled`);
        assert.equal(card.fields.count.insideCard, true, `${expected.id}: count readable and in the card`);
        assert.match(card.fields.count.text, /Playing$/, `${expected.id}: state reads Playing through the dim`);
      } else {
        assert.equal(card.locked, "false", `${expected.id}: waiting room is not locked`);
        assert.equal(join.disabled, false, `${expected.id}: waiting room Join is enabled`);
        assert.match(card.fields.count.text, /Waiting$/, `${expected.id}: state reads Waiting`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await stopGameServer(server);
  }
});

test("B66.2 the committed live-lobby screenshot is the fixed 1280×720 frame and its verdict is YES", () => {
  assert.ok(existsSync(SHOT), "docs/playtest/lobby.png exists");
  assert.ok(statSync(SHOT).size > 10000, "docs/playtest/lobby.png is a real screenshot");
  assert.deepEqual(pngSize(SHOT), { width: 1280, height: 720 }, "committed screenshot is 1280×720");
  const verdicts = readFileSync(VERDICTS, "utf8");
  assert.match(verdicts, /^\s*-\s*lobby\.png:\s*YES\b/m, "the examined lobby verdict is YES");
});
