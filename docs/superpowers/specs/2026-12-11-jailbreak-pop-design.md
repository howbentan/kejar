# Jailbreak pop: the freed moment for a rescue and for Settle

Approved from the canvas mockup "Kejar jailbreak pop" (2026-12-11).

## Why

Breaking out of Penjara is the biggest good moment a Dikejar gets, and it should feel like it. Today a rescue's end is
a gate that swings open with a LEPAS! stamp, and Settle only shows "Free to go." to everyone but the Dato Seri holder.

## What

One shared animation, about 2.6 s, over everything (the existing `.moment` overlay):

1. The Penjara gate (`PenjaraGate`), shut, with both Dikejar inside.
2. A token twists up from the bottom, spinning faster, and lands on the padlock:
   - rescue: the Penjara key, lime, with a white armband;
   - Settle: Dato Seri's identity card (`SettleDoodle` without its note).
3. Pop: the token squashes, bursts toward the camera and fades. A lime flash, lime and white bits fly out, and the gate
   opens with its existing animation (shackle pops, lock drops, doors swing, arms up). For Settle, the RM100 note
   flutters up and away.
4. A filled stamp slams in: `lepas!` for a runner freed by a rescue, `jailbreak!` for the rescuer, `settled!` for
   everyone Settle frees. Rescue stamps are lime; Settle's is Dato Seri's legendary yellow (`--legendary-2`).

The lines under it stay as today (how many freed, the 10 s head start). Settle's: "Duit kopi sampai." and the head start.

## Who sees it

- Rescue: unchanged (`useRescueEnding`): the rescuer and the runners it frees.
- Settle: every runner Settle frees, the holder included. A new freed time on this player, with Settle's feed line
  ("Something legendary freed N Dikejar!") at the same moment, plays it once (`shouldPlay`).

## Not

- No change to what the server does, or to failed or reset rescues.
- Reduced motion: no twist or burst; the gate shows open with the stamp.
