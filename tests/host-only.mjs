// tests/host-only.mjs — a check that verifies THIS box.
//
// The lanes' host is the only place where the deployed systemd unit is
// ENABLED, where `systemd-analyze --user` can see a user manager, and
// where the deployed watchdog lives. Those checks are real and they still
// run on the host — but they are meaningless on a runner, so they skip
// there.
//
// The hosted gate must never fail for a reason that is about the machine
// it happens to run on: that is not a regression in the change, and a gate
// that says so is a gate people learn to ignore.
//
// MJOLNIR_HOST_CHECKS=0 means "this is not the lanes' host". The flag
// DEFAULTS TO ON, so a check is never skipped by accident — only the
// workflow turns it off.
import { test } from "node:test";

export const ON_LANES_HOST = process.env.MJOLNIR_HOST_CHECKS !== "0";

export function hostOnly(name, fn) {
  return ON_LANES_HOST ? test(name, fn) : test.skip(name, fn);
}
