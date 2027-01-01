#!/usr/bin/env bash
# mjolnir logic lane watchdog — a thin wrapper.
#
# The cron job's script runner takes a SCRIPT NAME, not an environment, so the
# lane is bound here rather than left to a variable someone has to remember to
# export. One wrapper per lane; all the logic lives in mjolnir-watchdog.sh.
#
#   cron (no_agent, every 1m)
#     └─ this wrapper  ->  MJOLNIR_LANE=logic  mjolnir-watchdog.sh
set -uo pipefail
export MJOLNIR_LANE="logic"

exec "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/mjolnir-watchdog.sh" "$@"
