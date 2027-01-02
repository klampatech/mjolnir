// tests/b162-watchdog-sync.test.mjs — B162: the watchdog sync never
// installs a branch's copy.
//
// Behavioural proof of scripts/sync-watchdog.sh in hermetic fixture git
// repos with their own $HOME (so the real ~/.hermes/scripts is never
// touched): when origin/main resolves it deploys main's copies even from a
// feature branch; when origin/main cannot be resolved a branch that changes
// ops/watchdog/ is refused loudly (naming the branch) and nothing is
// installed; --check gives the same refusal; the only working-tree fallback
// is a local repo with no origin that is on main; and the gate's drift
// stage still exists and fails when the deployed file differs from main.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const SYNC = join(REPO, "scripts", "sync-watchdog.sh");

function git(cwd, args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout.trim();
}

function gitShow(repo, spec) {
  const r = spawnSync("git", ["show", spec], { cwd: repo, encoding: "utf8" });
  assert.equal(r.status, 0, `git show ${spec} failed:\n${r.stderr}`);
  return r.stdout;
}

function makeFixture({ withOrigin = true } = {}) {
  const base = mkdtempSync(join(tmpdir(), "b162-sync-"));
  const repo = join(base, "repo");
  const home = join(base, "home");
  mkdirSync(join(repo, "scripts"), { recursive: true });
  mkdirSync(join(repo, "ops", "watchdog"), { recursive: true });
  mkdirSync(home, { recursive: true });
  copyFileSync(SYNC, join(repo, "scripts", "sync-watchdog.sh"));
  for (const name of readdirSync(join(REPO, "ops", "watchdog"))) {
    if (!name.endsWith(".sh")) continue;
    copyFileSync(
      join(REPO, "ops", "watchdog", name),
      join(repo, "ops", "watchdog", name),
    );
  }
  git(repo, ["init", "-q", "-b", "main"]);
  git(repo, ["config", "user.email", "b162@example.invalid"]);
  git(repo, ["config", "user.name", "B162"]);
  git(repo, ["add", "."]);
  git(repo, ["commit", "-q", "-m", "initial watchdog copy"]);
  let bare = null;
  if (withOrigin) {
    bare = join(base, "origin.git");
    git(base, ["init", "-q", "--bare", bare]);
    git(repo, ["remote", "add", "origin", bare]);
    git(repo, ["push", "-q", "origin", "main"]);
    git(repo, ["fetch", "-q", "origin"]);
  }
  return { base, repo, home, bare, script: join(repo, "scripts", "sync-watchdog.sh") };
}

function runSync(fx, args = []) {
  return spawnSync("bash", [fx.script, ...args], {
    cwd: fx.repo,
    encoding: "utf8",
    env: { ...process.env, HOME: fx.home },
  });
}

function deployedPath(fx, name = "mjolnir-watchdog.sh") {
  return join(fx.home, ".hermes", "scripts", name);
}

function cleanup(fx) {
  rmSync(fx.base, { recursive: true, force: true });
}

function changeWatchdogOnBranch(fx, branch, marker) {
  git(fx.repo, ["checkout", "-q", "-b", branch]);
  appendFileSync(
    join(fx.repo, "ops", "watchdog", "mjolnir-watchdog.sh"),
    `\n# ${marker}\n`,
  );
  git(fx.repo, ["add", "ops/watchdog/mjolnir-watchdog.sh"]);
  git(fx.repo, ["commit", "-q", "-m", marker]);
}

test("B162.1 a branch that changes ops/watchdog/ with origin/main unresolvable is refused (naming origin/main and the branch) and never installs its copy; --check refuses the same way", () => {
  const fx = makeFixture({ withOrigin: true });
  try {
    // A clean main deploy first, so we can prove the branch copy does not
    // overwrite what is already deployed either.
    const clean = runSync(fx);
    assert.equal(clean.status, 0, clean.stderr);
    const mainCopy = gitShow(
      fx.repo,
      "origin/main:ops/watchdog/mjolnir-watchdog.sh",
    );
    const deployed = deployedPath(fx);
    assert.equal(readFileSync(deployed, "utf8"), mainCopy);

    changeWatchdogOnBranch(fx, "feature/watchdog-copy", "branch-only change");
    // origin/main cannot be resolved (origin remote still exists).
    git(fx.repo, ["update-ref", "-d", "refs/remotes/origin/main"]);

    const refused = runSync(fx);
    assert.notEqual(refused.status, 0, "the branch copy must be refused");
    assert.match(refused.stderr, /origin\/main/, "names origin/main as unresolvable");
    assert.match(refused.stderr, /feature\/watchdog-copy/, "names the branch");
    assert.match(refused.stderr, /refusing/i, "says it refuses");
    assert.equal(
      readFileSync(deployed, "utf8"),
      mainCopy,
      "the deployed copy is untouched",
    );

    // The check reports the same refusal the install produces.
    const check = runSync(fx, ["--check"]);
    assert.notEqual(check.status, 0, "--check refuses too");
    assert.match(check.stderr, /origin\/main/);
    assert.match(check.stderr, /feature\/watchdog-copy/);
    assert.doesNotMatch(check.stdout, /matches main's copy/);

    // With nothing deployed at all, the refused install must not create the
    // branch copy in the deployed path.
    rmSync(join(fx.home, ".hermes"), { recursive: true, force: true });
    const freshRefusal = runSync(fx);
    assert.notEqual(freshRefusal.status, 0);
    assert.equal(existsSync(deployed), false, "no branch copy was installed");
  } finally {
    cleanup(fx);
  }
});

test("B162.2 with origin/main resolvable, a feature-branch working tree installs MAIN's copies; --check reports drift and restore matches main", () => {
  const fx = makeFixture({ withOrigin: true });
  try {
    changeWatchdogOnBranch(fx, "feature/watchdog-copy", "branch-only change");
    const working = readFileSync(
      join(fx.repo, "ops", "watchdog", "mjolnir-watchdog.sh"),
      "utf8",
    );
    const mainCopy = gitShow(
      fx.repo,
      "origin/main:ops/watchdog/mjolnir-watchdog.sh",
    );
    assert.notEqual(working, mainCopy, "the branch copy differs from main");

    const installed = runSync(fx);
    assert.equal(installed.status, 0, installed.stderr);
    for (const name of readdirSync(join(fx.repo, "ops", "watchdog"))) {
      if (!name.endsWith(".sh")) continue;
      const canonical = gitShow(
        fx.repo,
        `origin/main:ops/watchdog/${name}`,
      );
      assert.equal(
        readFileSync(deployedPath(fx, name), "utf8"),
        canonical,
        `${name} is main's copy, never the branch's`,
      );
    }
    assert.equal(
      readFileSync(deployedPath(fx), "utf8"),
      mainCopy,
      "the modified branch watchdog was not installed",
    );

    const green = runSync(fx, ["--check"]);
    assert.equal(green.status, 0);
    assert.match(green.stdout, /every deployed watchdog matches main's copy/);

    // A real drift between the deployed copy and main fails --check; the
    // gate's watchdog-drift stage invokes this same check and fails on it.
    appendFileSync(deployedPath(fx), "\n# real drift\n");
    const drift = runSync(fx, ["--check"]);
    assert.notEqual(drift.status, 0);
    assert.match(drift.stdout, /DRIFT: mjolnir-watchdog\.sh/);
    const gate = readFileSync(join(REPO, "scripts", "gate.sh"), "utf8");
    assert.match(gate, /step "watchdog drift"/, "the gate keeps its drift stage");
    assert.match(gate, /\.\/scripts\/sync-watchdog\.sh --check/, "the stage runs the same check");

    const restored = runSync(fx);
    assert.equal(restored.status, 0, restored.stderr);
    const greenAgain = runSync(fx, ["--check"]);
    assert.equal(greenAgain.status, 0, "a clean sync from main restores main's copies");
  } finally {
    cleanup(fx);
  }
});

test("B162.3 the working-tree fallback is only a local repo with no origin that is on main; a branch there is refused loudly", () => {
  const fx = makeFixture({ withOrigin: false });
  try {
    // Fresh local repo (no origin) on main: the working tree is main.
    const fresh = runSync(fx);
    assert.equal(fresh.status, 0, fresh.stderr);
    const mainCopy = readFileSync(
      join(fx.repo, "ops", "watchdog", "mjolnir-watchdog.sh"),
      "utf8",
    );
    assert.equal(readFileSync(deployedPath(fx), "utf8"), mainCopy);

    const check = runSync(fx, ["--check"]);
    assert.equal(check.status, 0, "the check sees the same copy the install used");

    changeWatchdogOnBranch(fx, "feature/no-origin", "no-origin branch change");
    const refused = runSync(fx);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /feature\/no-origin/, "names the branch");
    assert.match(refused.stderr, /origin\/main/, "names the missing origin/main");
    assert.equal(
      readFileSync(deployedPath(fx), "utf8"),
      mainCopy,
      "the branch copy was not installed",
    );
    const refusedCheck = runSync(fx, ["--check"]);
    assert.notEqual(refusedCheck.status, 0);
    assert.match(refusedCheck.stderr, /feature\/no-origin/);
  } finally {
    cleanup(fx);
  }
});

test("B162.4 only the install path changed: wrappers and gate stay as they are", () => {
  const gate = readFileSync(join(REPO, "scripts", "gate.sh"), "utf8");
  assert.match(gate, /watchdog drift/);
  for (const lane of ["art", "logic", "infra"]) {
    const file = join(REPO, "ops", "watchdog", `mjolnir-${lane}-watchdog.sh`);
    const src = readFileSync(file, "utf8");
    assert.match(src, new RegExp(`export MJOLNIR_LANE="${lane}"`));
    assert.match(src, /mjolnir-watchdog\.sh/);
  }
  const infra = readFileSync(
    join(REPO, "ops", "watchdog", "mjolnir-infra-watchdog.sh"),
    "utf8",
  );
  assert.match(infra, /HOUSE POLICY/, "the infra wrapper stays policy-driven");
  const sync = readFileSync(SYNC, "utf8");
  assert.doesNotMatch(sync, /MJOLNIR_(HARNESS|MODEL|LANE)/, "sync touches only installation");
});
