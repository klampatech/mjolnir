// tools/oracle/classify.mjs — derive what an R4 run measured.
//
// A capture must say WHICH stage the client reached and, when it stopped,
// WHAT stopped it: a rejected credential, a failed DirectX 7 init, or a
// failed initialisation. This module derives that from the recorded
// evidence instead of guessing:
//   - the client's behaviour before the credential is supplied,
//   - its behaviour after the 96-char credential is supplied,
//   - the window list from xwininfo (the game window, not the comms helper
//     windows and not an error dialog),
//   - the world server's own log (did a login arrive, and was it accepted
//     or refused?).

export const STAGES = [
  "credential_computed",
  "process_launched",
  "window_created",
  "logged_in",
  "in_room",
  "shot_fired",
  "hp_delta_captured",
];

function asText(value) {
  if (value == null) return "";
  if (Array.isArray(value)) return value.join("\n");
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export function windowTitles(probe) {
  if (!probe) return [];
  if (Array.isArray(probe.window_titles)) return probe.window_titles.slice();
  if (Array.isArray(probe.titles)) return probe.titles.slice();
  if (probe.windows && Array.isArray(probe.windows.titles)) {
    return probe.windows.titles.slice();
  }
  if (Array.isArray(probe.windows)) {
    return probe.windows
      .map((w) => (typeof w === "string" ? w : w && w.title))
      .filter(Boolean);
  }
  const raw = probe.xwininfo || (probe.windows && probe.windows.raw) || "";
  if (typeof raw === "string") {
    return [...raw.matchAll(/^\s+0x[0-9a-fA-F]+\s+"([^"]*)"/gm)]
      .map((m) => m[1])
      .filter(Boolean);
  }
  return [];
}

export function deriveWorldServer(logInput) {
  const log = asText(logInput);
  const connections = (log.match(/(?:^|\n)(?:BS|GS): New connection from/g) || [])
    .length;
  const loginRequests = (log.match(/RECV>>\s+0x1010\b/gi) || []).length;
  const notFound =
    /Queried user could not be found/i.test(log) ||
    /SEND>>\s+0x1012\s+1000\b/i.test(log);
  const badPassword =
    /reject client with incorrect password/i.test(log) ||
    /SEND>>\s+0x1012\s+1100\b/i.test(log);
  const refused = notFound || badPassword;
  const userMatch = log.match(
    /Username:\s+(\S+)\s+RX Password:\s+(\S+)\s+DB Password:\s+(\S+)/i,
  );
  const passwordMatched = userMatch ? userMatch[2] === userMatch[3] : null;
  const freshLogin = /Fresh login, routing to channel/i.test(log);
  const loginResponse = /SEND>>\s+0x1012\b/i.test(log);
  const accepted =
    !refused &&
    (freshLogin || (passwordMatched === true && loginResponse));

  let rejectionReason = null;
  if (notFound) rejectionReason = "unknown_user";
  else if (badPassword) rejectionReason = "incorrect_password";
  else if (refused) rejectionReason = "refused";

  let login_state;
  if (refused) login_state = "refused";
  else if (accepted) login_state = "accepted";
  else if (loginRequests > 0) login_state = "attempted_no_login";
  else if (connections > 0) login_state = "connected_no_login";
  else login_state = "never_arrived";

  const evidenceLines = log
    .split(/\r?\n/)
    .filter((line) =>
      /RECV>>|RECV> SVC_LOGIN|SEND>>\s+0x1012|Username:|Client version|Fresh login|Queried user|incorrect password/i.test(
        line,
      ),
    );

  return {
    connections,
    login_requests: loginRequests,
    login_refused: refused,
    login_accepted: accepted,
    login_state,
    rejection_reason: rejectionReason,
    password_matched: passwordMatched,
    username: userMatch ? userMatch[1] : null,
    server_response_evidence: evidenceLines,
  };
}

function entriesOf(probe) {
  if (!probe) return [];
  if (probe.windows && Array.isArray(probe.windows.entries)) {
    return probe.windows.entries.slice();
  }
  if (Array.isArray(probe.windows)) {
    return probe.windows.filter((w) => w && typeof w === "object");
  }
  return [];
}

function classifyWindows(probe) {
  const entries = entriesOf(probe);
  const titles = windowTitles(probe);
  const gameEntry =
    entries.find((e) => /^GunBound$/i.test((e.title || "").trim())) || null;
  const gameWindow = gameEntry
    ? {
        id: gameEntry.id ?? null,
        title: gameEntry.title,
        class: gameEntry.class ?? null,
        geometry: gameEntry.geometry ?? null,
      }
    : null;
  const helperWindows = entries
    .filter((e) => /CComm(?:Engine|P2P)|Default IME/i.test(e.title || ""))
    .map((e) => ({
      id: e.id ?? null,
      title: e.title,
      class: e.class ?? null,
      geometry: e.geometry ?? null,
    }));
  const errorWindows = entries
    .filter((e) =>
      /Running Error|File Error|Error #\d|^Error$/i.test(e.title || ""),
    )
    .map((e) => ({
      id: e.id ?? null,
      title: e.title,
      class: e.class ?? null,
      geometry: e.geometry ?? null,
    }));
  const otherWindows = entries
    .filter(
      (e) =>
        !/^GunBound$/i.test((e.title || "").trim()) &&
        !/CComm(?:Engine|P2P)|Default IME/i.test(e.title || "") &&
        !/Running Error|File Error|Error #\d|^Error$/i.test(e.title || ""),
    )
    .map((e) => ({
      id: e.id ?? null,
      title: e.title ?? null,
      class: e.class ?? null,
      geometry: e.geometry ?? null,
    }));
  return {
    gameWindow,
    hasGunBoundWindow:
      Boolean(gameWindow) || titles.some((t) => /^GunBound$/i.test(t)),
    helperWindows,
    errorWindows,
    otherWindows,
  };
}

export function classifyEvidence(evidence = {}) {
  const before =
    evidence.before_credential || evidence.before || evidence.probes?.before_credential || {};
  const after =
    evidence.after_credential || evidence.after || evidence.probes?.after_credential || {};
  const credential =
    evidence.credential_value ||
    evidence.credential?.value ||
    (typeof evidence.credential === "string" ? evidence.credential : "");
  const credentialValid = /^[0-9A-F]{96}$/.test(asText(credential));
  const world = deriveWorldServer(
    evidence.world_log ?? evidence.world_server?.log ?? evidence.worldServer?.log ?? [],
  );
  const beforeTitles = windowTitles(before);
  const afterTitles = windowTitles(after);
  const afterLines = Array.isArray(after.client_output)
    ? after.client_output.slice()
    : asText(after.client_output || after.output || "").split(/\r?\n/);
  const afterOutput = afterLines.join("\n");

  const win = classifyWindows(after);
  const hasGunBoundWindow = win.hasGunBoundWindow;

  // Direct3D/DirectDraw/Wine diagnostics: recorded verbatim so a failure to
  // get past DirectX 7 quotes the exact Wine line instead of paraphrasing it.
  const wineErrorLines = afterLines.filter((l) => /:err:/i.test(l));
  const directxFatalLines = wineErrorLines.filter((l) =>
    /Failed to load libGL|OpenGL support is disabled|wined3d[^\n]*(?:Failed to create|Failed to get|Failed to find|init failed)|Failed to find a suitable pixel format|DirectDraw[^\n]*(?:fail|error|not found)|Direct3D[^\n]*(?:fail|error|not found)|DirectX[^\n]*(?:fail|error|not found)|NtUserChangeDisplaySettings/i.test(
      l,
    ),
  );
  const directx7Blocked =
    !world.login_accepted &&
    (directxFatalLines.length > 0 ||
      win.errorWindows.some((w) => /Running Error/i.test(w.title || "")));
  const directx7Passed = hasGunBoundWindow && !directx7Blocked;

  const initMarkers = [
    ...(afterOutput.match(
      /(?:Failed to load libGL|OpenGL support is disabled|wined3d|init_opengl|DirectDraw|Direct3D|video card|3D video|DirectX)[^\n]*/gi,
    ) || []),
    ...afterTitles
      .filter((t) => /error|video|3d/i.test(t))
      .map((t) => `window:${t}`),
  ];
  const beforeNoWindow =
    beforeTitles.filter((t) => /^GunBound$/i.test(t)).length === 0 &&
    (before.window_count === undefined || Number(before.window_count) === 0);

  const stages = [];
  if (credentialValid) stages.push("credential_computed");
  if (
    after.launched === true ||
    after.exit_status !== undefined ||
    after.alive_during_observation !== undefined
  ) {
    stages.push("process_launched");
  }
  if (hasGunBoundWindow) stages.push("window_created");
  if (world.login_state === "accepted") stages.push("logged_in");
  for (const deeper of ["in_room", "shot_fired", "hp_delta_captured"]) {
    if (evidence[deeper] === true) stages.push(deeper);
  }
  // Keep the ladder order even if evidence arrives out of order.
  stages.sort((a, b) => STAGES.indexOf(a) - STAGES.indexOf(b));
  const deepest = stages.length ? stages[stages.length - 1] : "none";

  let failure_kind;
  if (world.login_state === "refused") {
    failure_kind = "rejected_credential";
  } else if (stages.includes("logged_in")) {
    failure_kind = "none";
  } else if (directx7Blocked) {
    failure_kind = "failed_directx7";
  } else if (hasGunBoundWindow) {
    failure_kind = "failed_before_login";
  } else if (stages.includes("process_launched")) {
    failure_kind = "failed_before_window";
  } else {
    failure_kind = "not_launched";
  }

  const credentialOutcome =
    world.login_state === "accepted"
      ? "accepted"
      : world.login_state === "refused"
        ? "rejected"
        : "unknown";
  const credentialAccepted = credentialOutcome === "accepted";
  const credentialRejected = credentialOutcome === "rejected";
  const primaryWineError =
    directxFatalLines[0] || (directx7Blocked ? wineErrorLines[0] || null : null);

  const basis = [];
  basis.push(
    `before_credential: exit_status=${before.exit_status ?? "unrecorded"}, gui_windows=${beforeTitles.length}, gunbound_window=${beforeTitles.some((t) => /^GunBound$/i.test(t))}`,
  );
  basis.push(
    `after_credential: exit_status=${after.exit_status ?? "unrecorded"}, gui_windows=${afterTitles.length}, gunbound_window=${hasGunBoundWindow}, titles=${JSON.stringify(afterTitles)}`,
  );
  if (win.gameWindow) {
    basis.push(
      `game_window: title=${JSON.stringify(win.gameWindow.title)}, geometry=${JSON.stringify(win.gameWindow.geometry)}, class=${JSON.stringify(win.gameWindow.class)}`,
    );
  }
  if (win.helperWindows.length) {
    basis.push(
      `helper_windows_not_game: ${JSON.stringify(win.helperWindows.map((w) => w.title))}`,
    );
  }
  if (win.errorWindows.length) {
    basis.push(
      `error_windows: ${JSON.stringify(win.errorWindows.map((w) => w.title))}`,
    );
  }
  basis.push(
    `world_server: connections=${world.connections}, login_requests=${world.login_requests}, login_state=${world.login_state}`,
  );
  basis.push(
    `credential_outcome=${credentialOutcome}${world.rejection_reason ? ` reason=${world.rejection_reason}` : ""}; server_evidence=${JSON.stringify(world.server_response_evidence.slice(-4))}`,
  );
  basis.push(
    `directx7: passed=${directx7Passed}, blocked=${directx7Blocked}${primaryWineError ? `, wine_error=${JSON.stringify(primaryWineError)}` : ""}`,
  );
  if (initMarkers.length) {
    basis.push(`client_output_init_markers=${JSON.stringify(initMarkers.slice(0, 6))}`);
  }
  if (failure_kind === "rejected_credential") {
    basis.push(
      `world server log shows a login was received and refused (${world.rejection_reason || "reason not stated"})`,
    );
  } else if (failure_kind === "failed_directx7") {
    basis.push(
      "client could not get past DirectX 7; the exact Wine error is quoted above and in directx7.primary_wine_error",
    );
  } else if (failure_kind === "failed_initialisation") {
    basis.push(
      world.login_state === "never_arrived"
        ? "credential gate passed (window created only after the 96-char command line) and no login reached the world server; stopped in initialisation before any credential could be rejected"
        : "credential gate passed (window created); stopped in initialisation",
    );
  } else if (credentialOutcome === "accepted") {
    basis.push(
      "world server log shows the credential was accepted (username/password matched the emulator's user and the session logged in)",
    );
  }

  return {
    stage: deepest,
    deepest_stage: deepest,
    stages_reached: stages,
    failure_kind,
    credential_vs_initialisation: failure_kind,
    credential_accepted: credentialAccepted,
    credential_rejected: credentialRejected,
    credential_outcome: credentialOutcome,
    credential_rejection_reason: world.rejection_reason,
    login_state: world.login_state,
    world,
    game_window: win.gameWindow,
    helper_windows: win.helperWindows,
    error_windows: win.errorWindows,
    other_windows: win.otherWindows,
    directx7: {
      passed: directx7Passed,
      blocked: directx7Blocked,
      fatal_wine_errors: directxFatalLines,
      primary_wine_error: directx7Blocked ? primaryWineError : null,
      wine_error_lines: wineErrorLines,
    },
    init_failure_markers: initMarkers,
    before_credential_behaviour: {
      exit_status: before.exit_status ?? null,
      window_titles: beforeTitles,
      exited_without_window: beforeNoWindow,
    },
    after_credential_behaviour: {
      exit_status: after.exit_status ?? null,
      window_titles: afterTitles,
      gunbound_window: hasGunBoundWindow,
      game_window: win.gameWindow,
    },
    basis,
  };
}
