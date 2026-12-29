#!/usr/bin/env python3
"""Emit the verified tables into docs/thors-hammer-1to1/tables/."""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOL = os.path.join(ROOT, "tools", "decode-original-data.py")
DAT = os.path.expanduser("~/Development/mjolnir-refs/orig-dat")
OUT = os.path.join(ROOT, "docs", "thors-hammer-1to1", "tables")

# The target ruleset is declared ONCE, in target-ruleset.json. Every table
# stamps the declaration's identity from that file rather than restating it,
# so the spec, the tables and the tests cannot drift apart (B42).
TARGET_PATH = os.path.join(ROOT, "docs", "thors-hammer-1to1", "target-ruleset.json")
with open(TARGET_PATH) as f:
    TARGET = json.load(f)

TARGET_RULESET = {
    "declaration": "docs/thors-hammer-1to1/target-ruleset.json",
    "name": TARGET["name"],
    "eraWindow": TARGET["era"]["window"],
    "clientSha256": TARGET["client"]["sha256"],
}

raw = subprocess.run([sys.executable, TOOL, "--dat-dir", DAT, "--json"],
                     capture_output=True, text=True, check=True).stdout
# The tool prints its hash-verification lines to stdout before the JSON.
data = json.loads(raw[raw.index("{"):])

# The protocol tank index lives in the decoder, next to the field map it
# belongs with.
sys.path.insert(0, os.path.join(ROOT, "tools"))
import importlib.util
_spec = importlib.util.spec_from_file_location(
    "dec", os.path.join(ROOT, "tools", "decode-original-data.py"))
_dec = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_dec)
PROTOCOL_TANK_INDEX = _dec.PROTOCOL_TANK_INDEX

PROV = {
    "source": "original client data file, decoded",
    "artefact": "characterdata.dat (sha256 b7278385d6ea60af3cdcbccbf6df15a74e857f196adbb87e5e99bea6a0feecaf)",
    "record": "16 records x 332 bytes x 83 little-endian u32; record index = mobile type id",
    "verdict": "fact",
    "reproduce": "python3 tools/decode-original-data.py --dat-dir <dir-with-the-.dat-files>",
}

mobiles = []
for m in data["mobiles"]:
    row = {
        "typeId": m["typeId"],
        "originalName": m["originalName"],
        "ourName": None,
        "protocolTankIndex": PROTOCOL_TANK_INDEX[m["originalName"]],
        "hp": m["hp"],
        "shield": m["shield"],
        "shieldRegen": m["shieldRegen"],
        "baseDelay": m["baseDelay"],
        "perSecond": m["perSecond"],
        "shotCost": m["shotCost"],
        "aim": m["aim"],
        "trueAngle": m["trueAngle"],
        "forceMax": m["forceMax"],
        "gravity": m["gravity"],
        "rearFacing": m["rearFacing"],
        "presets": m["presets"],
        "provenance": "fact",
    }
    if m["typeId"] in (2, 15):
        row["provenance"] = "fact (corrects both secondary sources)"
        row["notes"] = (
            "Rear-facing: the native aim band is 130-170 degrees. Both the study "
            "and the Godot rewrite record 10-50 for this mobile; the original "
            "data file says 130-170. See reference/original-data-decode.md.")
    if m["typeId"] == 11:
        row["notes"] = "perSecond = 12: the only mobile whose time-spent penalty is 12, not 10."
    if m["typeId"] == 0:
        row["notes"] = "S2 shot cost 440: the only mobile above 400."
    if m["typeId"] == 7:
        row["notes"] = "S2 shot cost 300: the only mobile below 400."
    if m["typeId"] == 8:
        row["notes"] = "S2 shot cost 340."
    if m["typeId"] in (13, 14):
        row["notes"] = "SS shot cost 840: only these two."
    mobiles.append(row)

mobiles_doc = {
    "schema": "mjolnir/thors-hammer-1to1/mobiles/1",
    "targetRuleset": TARGET_RULESET,
    "provenance": PROV,
    "notes": [
        "Record index is the mobile TYPE ID, not the character-select order. The two differ for the first five records.",
        "trueAngle is the inner slice of the aim band: full damage inside it, reduced damage in the outer part of the clamp range. Where trueAngle equals aim, that shot type has no false-angle penalty.",
        "presets[S1|S2|SS] = baseDelay + shotCost; the original's total delay after firing that shot.",
        "ourName is null on purpose: display names are ours and follow the art-direction decision. originalName is a TECHNICAL join key only.",
    ],
    "mobiles": mobiles,
}

# Item effects: the numbers are facts read out of the original's own item
# descriptions. The prose is paraphrased, not copied.
EFFECT = {
    0:  ("Fires the selected shot twice; the second starts ~1 s after the first. Costs more delay than a normal shot.",
          "The original text says dual firing of any weapon, longer delay, double damage."),
    1:  ("The shot becomes a marker; the mobile teleports to where the marker lands.",
          "Original text: teleport to the point where the teleport object fell."),
    2:  ("Fires S1 then S2 (or S1 again) - two DIFFERENT weapons in one turn, at a lower delay than Dual.",
          "Original text: same as Dual but can fire two different weapons, and the delay is shorter than Dual."),
    4:  ("Spends 8% of the user's energy for +33% additional damage.",
          "Original text: use 8% of user's energy, 33% additional damage. NOTE: the study records this as '-8% max HP'."),
    5:  ("Adds energy (the original text gives no number) and grants life forms a 5% bonus healing effect.",
          "Original text: 'add little energy' (no number) and a 5% bonus healing effect. NOTE: the study records 'heals 12% max HP', which the original text does not state."),
    6:  ("Adds 25% of maximum energy and grants life forms a 5% bonus healing effect.",
          "Original text: add 25% of maximum energy, 5% bonus healing. NOTE: the study records 'heals 30% max HP; Bionic +3%', which the original text does not state."),
    7:  ("Swaps position with the team member who has the least power; you lose the turn but the delay is very short.",
          "Original text: change position with the team member who has the least power; makes you lose the turn but the delay is very short."),
    8:  ("Reverses the wind's direction (same force).",
          "Original text: make wind's direction backward; heavy delay, so judge and shoot fast."),
    9:  ("Adds 33% cannonball power for the turn.",
          "Original text: adding 33% cannonball power, shorter delay than Dual. NOTE: the study records '+30% attack', not 33%."),
    10: ("Every projectile this turn becomes a lightning strike where it lands.",
          "Original text: makes lightning occur in the area where the cannonball fell."),
    11: ("Deals 25% more damage to buried enemies.",
          "Original text: give 25% more damage to buried enemy; very powerful if timed, but the delay must be controlled."),
}

items = []
for it in data["items"]:
    eff, note = EFFECT.get(it["recordIndex"], ("(no effect recorded in this asset set)", ""))
    items.append({
        "recordIndex": it["recordIndex"],
        "originalName": it["originalName"] or None,
        "ourName": None,
        "delay": it["delay"],
        "iconId": it["iconId"],
        "effect": eff,
        "provenance": "fact (delay, from itemdata.dat) | adaptation (effect wording)",
        "notes": note,
    })

items_doc = {
    "schema": "mjolnir/thors-hammer-1to1/items/1",
    "targetRuleset": TARGET_RULESET,
    "provenance": {
        "source": "original client data file, decoded",
        "artefact": "itemdata.dat (sha256 de6f4d3c424df046d344c4f952542255a1eeb2898457eac74ff6379051b48523)",
        "record": "100 records x 308 bytes; 13 populated in this asset set",
        "verdict": "fact (delay, icon id) | adaptation (effect wording)",
        "reproduce": "python3 tools/decode-original-data.py --dat-dir <dir-with-the-.dat-files>",
    },
    "notes": [
        "delay is the item's contribution to the carrier's turn delay. An item can push you behind an opponent who has not fired at all - Dual (600) costs more than an S1 shot (250).",
        "iconId is the item's id in the client's icon table; the delay formula's item term is keyed on it.",
        "The original's prose is paraphrased here, not copied. The numeric facts (25%, 33%, 8%, 5%) are the original's.",
        "The 12 populated records include one with no name in this asset set (record 12, delay 280, icon 99).",
    ],
    "items": items,
}

os.makedirs(OUT, exist_ok=True)
for name, doc in (("mobiles.json", mobiles_doc), ("items.json", items_doc)):
    p = os.path.join(OUT, name)
    with open(p, "w") as f:
        json.dump(doc, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print("wrote", p, os.path.getsize(p), "bytes")
