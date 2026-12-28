# B36 scorecard — the lighting separates the shapes from the background

**Bead:** `queue/b36-the-lighting-separates-the-shapes.md`
bead: B36
**Lane:** art · **Tier:** 1 · **Depends on:** B34, B35
**Status:** open

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | the mobile silhouette carries a rim light: a test renders a mobile and asserts that the pixels along its **lit** edge are the key light's colour — and that the pixels along its **unlit** edge are not | ☐ | |
| 2 | the rim's colour is the LIGHT, not a seat: a test asserts the rim's pixels are `#FFD166` in clear weather and the cool colour under overcast, and that they are **none** of the eight seat colours. The terrain rim stops taking the seat colour of whoever is nearest | ☐ | |
| 3 | the terrain rim is on the lit side only: the rim's pixels exist on the lit side of the surface and **not** on the unlit side | ☐ | |
| 4 | a near-black shape on near-black ground is still two shapes: the test renders a mobile standing against terrain of the **same** fill and asserts the two are distinguishable — ink of a different colour along the mobile's edge, so the blob is split. This is the criterion that states the point of the whole bead | ☐ | |
| 5 | the rim does not bleed into the splash: the splash stays a flat fill with its 1–2 px keyline, with no rim light of its own and no glow — the rim is on the silhouette's edge, not on the identity colour | ☐ | |
| 6 | **MANUAL** — a frame is rendered with the rim light on, and a human judges: the mobile reads as a shape standing on the ground, and a mobile in front of a dark mountain is no longer a blob | ☐ | |
| 7 | the existing renderer tests still pass and the gate is green | ☐ | |

**Gate:** `./scripts/gate.sh` — ☐ green
**PR:** ☐ opened, url:
**Verdict:** ☐ closed · ☐ failed — reason:
