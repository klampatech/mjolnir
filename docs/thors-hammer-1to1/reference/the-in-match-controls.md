# The in-match controls — what the original did

*Written 2026-12-30, from Kyle in Discord `#mjolnir`: "the actual in-game
in-match controls and UI should function just like in gunbound: thor's
hammer. I remember there being some settings options around how the power
bar fills etc.. When i just tested them now it was still a bit wonky and
unintuitive."*

This is the reference for the **shooting controls**: how you set the angle,
how the power bar fills, how the shot is fired, and the options the
original kept in front of the player. It is the companion to
`gunbound-original-mechanics.md` (the rules) and `warden-the-satellite.md`
(one of the original's rules in depth).

## What the original's own artefacts say

### The client kept a shooting mode — it was a setting, not a constant

`GunBound-Decomp/src/registry/LoadClientSettingsFromRegistry.c` reads the
client's persisted settings from `HKEY_CURRENT_USER\Software\Softnyx\GunBound`.
The values it loads, in the order it loads them:

| Setting | Type | What it is |
|---|---|---|
| `IP`, `Port` | string, dword | the server broker — the game hardcodes no address of its own |
| `LastServer`, `Location`, `Screen`, `Version` | — | the last server, the install path, the screen path, the client version |
| **`ShootingMode`** | **byte** | **the shooting mode** |
| **`MouseSpeed`** | **dword** | **the mouse's aim speed** |
| `MidiMode` | byte | the background music on/off |
| `MusicVolume`, `EffectVolume` | dword | the two volumes |
| `AutoRefresh` | byte | the screen refresh |
| `Effect3D` | byte | the 3D effects |
| `Background` | byte | the background on/off |
| `GameName`, `ChannelName`, `Language` | — | the player's name, the channel, the language |
| `BuddyIP`, `BuddyPort` | string, dword | the buddy list's server (the default port is `0x20a0`) |
| `ShopURL` | string | the avatar shop (the default is `http://shop.gunbound.com/avatar/`) |

`SaveClientSettingsToRegistry.c` writes the same set back.

⇒ **The shooting mode was a persisted client setting** (`ShootingMode`, one
byte) **and the mouse's aim speed was another** (`MouseSpeed`) — the
original's players could change how the shot was controlled, and the choice
survived a restart.

⇒ **The consumer of `ShootingMode` is not in the ported tree.** Nothing
under `GunBound-Decomp/src/` reads `DAT_00d9aa20` except the loader and the
saver. So the original's *implementation* of the mode is **unrecovered**:
what the modes are called and how they behave has to come from the era's
documentation, and the numbers (the charge rate, the steps) are not
recoverable at all.

### The turn clock was real

`HandleTurnTimeoutSlot.c` and `State11_InBattle_ProcessBattleAction.c`
carry the turn timeout, so a turn had a clock and letting it run out
skipped the turn. **Charging a shot therefore cost real time** — which is
the whole reason the original's second shooting mode existed (§3 below).

## What the era's documentation says — `period`, never authority for a number

Two guides from the game's own era describe the controls. They are
**period documentation**: good evidence for *behaviour*, never evidence for
a *number* — the project's rule (`spec.md` §"How to read a line") is that a
period source is context, not authority.

### The keys

> **Space Bar** — Shoot in Slice and Sniper.
> **Up and Down** — Adjusts angle.
> **Left and Right** — Face direction. Move when it's your turn until your
> movement bar runs out.
> **Left Mouse Button** — Drag Shot attack.
> **F1 to F6** — Uses your items in the appropriate slot.
> **F11** — Takes screenshot of the screen.

*— the GunBound FAQ/Strategy Guide (Neoseeker), 2003–2004*

### The option menu (ESC)

> ESC — If you click on that or press Esc on your keyboard, you bring up some
> little options.
> - Shooting Mode: **Slice, Sniper, or Dragshot**.
> - Music in MIDI or MP3
> - Music volume
> - Effect volume
> - Background: On or Off
> - Quit the game. You can only quit after a certain amount of turns. You
>   also have to sacrifice 100 gold per teammate if you want to quit.

*— the GunBound FAQ/Strategy Guide (Neoseeker), 2003–2004*

⇒ **The shooting mode was changed from the option menu, mid-battle** —
ESC, or the button at the top left of the screen.

### The shooting modes

> **Slice:** To shoot with the Slice function, you hold down the space bar
> after adjusting your angle until you reach the desired shooting point, in
> which you release it, and you shoot.
>
> **Sniper:** It's a bugged up Slice. Don't use it.
>
> **Drag Shot:** It's hard, but saves you delay. You hold down the left
> button of your mouse, and when you reach your point by dragging it right,
> you release it and then you shoot. Hard to use, as the power bar
> fluctuates. If you want to use full power, then drag it all the way to
> the right, and it'll shoot full-power automatically.

*— the GunBound FAQ/Strategy Guide (Neoseeker), 2003–2004*

> **Snipe:** Your default mode, in which you hold the space bar so as to
> charge up the power for each of your shots. This only affects the
> strength by which the shot is fired, not the strength of the shot fired
> (there is no strength bonus for firing your shot at full strength).
>
> **Sniper:** A misnomer if I ever heard one. Sniper is supposed to center
> your shot around the grey slider mark in the event that you miss ever so
> slightly. In effect, I've found that Sniper will center your shot on the
> spot where you dragged your grey slider mark, but rarely center EXACTLY at
> the mark and often modify the power of your shot by a … [amount]. … the
> power is not automatic as you still have to hold the space bar until
> power reached the desired area so as to get the full effect of this
> shooting mode.
>
> **Dragshot:** Instead of holding the space bar, you left click your mouse,
> drag until you reached the desired area and release the left click.
> Holding left click for an extended time isn't an option, as the power bar
> will shake and warble and thus prevent precise manipulations. You have to
> be quick, and it is considered the shooting mode of experts as it allows
> the expert Gunbound player to bypass time spent in charging up a shot and
> avoid delay associated with time lost.

*— the GunBound Mobile Guide (GameFAQs) v1.6, 13 December 2004*

⇒ **The three modes, in the original's own words:**

| Mode | How the power is set | How the shot is fired |
|---|---|---|
| **Slice** (the default; the other guide calls it "Snipe") | **hold the shot key and the power charges** | **release** |
| **Sniper** | a **grey slider mark** you drag; the shot centres on the mark; the power *still* charges while the shot key is held | release |
| **Dragshot** | **press and drag right**; the power follows the drag; dragging to the end is full power | release (or it fires by itself at full power) |

⇒ **Two of the three modes charge the power, and one draws it.** The
original had no gesture for "click where you want the power to be".

### The power bar itself

> Power Bar — This is the power bar, where you charge up the power for your
> shot. The V's are like sections of the bar. I mean, 25%, 50%, and 75%
> respectively. Also, **a yellow slit marks your last power**, so that you
> can use the same shot if you hit your enemy, or try a different shot.

*— the GunBound FAQ/Strategy Guide (Neoseeker), 2003–2004*

⇒ The bar has **section marks at 25 %, 50 % and 75 %**, and it **remembers
the last power** as a slit on the bar.

### The rest of the battle HUD

The same guide's battle diagram names the panels: **ESC** (the options),
**Weather Order**, **Gold Earned**, **Items**, **Skip turn**, the **Angle**
scale (with the V marks for the three shot types — 1, 2, SS), the **Number**
(your angle), the **Power Bar**, and the chat. On the right: the weather
order, the wind dial, the turn order.

⇒ **The original's battle screen had an angle scale, an angle number, a
power bar with three section marks, a last-power slit, the item slots, a
skip-turn button and the option menu** — all of it on one panel.

## What is NOT recoverable

- **The charge rate.** The guides say the charge "takes time" and contrast
  it with dragshot's sub-second set, but no number survives.
- **The angle's step.** "Up and Down — adjusts angle", with no step size.
- **The wobble.** The GameFAQs guide describes the power bar "shaking and
  warbling" if you hold a drag too long — a defect of the original's gauge,
  not a rule.
- **Sniper's exact quirk.** Two guides call Sniper buggy; the second says
  it "often modifies the power of your shot by a … [amount]" and centres
  the shot "rarely EXACTLY at the mark".

## Where we are today, and the gap

Our battle panel is good — a segmented power bar, an angle arc with the
clamp marked and the true-angle band on top of it, a wind dial, the turn
order, the items. But the **shooting model is ours, and it is not the
original's**:

| | The original | Ours today |
|---|---|---|
| the power | **charged** while the shot key is held | **clicked** on the track (`pointerToPower`) |
| firing | the **release** fires | a **Fire button** (or Enter) |
| the keys | SPACE, UP/DOWN, LEFT/RIGHT, F1–F6, ESC | our own eight (aim left/right, power up/down, fire, chat, help, pause) |
| the shooting mode | **a setting**, changed mid-battle from ESC | none |
| the mouse's aim speed | a setting (`MouseSpeed`) | none |
| the power bar's marks | 25 / 50 / 75, and the last power | segmented, but no last-power slit |

**That is what Kyle hit:** the power is a number you pick by clicking, not
a bar that fills under your finger, so the shot has no charge, no release
and no weight. The original's whole shot economy — the reason dragshot
exists, the reason a full charge costs turn time — is missing.

## What changes, and what stays ours

Three beads carry the work, and the DoD carries the measurement:

- **B115 — the power charges while you hold** (art lane): the bar fills
  while the shot key is held, the release fires at the power shown, the
  marks and the last-power slit are the original's, and **the charge rate
  is ours** (50 %/s — a full charge in two seconds) because the original's
  is unrecovered.
- **B116 — the in-match keys are the original's** (art lane): SPACE
  charges and shoots, UP/DOWN the angle, LEFT/RIGHT the facing and the
  movement, F1–F6 the items, ESC the option menu. The bindings stay
  rebindable — B97's one-source-of-truth rule is untouched — but the
  **defaults** are the original's, and the angle's step (1°) is ours.
- **B117 — the shooting mode is a setting you change mid-battle** (art
  lane): ESC (or the top-left button) opens the option menu with the
  three modes — Slice, Sniper, Dragshot — and the mouse's aim speed; the
  choice persists.

**Two decisions we are making, and say so:**

1. **Sniper is implemented as documented, not as buggy.** The grey slider
   mark centres the shot; the power still charges while the shot key is
   held. The original's off-centre quirk and its power drift are defects
   two guides complain about, not rules worth copying.
2. **The original's wobble is not reproduced.** A bar that shakes while you
   hold a drag is a rendering defect of a 2003 gauge.

Both are labelled in the beads and in `spec.md` — an unlabelled adaptation
is a lie.

## The citations

- `GunBound-Decomp/src/registry/LoadClientSettingsFromRegistry.c` — the
  settings (`ShootingMode`, `MouseSpeed`, the rest), and
  `SaveClientSettingsToRegistry.c` for the write-back.
- `GunBound-Decomp/src/network/HandleTurnTimeoutSlot.c` and
  `src/state_machine/State11_InBattle_ProcessBattleAction.c` — the turn
  clock.
- *GunBound FAQ/Strategy Guide*, Neoseeker, 2003–2004 — the keys, the
  option menu, the three shooting modes, the power bar's marks and the
  last-power slit, the battle HUD.
- *GunBound Mobile Guide*, GameFAQs, v1.6, 13 December 2004 — the three
  modes' definitions in detail.

**Both guides are `period`**: evidence for behaviour, never for a number.
