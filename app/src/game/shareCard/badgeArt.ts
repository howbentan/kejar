import { createElement } from 'react'
import type { BadgeId } from '../../../shared/shareCard.js'
import SettleDoodle from '../doodles/SettleDoodle'
import EndgameLogo, { ENDGAME_LOGO } from '../EndgameLogo'
import { ART } from '../stickerArt'
import { svgMarkup } from './stickerImage'

/**
 * The share card's badge doodles (share card v2 design, "The badges"), drawn like the stickers: thick ink, flat fills,
 * the wobble and the white sticker edge. Each is a standalone svg string for the canvas (`loadSvgImage`).
 */
const MOTIF: Record<'untouchable' | 'adnan' | 'hero' | 'lokap' | 'skill' | 'raja' | 'opener' | 'shade' | 'makaku', string> = {
  untouchable: `<rect x="44" y="6" width="12" height="10" rx="2" fill="#C6FF3D" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M50 16 L50 22" stroke="#141414" stroke-width="5"/><circle cx="50" cy="56" r="34" fill="#F5F5F3" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="50" cy="56" r="26" fill="none" stroke="#C6FF3D" stroke-width="6"/><path d="M50 56 L50 36 M50 56 L64 62" stroke="#141414" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="56" r="4" fill="#141414"/><path d="M80 24 l6 -6 M20 24 l-6 -6" stroke="#141414" stroke-width="4" stroke-linecap="round"/>`,
  adnan: `<path d="M8 90 Q50 56 92 90 Z" fill="#43B96E" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M50 74 L50 14" stroke="#141414" stroke-width="7" stroke-linecap="round"/><path d="M50 74 L50 14" stroke="#7A5230" stroke-width="3" stroke-linecap="round"/><path d="M52 16 Q66 10 80 18 Q72 26 82 34 Q66 30 52 36 Z" fill="#C6FF3D" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="50" cy="12" r="4" fill="#FFD60A" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M24 30 l-6 -4 M20 44 l-8 0 M78 50 l8 -2" stroke="#141414" stroke-width="3" stroke-linecap="round"/>`,
  hero: `<g transform="rotate(-35 50 50)"><circle cx="34" cy="50" r="16" fill="#C6FF3D" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="34" cy="50" r="6" fill="#141414"/><path d="M50 50 L86 50" stroke="#141414" stroke-width="11" stroke-linecap="round"/><path d="M50 50 L86 50" stroke="#C6FF3D" stroke-width="6" stroke-linecap="round"/><path d="M74 50 L74 62 M84 50 L84 60" stroke="#141414" stroke-width="7" stroke-linecap="round"/></g>`,
  lokap: `<g transform="translate(10 -12) rotate(-28 70 34)"><path d="M30 46 L30 30 Q30 12 50 12 Q70 12 70 30 L70 34" fill="none" stroke="#141414" stroke-width="11" stroke-linecap="round"/><path d="M30 46 L30 30 Q30 12 50 12 Q70 12 70 30 L70 34" fill="none" stroke="#C6FF3D" stroke-width="6" stroke-linecap="round"/></g><rect x="18" y="46" width="64" height="44" rx="8" fill="#C6FF3D" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="50" cy="63" r="6" fill="#141414"/><path d="M50 67 L50 78" stroke="#141414" stroke-width="5" stroke-linecap="round"/><path d="M8 30 l8 4 M6 44 l9 0 M12 18 l7 7" stroke="#141414" stroke-width="3.5" stroke-linecap="round"/><path d="M88 52 L90 57 L95 59 L90 61 L88 66 L86 61 L81 59 L86 57 Z" fill="#FFF27A" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
  skill: `<g transform="rotate(-12 50 50)"><circle cx="30" cy="60" r="20" fill="none" stroke="#141414" stroke-width="12"/><circle cx="30" cy="60" r="20" fill="none" stroke="#B9B9BE" stroke-width="6"/><circle cx="72" cy="40" r="20" fill="none" stroke="#141414" stroke-width="12"/><circle cx="72" cy="40" r="20" fill="none" stroke="#B9B9BE" stroke-width="6"/><path d="M46 52 L56 47" stroke="#141414" stroke-width="7" stroke-linecap="round"/><rect x="12" y="44" width="14" height="10" rx="2" fill="#7A7A80" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><rect x="76" y="20" width="14" height="10" rx="2" fill="#7A7A80" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></g><circle cx="80" cy="82" r="13" fill="#E63946" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M77 76 L81 73 L81 90" fill="none" stroke="#F5F5F3" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  raja: `<path d="M14 70 L18 30 L36 50 L50 22 L64 50 L82 30 L86 70 Z" fill="#FFD60A" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M14 70 L86 70 L84 82 L16 82 Z" fill="#F5B800" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="50" cy="60" r="6" fill="#E63946" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="30" cy="62" r="4" fill="#3D9BFF" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="70" cy="62" r="4" fill="#3D9BFF" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="18" cy="28" r="4" fill="#FFF27A" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="50" cy="20" r="4" fill="#FFF27A" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="82" cy="28" r="4" fill="#FFF27A" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
  opener: `<rect x="14" y="26" width="72" height="48" rx="8" fill="#F5F5F3" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><rect x="22" y="34" width="26" height="26" fill="#141414"/><rect x="26" y="38" width="7" height="7" fill="#F5F5F3"/><rect x="37" y="49" width="7" height="7" fill="#F5F5F3"/><path d="M56 40 h22 M56 50 h16 M56 60 h20" stroke="#141414" stroke-width="4" stroke-linecap="round"/><path d="M6 50 h8 M86 50 h8" stroke="#E63946" stroke-width="8" stroke-linecap="round"/>`,
  shade: `<g transform="rotate(-18 50 50)"><path d="M30 12 Q48 8 52 26 L56 78 Q56 92 42 92 Q26 92 26 76 L24 30 Q24 14 30 12 Z" fill="#3D7BF0" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M30 18 Q46 16 48 28 L51 76 Q51 86 42 86 Q31 86 31 75 L29 31 Q29 20 30 18 Z" fill="#F5F5F3"/><path d="M40 30 Q28 40 30 52 M40 30 Q52 40 50 52" fill="none" stroke="#141414" stroke-width="7" stroke-linecap="round"/><path d="M40 30 Q28 40 30 52 M40 30 Q52 40 50 52" fill="none" stroke="#3D7BF0" stroke-width="3.5" stroke-linecap="round"/></g><path d="M66 70 q8 -4 14 2 M70 80 q8 -3 14 2 M62 60 q8 -4 14 1" fill="none" stroke="#141414" stroke-width="3" stroke-linecap="round"/>`,
  makaku: `<path d="M14 99 Q16 70 50 66 Q84 70 86 99 Z" fill="#2E9E5B" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="36" cy="84" r="2.6" fill="#7BCB4F"/><circle cx="54" cy="90" r="2.6" fill="#7BCB4F"/><circle cx="68" cy="80" r="2.6" fill="#7BCB4F"/><path d="M20 76 Q14 26 50 18 Q86 26 80 76 Q66 86 50 84 Q34 86 20 76 Z" fill="#43B96E" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><ellipse cx="50" cy="50" rx="16" ry="18" fill="#7BCB4F" stroke="#141414" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M34 42 Q50 28 66 42" fill="none" stroke="#141414" stroke-width="3" stroke-linejoin="round"/><path d="M40 50 l7 -2 M60 50 l-7 -2" stroke="#141414" stroke-width="3" stroke-linecap="round"/><circle cx="43" cy="54" r="2.6" fill="#141414"/><circle cx="57" cy="54" r="2.6" fill="#141414"/><circle cx="39" cy="61" r="3.2" fill="#2E9E5B" opacity="0.7"/><circle cx="61" cy="61" r="3.2" fill="#2E9E5B" opacity="0.7"/><path d="M44 63 q6 -4 12 0" fill="none" stroke="#141414" stroke-width="2.6" stroke-linecap="round"/><circle cx="50" cy="78" r="3.6" fill="#C6FF3D" stroke="#141414" stroke-width="2"/>`,
}

/** The pontianak's laugh around her: small "hi"s. */
const HI = `<text x="80" y="20" font-family="Kejar Hand" font-size="15" fill="#F5F5F3" stroke="#141414" stroke-width="0.8" transform="rotate(12 80 20)">hi</text><text x="86" y="40" font-family="Kejar Hand" font-size="13" fill="#F5F5F3" stroke="#141414" stroke-width="0.8" transform="rotate(16 86 40)">hi</text><text x="4" y="30" font-family="Kejar Hand" font-size="14" fill="#F5F5F3" stroke="#141414" stroke-width="0.8" transform="rotate(-14 4 30)">hi</text>`

/** Super Ring's packet with its colours swapped: an orange packet, purple rings. */
const ringSwapped = () =>
  ART.ring
    .replaceAll('#5B2EB8', '@P').replaceAll('#8457F0', '@H').replaceAll('#F5A524', '@R').replaceAll('#D9790F', '@D')
    .replaceAll('@P', '#F5A524').replaceAll('@H', '#FFC46B').replaceAll('@R', '#7A45E0').replaceAll('@D', '#4A1E9E')

/** The torn edge down the middle of the Hang Hebat poster, in the logo's own units. */
const TEAR = [[52, 0], [46, 12], [55, 22], [44, 34], [54, 46], [45, 58], [56, 70], [47, 82], [53, 92], [48, 100]]

let n = 0
/** A doodle in the sticker frame: wobble, white sticker edge and a drop shadow (as `Sticker.tsx`). */
function framed(markup: string, size: number, tilt = 6): string {
  const id = `b${n++}`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -6 116 116" width="${size}" height="${size}">` +
    `<defs><filter id="w${id}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="3.2"/></filter>` +
    `<filter id="s${id}" x="-25%" y="-25%" width="150%" height="150%"><feMorphology in="SourceAlpha" operator="dilate" radius="4.5" result="d"/><feFlood flood-color="#F5F5F3"/><feComposite in2="d" operator="in" result="w"/><feOffset in="w" dy="3.5" result="o"/><feFlood flood-color="#000" flood-opacity="0.55"/><feComposite in2="o" operator="in" result="sh"/><feMerge><feMergeNode in="sh"/><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>` +
    `<g filter="url(#s${id})"><g filter="url(#w${id})" transform="rotate(${tilt} 50 55)">${markup}</g></g></svg>`
  )
}

/** The Hang Hebat poster torn in half down a jagged line, the halves pulled apart, so the keris breaks with it. */
function torn(size: number): string {
  const id = `t${n++}`
  const left = `M0 0 ${TEAR.map(([x, y]) => `L${x} ${y}`).join(' ')} L0 100 Z`
  const right = `M100 0 ${TEAR.map(([x, y]) => `L${x} ${y}`).join(' ')} L100 100 Z`
  const half = (clip: string, dx: number, dy: number, turn: number) =>
    `<g transform="translate(${dx} ${dy}) rotate(${turn} 50 50)"><g clip-path="url(#${clip})">${ENDGAME_LOGO.hebat}</g></g>`
  return framed(
    `<defs><clipPath id="l${id}"><path d="${left}"/></clipPath><clipPath id="r${id}"><path d="${right}"/></clipPath></defs>` +
      half(`l${id}`, -9, 3, -11) +
      half(`r${id}`, 9, -2, 9) +
      `<path d="M44 92 l6 5 l-4 4 Z M56 6 l5 -3 l1 6 Z" fill="#F5E6B8" stroke="#141414" stroke-width="2" stroke-linejoin="round"/>`,
    size,
    0,
  )
}

/** The badge's doodle as a standalone svg string, `size` pixels square. */
export function badgeSvg(id: BadgeId, size: number): string {
  switch (id) {
    case 'hebat':
      return svgMarkup(createElement(EndgameLogo, { kind: 'hebat', size, tilt: 6 }))
    case 'kawkaw':
      return svgMarkup(createElement(SettleDoodle, { size }))
    case 'bounty':
      return torn(size)
    case 'paus':
      return framed(ringSwapped(), size)
    case 'hihihi':
      return framed(ART.bomoh + HI, size)
    default:
      return framed(MOTIF[id], size)
  }
}
