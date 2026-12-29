# B50 — the screenshot verdicts (manual examination)

The four evidence screenshots are committed at `docs/playtest/{title,room,battle,results}.png`.
They were captured by `tests/browser/b50_sweep_probe.py` (headless Chromium, 1280×720)
during the B50 sweep on 2026-12-29 and examined with the Read tool by the agent. Each
verdict below is the agent's yes/no on the frame's pixels, not the DOM.

- title.png: NO — the title screen renders the wordmark, the log-in panel and the two
  flanking silhouettes, but the title menu overflows its cut-paper panel: only "Play" is
  visible in the menu strip; Store, Settings, Help, Credits and Exit are clipped below it
  (the nav column is 274 px tall inside an 84 px panel). Filed as B59 (art lane).
- room.png: NO — the ready room renders both player slots, the stage, chat, the item strip
  and the Ready/Leave controls, but the layout overlaps and clips at 1280×720: the title
  bar's "Team red vs team violet" is cut off at the right edge, the map-picker text overlaps
  its "Map" heading, the tank list overlaps the "Your mobile" / "Your tank" headings, the
  right-hand mobile list is clipped at the right viewport edge, and the item-lock label
  overlaps the items strip. Filed as B65 (art lane).
- battle.png: YES — the battle frame renders the silhouettes over the sky/terrain, the
  crater and shot from the server, the wind gauge (Wind 0), the turn order with both
  players and delay cells, the HP bar (1000), the delay cells, the aim angle (32°, full
  damage), the power bar (60) and the Fire control; no clipped or overlapping HUD panels.
- results.png: YES — the results screen renders the server's outcome cleanly: the
  "Player wins" headline, the two score rows (0 / 0), the Winner / Gold earned (25) /
  Cash earned (—) summary, and the Play again and Return to lobby buttons, all inside the
  cut-paper panel.
