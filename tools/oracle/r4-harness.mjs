#!/usr/bin/env node
// tools/oracle/r4-harness.mjs — run the original client under Wine, start the
// reference world emulator, and write ONE machine-readable R4 capture.
//
// This is the dynamic-client route (R4).  It is a research tool: scripts/gate.sh
// never invokes it, and the original binaries/assets stay outside the repo in
// MJOLNIR_REFS_DIR.  The capture records the computed credential, the exact
// commands, the before/after client behaviour, the xwininfo window list, the
// client's own output, and the emulator's own log — never an original file.
//
// Usage:
//   node tools/oracle/r4-harness.mjs [--output PATH] [--username U] [--password P]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { computeCredential } from "./credential.mjs";
import { classifyEvidence, deriveWorldServer, STAGES } from "./classify.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const REFS_DIR =
  process.env.MJOLNIR_REFS_DIR || path.join(os.homedir(), "Development", "mjolnir-refs");
const CLIENT_DIR = path.join(REFS_DIR, "gunbound-launcher", "TestClient");
const SERVER_DIR = path.join(REFS_DIR, "gunbound-server", "GunBoundServer");
const DAT_DIR = path.join(REFS_DIR, "orig-dat");
const DECOMP_DIR = path.join(REFS_DIR, "GunBound-Decomp");
const CAPTURE_DIR = path.join(REPO, "tools", "oracle", "captures");
const WINE_PREFIX =
  process.env.MJOLNIR_ORACLE_WINE_PREFIX ||
  path.join(os.homedir(), ".cache", "mjolnir-oracle-wine32");
const LAUNCHER_CACHE = path.join(os.homedir(), ".cache", "mjolnir-oracle");
const EXPECTED_GME_SHA =
  "4af6283dfd151f5256b9bc0da8d07fff16384950c00da3b2baae825f5fc0fcde";
const EXPECTED_CHARDATA_SHA =
  "b7278385d6ea60af3cdcbccbf6df15a74e857f196adbb87e5e99bea6a0feecaf";
const WINE_PREFIX_DEFAULT = "~/.cache/mjolnir-oracle-wine32";
const XVFB_SCREEN = "800x600x16"; // matches the client's SetDisplayMode(800,600,16)
const DEFAULT_CAPTURE_NAME = "r4-client-logs-in";

function localDate() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const DATE = localDate();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  let output = path.join(CAPTURE_DIR, `${DEFAULT_CAPTURE_NAME}-${DATE}.json`);
  let username =
    process.env.MJOLNIR_ORACLE_USERNAME || "testusername";
  let password =
    process.env.MJOLNIR_ORACLE_PASSWORD || "testpassword";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--output") output = path.resolve(argv[++i]);
    else if (a === "--username") username = argv[++i];
    else if (a === "--password") password = argv[++i];
    else if (a === "--help" || a === "-h") {
      console.log("usage: r4-harness.mjs [--output PATH] [--username U] [--password P]");
      process.exit(0);
    } else {
      console.error(`unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return { output, username, password };
}

function which(cmd) {
  const r = spawnSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim().split("\n")[0] : null;
}

function whichOne(candidates) {
  for (const c of candidates) {
    if (c.includes("/")) {
      if (fs.existsSync(c)) return c;
    } else {
      const found = which(c);
      if (found) return found;
    }
  }
  return null;
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function parseXwininfo(raw) {
  const entries = [];
  const titles = [];
  for (const line of raw.split("\n")) {
    const m = line.match(
      /^\s+(0x[0-9a-fA-F]+)\s+(?:"([^"]*)"|\(has no name\)):\s*(?:\(([^)]*)\))?\s*(.*)$/,
    );
    if (!m) continue;
    const [, id, title, klass, geometry] = m;
    const entry = {
      id,
      title: title ?? null,
      class: klass || null,
      geometry: (geometry || "").trim(),
    };
    entries.push(entry);
    if (title) titles.push(title);
  }
  return { entries, titles };
}

function takeXwininfo(display) {
  const r = spawnSync("xwininfo", ["-root", "-tree"], {
    encoding: "utf8",
    env: { ...process.env, DISPLAY: display },
  });
  const raw = (r.stdout || "") + (r.stderr || "");
  const parsed = parseXwininfo(raw);
  return {
    command: `DISPLAY=${display} xwininfo -root -tree`,
    exit_status: r.status,
    raw,
    titles: parsed.titles,
    entries: parsed.entries,
    window_count: parsed.titles.length,
  };
}

function runXdotool(display, args, purpose) {
  const env = { ...process.env, DISPLAY: display };
  const r = spawnSync("xdotool", args, { encoding: "utf8", env, timeout: 10000 });
  return {
    tool: "xdotool",
    command: `DISPLAY=${display} xdotool ${args.join(" ")}`,
    purpose,
    exit_status: r.status,
    stdout: (r.stdout || "").trim(),
    stderr: (r.stderr || "").trim(),
  };
}

function takeWindowDetail(display, id) {
  const env = { ...process.env, DISPLAY: display };
  const r = spawnSync("xwininfo", ["-id", id], { encoding: "utf8", env, timeout: 10000 });
  return {
    command: `DISPLAY=${display} xwininfo -id ${id}`,
    exit_status: r.status,
    raw: `${r.stdout || ""}${r.stderr || ""}`,
  };
}

function findGameWindow(windows) {
  if (!windows || !Array.isArray(windows.entries)) return null;
  return windows.entries.find((e) => /^GunBound$/i.test((e.title || "").trim())) || null;
}

function makeCollector() {
  const lines = [];
  let buf = "";
  const onData = (chunk) => {
    buf += chunk.toString();
    const parts = buf.split(/\r?\n/);
    buf = parts.pop();
    for (const l of parts) lines.push(l);
  };
  const flush = () => {
    if (buf) {
      lines.push(buf);
      buf = "";
    }
  };
  return { lines, onData, flush };
}

function startProcess(cmd, args, options) {
  const child = spawn(cmd, args, {
    ...options,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const col = makeCollector();
  child.stdout.on("data", col.onData);
  child.stderr.on("data", col.onData);
  let exited = false;
  let exitStatus = null;
  let signal = null;
  const done = new Promise((resolve) => {
    child.on("close", (code, sig) => {
      exited = true;
      exitStatus = code;
      signal = sig;
      col.flush();
      resolve({ code, signal });
    });
  });
  return {
    child,
    lines: col.lines,
    done,
    isExited: () => exited,
    getExitStatus: () => exitStatus,
    getSignal: () => signal,
    flush: col.flush,
  };
}

async function waitFor(predicate, timeoutMs, stepMs = 150) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await sleep(stepMs);
  }
  return predicate();
}

function runSyncChecked(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...options });
  if (r.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed (status ${r.status}): ${r.stderr || r.stdout}`,
    );
  }
  return r;
}

function buildLauncher() {
  const clang = whichOne(["clang-19", "clang"]);
  const dlltool = whichOne([
    "llvm-dlltool",
    "llvm-dlltool-19",
    "/usr/lib/llvm-19/bin/llvm-dlltool",
  ]);
  const lldLink = whichOne([
    "lld-link",
    "lld-link-19",
    "/usr/lib/llvm-19/bin/lld-link",
  ]);
  if (!clang || !dlltool || !lldLink) {
    throw new Error(
      `launcher toolchain missing (clang=${clang}, llvm-dlltool=${dlltool}, lld-link=${lldLink})`,
    );
  }
  fs.mkdirSync(LAUNCHER_CACHE, { recursive: true });
  const obj = path.join(LAUNCHER_CACHE, "winlauncher.obj");
  const lib = path.join(LAUNCHER_CACHE, "kernel32.lib");
  const exe = path.join(LAUNCHER_CACHE, "winlauncher.exe");
  const cSrc = path.join(HERE, "winlauncher.c");
  const def = path.join(HERE, "winlauncher.def");
  runSyncChecked(clang, [
    "-target",
    "i686-pc-windows-msvc",
    "-ffreestanding",
    "-fno-stack-protector",
    "-fno-builtin",
    "-O2",
    "-c",
    cSrc,
    "-o",
    obj,
  ]);
  runSyncChecked(dlltool, ["-m", "i386", "-k", "-d", def, "-l", lib]);
  runSyncChecked(lldLink, [
    "/entry:entry",
    "/subsystem:console",
    "/nodefaultlib",
    `/out:${exe}`,
    obj,
    lib,
  ]);
  return {
    exe,
    commands: {
      compile: `${clang} -target i686-pc-windows-msvc -ffreestanding -fno-stack-protector -fno-builtin -O2 -c ${cSrc} -o ${obj}`,
      import_library: `${dlltool} -m i386 -k -d ${def} -l ${lib}`,
      link: `${lldLink} /entry:entry /subsystem:console /nodefaultlib /out:${exe} ${obj} ${lib}`,
    },
  };
}

function buildWorldRuntime() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), "mjolnir-oracle-world-"));
  const copy = (name, destName = name) => {
    fs.copyFileSync(path.join(SERVER_DIR, name), path.join(runtimeDir, destName));
  };
  copy("broker.py");
  copy("map_data.json");
  copy("user_data.json");
  copy("cryptography.py", "emucrypto.py");
  const gameserver = fs.readFileSync(path.join(SERVER_DIR, "gameserver.py"), "utf8");
  const patched = gameserver.replace(
    /^import cryptography\s*$/m,
    "import emucrypto as cryptography",
  );
  if (patched === gameserver) {
    throw new Error("could not find the emulator's `import cryptography` line");
  }
  fs.writeFileSync(path.join(runtimeDir, "gameserver.py"), patched);
  fs.mkdirSync(path.join(runtimeDir, "Crypto", "Cipher"), { recursive: true });
  fs.writeFileSync(path.join(runtimeDir, "Crypto", "__init__.py"), "");
  fs.writeFileSync(
    path.join(runtimeDir, "Crypto", "Cipher", "__init__.py"),
    [
      "from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes",
      "",
      "class AES:",
      "    MODE_ECB = 1",
      "    def __init__(self, key):",
      "        self._key = bytes(key)",
      "    @classmethod",
      "    def new(cls, key, mode):",
      "        return cls(key)",
      "    def encrypt(self, data):",
      "        c = Cipher(algorithms.AES(self._key), modes.ECB()).encryptor()",
      "        return c.update(bytes(data)) + c.finalize()",
      "    def decrypt(self, data):",
      "        d = Cipher(algorithms.AES(self._key), modes.ECB()).decryptor()",
      "        return d.update(bytes(data)) + d.finalize()",
      "",
    ].join("\n"),
  );
  return runtimeDir;
}

function startWorldServer(runtimeDir) {
  const proc = startProcess("python3", ["-u", path.join(HERE, "world_runner.py")], {
    cwd: runtimeDir,
    env: { ...process.env },
  });
  return proc;
}

async function startXvfb() {
  // Pick from a high, pid-derived range so concurrent lanes' low-numbered
  // displays (xvfb-run starts near :99) are never reused.
  const base = 200 + (process.pid % 400);
  const candidates = [];
  for (let i = 0; i < 120; i++) {
    const n = 200 + ((base - 200 + i) % 600);
    if (
      !fs.existsSync(`/tmp/.X11-unix/X${n}`) &&
      !fs.existsSync(`/tmp/.X${n}-lock`) &&
      !candidates.includes(`:${n}`)
    ) {
      candidates.push(`:${n}`);
    }
  }
  if (!candidates.length) throw new Error("no free X display number");
  for (const display of candidates) {
    const proc = startProcess(
      "Xvfb",
      [display, "-screen", "0", XVFB_SCREEN, "-nolisten", "tcp"],
      { env: { ...process.env } },
    );
    const ok = await waitFor(() => {
      if (proc.isExited()) return true;
      const r = spawnSync("xwininfo", ["-root", "-tree"], {
        encoding: "utf8",
        env: { ...process.env, DISPLAY: display },
      });
      return r.status === 0;
    }, 3000, 100);
    if (ok && !proc.isExited()) {
      // Wine's winex11.drv needs the X server fully up; xwininfo can answer
      // before the server is ready for a client connection (observed as
      // nodrv_CreateWindow). Give it a settle beat.
      await sleep(1200);
      if (!proc.isExited()) return { display, proc };
    }
    if (!proc.isExited()) proc.child.kill("SIGTERM");
    await Promise.race([proc.done, sleep(500)]);
  }
  throw new Error("could not start Xvfb");
}

function seedRegistry() {
  const env = {
    ...process.env,
    WINEPREFIX: WINE_PREFIX,
    WINEARCH: "win32",
    WINEDEBUG: "err+all",
  };
  const location = `Z:\\${CLIENT_DIR.replaceAll("/", "\\")}`;
  const entries = [
    ["Version", "REG_DWORD", "280"],
    ["IP", "REG_SZ", "127.0.0.1"],
    ["BuddyIP", "REG_SZ", "127.0.0.1"],
    ["Port", "REG_DWORD", "8372"],
    ["Location", "REG_SZ", location],
    ["Screen", "REG_SZ", `${location}\\Screen\\`],
  ];
  const commands = [];
  // The client opens HKLM\Software\Softnyx\GunBound (the actual
  // RegOpenKeyExA call in the binary is the HKLM pseudo-handle 0x80000002);
  // seed HKCU too so any launcher-style code path sees the same values.
  for (const hive of [
    "HKLM\\Software\\Softnyx\\GunBound",
    "HKCU\\Software\\Softnyx\\GunBound",
  ]) {
    for (const [name, type, data] of entries) {
      const args = ["reg", "add", hive, "/v", name, "/t", type, "/d", data, "/f"];
      commands.push(`wine ${args.join(" ")}`);
      spawnSync("wine", args, { env, stdio: "ignore", timeout: 15000 });
    }
  }
  // Wine's x11 driver is required (nulldrv gives "no driver could be
  // loaded"), and a virtual desktop hides the client's real window from
  // xwininfo. Select x11 and clear any virtual desktop.
  for (const args of [
    ["reg", "add", "HKCU\\Software\\Wine\\Drivers", "/v", "Display", "/t", "REG_SZ", "/d", "x11", "/f"],
    ["reg", "delete", "HKCU\\Software\\Wine\\Drivers", "/v", "Desktop", "/f"],
  ]) {
    commands.push(`wine ${args.join(" ")}`);
    spawnSync("wine", args, { env, stdio: "ignore", timeout: 15000 });
  }
  return commands;
}

function killProcess(proc) {
  if (!proc || proc.isExited()) return;
  try {
    proc.child.kill("SIGTERM");
  } catch {
    // ignore
  }
}

async function main() {
  const { output, username, password } = parseArgs(process.argv.slice(2));
  const credential = computeCredential(username, password);
  if (!/^[0-9A-F]{96}$/.test(credential)) {
    throw new Error(`computed credential is not 96 uppercase hex chars: ${credential}`);
  }

  const tooling = {
    wine: which("wine"),
    xvfb: which("Xvfb"),
    xwininfo: which("xwininfo"),
    xdotool: which("xdotool"),
    python3: which("python3"),
    node: which("node"),
  };
  const gmePath = path.join(CLIENT_DIR, "GunBound.gme");
  const missing = Object.entries(tooling)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  const gmePresent = fs.existsSync(gmePath);
  const gmeSha = gmePresent ? sha256File(gmePath) : null;

  let worldProc = null;
  let runtimeDir = null;
  let xvfb = null;
  let afterProc = null;

  try {
    if (missing.length || !gmePresent || gmeSha !== EXPECTED_GME_SHA) {
      const value = {
        status: missing.length
          ? `attempted, blocked: missing tooling ${missing.join(", ")}`
          : `attempted, blocked: reference client missing or hash mismatch (${gmeSha})`,
        stage: "credential_computed",
        deepest_stage: "credential_computed",
        stages_reached: ["credential_computed"],
        stage_ladder: STAGES,
        failure_kind: "not_launched",
        credential_vs_initialisation: "not_launched",
        exit_status: null,
        process_exit_status: null,
        windows: { command: null, raw: "", titles: [], entries: [], window_count: 0 },
        client_output: [],
        classification: classifyEvidence({
          credential_value: credential,
          before_credential: {},
          after_credential: {},
          world_server: { log: [] },
        }),
      };
      const capture = buildCapture({
        output,
        username,
        password,
        credential,
        date: DATE,
        value,
        probes: {},
        world_server: { started: false, log: [] },
        gmePath,
        gmeSha,
        tooling,
        methodExtra: {},
        nextStep:
          "Provide wine + Xvfb + xwininfo and the pinned reference client outside the repo, then rerun tools/oracle/oracle.sh attempt-r4.",
      });
      writeCapture(output, capture);
      return;
    }

    const launcher = buildLauncher();
    if (!fs.existsSync(WINE_PREFIX)) fs.mkdirSync(WINE_PREFIX, { recursive: true });
    const registryCommands = seedRegistry();

    runtimeDir = buildWorldRuntime();
    worldProc = startWorldServer(runtimeDir);
    const ready = await waitFor(
      () =>
        worldProc.lines.some((l) => l.includes("WORLD READY")) ||
        worldProc.isExited(),
      8000,
      100,
    );
    const worldReady =
      ready && worldProc.lines.some((l) => l.includes("WORLD READY"));

    xvfb = await startXvfb();
    const baseEnv = {
      ...process.env,
      DISPLAY: xvfb.display,
      WINEPREFIX: WINE_PREFIX,
      WINEARCH: "win32",
      WINEDEBUG: "err+all",
    };

    // ── before the credential: plain `wine GunBound.gme` with no command line.
    const beforeCmd = `timeout 10 wine GunBound.gme`;
    const beforeRun = spawnSync("timeout", ["10", "wine", "GunBound.gme"], {
      cwd: CLIENT_DIR,
      env: baseEnv,
      encoding: "utf8",
      timeout: 15000,
    });
    await sleep(500);
    const beforeWindows = takeXwininfo(xvfb.display);
    const beforeOutput = `${beforeRun.stdout || ""}${beforeRun.stderr || ""}`
      .split(/\r?\n/)
      .filter((l) => l.length > 0);
    const beforeResult = {
      command: beforeCmd,
      exit_status: beforeRun.status,
      signal: beforeRun.signal || null,
      timed_out: beforeRun.error?.code === "ETIMEDOUT" || beforeRun.status === 124,
      alive_during_observation: false,
      windows: beforeWindows,
      window_titles: beforeWindows.titles,
      window_count: beforeWindows.window_count,
      client_output: beforeOutput,
      credential_supplied: false,
    };

    // ── after the credential: the tiny launcher calls CreateProcessA with
    //    lpCommandLine = the 96-char credential (no executable path prepended).
    const afterArgs = ["timeout", "40", "wine", launcher.exe];
    afterProc = startProcess(afterArgs[0], afterArgs.slice(1), {
      cwd: CLIENT_DIR,
      env: {
        ...baseEnv,
        GBL_TARGET: `Z:\\${gmePath.replaceAll("/", "\\")}`,
        GBL_CREDS: credential,
      },
    });
    const interaction = [];
    // 1. The client boots through its logo states and asks the broker for the
    //    server directory (0x1100) when the World List screen is entered.
    let listRequested = false;
    await waitFor(() => {
      if (afterProc.isExited()) return true;
      if (worldProc.lines.some((l) => /BS: Server Directory Request/.test(l))) {
        listRequested = true;
        return true;
      }
      return false;
    }, 25000, 200);
    await sleep(1500);
    // 2. Select the first server entry and press SERVER, then wait for the
    //    server-side login response.
    if (listRequested && !afterProc.isExited() && tooling.xdotool) {
      interaction.push(
        runXdotool(
          xvfb.display,
          ["mousemove", "120", "90", "click", "1"],
          "select the first server entry in the World List",
        ),
      );
      await sleep(700);
      interaction.push(
        runXdotool(
          xvfb.display,
          ["mousemove", "465", "560", "click", "1"],
          "press SERVER to connect to the selected game server",
        ),
      );
      await waitFor(() => {
        if (afterProc.isExited()) return true;
        const state = deriveWorldServer(worldProc.lines);
        return state.login_state === "accepted" || state.login_state === "refused";
      }, 18000, 200);
      await sleep(1500);
    }
    const worldStateAtObservation = deriveWorldServer(worldProc.lines);
    const afterWindows = takeXwininfo(xvfb.display);
    const gameEntry = findGameWindow(afterWindows);
    const gameWindow = gameEntry
      ? {
          id: gameEntry.id,
          title: gameEntry.title,
          class: gameEntry.class,
          geometry: gameEntry.geometry,
          ...takeWindowDetail(xvfb.display, gameEntry.id),
        }
      : null;
    const helperWindows = afterWindows.entries
      .filter((e) => /CComm(?:Engine|P2P)|Default IME/i.test(e.title || ""))
      .map((e) => ({ id: e.id, title: e.title, class: e.class, geometry: e.geometry }));
    const errorWindows = afterWindows.entries
      .filter((e) => /Running Error|File Error|Error #\d|^Error$/i.test(e.title || ""))
      .map((e) => ({ id: e.id, title: e.title, class: e.class, geometry: e.geometry }));
    const aliveDuringObservation = !afterProc.isExited();

    // Dismiss a modal error dialog, if any, so the client can return its own
    // exit status.  A logged-in client is deliberately left running until the
    // harness terminates it, after the evidence has been captured above.
    if (
      !afterProc.isExited() &&
      tooling.xdotool &&
      worldStateAtObservation.login_state !== "accepted"
    ) {
      const search = spawnSync("xdotool", ["search", "--name", "Running Error"], {
        env: baseEnv,
        encoding: "utf8",
      });
      const ids = (search.stdout || "").trim().split(/\s+/).filter(Boolean);
      for (const id of ids) {
        spawnSync("xdotool", ["windowfocus", id], { env: baseEnv, encoding: "utf8" });
        spawnSync("xdotool", ["key", "--clearmodifiers", "Return"], {
          env: baseEnv,
          encoding: "utf8",
        });
      }
      if (!ids.length) {
        spawnSync("xdotool", ["key", "--clearmodifiers", "Return"], {
          env: baseEnv,
          encoding: "utf8",
        });
      }
      await waitFor(() => afterProc.isExited(), 5000, 200);
      if (!afterProc.isExited()) {
        spawnSync("xdotool", ["key", "--clearmodifiers", "space"], {
          env: baseEnv,
          encoding: "utf8",
        });
        await waitFor(() => afterProc.isExited(), 2000, 200);
      }
    } else if (
      !afterProc.isExited() &&
      worldStateAtObservation.login_state !== "accepted"
    ) {
      await waitFor(() => afterProc.isExited(), 3000, 200);
    }

    let terminatedByHarness = false;
    if (!afterProc.isExited()) {
      terminatedByHarness = true;
      killProcess(afterProc);
      await Promise.race([afterProc.done, sleep(3000)]);
    }
    const afterExitStatus = afterProc.getExitStatus();
    const afterSignal = afterProc.getSignal();
    afterProc.flush();
    const afterOutput = afterProc.lines.slice();
    let childExitStatus = null;
    for (const line of afterOutput) {
      const m = line.match(/launcher: child exit=(\d+)/);
      if (m) childExitStatus = Number(m[1]);
    }
    const afterResult = {
      command: `${afterArgs.join(" ")}  # GBL_TARGET=${`Z:\\${gmePath.replaceAll("/", "\\")}`} GBL_CREDS=<96-hex-credential>`,
      launcher_command: `${launcher.exe} (CreateProcessA lpApplicationName=GunBound.gme lpCommandLine=<96-char credential>)`,
      exit_status: afterExitStatus,
      launcher_exit_status: afterExitStatus,
      child_exit_status: childExitStatus,
      signal: afterSignal,
      terminated_by_harness: terminatedByHarness,
      alive_during_observation: aliveDuringObservation,
      gunbound_window_observed: Boolean(gameEntry),
      game_window: gameWindow,
      helper_windows: helperWindows,
      error_windows: errorWindows,
      interaction,
      windows: afterWindows,
      window_titles: afterWindows.titles,
      window_count: afterWindows.window_count,
      client_output: afterOutput,
      credential_supplied: true,
    };

    if (worldProc && !worldProc.isExited()) {
      killProcess(worldProc);
      await Promise.race([worldProc.done, sleep(2500)]);
    }
    if (worldProc) worldProc.flush();
    const worldLog = worldProc ? worldProc.lines.slice() : [];
    const worldDerived = deriveWorldServer(worldLog);

    const evidence = {
      credential_value: credential,
      before_credential: beforeResult,
      after_credential: afterResult,
      world_server: { log: worldLog },
    };
    const classification = classifyEvidence(evidence);

    const failureKind = classification.failure_kind;
    const nextStep =
      failureKind === "none"
        ? "The client is logged in (stage logged_in); continue the R4 ladder toward in_room."
        : failureKind === "failed_directx7"
          ? "The client could not get past DirectX 7. The exact Wine error is quoted in value.directx7.primary_wine_error; fix the 32-bit OpenGL/Mesa stack or software Direct3D7 renderer and rerun."
          : failureKind === "rejected_credential"
            ? "The world server received a login and refused it; check the username/password against the emulator's user_data.json and retry."
            : "Continue the R4 ladder from the stage reached; see the basis in this capture.";

    const worldServer = {
      started: worldReady,
      ready_before_client_start: worldReady,
      ready_line: worldLog.find((l) => l.includes("WORLD READY")) || null,
      command: `python3 -u tools/oracle/world_runner.py  # cwd=<temporary copy of ${SERVER_DIR}>`,
      source_dir: SERVER_DIR,
      bind: { broker: "127.0.0.1:8372", game: "127.0.0.1:8370" },
      emulator_files: ["broker.py", "gameserver.py", "cryptography.py", "map_data.json", "user_data.json"]
        .map((f) => path.join(SERVER_DIR, f))
        .filter((f) => fs.existsSync(f)),
      log: worldLog,
      derived: worldDerived,
      login_state: worldDerived.login_state,
      login_accepted: worldDerived.login_accepted,
      login_refused: worldDerived.login_refused,
      rejection_reason: worldDerived.rejection_reason,
      server_response_evidence: worldDerived.server_response_evidence,
      logins_never_arrived: worldDerived.login_state === "never_arrived",
      logins_refused: worldDerived.login_refused,
    };

    const value = {
      status: `measured; stage=${classification.stage}; failure_kind=${failureKind}`,
      stage: classification.stage,
      deepest_stage: classification.deepest_stage,
      stages_reached: classification.stages_reached,
      stage_ladder: STAGES,
      failure_kind: failureKind,
      credential_vs_initialisation: failureKind,
      credential_accepted: classification.credential_accepted,
      credential_rejected: classification.credential_rejected,
      credential_acceptance: {
        outcome: classification.credential_outcome,
        accepted: classification.credential_accepted,
        rejected: classification.credential_rejected,
        rejection_reason: classification.credential_rejection_reason,
        username: worldDerived.username,
        password_matched: worldDerived.password_matched,
        server_response_evidence: worldDerived.server_response_evidence,
      },
      login_state: classification.login_state,
      world_server_ready_before_client: worldReady,
      game_window: gameWindow,
      helper_windows: helperWindows,
      error_windows: errorWindows,
      window_evidence: {
        xwininfo_command: afterWindows.command,
        game_window: gameWindow,
        helper_windows: helperWindows,
        error_windows: errorWindows,
        note: "helper windows (CCommEngine/CCommP2P) are comms plumbing, not the game; error dialogs are not the game",
      },
      directx7: classification.directx7,
      stage_evidence: {
        world_server_ready_line: worldServer.ready_line,
        world_server_ready_before_client_start: worldReady,
        session_log_lines: worldDerived.server_response_evidence.filter((l) =>
          /RECV>>|Fresh login|Username:|Client version/i.test(l),
        ),
      },
      exit_status: afterResult.exit_status,
      process_exit_status: afterResult.exit_status,
      exit_status_detail: {
        before_credential: beforeResult.exit_status,
        after_credential: afterResult.exit_status,
        launcher_exit_status: afterResult.launcher_exit_status,
        child_exit_status: afterResult.child_exit_status,
        signal: afterResult.signal,
        terminated_by_harness: afterResult.terminated_by_harness,
      },
      windows: afterResult.windows,
      window_list: afterResult.window_titles,
      client_output: afterResult.client_output,
      before_credential: {
        exit_status: beforeResult.exit_status,
        window_titles: beforeResult.window_titles,
        window_count: beforeResult.window_count,
        client_output: beforeResult.client_output,
        windows: beforeResult.windows,
      },
      after_credential: {
        exit_status: afterResult.exit_status,
        child_exit_status: afterResult.child_exit_status,
        alive_during_observation: afterResult.alive_during_observation,
        window_titles: afterResult.window_titles,
        window_count: afterResult.window_count,
        windows: afterResult.windows,
        game_window: gameWindow,
        helper_windows: helperWindows,
        error_windows: errorWindows,
        interaction,
        client_output: afterResult.client_output,
      },
      classification: {
        kind: failureKind,
        failure_kind: failureKind,
        credential_vs_initialisation: failureKind,
        credential_accepted: classification.credential_accepted,
        credential_rejected: classification.credential_rejected,
        credential_outcome: classification.credential_outcome,
        credential_rejection_reason: classification.credential_rejection_reason,
        login_state: classification.login_state,
        game_window: classification.game_window,
        helper_windows: classification.helper_windows,
        error_windows: classification.error_windows,
        directx7: classification.directx7,
        init_failure_markers: classification.init_failure_markers,
        before_credential_behaviour: classification.before_credential_behaviour,
        after_credential_behaviour: classification.after_credential_behaviour,
        basis: classification.basis,
      },
      world_server: {
        started: worldServer.started,
        ready_before_client_start: worldServer.ready_before_client_start,
        ready_line: worldServer.ready_line,
        login_state: worldServer.login_state,
        login_accepted: worldServer.login_accepted,
        login_refused: worldServer.login_refused,
        rejection_reason: worldServer.rejection_reason,
        server_response_evidence: worldServer.server_response_evidence,
        logins_never_arrived: worldServer.logins_never_arrived,
        logins_refused: worldServer.logins_refused,
        derived: worldDerived,
        log: worldLog,
      },
      next_step: nextStep,
    };

    const capture = buildCapture({
      output,
      username,
      password,
      credential,
      date: DATE,
      value,
      probes: {
        before_credential: beforeResult,
        after_credential: afterResult,
      },
      world_server: worldServer,
      gmePath,
      gmeSha,
      tooling,
      methodExtra: {
        launcher_source: path.join(HERE, "winlauncher.c"),
        launcher_build: launcher.commands,
        registry_seed_commands: registryCommands,
        display: xvfb.display,
        xvfb_screen: XVFB_SCREEN,
        wine_prefix: WINE_PREFIX,
        wine_drivers_display: "x11",
        virtual_desktop: "cleared",
        interaction,
        before_command: beforeCmd,
        after_command: afterResult.command,
      },
      nextStep,
    });
    writeCapture(output, capture);
  } finally {
    if (afterProc) {
      killProcess(afterProc);
      await Promise.race([afterProc.done, sleep(1000)]).catch(() => {});
    }
    if (worldProc) {
      killProcess(worldProc);
      await Promise.race([worldProc.done, sleep(1500)]).catch(() => {});
    }
    if (xvfb) {
      killProcess(xvfb.proc);
      await Promise.race([xvfb.proc.done, sleep(1000)]).catch(() => {});
    }
    if (runtimeDir) {
      try {
        fs.rmSync(runtimeDir, { recursive: true, force: true });
      } catch {
        // best effort cleanup of the temporary emulator copy
      }
    }
  }
}

function buildCapture({
  output,
  username,
  password,
  credential,
  date,
  value,
  probes,
  world_server,
  gmePath,
  gmeSha,
  tooling,
  methodExtra,
  nextStep,
}) {
  return {
    schema: "mjolnir/oracle/capture/1",
    id: path.basename(output, ".json"),
    item: "R4-client-run",
    route: "R4",
    date,
    value: {
      ...value,
      next_step: nextStep,
    },
    credential: {
      username,
      password,
      value: credential,
      length: credential.length,
      format: "96 uppercase hex characters = 48 bytes = three AES-128-ECB blocks",
      tool: "tools/oracle/credential.mjs",
      algorithm:
        "AES-128-ECB, no padding; key FA EE 85 F2 40 73 D9 16 13 90 19 7F 6E 56 2A 67; username zero-padded to 16 bytes, password zero-padded to 16 bytes, sixteen zero bytes; concatenated and hex-uppercased",
      source: "launcher source GunBoundLoginParameters (outside repo)",
    },
    probes,
    world_server,
    artifact: {
      name: "GunBound.gme",
      path: gmePath,
      sha256: gmeSha,
      expected_sha256: EXPECTED_GME_SHA,
      copied_into_repo: false,
      reference_tree: REFS_DIR,
    },
    method: {
      tool:
        "wine 10.0 (Debian wine 10.0~repack-6, WINEARCH=win32) + Xvfb + xwininfo + xdotool + tiny i386 Win32 CreateProcessA launcher built from tools/oracle/winlauncher.c outside the repo",
      command: `node tools/oracle/r4-harness.mjs --output ${path.relative(REPO, output)} --username ${username} --password ${password}`,
      route_table: "docs/thors-hammer-1to1/unknowns.md",
      date,
      environment: {
        tooling,
        wine_prefix: WINE_PREFIX,
        refs_dir: REFS_DIR,
        server_dir: SERVER_DIR,
        decomp_dir: DECOMP_DIR,
        dat_dir: DAT_DIR,
        expected_characterdata_sha256: EXPECTED_CHARDATA_SHA,
      },
      parameters: {
        credential_hex_chars: 96,
        registry: {
          Version: 280,
          IP: "127.0.0.1",
          Port: 8372,
          Location: path.dirname(gmePath),
        },
      },
      ...methodExtra,
    },
  };
}

function writeCapture(output, capture) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(capture, null, 2) + "\n");
  console.log(`capture written: ${output}`);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
