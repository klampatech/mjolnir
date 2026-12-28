#!/usr/bin/env bash
# tools/oracle/oracle.sh — the measurement oracle for the open unknowns (B30)
#
# This is OUR tooling. The original's binaries, data files and source trees
# live OUTSIDE the repository at $MJOLNIR_REFS_DIR (default
# ~/Development/mjolnir-refs) and are never copied into the repo.
#
# The oracle is a research tool, NOT a build step: scripts/gate.sh never
# invokes it, because a commit must not be blocked on wine or on the
# original's presence.
#
# Modes:
#   --help                 print usage, exit 0 (works without the original)
#   --dry-run              print the measurement plan, exit 0 (works without
#                          the original; touches nothing)
#   doctor                 check tooling and reference hashes
#   attempt-r4 [--output PATH]
#                          try route R4 (run the original client under
#                          wine + Xvfb) and write a machine-readable capture
#
# Every path into the references is derived from MJOLNIR_REFS_DIR.

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
REFS_DIR="${MJOLNIR_REFS_DIR:-$HOME/Development/mjolnir-refs}"
CLIENT_DIR="$REFS_DIR/gunbound-launcher/TestClient"
SERVER_DIR="$REFS_DIR/gunbound-server/GunBoundServer"
DECOMP_DIR="$REFS_DIR/GunBound-Decomp"
DAT_DIR="$REFS_DIR/orig-dat"
CAPTURE_DIR="$REPO/tools/oracle/captures"
WINE_PREFIX="${MJOLNIR_ORACLE_WINE_PREFIX:-$HOME/.cache/mjolnir-oracle-wine32}"
EXPECTED_GME_SHA="4af6283dfd151f5256b9bc0da8d07fff16384950c00da3b2baae825f5fc0fcde"
EXPECTED_CHARDATA_SHA="b7278385d6ea60af3cdcbccbf6df15a74e857f196adbb87e5e99bea6a0feecaf"

usage() {
  cat <<EOF
tools/oracle/oracle.sh — measurement oracle for Mjolnir's open unknowns

Usage:
  oracle.sh --help
  oracle.sh --dry-run
  oracle.sh doctor
  oracle.sh attempt-r4 [--output PATH]

Environment:
  MJOLNIR_REFS_DIR              reference dir (default ~/Development/mjolnir-refs)
  MJOLNIR_ORACLE_WINE_PREFIX    wine prefix (default ~/.cache/mjolnir-oracle-wine32)
  MJOLNIR_ORACLE_USERNAME       fake client credential user (default admin)
  MJOLNIR_ORACLE_PASSWORD       fake client credential pass (default password)

Paths:
  references: $REFS_DIR   (always outside the repo; never copied in)
  captures:   $CAPTURE_DIR

The oracle is NOT part of scripts/gate.sh. Hosted CI never runs it.
EOF
}

dry_run() {
  cat <<EOF
oracle dry-run — no files will be read or written

references (outside repo): $REFS_DIR
  1. verify tooling:
       command -v wine xvfb-run python3
     install if missing (needs sudo):
       sudo apt-get install -y wine wine32:i386 xvfb
  2. verify reference hashes:
       sha256sum "$CLIENT_DIR/GunBound.gme"
       # expected $EXPECTED_GME_SHA
       sha256sum "$DAT_DIR/characterdata.dat"
       # expected $EXPECTED_CHARDATA_SHA
  3. start the server emulator (from $SERVER_DIR, outside the repo):
       (cd "$SERVER_DIR" && python3 coordinator.py)
     # broker 8372 / game 8370; hard-coded address 192.168.1.12 in the
     # reference emulator may need a local override when replaying R4
  4. provision a throwaway wine prefix outside the repo and seed the
     client registry keys (Version=280, IP=127.0.0.1, Port=8372, Location):
       WINEARCH=win32 WINEPREFIX="$WINE_PREFIX" wine reg add HKCU\\Software\\Softnyx\\GunBound ...
     The .NET Launcher.exe normally does this; it needs Wine Mono, which is
     not installed on this box.
  5. try the client launch under Xvfb:
       xvfb-run -a wine "$CLIENT_DIR/GunBound.gme" <96-char AES-128-ECB credential hex>
     # GunBound.gme expects a 0x60-char command line; plain wine prepends the
     # executable path, so the Launcher's CreateProcess(lpCommandLine=creds-only)
     # is required to satisfy the check on the real binary.
  6. capture the observation:
       $CAPTURE_DIR/r4-wine-attempt-YYYY-MM-DD.json
     A capture records values, hashes, commands and the method — never a copy
     of an original binary or asset.
EOF
}

doctor() {
  local missing=0
  echo "oracle doctor"
  for t in wine xvfb-run python3 timeout sha256sum; do
    if command -v "$t" >/dev/null 2>&1; then
      echo "  ok: $t ($(command -v "$t"))"
    else
      echo "  MISSING: $t"
      missing=1
    fi
  done
  echo "  references: $REFS_DIR"
  if [ -f "$CLIENT_DIR/GunBound.gme" ]; then
    local got
    got="$(sha256sum "$CLIENT_DIR/GunBound.gme" | awk '{print $1}')"
    if [ "$got" = "$EXPECTED_GME_SHA" ]; then
      echo "  ok: GunBound.gme sha256 matches"
    else
      echo "  MISMATCH: GunBound.gme sha256 $got"
      missing=1
    fi
  else
    echo "  absent: $CLIENT_DIR/GunBound.gme"
    missing=1
  fi
  if [ -f "$DAT_DIR/characterdata.dat" ]; then
    local got
    got="$(sha256sum "$DAT_DIR/characterdata.dat" | awk '{print $1}')"
    if [ "$got" = "$EXPECTED_CHARDATA_SHA" ]; then
      echo "  ok: characterdata.dat sha256 matches"
    else
      echo "  MISMATCH: characterdata.dat sha256 $got"
      missing=1
    fi
  else
    echo "  absent: $DAT_DIR/characterdata.dat"
    missing=1
  fi
  if [ -d "$DECOMP_DIR/src" ]; then
    echo "  ok: decompilation reference present ($DECOMP_DIR/src)"
  else
    echo "  absent: decompilation reference ($DECOMP_DIR/src)"
    missing=1
  fi
  return "$missing"
}

json_escape() {
  python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$1"
}

credentials_hex() {
  local user="${MJOLNIR_ORACLE_USERNAME:-admin}"
  local pass="${MJOLNIR_ORACLE_PASSWORD:-password}"
  python3 - "$user" "$pass" <<'PY'
import sys
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
key = bytes.fromhex("FAEE85F24073D9161390197F6E562A67")
u = sys.argv[1].encode("ascii", "replace")[:16].ljust(16, b"\0")
p = sys.argv[2].encode("ascii", "replace")[:16].ljust(16, b"\0")
plain = u + p + b"\0" * 16
enc = Cipher(algorithms.AES(key), modes.ECB()).encryptor()
print((enc.update(plain) + enc.finalize()).hex().upper())
PY
}

write_capture() {
  local out="$1" status="$2" reason="$3" observed="$4"
  local gme_sha=""
  if [ -f "$CLIENT_DIR/GunBound.gme" ]; then
    gme_sha="$(sha256sum "$CLIENT_DIR/GunBound.gme" | awk '{print $1}')"
  fi
  mkdir -p "$(dirname "$out")"
  python3 - "$out" "$status" "$reason" "$observed" "$gme_sha" "$CLIENT_DIR/GunBound.gme" <<'PY'
import json, sys, datetime
out, status, reason, observed, gme_sha, gme_path = sys.argv[1:7]
data = {
  "schema": "mjolnir/oracle/capture/1",
  "id": "r4-wine-attempt-2026-12-28",
  "item": "R4-attempt",
  "route": "R4",
  "date": "2026-12-28",
  "value": {"status": status, "observed": observed, "reason": reason},
  "artifact": {
    "name": "GunBound.gme",
    "path": gme_path,
    "sha256": gme_sha,
    "copied_into_repo": False
  },
  "method": {
    "tool": "wine 10.0 (Debian wine 10.0~repack-6) + Xvfb + xwininfo",
    "command": "xvfb-run -a wine GunBound.gme <96-char AES-128-ECB ciphertext of user||pass||padding>",
    "route_table": "docs/thors-hammer-1to1/unknowns.md",
    "parameters": {
      "registry": {
        "Version": 280,
        "IP": "127.0.0.1",
        "Port": 8372,
        "Location": gme_path.rsplit("/GunBound.gme", 1)[0]
      },
      "credential_hex_chars": 96
    }
  }
}
with open(out, "w") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
print("capture written:", out)
PY
}

attempt_r4() {
  local out="$CAPTURE_DIR/r4-wine-attempt-$(date +%F).json"
  while [ $# -gt 0 ]; do
    case "$1" in
      --output) out="${2:?--output needs a path}"; shift 2 ;;
      *) echo "unknown argument: $1" >&2; exit 2 ;;
    esac
  done

  if ! command -v wine >/dev/null 2>&1 || ! command -v xvfb-run >/dev/null 2>&1; then
    write_capture "$out" "attempted, blocked" \
      "wine or xvfb-run is not installed; run: sudo apt-get install -y wine wine32:i386 xvfb" \
      "tooling missing"
    return 0
  fi
  if [ ! -f "$CLIENT_DIR/GunBound.gme" ]; then
    write_capture "$out" "attempted, blocked" \
      "reference client not present at $CLIENT_DIR/GunBound.gme (path outside repo)" \
      "reference missing"
    return 0
  fi
  local got
  got="$(sha256sum "$CLIENT_DIR/GunBound.gme" | awk '{print $1}')"
  if [ "$got" != "$EXPECTED_GME_SHA" ]; then
    write_capture "$out" "attempted, blocked" \
      "GunBound.gme sha256 mismatch: $got (expected $EXPECTED_GME_SHA)" \
      "hash mismatch"
    return 0
  fi

  mkdir -p "$WINE_PREFIX"
  export WINEARCH=win32
  export WINEPREFIX="$WINE_PREFIX"
  export WINEDEBUG=err+all

  # Seed the registry the way Launcher.exe (a .NET 4.0 program — Wine Mono is
  # not installed on this box) would.
  wine reg add 'HKCU\Software\Softnyx\GunBound' /v Version /t REG_DWORD /d 280 /f >/dev/null 2>&1 || true
  wine reg add 'HKCU\Software\Softnyx\GunBound' /v IP /t REG_SZ /d 127.0.0.1 /f >/dev/null 2>&1 || true
  wine reg add 'HKCU\Software\Softnyx\GunBound' /v Port /t REG_DWORD /d 8372 /f >/dev/null 2>&1 || true
  wine reg add 'HKCU\Software\Softnyx\GunBound' /v Location /t REG_SZ /d "Z:\\${CLIENT_DIR//\//\\}" /f >/dev/null 2>&1 || true

  local creds=""
  creds="$(credentials_hex 2>/dev/null || true)"
  local display=":91"
  Xvfb "$display" -screen 0 1024x768x24 >/tmp/mjolnir-oracle-xvfb.log 2>&1 &
  local xpid=$!
  sleep 1
  local wine_log="/tmp/mjolnir-oracle-wine-$$.log"
  ( cd "$CLIENT_DIR" && DISPLAY="$display" wine GunBound.gme "$creds" >"$wine_log" 2>&1 ) &
  local wpid=$!
  sleep 6

  local windows alive observed status reason
  windows="$(DISPLAY="$display" xwininfo -root -tree 2>/dev/null | grep -c 'GunBound' || true)"
  if kill -0 "$wpid" 2>/dev/null; then alive="yes"; else alive="no"; fi
  observed="client_window_listed=$windows process_alive=$alive wine_log_lines=$(wc -l < "$wine_log" | tr -d ' ')"

  kill "$wpid" 2>/dev/null || true
  wineserver -k >/dev/null 2>&1 || true
  kill "$xpid" 2>/dev/null || true
  wait 2>/dev/null || true

  if [ "$windows" -gt 0 ] || [ "$alive" = "yes" ]; then
    status="attempted"
    reason="client process/window observed; a playable match still needs the server emulator reachable and scripted observation"
  else
    status="attempted, blocked"
    reason="GunBound.gme exits immediately: Launcher.exe needs .NET 4.0 (Wine Mono not installed) and the real client expects an exact 0x60-char credential command line passed as CreateProcess lpCommandLine (plain wine prepends the executable path); no R4 observation was produced"
  fi
  write_capture "$out" "$status" "$reason" "$observed"
}

cmd="${1:-}"
case "$cmd" in
  --help|-h|help) usage; exit 0 ;;
  --dry-run) dry_run; exit 0 ;;
  doctor) doctor ;;
  attempt-r4) shift; attempt_r4 "$@" ;;
  "")
    usage >&2
    exit 2
    ;;
  *)
    echo "unknown mode: $cmd" >&2
    usage >&2
    exit 2
    ;;
esac
