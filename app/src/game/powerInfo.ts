import { POWER_NAME } from '../../shared/powerNames.js'
import type { PowerUpKind } from '../../shared/types.js'

/** Each power-up's Malaysian name and plain-English copy (power-ups design §5). */
export const INFO: Record<PowerUpKind, { name: string; effect: string; used: string }> = {
  sike: { name: 'Sike', effect: 'You got an empty power up', used: 'Sike!' },
  decoy: { name: 'Gostan', effect: 'Your next ping shows you somewhere else', used: 'Gostan set for your next ping' },
  shield: { name: 'Durian', effect: 'Blocks the next catch, up to 10 min', used: 'Durian on for up to 10 min' },
  cloak: { name: 'Ponteng', effect: 'You skip the next ping', used: "Ponteng: you'll skip the next ping" },
  flare: { name: 'Mat Rempit', effect: 'Extra ping in 30 s', used: 'Mat Rempit! Dikejar check in now' },
  focus: { name: 'Pak Guard', effect: 'Dikejar within 75 m show exactly', used: 'Pak Guard on for the next ping' },
  toyol: { name: POWER_NAME.toyol, effect: 'Takes a random power-up from a Kejar', used: 'Toyol stole a power-up!' },
  along: { name: POWER_NAME.along, effect: 'Takes a random power-up from a Dikejar', used: 'Ah Long came to collect!' },
  // Using it opens the offer; the delivered line (`Abang Grab brought <Name>!`) comes with the chooser (GrabChooser).
  grab: { name: POWER_NAME.grab, effect: 'See the top 3 cards and keep one', used: 'What should Abang Grab bring?' },
  // Used only through Settle at Penjara, so the slot shows where instead of a Use button; the feed line for
  // everyone is `Something legendary freed N Dikejar!`.
  dato: { name: POWER_NAME.dato, effect: 'Settle: at Penjara, free yourself and up to 2 others', used: 'Use it at Penjara' },
  // Cheese Ais is used through the picker, so its real "used" line is the reply's own (`Cheese Ais! <name> is frozen for 3 minutes.`).
  cheese: { name: POWER_NAME.cheese, effect: "Freeze one Kejar's power-up for 3 min", used: 'Brain freeze!' },
  combo: { name: POWER_NAME.combo, effect: 'Your next power-up works twice', used: 'Nasi Lemak KFC! Your next power-up works twice.' },
  woki: { name: POWER_NAME.woki, effect: 'Your crew can talk for 3 min', used: 'Woki Toki on' },
  toll: { name: POWER_NAME.toll, effect: 'Dikejar checking in within 40 m of you show exactly', used: 'Tee And Gee! Toll gate up. Runners checking in near it get charged.' },
  // Used automatically: it waits in the hand until the runner would go to Penjara.
  ring: { name: POWER_NAME.ring, effect: "Next time you'd go to Penjara: house arrest instead", used: 'Super Ring is on' },
}

/** The short line under a power-up's pop-up card: only what the card face doesn't say (when, how long, how far). */
export const HOW: Record<PowerUpKind, string> = {
  sike: 'An empty card. Nothing goes in your slot.',
  decoy: 'Works on your next ping.',
  shield: 'Lasts up to 10 min.',
  cloak: 'Works on your next ping.',
  flare: 'Ping in 30 s.',
  focus: 'Next ping · 75 m.',
  toyol: 'A random card from a Kejar.',
  along: 'A random card from a Dikejar.',
  grab: 'Pick 1 of 3.',
  dato: 'Use it at Penjara. Frees you and 2 more.',
  cheese: 'Freezes them for 3 min.',
  combo: 'Your next card works twice.',
  toll: 'Next ping · 40 m.',
  woki: 'Hold to talk, let go to listen. Only free Dikejar hear.',
  ring: 'Already on.',
}
