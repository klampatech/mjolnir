# B117 — the shooting mode is a setting, and you change it mid-battle

**Lane:** art · **Tier:** 2 · **Depends on:** B115, B116
**Scorecard:** `queue/scorecards/b117-the-shooting-mode-is-a-setting-you-change-mid-battle-scorecard.md`
**Filed by:** Evo, 2026-12-30, from Kyle in Discord `#mjolnir`: *"I remember
there being some settings options around how the power bar fills etc.."*

## The gap

The original kept the shooting mode **in the client's settings**:

> `ShootingMode` — one byte, read from
> `HKEY_CURRENT_USER\Software\Softnyx\GunBound` and written back.
> `MouseSpeed` — a dword, beside it.

*— `GunBound-Decomp/src/registry/LoadClientSettingsFromRegistry.c`*

and the player changed it **from the battle's option menu**:

> ESC — If you click on that or press Esc on your keyboard, you bring up
> some little options. - Shooting Mode: **Slice, Sniper, or Dragshot**.
> - Music in MIDI or MP3 - Music volume - Effect volume - Background: On or
> Off - Quit the game.

*— the GunBound FAQ/Strategy Guide (Neoseeker), 2003–2004*

⇒ **The shooting mode was a persisted setting, changeable in the middle of
a battle, and the mouse's aim speed was a setting too.** We have neither,
and we have no option menu in the battle at all.

## What must be true

1. **Esc — or the button at the top left of the battle screen — opens the
   option menu mid-battle**, and the menu carries the **shooting mode**,
   the **mouse's aim speed**, the music and effect volumes, the background
   toggle, and a quit that is gated (the original: you can only quit after
   enough turns, and you sacrifice 100 gold per teammate).

2. **The shooting mode is a setting that persists** — across battles and
   across a restart (the original kept it in the registry; ours keeps it
   in the same store the other settings use) — and it **applies to the
   next shot immediately**.

3. **Slice (the default).** Hold the shot key and the power charges; the
   release fires. This is B115's behaviour with the mode selected.

4. **Sniper.** The **grey slider mark** is dragged along the trajectory
   and the shot **centres on the mark**; the power **still charges** while
   the shot key is held, and the mark does not set the power.
   **Decision, labelled:** the original's Sniper is described by two era
   guides as buggy — it "rarely center[s] EXACTLY at the mark" and "often
   modify[ies] the power of your shot". **We implement the documented
   intent, not the defect.** (The reference doc says so too.)

5. **Dragshot.** Press the mouse and **drag right**: the power follows the
   drag, and **releasing fires**. Dragging all the way to the end is full
   power, and **it fires by itself** at full power. The drag is the
   original's way of setting the power in a fraction of the time a charge
   takes — the reason it exists.
   **Decision, labelled:** the original's bar "shake[s] and warble[s]" if
   you hold a drag too long; that is a defect of a 2003 gauge, and **we do
   not reproduce it**.

6. **The mouse's aim speed is a setting** that changes how fast the
   angle follows the pointer (the original's `MouseSpeed`), and it takes
   effect at once.

7. **The mode is visible while you play.** The battle shows which mode is
   selected (the original had the toggle icon at the left of the power
   bar), so the player never wonders why the shot behaved as it did.

8. **The three modes are mutually exclusive** and the battle switches
   cleanly between them mid-turn (a charge in progress when the mode
   changes is ended, not left running).

9. **The server is unaffected.** The mode is a client-side control
   scheme: the server still receives an angle and a power and still
   decides everything that follows.

10. **The gate is green.**

## Out of scope

- the charge itself — B115;
- the keys — B116.

## Note

The option menu is where the original put its shooting-style choice, and
it put it **in the battle**, not in a lobby screen you have to visit
beforehand. So the mode is a battle-time control, and the thing the player
is told — "Slice, Sniper, or Dragshot" — is the original's own wording.
