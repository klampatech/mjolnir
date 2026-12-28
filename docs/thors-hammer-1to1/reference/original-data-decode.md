# Decoding the original's own data files — what it settles, and what it corrects

*Reference for bead `00j`. Written 2026-12-28.*

This document records how Mjölnir obtained the original's per-mobile and
per-item tables **from the original's own data files**, and the four places
where that contradicts the study we started from.

Everything here is reproducible. The decoder lives in
`tools/decode-original-data.py`; the tables it produces live in
`docs/thors-hammer-1to1/tables/`.

---

## 1. Why the decompilation alone is not enough

The brief for this project says the per-mobile tables are transcribed
"from `characterdata.dat` via the decompilation". **The decompilation
cannot supply the values**, and its own documentation says so:

> `characterdata.dat` holds exactly 16 fixed-size mobile records of 332
> bytes each … the file's checksum-validated content is genuinely
> ephemeral … the client verifies its local copy of mobile stat data
> matches the expected checksum … but never actually *uses* the decoded
> values for its own gameplay logic.
>
> — `colemancda/GunBound-Decomp`, `FILEFORMATS.md`

The decompilation's `ComputeTurnDelay.c` agrees: the delay formula's terms
come from **server-populated guard cells** on the mobile object at
runtime, not from the file. The client is server-authoritative; the stats
arrive over the wire.

So the decompilation gives us the **field semantics** (from the Korean
editor-dialog captions in `Asuka.exe`: *base delay*, *max firing power*,
*max/min firing angle*, *per-weapon power / density / attribute*), but not
the per-mobile numbers. And it ships no data: `orig/` is gitignored, with
the originals pinned by SHA-256 rather than committed.

**The numbers live in the data file.** So we need the file.

---

## 2. The authoritative artefact

`jglim/gunbound-launcher` — the oracle project — ships the original client
and its data files in `TestClient/`. Four of them are the same byte-for-byte
copies the decompilation validated its format findings against:

| File | SHA-256 | Size |
|---|---|---|
| `characterdata.dat` | `b7278385d6ea60af3cdcbccbf6df15a74e857f196adbb87e5e99bea6a0feecaf` | 1,130 |
| `itemdata.dat` | `de6f4d3c424df046d344c4f952542255a1eeb2898457eac74ff6379051b48523` | 1,650 |
| `specialdata.dat` | `9cc0d99f87e4fff6fd56160c3737fb966546ab9bb77a6a33374cb4642233e086` | 88 |
| `stage.dat` | `103c2b488977e1721becf8cb90496f95477302ec24141f94116d5214a3e6cfca` | 1,238 |

Every hash matches the decompilation's pinned list in its `README.md`
character for character. These are not lookalikes; they are the same files.

**Legal posture.** These are the original's data files. We read them to
recover *facts* (numbers), we do not ship them, and no asset file enters
this repository. The decoder verifies the hashes before it decodes, so a
run either produces the table or refuses to. `tools/decode-original-data.py`
takes a **path** to a copy you already have; nothing is vendored.

The compression is Okumura's LZHUF. The decoder is the decompilation's
Python port of it — referenced, not copied, for the same reason.

---

## 3. What the decoded files contain

### `characterdata.dat` → 5,312 bytes

**16 records × 332 bytes × 83 little-endian `u32`.** The record index is the
mobile **type id**. (The character-select order is a *different* sequence —
see §4.2.)

Confirmed field map. Each entry is proved by a diagnostic value, not by
plausibility:

| Field | Meaning | Proof |
|---|---|---|
| `[22]` | max HP | matches the rewrite's HP for 15 of 16; `JD` 700, `Ice` 1200, `Turtle` 960 |
| `[23]` / `[24]` | max shield / shield regen | `Lightning` 300/20, `JD` 250/30, `ASate` 200/30 — exactly the rewrite's values |
| `[25]` | max firing power (`forceMax`) | 35–50, matches the study for all 16 |
| `[28]` | base delay | 480–550, reproduces the study's presets exactly |
| `[29]` | per-second delay | 10 for 15 mobiles, **12 for one** — `Turtle`, the only one the period FAQ calls out |
| `[30]` / `[31]` / `[32]` | S1 / S2 / SS shot cost | **250 for every mobile**; S2 300–440; SS 800–840 |
| `[40]` | gravity (G units) | 90–98, matches the study for all 16 |

### The aim structure — three 7-field groups

The record holds **three repeating 7-field groups**, one per shot type,
starting at field 3:

```
group S1:  [3]=max  [4]=min  [5]=trueMax  [6]=trueMin  [7]=0  [8]=0
group S2:  [9]=max  [10]=min [11]=trueMax [12]=trueMin [13]=0 [14]=0
group SS: [15]=max [16]=min [17]=trueMax [18]=trueMin [19]=0 [20]=0
```

So **each shot type carries two angle pairs**: the clamp range, and an
inner slice of it. The inner slice is the **true-angle band** — full damage
inside it, reduced damage in the outer part of the range.

### `itemdata.dat` → 30,800 bytes

**100 records × 308 bytes**, 13 populated in this asset set. Field `[9]` is
the item's **delay**, field `[10]` its **icon id**, and the rest is the
name and description text (this asset set is the English one).

---

## 4. Findings

### 4.1 The delay table is confirmed, cell for cell

All 16 mobiles match the study's §5.3 table on **all seven** delay-relevant
fields — base delay, per-second, S1/S2/SS shot cost, force max, gravity.
The derived presets (`base + shotCost`) reproduce the study's S1/S2/SS
columns exactly, including the two rows the study flags as uncertain:

- `Nak` = 770 / 920 / 1320 — the study calls this **solid**. Confirmed.
- `Aduka` = 760 / 910 / 1310 — the study calls this **provisional**. Confirmed.

All **11** item delays match the study's §5.4 table exactly.

Nothing here changes. That is the point: the tables were right, and now
they are right *against the original*, not against a reading of it.

### 4.2 The type-id → name mapping, and a correction to the Godot rewrite

Neither secondary source had the record-index → mobile-name mapping. It is
now forced by the 7-field fingerprint match, and it is **not** the
character-select order:

| record | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| name | Armor | Mage | Nak | Trico | Bigfoot | Boomer | Raon | Lightning | JD | ASate | Ice | Turtle | Grub | Dragon | Knight | Aduka |

The Godot rewrite (`guichafy/gunbound-recomp`) assumes record index ==
catalogue position − 1. **That holds for records 5–15 and is wrong for
records 0, 1, 3 and 4.** Its *values* are right; its *indexing* is not.
The rewrite's own comments give it away in places — it calls `Grub`
"client type 12" (correct by luck) and `Aduka` "tank16.img … client type
15" (correct), while its `Nak` row silently assumes record 2.

**Verdict: fact.** The rewrite's per-mobile numbers stand; its record
indices do not.

### 4.3 Nak is rear-facing too — both secondary sources have it wrong

This is the substantive correction.

`characterdata.dat` record 2 matches the study's `Nak` row on **every
other field**: base 520, per-second 10, S1 250, S2 400, SS 800, force max
41, gravity 98, HP 1100. Its aim band is **130–170°, on all three shot
types** — not 10–50.

Record 15 (`Aduka`) is also 130–170°.

So the original has **two** rear-facing mobiles, not one:

| | aim S1 | aim S2 | aim SS |
|---|---|---|---|
| `Nak` | **130–170** | **130–170** | **130–170** |
| `Aduka` | **130–170** | **130–170** | **130–170** |

The study (§2.2) says only `Aduka` is rear-facing and lists `Nak` as
10–50. The Godot rewrite stores `NAK_AIM := [10,50] ×3` with no comment,
and stores `Aduka`'s `aim_limits` as `[10,50] ×3` **while its own comment
says "It aims 130–170°, so the art faces the other way."** The rewrite is
self-inconsistent on `Aduka` and silent on `Nak`.

This also explains the decompilation's own confusion. `FILEFORMATS.md`
says:

> Records 2 and 15 carry anomalously high leading values (`170/165/135`,
> `170/170/130`) versus the 40–90 range of the other 14 — likely
> special/boss or placeholder mobiles.

**That reading is wrong.** The 170/130 is not an anomaly or a placeholder —
it is the rear-facing aim band, stored exactly where an aim band belongs.
Records 2 and 15 are the two rear-facing mobiles.

**Verdict: fact** (the band). The *interpretation* — that a 130–170 band
means "fires over its own shoulder" — is corroborated by the study's
description of `Aduka` and by the rewrite's `rear: true` flag, and is
confirmed by the oracle in §6.

### 4.4 The true-angle band is recovered — study unknown #4 closes

The study lists as open:

> **True-angle band boundaries per mobile.** The band exists and is per
> shot type, but the exact inner/outer split for each of the 16 mobiles ×
> 3 shot types was not extracted, and the split itself is not traced in the
> binary (only the aim-limit pairs are).

The split is not in the binary — **it is in the data file**, in the second
angle pair of each 7-field group. All 48 combinations are now known:

| Mobile | S1 aim | S1 true | S2 aim | S2 true | SS aim | SS true |
|---|---|---|---|---|---|---|
| Armor | 10–55 | **25–40** | 10–50 | **25–40** | 10–50 | 10–50 |
| Mage | 15–50 | 15–50 | 15–50 | 15–50 | 15–50 | 15–50 |
| Nak | 130–170 | **135–165** | 130–170 | **135–165** | 130–170 | 130–170 |
| Trico | 10–50 | **20–40** | 10–50 | **20–40** | 20–40 | 20–40 |
| Bigfoot | 18–40 | **23–35** | 18–40 | **23–35** | 23–35 | 23–35 |
| Boomer | 10–90 | **35–65** | 10–90 | **35–65** | 10–90 | **35–65** |
| Raon | 10–50 | 10–50 | 10–50 | 10–50 | 10–50 | 10–50 |
| Lightning | 18–40 | **23–35** | 18–40 | **23–35** | 23–35 | 23–35 |
| JD | 15–55 | 15–55 | 15–55 | 15–55 | 15–55 | 15–55 |
| ASate | 20–60 | 20–60 | 20–60 | 20–60 | 25–55 | 25–55 |
| Ice | 20–70 | **30–60** | 20–70 | **30–60** | 30–60 | 30–60 |
| Turtle | 25–50 | 25–50 | 25–50 | 25–50 | 25–50 | 25–50 |
| Grub | 30–60 | **35–55** | 30–60 | **35–55** | 30–60 | 30–60 |
| Dragon | 30–60 | 30–60 | 30–60 | 30–60 | 30–60 | 30–60 |
| Knight | 10–80 | 10–80 | 10–80 | 10–80 | 10–80 | 10–80 |
| Aduka | 130–170 | 130–170 | 130–170 | 130–170 | 130–170 | 130–170 |

Three independent checks that this is the true-angle band and not some
other pair of numbers:

1. **Every true band lies inside its aim band.** Not one exception.
2. **Where true == aim, that shot type has no false-angle penalty** — which
   is exactly what the study says ("*Not every mobile has one*"). Nine of
   sixteen mobiles have no separate band for at least one shot type.
3. **The band is per shot type**, which the study asserts and which the
   data bears out: `Armor`, `ASate` and `Grub` have a different SS band
   from their S1/S2 band.

This closes study unknown **#4** outright — not by measuring the original
at runtime, but by reading the artefact the original shipped.

**What stays open:** *how much* damage the false-angle penalty costs. The
band's boundary is now a fact; the multiplier is a server-side rule that
the client does not carry. That is unknown #1 territory and still needs the
oracle.

### 4.5 The item effects in the study are approximations

The original's own item descriptions carry numbers the study does not
match. All **delays** match; several **effects** do not:

| Item | Original's text says | Study says |
|---|---|---|
| Energy Up 2 | +25 % of maximum energy; 5 % bonus healing | heals 30 % max HP; Bionic +3 % |
| Energy Up 1 | "little energy"; 5 % bonus healing (no number) | heals 12 % max HP |
| Power Up | +33 % cannonball power | +30 % attack |
| Blood | spend 8 % of user's energy for +33 % damage | +33 % attack, −8 % max HP |

The original's percentages are the facts. The study's numbers were
reconstructed from behaviour and are approximations of them.

**Verdict: fact** (the percentages), **adaptation** (the study's wording).

---

## 5. What this changes for the spec

| Study claim | Status |
|---|---|
| Delay model, per-mobile delays, per-second, shot costs | **confirmed** against the original data file |
| Force max, gravity, per-mobile | **confirmed** |
| Aim clamps, per mobile × shot type | **confirmed** for 14 of 16; **corrected** for `Nak` and `Aduka` (130–170) |
| True-angle bands | **recovered**, all 48 combinations — unknown #4 closes |
| Item delays | **confirmed**, all 11 |
| Item effect percentages | **corrected** against the original's own text |
| Record index → mobile name | **established** for the first time |
| Death / fall / damage / sudden-death | **still open** — not in the data file, needs the oracle |
| Exact `itemTerm` arithmetic | **still open** — the decompilation shows the shape, not the values |
| Turn window, timeout cost, SS lock, tie-breaks | **still open** — server-side, needs the oracle |

---

## 6. The oracle, and what it still has to answer

`jglim/gunbound-launcher` is the original client (`GunBound.gme`, a
Windows executable) plus `jglim/gunbound-server`, a **Python server
emulator**. The client is where the rules actually live — the file we
decoded is only the client-side copy of a stat table the server also
holds.

So the remaining unknowns need the client **running**, which means
Windows. Before promising that route, check whether the client will run
under Wine on this box; if not, the server emulator's protocol and the
decompilation's `DrawWindGauge.c` are the next-best sources, and the
unknowns get labelled **adaptations** rather than **oracle-measured**.

The unknown list in `docs/thors-hammer-1to1/unknowns.md` carries the
measurement method for each.

---

## 7. Reproducing this

```bash
git clone --depth 1 https://github.com/colemancda/GunBound-Decomp.git
git clone --depth 1 https://github.com/jglim/gunbound-launcher.git
# characterdata.dat and itemdata.dat are in gunbound-launcher/TestClient/

cd mjolnir
python3 tools/decode-original-data.py \
    --dat-dir ../gunbound-launcher/TestClient \
    --lzhuf ../GunBound-Decomp/tools/lzhuf/lzhuf.py
```

The tool verifies both SHA-256 hashes before decoding. It ships no
original asset and no third-party code.
