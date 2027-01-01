#!/usr/bin/env bash
# mjolnir infra lane watchdog — a thin wrapper.
#
# The cron job's script runner takes a SCRIPT NAME, not an environment, so the
# lane is bound here rather than left to a variable someone has to remember to
# export. One wrapper per lane; all the logic lives in mjolnir-watchdog.sh.
#
#   cron (no_agent, every 1m)
#     └─ this wrapper  ->  MJOLNIR_LANE=infra  mjolnir-watchdog.sh
set -uo pipefail
export MJOLNIR_LANE="infra"

# CANARY (2027-01-01): this lane is the CANARY for the house policy's
# pairing - it takes its harness and model from
# ~/.hermes/harness-pairings.yaml (an autonomous lane is Pi on
# DeepSeek-Flash) with no pin, while the art and logic lanes are pinned to
# Claude Code until the canary has carried a bead end to end.
exec "$(dirname "${BASH_SOURCE[0]}")/mjolnir-watchdog.sh" "$@"
