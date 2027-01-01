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

# CANARY (2027-01-01): the lanes now take their harness and model from the
# house policy (~/.hermes/harness-pairings.yaml), which pairs an autonomous
# lane with PI on DeepSeek-Flash. The INFRA lane is the canary and follows
# the policy; these two stay on Claude Code until the canary has carried a
# bead end to end. The pin is a WHOLE pairing (harness:model:effort), so a
# harness never runs on a model that is not its own.
export MJOLNIR_HARNESS="claude:DeepSeek-Flash:high"
exec "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/mjolnir-watchdog.sh" "$@"
