import { C, INK, KIND_ART, W, WI, WO } from './ink'
import type { Kind } from '../data'

// The small cast: one paper character per file kind, the in-tray, the decor
// marks of the outlined-cartoon set, and the props for the everyday-job cards.

export function FileFriend({ kind, size = 64, face = 'smile', className, style }: { kind: Kind; size?: number; face?: 'smile' | 'o' | 'sleep' | 'none'; className?: string; style?: React.CSSProperties }) {
  const a = KIND_ART[kind]
  return (
    <svg viewBox="0 0 64 80" width={size} height={size * 1.25} className={className} style={style} aria-hidden overflow="visible">
      <path d="M10 6 H42 L56 20 V70 Q56 76 50 76 H12 Q6 76 6 70 V12 Q6 6 10 6 Z" fill={C.paper} stroke={INK} strokeWidth={WO} strokeLinejoin="round" />
      <path d="M42 6 V16 Q42 20 46 20 H56" fill={C.greyPale} stroke={INK} strokeWidth={W} strokeLinejoin="round" />
      <rect x={2} y={50} width={40} height={16} rx={4} fill={a.fill} stroke={INK} strokeWidth={W} />
      <text x={22} y={61.6} textAnchor="middle" fontFamily="'Funnel Sans', system-ui, sans-serif" fontWeight={800} fontSize={a.tag.length > 3 ? 8.5 : 10} fill={C.paper} letterSpacing={0.4}>{a.tag}</text>
      {face !== 'none' && <Face face={face} />}
    </svg>
  )
}

function Face({ face }: { face: 'smile' | 'o' | 'sleep' }) {
  return (
    <g>
      {face === 'sleep' ? (
        <g stroke={INK} strokeWidth={2} strokeLinecap="round" fill="none">
          <path d="M18 30 Q22 33 26 30" />
          <path d="M34 30 Q38 33 42 30" />
        </g>
      ) : (
        <g>
          <circle cx={22} cy={29} r={3.4} fill={INK} />
          <circle cx={38} cy={29} r={3.4} fill={INK} />
          <circle cx={23.2} cy={27.8} r={1} fill={C.paper} />
          <circle cx={39.2} cy={27.8} r={1} fill={C.paper} />
        </g>
      )}
      <ellipse cx={15} cy={37} rx={3.6} ry={2.1} fill={C.blush} />
      <ellipse cx={45} cy={37} rx={3.6} ry={2.1} fill={C.blush} />
      {face === 'o' ? <ellipse cx={30} cy={39} rx={3} ry={3.6} fill={C.mouth} stroke={INK} strokeWidth={1.4} /> : <path d="M25 37 Q30 42 35 37" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />}
    </g>
  )
}

/** The in-tray the files land in. `lift` 0..1 raises the front lip when a file hovers. */
export function Tray({ glow = false, width = 300 }: { glow?: boolean; width?: number }) {
  return (
    <svg viewBox="0 0 300 120" width={width} height={(width * 120) / 300} aria-hidden overflow="visible">
      <ellipse cx={150} cy={112} rx={128} ry={7} fill={INK} opacity={0.08} />
      {/* back wall */}
      <path d="M38 30 H262 L250 64 H50 Z" fill={glow ? C.sun : C.sunShade} stroke={INK} strokeWidth={WO} strokeLinejoin="round" />
      {/* front */}
      <path d="M20 50 H280 Q284 50 283 54 L270 100 Q268 106 262 106 H38 Q32 106 30 100 L17 54 Q16 50 20 50 Z" fill={C.sun} stroke={INK} strokeWidth={WO} strokeLinejoin="round" />
      <path d="M40 66 H260" stroke={C.sunShade} strokeWidth={2.4} strokeLinecap="round" />
      {/* label slot */}
      <rect x={118} y={74} width={64} height={20} rx={5} fill={C.paper} stroke={INK} strokeWidth={W} />
      <path d="M130 84 H170" stroke={C.grey} strokeWidth={3} strokeLinecap="round" />
      {/* highlight dashes */}
      <path d="M36 58 l10 0 M52 58 l4 0" stroke={C.paper} strokeWidth={2.4} strokeLinecap="round" opacity={0.9} />
    </svg>
  )
}

/** One sparkle cluster: a big plus and two small ones. */
export function Sparkle({ size = 40, color = INK, className, style }: { size?: number; color?: string; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} style={style} aria-hidden overflow="visible">
      <g stroke={color} strokeLinecap="round">
        <path d="M14 6 V24 M5 15 H23" strokeWidth={2.4} />
        <path d="M31 4 V12 M27 8 H35" strokeWidth={2} />
        <path d="M30 26 V33 M26.5 29.5 H33.5" strokeWidth={1.8} />
      </g>
    </svg>
  )
}

export function Ring({ r = 6, color = INK, style, className }: { r?: number; color?: string; style?: React.CSSProperties; className?: string }) {
  return (
    <svg width={r * 2 + 4} height={r * 2 + 4} style={style} className={className} aria-hidden>
      <circle cx={r + 2} cy={r + 2} r={r} fill="none" stroke={color} strokeWidth={1.9} />
    </svg>
  )
}

export function Dot({ r = 5, color = C.sun, style, className }: { r?: number; color?: string; style?: React.CSSProperties; className?: string }) {
  return (
    <svg width={r * 2 + 3} height={r * 2 + 3} style={style} className={className} aria-hidden>
      <circle cx={r + 1.5} cy={r + 1.5} r={r} fill={color} stroke={INK} strokeWidth={1.5} />
    </svg>
  )
}

export function Squiggle({ color = INK, width = 120, className }: { color?: string; width?: number; className?: string }) {
  return (
    <svg viewBox="0 0 120 16" width={width} height={(width * 16) / 120} className={className} aria-hidden>
      <path d="M3 9 Q12 2 21 9 T39 9 T57 9 T75 9 T93 9 T111 9" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" />
    </svg>
  )
}

/** Hand-drawn arrow, used for annotations. */
export function Arrow({ width = 90, flip = false, className }: { width?: number; flip?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 90 60" width={width} height={(width * 60) / 90} className={className} style={flip ? { transform: 'scaleX(-1)' } : undefined} aria-hidden overflow="visible">
      <path d="M6 8 Q20 50 74 44" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
      <path d="M62 34 L76 44 L62 54" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// ---------- props for the everyday-job cards ----------

export function Briefcase({ size = 90 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 80" width={size} height={size * 0.8} aria-hidden overflow="visible">
      <path d="M36 18 V12 Q36 6 42 6 H58 Q64 6 64 12 V18" fill="none" stroke={INK} strokeWidth={WO} />
      <rect x={8} y={18} width={84} height={56} rx={8} fill={C.orange} stroke={INK} strokeWidth={WO} />
      <path d="M8 40 H92" stroke={INK} strokeWidth={W} />
      <rect x={42} y={34} width={16} height={12} rx={3} fill={C.sun} stroke={INK} strokeWidth={W} />
      <path d="M16 26 h12" stroke={C.paper} strokeWidth={2.4} strokeLinecap="round" />
    </svg>
  )
}

export function Passport({ size = 70 }: { size?: number }) {
  return (
    <svg viewBox="0 0 70 92" width={size} height={size * 1.31} aria-hidden overflow="visible">
      <rect x={6} y={4} width={58} height={84} rx={7} fill={C.leafShade} stroke={INK} strokeWidth={WO} />
      <circle cx={35} cy={38} r={14} fill="none" stroke={C.sun} strokeWidth={2.4} />
      <path d="M21 38 H49 M35 24 Q27 38 35 52 Q43 38 35 24" fill="none" stroke={C.sun} strokeWidth={1.8} />
      <rect x={20} y={64} width={30} height={6} rx={3} fill={C.sun} />
      <path d="M12 12 v18" stroke={C.paper} strokeWidth={2.2} strokeLinecap="round" opacity={0.7} />
    </svg>
  )
}

export function Cap({ size = 96 }: { size?: number }) {
  return (
    <svg viewBox="0 0 110 80" width={size} height={size * 0.73} aria-hidden overflow="visible">
      <path d="M30 40 V58 Q55 72 80 58 V40" fill={C.peri} stroke={INK} strokeWidth={WO} strokeLinejoin="round" />
      <path d="M55 8 L104 30 L55 52 L6 30 Z" fill={C.periShade} stroke={INK} strokeWidth={WO} strokeLinejoin="round" />
      <path d="M55 30 L88 38 V58" fill="none" stroke={C.sun} strokeWidth={2.6} strokeLinecap="round" />
      <circle cx={88} cy={62} r={4.6} fill={C.sun} stroke={INK} strokeWidth={WI} />
    </svg>
  )
}

export function House({ size = 92 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 90" width={size} height={size * 0.9} aria-hidden overflow="visible">
      <path d="M18 42 V82 H82 V42" fill={C.blushPale} stroke={INK} strokeWidth={WO} strokeLinejoin="round" />
      <path d="M8 46 L50 10 L92 46" fill="none" stroke={INK} strokeWidth={WO + 3} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 46 L50 10 L92 46" fill="none" stroke={C.tomato} strokeWidth={WO + 0.5} strokeLinecap="round" strokeLinejoin="round" />
      <rect x={42} y={56} width={18} height={26} rx={3} fill={C.sun} stroke={INK} strokeWidth={W} />
      <rect x={24} y={52} width={12} height={12} rx={2} fill={C.periPale} stroke={INK} strokeWidth={W} />
      <rect x={66} y={52} width={12} height={12} rx={2} fill={C.periPale} stroke={INK} strokeWidth={W} />
    </svg>
  )
}

export function Lock({ size = 70, open = false }: { size?: number; open?: boolean }) {
  return (
    <svg viewBox="0 0 70 84" width={size} height={size * 1.2} aria-hidden overflow="visible">
      <path d={open ? 'M20 36 V22 Q20 8 35 8 Q50 8 50 22 V24' : 'M20 36 V22 Q20 8 35 8 Q50 8 50 22 V36'} fill="none" stroke={INK} strokeWidth={9} strokeLinecap="round" />
      <path d={open ? 'M20 36 V22 Q20 8 35 8 Q50 8 50 22 V24' : 'M20 36 V22 Q20 8 35 8 Q50 8 50 22 V36'} fill="none" stroke={C.grey} strokeWidth={4.5} strokeLinecap="round" />
      <rect x={8} y={34} width={54} height={44} rx={9} fill={C.sun} stroke={INK} strokeWidth={WO} />
      <circle cx={35} cy={52} r={5.5} fill={INK} />
      <path d="M35 54 V64" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      <path d="M15 42 v12" stroke={C.paper} strokeWidth={2.4} strokeLinecap="round" />
    </svg>
  )
}

export function Phone({ size = 64 }: { size?: number }) {
  return (
    <svg viewBox="0 0 60 100" width={size} height={size * 1.66} aria-hidden overflow="visible">
      <rect x={6} y={4} width={48} height={92} rx={10} fill={INK} />
      <rect x={10} y={12} width={40} height={74} rx={5} fill={C.periPale} />
      <rect x={16} y={20} width={28} height={22} rx={3} fill={C.sun} stroke={INK} strokeWidth={WI} />
      <path d="M16 50 H44 M16 58 H38 M16 66 H40" stroke={C.grey} strokeWidth={3} strokeLinecap="round" />
    </svg>
  )
}
