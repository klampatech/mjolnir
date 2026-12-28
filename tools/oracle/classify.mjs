// tools/oracle/classify.mjs — derive what an R4 run measured.
//
// A capture must say WHICH failure stopped the client: a rejected credential
// or a failed initialisation. This module derives that from the recorded
// evidence instead of guessing:
//   - the client's behaviour before the credential is supplied,
//   - its behaviour after the 96-char credential is supplied,
//   - the window list from xwininfo,
//   - the world server's own log (did a login arrive, and was it refused?).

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
  const refused =
    /SEND>>\s+0x1012\s+(?:1100|1000)\b/i.test(log) ||
    /reject client with incorrect password/i.test(log) ||
    /Queried user could not be found/i.test(log);
  const accepted =
    /Fresh login, routing to channel/i.test(log) ||
    (/SEND>>\s+0x1012\b/i.test(log) && !refused && loginRequests > 0);

  let login_state;
  if (refused) login_state = "refused";
  else if (accepted) login_state = "accepted";
  else if (loginRequests > 0) login_state = "attempted_no_login";
  else if (connections > 0) login_state = "connected_no_login";
  else login_state = "never_arrived";

  return {
    connections,
    login_requests: loginRequests,
    login_refused: refused,
    login_accepted: accepted,
    login_state,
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
  const afterOutput = asText(after.client_output || after.output || []);
  const initMarkers = [
    ...(afterOutput.match(
      /(?:Failed to load libGL|OpenGL support is disabled|wined3d|init_opengl|DirectDraw|Direct3D|video card|3D video|DirectX)[^\n]*/gi,
    ) || []),
    ...afterTitles
      .filter((t) => /error|video|3d/i.test(t))
      .map((t) => `window:${t}`),
  ];
  const hasGunBoundWindow = afterTitles.some((t) => /^GunBound$/i.test(t));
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
  } else if (hasGunBoundWindow) {
    failure_kind = "failed_initialisation";
  } else if (stages.includes("process_launched")) {
    failure_kind = "failed_before_window";
  } else {
    failure_kind = "not_launched";
  }

  const credential_accepted =
    hasGunBoundWindow && failure_kind !== "rejected_credential";

  const basis = [];
  basis.push(
    `before_credential: exit_status=${before.exit_status ?? "unrecorded"}, gui_windows=${beforeTitles.length}, gunbound_window=${beforeTitles.some((t) => /^GunBound$/i.test(t))}`,
  );
  basis.push(
    `after_credential: exit_status=${after.exit_status ?? "unrecorded"}, gui_windows=${afterTitles.length}, gunbound_window=${hasGunBoundWindow}, titles=${JSON.stringify(afterTitles)}`,
  );
  basis.push(
    `world_server: connections=${world.connections}, login_requests=${world.login_requests}, login_state=${world.login_state}`,
  );
  if (initMarkers.length) {
    basis.push(`client_output_init_markers=${JSON.stringify(initMarkers.slice(0, 6))}`);
  }
  if (failure_kind === "rejected_credential") {
    basis.push("world server log shows a login was received and refused");
  } else if (failure_kind === "failed_initialisation") {
    basis.push(
      world.login_state === "never_arrived"
        ? "credential gate passed (window created only after the 96-char command line) and no login reached the world server; stopped in initialisation before any credential could be rejected"
        : "credential gate passed (window created); stopped in initialisation",
    );
  }

  return {
    stage: deepest,
    deepest_stage: deepest,
    stages_reached: stages,
    failure_kind,
    credential_vs_initialisation: failure_kind,
    credential_accepted,
    credential_rejected: failure_kind === "rejected_credential",
    login_state: world.login_state,
    world,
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
    },
    basis,
  };
}
