# House arrest in 3D (G4) — short design

**Why:** the owner wants house arrest to look like a real Super Ring: the map opens in 3D, and the bitten cheese
ring is a puffy float around it, in the sticker's colours. Mockups G4 and the reworked G3 intro on the canvas
"Kejar jailbreak pop" passed.

**What changes**
- The house arrest map opens tilted in 3D every time, whatever the player last chose elsewhere, and shows no compass
  and no 3D button (nothing to fiddle with on this screen). Other maps are unchanged.
- The ring is a round tube (a float), drawn on the map's own projection of the 26 m circle, so its inner bottom edge is
  the 26 m line even in perspective and follows the map if it moves. Flat sticker shading: `#F5A524` top, `#D9790F`
  sides, black outline, `#FFD166` shine, `#D9790F` dust. Bitten clockwise from the far side (north) as time runs down,
  crumbly ends, crumbs in the gap, the red glow nearest the player (same rule as now: outer half of the circle).
- The map is clipped to the inside of the ring (the projected 26 m line), not to a flat circle.
- The intro: the packet floats and the view zooms into its ring as now; at the end the ring tips back (flattens
  into the tilt) before the overlay fades onto the screen.

**Approaches considered:** (a) draw the ring from the map's projection (picked: exact in perspective); (b) a fixed
CSS-tilted SVG over a tilted map (simple, but MapLibre's perspective makes the near side bigger, so the ring would sit
off the 26 m line by several pixels); (c) draw the ring as map layers (MapLibre can't draw a shaded 3D tube).

**Left to the builder:** tube width (about 46 px), band count, the fallback projection when the map hasn't loaded
(an even tilt, so the screen still looks right in tests and while loading).
