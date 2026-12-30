#!/usr/bin/env bash
# macmini-model-id.sh — WHICH chat model on the Mac mini may the lane name?
#
# Reads the LM Studio engine registry (GET :1234/api/v1/models) as JSON on
# stdin. Prints the id of the resident chat model, and NOTHING else, when
# that model is OURS. Exit 0 = that id. Exit 1 = the lane must not use the
# local model right now.
#
# WHY THE ID IS NOT READ FROM THE ROUTER'S /active (2026-12-30):
#
# /active reports WHATEVER chat model is resident. During Tone's handover
# that is TONE's retired `qwen/qwen4-35b-a3b` (131,072 tokens): the keeper
# is hands-off until 12:00 and its first pass lands at ~12:01:57, and the
# watchdog read /active at 12:01:21 - inside that gap. It took the id it
# found and wrote it into the lane's .claude/settings.local.json. The
# lane's own probe PASSED, because Tone's model really was resident and
# servable at that instant, so the route was accepted - and then every
# lane request made LM Studio JIT-LOAD that retired catalogue entry as a
# SECOND ~27 GB instance on a 40 GiB budget. The keeper's one-model guard
# evicted it every 150 s, and each eviction killed the lane's in-flight
# Anthropic stream:
#
#   [13:24:54] POST /api/v1/models/unload {"instance_id": "qwen/qwen4-35b-a3b"}
#   [13:24:59] [ERROR][qwen/qwen4-35b-a3b] Anthropic streaming error:
#              Model unloaded by user or API request.
#   [13:24:59] POST /v1/messages {"model": "qwen/qwen4-35b-a3b", ...}
#
# 21 evictions in one window on 2026-12-30, the same on 2026-12-29, then
# Splash's one-hour quarantine (two engine failures in a row) and a 400
# "Failed to load model".
#
# THE RULE, in two parts:
#
#   1. NAME THE RESIDENT MODEL, NEVER A CATALOGUE ENTRY YOU WANT LOADED.
#      An id the engine already has resident cannot be JIT-loaded, so it
#      cannot pull a second model onto the GPU, so the keeper has nothing
#      to evict out from under the lane's request.
#   2. OURS IS A WINDOW, NOT A NAME. Our build is 1,048,576 tokens and
#      Tone's is 131,072, and the house compaction trigger (262,144) sits
#      between them. So "is this ours" is answered by the ENGINE's loaded
#      context length - which moves with the build, so a build swap cannot
#      strand the lane - and no model id is hardcoded anywhere.
#
# A box with TWO resident chat models is a box mid-recovery, and it is
# refused too: the keeper is about to evict one, and that eviction would
# kill the lane's in-flight request.
set -uo pipefail

export MACMINI_MIN_CTX="${MACMINI_MIN_CTX:-262144}"

python3 -c '
import sys, json, os

min_ctx = int(os.environ.get("MACMINI_MIN_CTX", "262144"))
try:
    doc = json.load(sys.stdin)
except Exception:
    raise SystemExit(1)

llms = []
for model in doc.get("models", []):
    if model.get("type") != "llm":
        continue
    for instance in (model.get("loaded_instances") or []):
        config = instance.get("config") or {}
        try:
            ctx = int(config.get("context_length") or 0)
        except Exception:
            ctx = 0
        mid = instance.get("id") or ""
        if mid:
            llms.append((mid, ctx))

if len(llms) != 1:
    raise SystemExit(1)
mid, ctx = llms[0]
if ctx < min_ctx:
    raise SystemExit(1)
print(mid)
'
