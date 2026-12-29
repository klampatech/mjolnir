# The two typefaces — Figtree and Rowdies

Both families are licensed under the **SIL Open Font License 1.1** (the text is
`OFL.txt` in this directory). The OFL permits redistribution and embedding in
a game, provided the licence travels with the font files. It does.

The files here are the **woff2 subsets** taken from the design mockups, so the
game renders exactly the way the mockups do. Each file is one unicode-range
subset of one family at one weight.

## Figtree — body, labels, chat

Copyright 2022 The Figtree Project Authors (<https://github.com/erikdkennedy/figtree>).
Reserved Font Name: **Figtree**.

| File | Weight | Unicode range |
|---|---|---|
| `figtree-8330490a.woff2` | 500 | latin-ext (U+0100-02BA …) |
| `figtree-f153aa07.woff2` | 500 | latin (U+0000-00FF …) |

## Rowdies — titles, section heads, buttons

Copyright 2018 The Rowdies Project Authors (<https://github.com/magictype/rowdy>).
Reserved Font Name: **Rowdies**.

| File | Weight | Unicode range |
|---|---|---|
| `rowdies-45af367e.woff2` | 400 | latin-ext |
| `rowdies-bdb358df.woff2` | 400 | latin |
| `rowdies-9efd7ab3.woff2` | 400 | latin-ext (small cap variant) |
| `rowdies-3bb11c8c.woff2` | 700 | latin-ext |
| `rowdies-4f67f2c4.woff2` | 700 | latin |
| `rowdies-91ecb425.woff2` | 700 | latin-ext (small cap variant) |

## What the Reserved Font Name means here

The OFL's Reserved Font Name clause means the font files may not be **sold on
their own** under the name Figtree or Rowdies. Using them inside Mjölnir — a
game that is not sold and does not sell fonts — does not touch that clause. We
have not modified either font, so the modified-font clause does not apply
either.

## How to use them

The client serves `client/` at the root of the URL space, so these files are
reachable at `/fonts/<file>.woff2`. The `@font-face` rules live in
`client/styles.css` (bead B54).
