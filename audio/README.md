# audio

Owned by the ART lane (B07). **All audio here is original and synthesised
by `art/src/audio/synthesize.mjs`** with plain `node` — no dependencies,
no bundler, no external audio source. Regenerating reproduces every file
byte-for-byte.

The game must be playable with audio OFF: every cue's registry entry
declares a non-audio counterpart (a HUD element, visual flash or icon
change), including the wind's HUD gauge.

Regenerate:

```bash
node art/src/audio/synthesize.mjs
```

## Cues

- `shotLaunch` — `shot-launch.wav` (41fb9f11e5bac8c3aeb9f3fbff918a1f0788370217471050801a04731a9eea4d)
- `impact` — `impact.wav` (ebbb147e936b0b0c114b9158e334fe5084ab1939b65b23052ab6653db01f78fe)
- `terrainCarve` — `terrain-carve.wav` (c290e5ea965bfad38020e0485c2ea12737527ed4f0aca3ee3a1aaac403ec6f67)
- `wind` — `wind.wav` (ab4c1e97d48099b2171c03d1b88449b448dd66b0f58776bc2a54ddc254c6faa9)
- `ui` — `ui.wav` (2d6f5290bdde007b2289d42f2a630beb1ccbca914d79625c894d9c290053f691)
- `Beacon` — `beacon.wav` (73728ca1de265c390d781fe216d84d28e23d996b283e49142006db2c0dadc968)
- `Cyclone` — `cyclone.wav` (ad0b4254901ac45d156d25512265a7e00414545bcb71eff30ed7a8b212007775)
- `Arc` — `arc.wav` (5e5df662e626077673382e0a071eb53d905a2bb9a833daec2babcda87ed1f42b)
- `Gale` — `gale.wav` (0718bb8394dfcd202dbcd583c53f8d75bd6f98be7a1a9ae106d733521a3053c9)
- `Warden` — `warden.wav` (bf0e5b333384de57ead1b440522f00b5655bd090aa17c26b2c164819ab41c441)
- `Nightsong` — `nightsong.wav` (d730fc0f3115d1e9a40d46ae74e2c9cf97246388d5df7e7c76f126f3b77a4868)
- `Umbra` — `umbra.wav` (65c7c93750853df21190c37135b2bbb157c871be009cc687cdf7ea8d88cc0740)
- `turnWarning` — `turn-warning.wav` (ce2d52d76ba82c033e0fcc3807e86950855a26da6225bfc102a7e1ff587dc16f)

See `art/src/audio/registry.js` for the cue metadata and counterparts.
