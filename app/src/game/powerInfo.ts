import { POWER_NAME } from '../../shared/powerNames.js'
import type { PowerUpKind } from '../../shared/types.js'

/** What a Sike is, said the same way on the reveal, the card and its pop-up. */
export const SIKE_LINE = 'Empty card, nothing for your slot. This station rests for 60 s.'

/** Each power-up's Malaysian name and plain-English copy (power-ups design §5). */
export const INFO: Record<PowerUpKind, { name: string; effect: string; used: string }> = {
  sike: { name: 'Sike', effect: 'Empty card, nothing for your slot', used: 'Sike!' },
  decoy: { name: 'Gostan', effect: 'Next ping shows you elsewhere', used: 'Gostan set for your next ping' },
  shield: { name: 'Durian', effect: 'Blocks the next catch, up to 10 min', used: 'Durian on for up to 10 min' },
  cloak: { name: 'Ponteng', effect: 'You skip the next ping', used: "Ponteng: you'll skip the next ping" },
  flare: { name: 'Mat Rempit', effect: 'Extra ping in 30 s', used: 'Mat Rempit! Dikejar check in now' },
  focus: { name: 'Pak Guard', effect: 'Dikejar within 75 m show exactly', used: 'Pak Guard on for the next ping' },
  toyol: { name: POWER_NAME.toyol, effect: 'Steal a Kejar card', used: 'Toyol stole a power-up!' },
  along: { name: POWER_NAME.along, effect: 'Steal a Dikejar card', used: 'Ah Long came to collect!' },
  // Using it opens the offer; the delivered line (`Abang Grab brought <Name>!`) comes with the chooser (GrabChooser).
  grab: { name: POWER_NAME.grab, effect: 'Pick 1 of the top 3 cards', used: 'What should Abang Grab bring?' },
  // Used only through Settle at Penjara, so the slot shows where instead of a Use button; the feed line for
  // everyone is `Something legendary freed N Dikejar!`.
  dato: { name: POWER_NAME.dato, effect: 'Free everyone in Penjara', used: 'Tap to settle' },
  // Cheese Ais is used through the picker, so its real "used" line is the reply's own (`Cheese Ais! <name> is frozen for 3 minutes.`).
  cheese: { name: POWER_NAME.cheese, effect: "Freeze one Kejar's power-up for 3 min", used: 'Brain freeze!' },
  combo: { name: POWER_NAME.combo, effect: 'Your next power-up works twice', used: 'Next card works twice!' },
  woki: { name: POWER_NAME.woki, effect: 'Your crew can talk for 3 min', used: 'Woki Toki on' },
  toll: { name: POWER_NAME.toll, effect: 'Check-ins near you show exactly', used: 'Toll gate up!' },
  // Used automatically: it waits in the hand until the runner would go to Penjara.
  ring: { name: POWER_NAME.ring, effect: 'Skip Penjara once: house arrest', used: 'Super Ring is on' },
}

/** The short line under a power-up's pop-up card: only what the card face doesn't say (when, how long, how far). */
export const HOW: Record<PowerUpKind, string> = {
  sike: 'This station rests for 60 s.',
  decoy: 'Works on your next ping.',
  shield: 'Lasts up to 10 min.',
  cloak: 'Works on your next ping.',
  flare: 'Ping in 30 s.',
  focus: 'Next ping · 75 m.',
  toyol: 'A random card from a Kejar.',
  along: 'A random card from a Dikejar.',
  grab: 'Pick 1 of 3.',
  dato: 'Settle from anywhere. Frees everyone in Penjara.',
  cheese: 'Freezes them for 3 min.',
  combo: 'Your next card works twice.',
  toll: 'Next ping · 40 m.',
  woki: 'Hold to talk. Free Dikejar hear.',
  ring: 'Already on.',
}
