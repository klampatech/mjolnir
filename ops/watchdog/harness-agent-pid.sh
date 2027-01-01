#!/usr/bin/env bash
# harness-agent-pid.sh -- the PID of the lane's AGENT process, so a rotation
# can kill exactly that one and nothing else.
#
#   harness-agent-pid.sh <repo> <kind> [proc-root]
#
# <kind> is the harness to look for: claude or pi.
#
# THE MATCH IS ON THE FIRST ARGV TOKEN, NEVER ON A SUBSTRING OF THE WHOLE
# COMMAND LINE. "pi" is inside "pipe", inside "pid" and inside half the paths
# on this box, and a rotation that kills the wrong process is worse than no
# rotation at all. Both harnesses set argv[0] to their own name.
#
# It prints the PID, or nothing when there is no such process.
#
# The proc root is a third argument so a TEST can drive this with a fake
# /proc: the real one cannot be staged, and a decision that cannot be
# exercised drifts.
set -uo pipefail

REPO="${1:?usage: harness-agent-pid.sh <repo> <kind> [proc-root]}"
KIND="${2:?usage: harness-agent-pid.sh <repo> <kind> [proc-root]}"
PROC_ROOT="${3:-/proc}"

case "$KIND" in
  pi) WANT="pi" ;;
  claude) WANT="claude" ;;
  *) exit 2 ;;
esac

python3 - "$REPO" "$WANT" "$PROC_ROOT" <<'PY'
import glob, os, sys
repo, want, root = sys.argv[1], sys.argv[2], sys.argv[3]
for d in sorted(glob.glob(os.path.join(root, "[0-9]*")), key=lambda p: int(p.split('/')[-1])):
    try:
        if os.readlink(os.path.join(d, "cwd")) != repo:
            continue
        with open(os.path.join(d, "cmdline"), "rb") as fh:
            raw = fh.read().split(b"\0")
        argv = [a.decode("utf-8", "replace") for a in raw if a]
        if not argv:
            continue
        if os.path.basename(argv[0]) == want:
            print(d.split("/")[-1])
            break
    except Exception:
        continue
PY
