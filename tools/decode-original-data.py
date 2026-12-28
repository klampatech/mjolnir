#!/usr/bin/env python3
"""
decode-original-data.py — reproduce Mjölnir's per-mobile and per-item tables
directly from the original game's own data files.

WHY THIS EXISTS
---------------
The study in `docs/thors-hammer-1to1/reference/gunbound-original-mechanics.md`
transcribed the per-mobile table from `characterdata.dat`. That claim is
right about the VALUES, but the decompilation alone cannot supply them:
`colemancda/GunBound-Decomp`'s own `FILEFORMATS.md` establishes that the
client only *checksum-validates* `characterdata.dat` and never reads the
values out of it — the real mobile stats arrive from the server at runtime
(see `src/battle/ComputeTurnDelay.c`, which reads its terms from
server-populated guard cells on the mobile object).

So the authoritative artefact is the DATA FILE itself. `jglim/gunbound-launcher`
ships it in `TestClient/`, and it is byte-identical to the copy the
decompilation validated its format findings against:

    characterdata.dat  sha256 b7278385d6ea60af3cdcbccbf6df15a74e857f196adbb87e5e99bea6a0feecaf
    itemdata.dat      sha256 de6f4d3c424df046d344c4f952542255a1eeb2898457eac74ff6379051b48523

This script verifies those hashes before decoding, so a run either produces
the table or refuses to. It ships **no** original asset: point it at a copy
you already have.

THE DECODER
-----------
The files are LZHUF-compressed. The decoder is Okumura's classic LZHUF
algorithm; the Python port lives in the decompilation repo
(`colemancda/GunBound-Decomp/tools/lzhuf/lzhuf.py`). This project does not
vendor that file — we read constants, we do not ship other people's code —
so pass its location with `--lzhuf` or `LZHUF_MODULE`. If you do not have
the decompilation checkout, fetch it with:

    git clone --depth 1 https://github.com/colemancda/GunBound-Decomp.git

USAGE
-----
    python3 tools/decode-original-data.py --dat-dir /path/to/TestClient
    python3 tools/decode-original-data.py --dat-dir DIR --check-only
    python3 tools/decode-original-data.py --dat-dir DIR --json > tables.json

The output is the same shape as `docs/thors-hammer-1to1/tables/*.json`.
"""

import argparse
import hashlib
import importlib.util
import json
import os
import struct
import sys

# ---- pinned originals (sha256). A mismatch is a hard stop: we do not decode
# a file we cannot identify.
CHARACTERDATA_SHA = "b7278385d6ea60af3cdcbccbf6df15a74e857f196adbb87e5e99bea6a0feecaf"
ITEMDATA_SHA = "de6f4d3c424df046d344c4f952542255a1eeb2898457eac74ff6379051b48523"

CHARACTERDATA_SIZE = 0x14C0   # 5,312 bytes = 16 records x 332 bytes
ITEMDATA_SIZE = 0x7850        # 30,800 bytes = 100 records x 308 bytes
MOBILE_RECORD = 332
ITEM_RECORD = 308
MOBILE_FIELDS = MOBILE_RECORD // 4

# ---- field indices, established by value-matching the decoded records against
# two independent transcriptions (the study and the Godot rewrite). Each is
# proved by a field whose values are diagnostic, not merely plausible.
FIELD = {
    "hp": 22,
    "shield": 23,
    "shield_regen": 24,
    "force_max": 25,
    "base_delay": 28,
    "per_second": 29,
    "shot_cost_s1": 30,
    "shot_cost_s2": 31,
    "shot_cost_ss": 32,
    "gravity": 40,
    # Aim structure. The record holds THREE repeating 7-field groups, one per
    # shot type, starting at field 3:
    #
    #   group S1:  [3]=max [4]=min  [5]=trueMax [6]=trueMin  [7]=0 [8]=0
    #   group S2:  [9]=max [10]=min [11]=trueMax [12]=trueMin [13]=0 [14]=0
    #   group SS: [15]=max [16]=min [17]=trueMax [18]=trueMin [19]=0 [20]=0
    #
    # So each shot type carries TWO angle pairs: the clamp range, and the
    # inner "true angle" slice. Bands are (min, max) = (field_a, field_b).
    "aim_s1": (4, 3),
    "aim_s2": (10, 9),
    "aim_ss": (16, 15),
    "true_s1": (6, 5),
    "true_s2": (12, 11),
    "true_ss": (18, 17),
}

# ---- record index -> mobile name.
#
# DERIVED, not assumed. The record index is the mobile *type id*; the
# character-select order is a different sequence, and the first five records
# are permuted relative to it. The mapping below is forced by a 7-field
# fingerprint match against the study's table and the rewrite's tables
# (base delay, per-second, three shot costs, force max, gravity), and every
# one of the 16 records matches all 7 fields exactly.
#
# NOTE: the Godot rewrite (guichafy/gunbound-recomp) assumes record index ==
# catalogue position - 1. That holds for records 5..15 and is WRONG for
# records 0, 1, 3 and 4.
MOBILE_NAMES = [
    "Armor", "Mage", "Nak", "Trico", "Bigfoot", "Boomer", "Raon", "Lightning",
    "JD", "ASate", "Ice", "Turtle", "Grub", "Dragon", "Knight", "Aduka",
]

# The two rear-facing mobiles. Both store a 130-170 degree band; see
# docs/thors-hammer-1to1/reference/original-data-decode.md.
REAR_FACING = {"Nak", "Aduka"}

# The client's PROTOCOL tank index, from the server emulator's room
# tank-select handler (jglim/gunbound-server, FunctionRestrict's sibling
# SVC_ROOM_SELECT_TANK table). It agrees with the data-file record index for
# records 0-12 and DISAGREES for the last three.
#
# This is a real finding, not a transcription slip: the original's
# characterdata.dat record order and its tank-select menu order are two
# different index spaces. The server emulator's own README documents
# long-standing trouble with tank selection and with Dragon/Knight's
# indices specifically.
#
# We key our tables on the DATA-FILE record index (typeId) and carry the
# protocol index beside it, so the join key is never ambiguous.
PROTOCOL_TANK_INDEX = {
    "Armor": 0, "Mage": 1, "Nak": 2, "Trico": 3, "Bigfoot": 4, "Boomer": 5,
    "Raon": 6, "Lightning": 7, "JD": 8, "ASate": 9, "Ice": 10, "Turtle": 11,
    "Grub": 12, "Dragon": 14, "Knight": 15, "Aduka": 13,
}


def load_decoder(path):
    if not path:
        path = os.environ.get("LZHUF_MODULE")
    if not path:
        path = os.path.expanduser(
            "~/Development/mjolnir-refs/GunBound-Decomp/tools/lzhuf/lzhuf.py")
    if not os.path.exists(path):
        sys.exit(
            "LZHUF decoder not found at %s\n"
            "Pass --lzhuf PATH or set LZHUF_MODULE.\n"
            "It is the decompilation's Okumura-LZHUF Python port:\n"
            "  git clone --depth 1 https://github.com/colemancda/GunBound-Decomp.git"
            % path)
    spec = importlib.util.spec_from_file_location("gb_lzhuf", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.decode_lzhuf


def read_pinned(dat_dir, name, expected_sha, decode_lzhuf, outsize):
    path = os.path.join(dat_dir, name)
    if not os.path.exists(path):
        sys.exit("missing %s\nLooked in: %s" % (name, path))
    raw = open(path, "rb").read()
    sha = hashlib.sha256(raw).hexdigest()
    if sha != expected_sha:
        sys.exit(
            "sha256 mismatch for %s\n  expected %s\n  got      %s\n"
            "Refusing to decode a file we cannot identify." % (name, expected_sha, sha))
    decoded = decode_lzhuf(raw, outsize)
    if len(decoded) != outsize:
        sys.exit("%s decoded to %d bytes, expected %d" % (name, len(decoded), outsize))
    return decoded


def mobiles_from(decoded):
    out = []
    for i in range(len(decoded) // MOBILE_RECORD):
        vals = list(struct.unpack_from("<%dI" % MOBILE_FIELDS, decoded, i * MOBILE_RECORD))
        g = lambda f: vals[f]
        band = lambda pair: {"min": g(pair[0]), "max": g(pair[1])}
        name = MOBILE_NAMES[i]
        out.append({
            "typeId": i,
            "originalName": name,
            "hp": g(FIELD["hp"]),
            "shield": g(FIELD["shield"]),
            "shieldRegen": g(FIELD["shield_regen"]),
            "baseDelay": g(FIELD["base_delay"]),
            "perSecond": g(FIELD["per_second"]),
            "shotCost": {
                "S1": g(FIELD["shot_cost_s1"]),
                "S2": g(FIELD["shot_cost_s2"]),
                "SS": g(FIELD["shot_cost_ss"]),
            },
            "aim": {
                "S1": band(FIELD["aim_s1"]),
                "S2": band(FIELD["aim_s2"]),
                "SS": band(FIELD["aim_ss"]),
            },
            # The inner "true angle" slice: full damage inside it, reduced
            # damage in the outer part of the clamp range. Where the true band
            # equals the aim band, that shot type has no false-angle penalty.
            "trueAngle": {
                "S1": band(FIELD["true_s1"]),
                "S2": band(FIELD["true_s2"]),
                "SS": band(FIELD["true_ss"]),
            },
            "forceMax": g(FIELD["force_max"]),
            "gravity": g(FIELD["gravity"]),
            "rearFacing": name in REAR_FACING,
            "presets": {
                "S1": g(FIELD["base_delay"]) + g(FIELD["shot_cost_s1"]),
                "S2": g(FIELD["base_delay"]) + g(FIELD["shot_cost_s2"]),
                "SS": g(FIELD["base_delay"]) + g(FIELD["shot_cost_ss"]),
            },
        })
    return out


def items_from(decoded):
    """Record layout: [9] = delay, [10] = icon id, then NUL-padded text."""
    import re
    out = []
    for i in range(len(decoded) // ITEM_RECORD):
        rec = decoded[i * ITEM_RECORD:(i + 1) * ITEM_RECORD]
        vals = list(struct.unpack_from("<%dI" % (ITEM_RECORD // 4), rec, 0))
        delay, icon = vals[9], vals[10]
        text = [s.decode("latin1").strip() for s in re.findall(rb"[\x20-\x7e]{2,}", rec)]
        name = text[0] if text else ""
        if not name and delay == 0:
            continue
        out.append({
            "recordIndex": i,
            "originalName": name,
            "delay": delay,
            "iconId": icon,
            "originalDescription": text[1] if len(text) > 1 else "",
        })
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dat-dir", required=True,
                    help="directory holding characterdata.dat and itemdata.dat")
    ap.add_argument("--lzhuf", help="path to the LZHUF decoder module")
    ap.add_argument("--check-only", action="store_true",
                    help="verify the hashes and stop")
    ap.add_argument("--json", action="store_true", help="emit JSON")
    args = ap.parse_args()

    decode_lzhuf = load_decoder(args.lzhuf)

    import hashlib as _h
    for name, sha in (("characterdata.dat", CHARACTERDATA_SHA), ("itemdata.dat", ITEMDATA_SHA)):
        p = os.path.join(args.dat_dir, name)
        if not os.path.exists(p):
            sys.exit("missing %s in %s" % (name, args.dat_dir))
        got = _h.sha256(open(p, "rb").read()).hexdigest()
        if got != sha:
            sys.exit("sha256 mismatch for %s: expected %s got %s" % (name, sha, got))
        print("ok  %-20s sha256=%s" % (name, got))

    if args.check_only:
        return

    cd = read_pinned(args.dat_dir, "characterdata.dat", CHARACTERDATA_SHA,
                     decode_lzhuf, CHARACTERDATA_SIZE)
    idat = read_pinned(args.dat_dir, "itemdata.dat", ITEMDATA_SHA,
                       decode_lzhuf, ITEMDATA_SIZE)

    result = {"mobiles": mobiles_from(cd), "items": items_from(idat)}

    if args.json:
        print(json.dumps(result, indent=2))
        return

    print("\n=== MOBILES (record index = mobile type id) ===")
    hdr = ("type", "name", "base", "/s", "S1c", "S2c", "SSc", "forceMax", "grav",
           "S1 aim", "S2 aim", "SS aim", "HP")
    print("  ".join(f"{h:>9s}" if h in ("name", "S1 aim", "S2 aim", "SS aim")
                    else f"{h:>7s}" for h in hdr))
    for m in result["mobiles"]:
        a = m["aim"]
        print("  ".join([
            f"{m['typeId']:>7d}", f"{m['originalName']:>9s}",
            f"{m['baseDelay']:>7d}", f"{m['perSecond']:>7d}",
            f"{m['shotCost']['S1']:>7d}", f"{m['shotCost']['S2']:>7d}",
            f"{m['shotCost']['SS']:>7d}", f"{m['forceMax']:>7d}", f"{m['gravity']:>7d}",
            f"{str(a['S1']['min'])+'-'+str(a['S1']['max']):>9s}",
            f"{str(a['S2']['min'])+'-'+str(a['S2']['max']):>9s}",
            f"{str(a['SS']['min'])+'-'+str(a['SS']['max']):>9s}",
            f"{m['hp']:>7d}"]))

    print("\n=== ITEMS ===")
    print(f"{'rec':>4s} {'name':>16s} {'delay':>7s} {'iconId':>7s}")
    for it in result["items"]:
        print(f"{it['recordIndex']:>4d} {it['originalName']:>16s} "
              f"{it['delay']:>7d} {it['iconId']:>7d}")


if __name__ == "__main__":
    main()
