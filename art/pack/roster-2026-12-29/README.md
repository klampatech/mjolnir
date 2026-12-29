# The silhouette roster pack — 2026-12-29

**This pack is the art's design of record.** Kyle sent it in Discord `#mjolnir`
on 2026-12-29 with the words: *"we really like how they turned out in the
mock and we should be able to get pretty much 1:1"*.

Everything the game draws for a mobile comes from here. Nothing in this
folder is generated, and nothing in it is hand-edited by the lanes — it is
the source, and the game's art modules are **built from it** by a
deterministic script.

| File | What it is |
|---|---|
| `svg/<name>.svg` | the sixteen silhouettes, one file each, on a **210 × 156** canvas with the ground line at **y = 128** |
| `mobiles.json` | per mobile: display name, signature colour, `rearFacing`, the barrel's pivot / rest angle / width / muzzle distance, and the ground anchor |
| `level-themes.json` | the six level themes: sky gradient, sun, hills and the **shadow colour** (the drop shadow's colour belongs to the level, not to the character) |
| `animated-roster.html` | **the reference mock.** Open it in a browser and look at it: it is the motion the pack describes, running. |
| `DESIGN-NOTES.md` | the rigging notes — the layer order, the pivots, the timings, and the rules for the drop shadow and the aim |

## The layers (back to front)

`mobility` → `barrel` → `body` → `accents`.

The mobility layer holds the legs (`thigh-N` / `shin-N`), the wheels
(`rotor-N`) and the treads; the barrel sits **behind** the hull; the accents
are the character's signature colour.

## The colours are data, not literals

The pack's SVGs embed their hex colours because they were drawn as a
stand-alone sheet. **The game's art sources do not.** In `art/palette.json`
the silhouette's near-black becomes `fill.near` (`#140806` — the pack's
black) and each mobile's signature colour becomes `accent.mobile.<id>`
(`accent.mobile.bastion`, `accent.mobile.sable`, …). The level themes' own
colours live in `level-themes.json` and are read per map — they are the
level's, not the palette's.

## Reading the rig

`DESIGN-NOTES.md` is short and load-bearing: the walk cycle, the recoil, the
kick, the muzzle flash, and the drop shadow's offset and colour. The
mobiles' own data (`mobiles.json`) carries the pivots the notes refer to.

## The law

Every pixel here is **our own** original art. It is committed on purpose —
it is the source the game's art is generated from, exactly like a table that
`tools/emit-tables.py` regenerates. It is not derived from any original
game asset, and nothing in `~/Development/mjolnir-refs/` may be copied in.
