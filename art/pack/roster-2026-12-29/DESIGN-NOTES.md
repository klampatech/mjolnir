# Mjölnir silhouette roster

## Design choices
- Silhouette first: black shape, one signature color, a thin contour seam, a few small details.
- Drop shadow: hard-edged copy of the silhouette, offset 2.5 units up and right. Color is set per level (level-themes.json). It is not baked into the SVGs.
- Hips, struts and chassis start inside the hull so moving parts stay connected.
- Barrels sit behind the hull, with a slim color band at the muzzle.
- Knee direction varies by character.

## Rigging the SVGs
Canvas is 210 x 156, ground at y=128. Layers, back to front: mobility, barrel, body, accents.
- barrel: pivot is its origin. Recoil 9 units along its own axis; aim swings +5 to -12 degrees (rear-facing ones are fixed at 180).
- thigh-N / shin-N: each shin is nested in its thigh. Pivots are the group origins (hip, knee).
- rotor-N: spins around its origin.
- Walk cycle 1.2 s: thigh -12 to 12 degrees; shin bends 30 degrees on the swing (positive for forward knees, negative for backward), alternate legs offset by half a cycle.
- Body bobs 2.5 units; move accents and barrel with it.
- Firing kick: body, accents and barrel move 3.5 units back and tilt 2 degrees (mirrored for rear-facing), then settle. Legs, wheels and treads stay planted. 3.2 s demo loop: peak at 5%, settled by 22%.

## For the implementing agent (JavaScript browser game)
Read the existing game code first. These notes change art only: keep current hitboxes, stats, physics and aim limits.

Sources: svg/ is the art, mobiles.json has pivots and colors, level-themes.json has level colors, animated-roster.html is the reference for motion.

Rendering
- SVG ids (body, barrel, thigh-1) repeat across files. If inlining into one DOM, prefix or scope them.
- An SVG drawn as an image on canvas cannot animate its parts. Parse it with DOMParser and draw the parts with Path2D, or cache each part as its own bitmap.
- Keep art sharp: size canvases by devicePixelRatio and re-rasterize on zoom.
- Drop shadow: draw the legs, wheels, barrel and hull (not accents or muzzle flash) in the level's shadow color at +2.5, -2.5, then draw the mobile on top. No blur, shadowBlur or filters. The offset stays up and right when a mobile is mirrored.

Game behavior
- Ground anchor is (105,128). Place, mirror and tilt on terrain around it.
- Mirror with scale(-1,1) to turn around. Antipode and Backdraft fire backward.
- The barrel follows the player's real aim angle; the roster's idle sway is only a demo. Convert to SVG's clockwise, y-down angles.
- Spawn projectiles at the muzzle: pivot plus muzzleDistance along the barrel, after mirroring and tilt. Check that this matches the physics.
- Test every mobile across its full aim range. Barrels sit behind the hull and may be hidden at steep angles; if so, move the pivot, not the layer order.
- Walk, tread and wheel motion run only while moving. Recoil and kick fire once per shot, not on a loop.

Demo timings (seconds)
- Walk 1.2, body bob 0.9 round trip, wheel turn 1.4, tread dash shift 20 units per 0.6.
- Barrel recoil: 9 units, held 0.19, back by 0.64. Kick: peak 0.16, settled 0.70.
- Muzzle flash: fades over 0.45 while travelling 34 units.
- Respect prefers-reduced-motion for idle motion.
