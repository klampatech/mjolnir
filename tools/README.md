# tools/

Two scripts. Both read from **outside** this repository, and **neither
vendors an original asset nor any third-party code.**

The reference material lives at `~/Development/mjolnir-refs/`:

| Path | What it is |
|---|---|
| `orig-dat/` | the original's own `.dat` files — the source of the tables |
| `GunBound-Decomp/` | the decompilation — the field *semantics* and the constants |

**Nothing from those paths is ever committed.** The rule is in
`docs/thors-hammer-1to1/legal-stance.md` §6.1, and it is enforced by the
gate's law stage and by `.gitignore`.

---

## `decode-original-data.py`

Decodes the original's `characterdata.dat` and `itemdata.dat` into plain
numbers.

```bash
python3 tools/decode-original-data.py \
  --dat-dir ~/Development/mjolnir-refs/orig-dat \
  --lzhuf   ~/Development/mjolnir-refs/GunBound-Decomp/tools/lzhuf/lzhuf.py

# or, machine-readable:
python3 tools/decode-original-data.py --dat-dir ~/Development/mjolnir-refs/orig-dat --json
```

**It verifies both SHA-256 hashes before it decodes anything.** If the input
is not the file it claims to be, it stops. The hashes are the ones the
decompilation publishes, and they match the copies
`jglim/gunbound-launcher` ships.

**It takes a path** to a copy the reader already has. It does not bundle
the data, and it does not bundle the LZHUF decoder — that comes from the
decompilation's own `tools/lzhuf/lzhuf.py`, which is passed in.

**What it produces:** the per-mobile record (`typeId`, HP, shield, the
per-shot aim clamps, the true-angle bands, the delay terms, force, gravity)
and the per-item rows. These become `docs/thors-hammer-1to1/tables/*.json`.

**The join key is `typeId`** — the original's data-file record index. The
client's *protocol* tank index is a different space and disagrees for the
last three mobiles; see `legal-stance.md` §4.1.

---

## `emit-tables.py`

Turns the decoder's output into the two JSON tables the game reads.

```bash
python3 tools/emit-tables.py
```

It writes:

- `docs/thors-hammer-1to1/tables/mobiles.json` — 16 rows
- `docs/thors-hammer-1to1/tables/items.json` — 12 rows

**The tables are regenerable.** That is the point. If a table could not be
regenerated from the original's bytes, it would be an asset copy — and an
asset copy is the thing this project must not be. The gate checks the
tables' invariants on every run, and `tools/` is where the provenance lives.

**Do not hand-edit the tables.** Change the decoder, re-run the emitter,
and let the diff tell you what moved. `weather.json` is the exception: it is
hand-curated from the decompilation and the protocol, because weather is
not backed by a data file — every section of it carries its own provenance
class.

---

## The rules for anything added here

1. **No original asset in this repository, ever.** Not a copy, not a
   placeholder, not "temporarily".
2. **No third-party code vendored.** Pass the path in; do not copy the
   file.
3. **Every output regenerable.** A hand-edited table is a table that has
   stopped being evidence.
4. **Every number carries its provenance.** A number without a source is
   an invention wearing a fact's clothes.
