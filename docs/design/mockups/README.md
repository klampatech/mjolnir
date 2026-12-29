# The UI mockups — the reference

These are Kyle's mockups for the new interface (2026-12-29), unpacked from
the single HTML page he sent. They are the **design of record**; the written
version of the same design is `docs/design/2026-12-29-ui-mockups.md`.

## What each file is

| File | What it is |
|---|---|
| `<slug>.html` | **The design.** The screen's markup with every colour, `clip-path`, gradient, font, size and absolute position inline. Read this first. |
| `<slug>.css` | That screen's own CSS rules (the `clip-path` shapes, the keyframes, the panel language). |
| `<slug>.txt` | The screen's text, plainly — useful for grepping the copy. |
| `_shared-bundle.css` | The CSS the design tool's runtime injects into every page. Not ours to implement; it is here so the pages are reproducible. |

The markup is the design tool's own output, kept verbatim. The
`data-dc-tpl` attributes are the tool's template ids and carry no meaning
for us.

## Opening one

They are static HTML with no scripts — open them directly:

```bash
xdg-open docs/design/mockups/05-lobby.html      # or just double-click it
```

Each page is a fixed **1280 × 720** canvas (the `*-spec` pages are
1660 × 720, with a notes column on the right). The fonts they use are in
`client/fonts/` — point a browser at the game, or copy the `@font-face`
rules from `client/styles.css` (bead B54) if you render them locally.

## The slugs

| Slug | Screen |
|---|---|
| `00-style-guide` | the style guide: principles, palette, type, components, motion, the audio suggestions |
| `01-log-in` | log in |
| `02-server-select` | server select |
| `05-lobby` | the lobby (the room list, friends, chat) |
| `06-ready-room` | the ready room (the slots, the stage, the mobile, the items) |
| `09-battle-hud` | the battle frame and its HUD |
| `10-avatar-shop` | the avatar shop |
| `13-match-results` | the match results |
| `14-settings` | the settings |
| `03-`, `04-`, `07-`, `08-`, `11-`, `12-`, `15-`, `16-` | the same screens with a **notes column** — the written spec for each one |

The notes are transcribed into §8 of
`docs/design/2026-12-29-ui-mockups.md`.
