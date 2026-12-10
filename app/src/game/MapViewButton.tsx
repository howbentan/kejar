import { useId } from 'react'

/**
 * The flat/3D switch at the map's bottom right: a hand-drawn cube on a white sticker (legendary redesign I). Dark while
 * flat; lime with a black top and a little spark once 3D is on.
 */
export default function MapViewButton({ threeD, onToggle }: { threeD: boolean; onToggle: () => void }) {
  const id = `wb-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const fill = threeD ? '#C6FF3D' : '#16161a'
  const ink = threeD ? '#0A0A0B' : '#F5F5F3'
  const top = threeD ? '#0A0A0B' : '#C6FF3D'
  return (
    <button type="button" className={`view-btn${threeD ? ' on' : ''}`} onClick={onToggle} aria-label={threeD ? 'Show buildings flat' : 'Show buildings in 3D'}>
      <svg className="cube-doodle" width="52" height="52" viewBox="-4 -4 68 68" overflow="visible" aria-hidden="true">
        <defs>
          <filter id={id} x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves={2} seed={3} />
            <feDisplacementMap in="SourceGraphic" scale={2.6} />
          </filter>
        </defs>
        <g filter={`url(#${id})`} transform="rotate(-6 30 30)">
          <circle cx="30" cy="30" r="29" fill="#F5F5F3" />
          <circle className="cube-face" cx="30" cy="30" r="25" fill={fill} stroke="#141414" strokeWidth="2.5" />
          <path d="M30 15 L44 22 L30 29 L16 22 Z" fill={top} stroke={ink} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M16 22 L16 37 L30 45 L30 29 M44 22 L44 37 L30 45" fill="none" stroke={ink} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M20 33 l5 3 M36 39 l4 -2" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
        </g>
        {threeD && <path className="cube-spark" d="M56 4 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" fill="#FFF3B0" stroke="#141414" strokeWidth="1.5" />}
      </svg>
    </button>
  )
}
