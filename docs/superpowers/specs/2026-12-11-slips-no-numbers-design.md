# Tupperware slips without numbers (short design, 2026-12-11)

**Why:** the organiser has a printed stack of slips. The park walk and pack list named a slip number for each box
("Dikejar slip 4 inside"), but any unused slip of the right side already works, so the number only confused.

**Goal:** the organiser never reads, types or matches a slip number. Non-goal: changing the printed slips, the scan,
or the game rules.

**Approaches:** (a) drop the numbers, and after the game tell the organiser per box whether to bin or keep its slip
(picked: the box already answers "is this slip still good?"); (b) let the organiser type the number of the slip they
used (rejected: a step at every box, and it tells the app nothing a box's found/not-found doesn't); (c) a
"scan a slip to check it" tool (left out: with bin-or-keep the stack only ever holds good slips).

**Design:**
- Park walk, at a box: "Any Dikejar slip inside" (or Kejar). With no unused slip of that side left: "No Dikejar
  slip left. Print more", as before.
- Pack list, the Tupperware line: how many slips per side, e.g. "1 Dikejar slip · 2 Kejar slips"; short of slips:
  "1 Kejar slip, 1 more to print"; none: "No Kejar slip left, print more".
- After the game, organiser only, on the ended screen: "Collect your Tupperware", one line per box that was hidden:
  found → "Dikejar box: found. Bin its slip."; not found → "Kejar box: not found. Keep its slip for next time."
  Built from the organiser's existing `view.tupperware` (dropped, claimed); no server change.
