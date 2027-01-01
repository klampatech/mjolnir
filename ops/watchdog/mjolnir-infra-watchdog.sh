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

# The lane takes its harness and model from the HOUSE POLICY
# (~/.hermes/harness-pairings.yaml): an autonomous lane is Pi on
# DeepSeek-Flash. Nothing is pinned here, so a change to the defaults moves
# every lane with no code change. MJOLNIR_HARNESS
# (<harness>:<model>:<effort>) pins a WHOLE pairing for a canary or a
# rollback.
exec "$(dirname "${BASH_SOURCE[0]}")/mjolnir-watchdog.sh" "$@"
