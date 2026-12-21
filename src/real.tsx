import { motion } from 'motion/react'
import type { Kind } from './data'

// Small real-world objects drawn in CSS: sticker labels, Pip's folded card,
// a manila folder, a sealed envelope. No cartoon outlines; just paper, ink,
// light and shadow.

const TAG: Record<Kind, string> = { pdf: 'PDF', word: 'DOC', ppt: 'PPT', excel: 'XLS', csv: 'CSV', image: 'IMG', heic: 'HEIC', text: 'TXT', html: 'WEB', epub: 'BOOK', json: 'JSON', zip: 'ZIP' }

export function Sticker({ kind, label, big = false }: { kind: Kind | string; label?: string; big?: boolean }) {
  return (
    <span className={`sticker sticker--${kind}${big ? ' sticker--big' : ''}`}>
      {label ?? TAG[kind as Kind] ?? String(kind).toUpperCase()}
    </span>
  )
}

export type PipMood = 'idle' | 'curious' | 'happy' | 'reading'

/** Pip as a real folded card: a few fineliner strokes on paper. */
export function PipCard({ mood = 'idle', size = 200, wave = false, className }: { mood?: PipMood; size?: number; wave?: boolean; className?: string }) {
  return (
    <motion.div
      className={`pipcard${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size * 0.69 }}
      animate={wave ? { rotate: [0, -4, 3, -4, 0] } : { rotate: 0 }}
      transition={wave ? { duration: 1.4, repeat: Infinity, repeatDelay: 1 } : { duration: 0.3 }}
    >
      <svg viewBox="0 0 512 352" width="100%" height="100%" aria-hidden>
        <defs>
          <filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
            <feGaussianBlur stdDeviation="0.5" />
          </filter>
        </defs>
        <g filter="url(#ink)" fill="#211d1d" stroke="#211d1d" strokeLinecap="round" strokeLinejoin="round">
          {mood === 'happy' ? (
            <g fill="none" strokeWidth="7"><path d="M198 196 Q214 176 230 196" /><path d="M282 196 Q298 176 314 196" /></g>
          ) : (
            <g stroke="none"><ellipse cx="214" cy="190" rx={mood === 'curious' ? 12 : 10} ry={mood === 'curious' ? 16 : 14} /><ellipse cx="298" cy="190" rx={mood === 'curious' ? 12 : 10} ry={mood === 'curious' ? 16 : 14} /></g>
          )}
          {mood === 'curious' && <g fill="none" strokeWidth="5"><path d="M194 150 Q214 140 232 148" /><path d="M280 148 Q298 140 318 150" /></g>}
          {mood === 'curious' ? <ellipse cx="256" cy="262" rx="11" ry="14" fill="none" strokeWidth="6" />
            : mood === 'reading' ? <path d="M240 258 H272" fill="none" strokeWidth="6" />
            : mood === 'happy' ? <path d="M222 248 Q256 290 290 248" fill="none" strokeWidth="6.5" />
            : <path d="M232 252 Q256 272 280 252" fill="none" strokeWidth="6.5" />}
        </g>
      </svg>
    </motion.div>
  )
}

/** A tiny folded card for the logo. */
export function PipMark() {
  return (
    <span className="pipmark" aria-hidden>
      <svg viewBox="0 0 40 28" width="26" height="18"><g fill="#211d1d"><ellipse cx="15" cy="12" rx="1.9" ry="2.6" /><ellipse cx="25" cy="12" rx="1.9" ry="2.6" /></g><path d="M16 18 Q20 21.5 24 18" fill="none" stroke="#211d1d" strokeWidth="1.6" strokeLinecap="round" /></svg>
    </span>
  )
}

/** A sealed envelope with a wax seal, for privacy. */
export function Envelope({ sealed = true }: { sealed?: boolean }) {
  return (
    <div className="envelope" aria-hidden>
      <div className="envelope__back" />
      <div className="envelope__letter"><i /><i /><i style={{ width: '60%' }} /></div>
      <div className="envelope__front" />
      <motion.div className="envelope__flap" initial={false} animate={{ rotateX: sealed ? 0 : 160 }} transition={{ duration: 0.7, ease: [0.77, 0, 0.175, 1] }} />
      <motion.div className="seal" initial={false} animate={{ scale: sealed ? 1 : 0.6, opacity: sealed ? 1 : 0 }} transition={{ delay: sealed ? 0.6 : 0, type: 'spring', stiffness: 260, damping: 14 }}>
        <span>D</span>
      </motion.div>
    </div>
  )
}
