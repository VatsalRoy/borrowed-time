import { useId } from 'react'
import { bladeTint } from '../lib/engine'

interface Props {
  wear: number // 0 = new, 1 = failing
  stopped?: boolean
  label: string
}

const BLADES = 22

// A brushed-metal turbofan seen from the front. New blades are bare titanium; as they wear a heat
// tint (amber, then orange) builds over the metal. The fan stops when the engine would have broken.
export default function Turbofan({ wear, stopped = false, label }: Props) {
  const id = useId().replace(/:/g, '')
  const heat = Math.max(0, wear - 0.45) / 0.55
  const tint = bladeTint(wear)
  const u = (n: string) => `url(#${id}-${n})`

  return (
    <svg viewBox="0 0 520 520" role="img" aria-label={label} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <defs>
        {/* chrome lip of the nacelle */}
        <linearGradient id={`${id}-lip`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4f7fb" />
          <stop offset="0.22" stopColor="#9aa7b8" />
          <stop offset="0.48" stopColor="#e6ebf2" />
          <stop offset="0.7" stopColor="#5d6b7e" />
          <stop offset="1" stopColor="#c9d1dc" />
        </linearGradient>
        {/* dark inner case */}
        <radialGradient id={`${id}-case`} cx="50%" cy="50%" r="50%">
          <stop offset="0.55" stopColor="#0b1530" />
          <stop offset="0.92" stopColor="#021133" />
          <stop offset="1" stopColor="#000814" />
        </radialGradient>
        {/* brushed titanium blade: bright leading edge, darker root */}
        <linearGradient id={`${id}-blade`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fbfcfe" />
          <stop offset="0.35" stopColor="#c3ccd8" />
          <stop offset="0.7" stopColor="#7d8a9c" />
          <stop offset="1" stopColor="#4a5669" />
        </linearGradient>
        <linearGradient id={`${id}-root`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#0a1128" stopOpacity="0.85" />
          <stop offset="0.45" stopColor="#0a1128" stopOpacity="0" />
        </linearGradient>
        {/* polished spinner */}
        <radialGradient id={`${id}-spin`} cx="36%" cy="30%" r="80%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#d5dce6" />
          <stop offset="0.75" stopColor="#6c7a8e" />
          <stop offset="1" stopColor="#2b3648" />
        </radialGradient>
        <radialGradient id={`${id}-glint`} cx="30%" cy="22%" r="40%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <path id={`${id}-b`} d="M-12,-64 C-36,-120 -46,-170 -31,-216 L19,-216 C15,-170 7,-120 12,-64 Z" />
      </defs>

      {/* nacelle: chrome lip, machined grooves, dark case */}
      <circle cx="260" cy="260" r="256" fill={u('lip')} />
      <circle cx="260" cy="260" r="244" fill="none" stroke="#0a1128" strokeOpacity="0.35" strokeWidth="2" />
      <circle cx="260" cy="260" r="238" fill="none" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="1" />
      <circle cx="260" cy="260" r="230" fill={u('case')} />
      <circle cx="260" cy="260" r="229" fill="none" stroke={tint} strokeWidth="3" opacity={heat * 0.9} />

      <g className={`fan${stopped ? ' stopped' : ''}`}>
        <g transform="translate(260 260)">
          {Array.from({ length: BLADES }, (_, i) => (
            <g key={i} transform={`rotate(${(360 / BLADES) * i})`}>
              <use href={`#${id}-b`} fill={u('blade')} />
              {heat > 0 && <use href={`#${id}-b`} fill={tint} fillOpacity={heat * 0.6} style={{ mixBlendMode: 'multiply' }} />}
              <use href={`#${id}-b`} fill={u('root')} />
              <use href={`#${id}-b`} fill="none" stroke="#0a1128" strokeOpacity="0.55" strokeWidth="1" />
            </g>
          ))}
          <circle r="70" fill="#0a1128" opacity="0.5" />
          <circle r="64" fill={u('spin')} />
          <circle r="64" fill={u('glint')} />
          <circle r="64" fill="none" stroke="#0a1128" strokeOpacity="0.35" strokeWidth="1.5" />
          <circle r="7" fill="#0a1128" opacity="0.6" />
        </g>
      </g>
      {/* a fixed specular sweep on the lip */}
      <path d="M64,172 A208,208 0 0 1 188,48" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.5" />
    </svg>
  )
}