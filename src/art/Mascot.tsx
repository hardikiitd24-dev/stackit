import { motion, useReducedMotion, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useState } from 'react'
import { C, INK, W, WI, WO } from './ink'

// Pip: a sheet of paper with a face. It is the page's guide: it watches the
// pointer, leans in when a file is dragged over, puts on glasses to read it,
// and jumps when the job is done. Drawn in the outlined-cartoon manner: one
// warm ink outline, three weights, flat fills, blush and big white eyes.

export type Mood = 'idle' | 'curious' | 'reading' | 'working' | 'happy' | 'wave'

type Props = {
  mood?: Mood
  lookX?: MotionValue<number>
  lookY?: MotionValue<number>
  size?: number
  className?: string
}

const BODY = 'M54 34 H130 L158 62 V190 Q158 204 144 204 H56 Q42 204 42 190 V48 Q42 34 54 34 Z'
const FOLD = 'M130 34 V52 Q130 62 140 62 H158'

export function Mascot({ mood = 'idle', lookX, lookY, size = 220, className }: Props) {
  const reduce = useReducedMotion()
  const blink = useBlink(!reduce && mood !== 'happy' && mood !== 'working')
  const zero = useZero()
  const lx = lookX ?? zero
  const ly = lookY ?? zero
  const px = useTransform(lx, (v) => v * 4.6)
  const py = useTransform(ly, (v) => v * 4)
  const headTilt = useTransform(lx, (v) => v * 4)

  const happy = mood === 'happy' || mood === 'wave'
  const browLift = mood === 'curious' ? -5 : mood === 'reading' ? -1 : 0
  const bob = reduce ? {} : mood === 'happy' ? { y: [0, -22, 0, -10, 0] } : mood === 'working' ? { y: [0, -3, 0] } : { y: [0, -4, 0] }
  const bobT = mood === 'happy' ? { duration: 0.9, ease: [0.23, 1, 0.32, 1] as const } : { duration: mood === 'working' ? 0.5 : 3.2, repeat: Infinity, ease: 'easeInOut' as const }

  return (
    <svg viewBox="0 0 200 250" width={size} height={size * 1.25} className={className} aria-hidden overflow="visible">
      {/* floor shadow */}
      <motion.ellipse cx={100} cy={240} rx={46} ry={6} fill={INK} opacity={0.1} animate={reduce ? {} : mood === 'happy' ? { rx: [46, 30, 46, 38, 46] } : { rx: [46, 42, 46] }} transition={bobT} />
      <motion.g animate={bob} transition={bobT}>
        {/* legs + shoes */}
        <g>
          <path d="M80 200 V224" stroke={INK} strokeWidth={9} strokeLinecap="round" />
          <path d="M120 200 V224" stroke={INK} strokeWidth={9} strokeLinecap="round" />
          <path d="M80 200 V224" stroke={C.paper} strokeWidth={4.5} strokeLinecap="round" />
          <path d="M120 200 V224" stroke={C.paper} strokeWidth={4.5} strokeLinecap="round" />
          <Shoe x={70} y={222} />
          <Shoe x={112} y={222} />
        </g>

        {/* arms behind the body for idle; raised for happy */}
        <Arm side="l" mood={mood} />
        <Arm side="r" mood={mood} />

        <motion.g style={{ rotate: headTilt, originX: '100px', originY: '200px' }}>
          {/* body */}
          <path d={BODY} fill={C.paper} stroke={INK} strokeWidth={WO} strokeLinejoin="round" />
          <path d={FOLD} fill={C.greyPale} stroke={INK} strokeWidth={W} strokeLinejoin="round" />
          {/* text lines at the foot of the page */}
          <g stroke={C.greyPale} strokeWidth={5} strokeLinecap="round">
            <path d="M62 162 H138" />
            <path d="M62 174 H128" />
            <path d="M62 186 H112" />
          </g>

          {/* blush */}
          <ellipse cx={66} cy={126} rx={8.5} ry={4.8} fill={C.blush} opacity={0.9} />
          <ellipse cx={134} cy={126} rx={8.5} ry={4.8} fill={C.blush} opacity={0.9} />

          {/* eyes */}
          {happy ? (
            <g fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round">
              <path d="M70 104 Q82 88 94 104" />
              <path d="M106 104 Q118 88 130 104" />
            </g>
          ) : (
            <motion.g animate={{ scaleY: blink ? 0.08 : 1 }} transition={{ duration: 0.08 }} style={{ originY: '100px' }}>
              <ellipse cx={82} cy={100} rx={13} ry={15} fill={C.paper} stroke={INK} strokeWidth={WI + 0.5} />
              <ellipse cx={118} cy={100} rx={13} ry={15} fill={C.paper} stroke={INK} strokeWidth={WI + 0.5} />
              <motion.g style={{ x: px, y: py }}>
                <circle cx={82} cy={102} r={mood === 'curious' ? 7.6 : 6.6} fill={INK} />
                <circle cx={118} cy={102} r={mood === 'curious' ? 7.6 : 6.6} fill={INK} />
                <circle cx={84.6} cy={99} r={2.2} fill={C.paper} />
                <circle cx={120.6} cy={99} r={2.2} fill={C.paper} />
              </motion.g>
              {/* heavy upper lids */}
              <path d="M69.5 94 Q82 82 94.5 94" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
              <path d="M105.5 94 Q118 82 130.5 94" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
            </motion.g>
          )}

          {/* brows: tapered slivers */}
          <motion.g animate={{ y: browLift }} transition={{ type: 'spring', stiffness: 380, damping: 18 }}>
            <path d="M70 78 Q80 71 92 75 Q81 75.5 70.6 80.2 Z" fill={INK} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
            <path d="M130 78 Q120 71 108 75 Q119 75.5 129.4 80.2 Z" fill={INK} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
          </motion.g>

          {/* glasses when reading */}
          <motion.g initial={false} animate={{ opacity: mood === 'reading' || mood === 'working' ? 1 : 0, y: mood === 'reading' || mood === 'working' ? 0 : -8 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}>
            <circle cx={82} cy={100} r={18} fill={C.periPale} fillOpacity={0.25} stroke={INK} strokeWidth={2.4} />
            <circle cx={118} cy={100} r={18} fill={C.periPale} fillOpacity={0.25} stroke={INK} strokeWidth={2.4} />
            <path d="M100 98 Q100 94 100 98" stroke={INK} strokeWidth={2.4} />
            <path d="M97 99 Q100 95 103 99" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
          </motion.g>

          {/* mouth */}
          <Mouth mood={mood} />
        </motion.g>
      </motion.g>
    </svg>
  )
}

function Mouth({ mood }: { mood: Mood }) {
  if (mood === 'curious')
    return (
      <g>
        <ellipse cx={100} cy={132} rx={7} ry={8.5} fill={C.mouth} stroke={INK} strokeWidth={1.9} />
        <ellipse cx={100} cy={136.5} rx={4} ry={2.6} fill={C.tongue} />
      </g>
    )
  if (mood === 'happy' || mood === 'wave')
    return (
      <g>
        <path d="M84 124 Q100 146 116 124 Z" fill={C.mouth} stroke={INK} strokeWidth={1.9} strokeLinejoin="round" />
        <path d="M86.5 125.5 H113.5 Q112 129 110 130 H90 Q88 129 86.5 125.5 Z" fill={C.paper} />
        <ellipse cx={100} cy={136} rx={6} ry={3} fill={C.tongue} />
      </g>
    )
  if (mood === 'working') return <path d="M92 130 Q100 126 108 130" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
  return <path d="M89 126 Q100 137 111 126" fill="none" stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
}

function Arm({ side, mood }: { side: 'l' | 'r'; mood: Mood }) {
  const l = side === 'l'
  const sx = l ? 44 : 156
  // hand positions by mood
  const up = mood === 'happy' || (mood === 'wave' && !l)
  const point = mood === 'reading' && !l
  const hx = up ? (l ? 18 : 182) : point ? 186 : l ? 26 : 174
  const hy = up ? 70 : point ? 120 : 172
  const mx = (sx + hx) / 2 + (l ? -6 : 6)
  const my = (140 + hy) / 2 + (up ? 6 : 4)
  const d = `M${sx} 140 Q${mx} ${my} ${hx} ${hy}`
  const wave = mood === 'wave' && !l
  return (
    <motion.g
      animate={wave ? { rotate: [0, -14, 8, -14, 0] } : { rotate: 0 }}
      transition={wave ? { duration: 1.1, repeat: Infinity, repeatDelay: 0.6 } : { type: 'spring', stiffness: 300, damping: 20 }}
      style={{ originX: `${sx}px`, originY: '140px' }}
    >
      <motion.path initial={false} animate={{ d }} transition={{ type: 'spring', stiffness: 320, damping: 22 }} fill="none" stroke={INK} strokeWidth={10} strokeLinecap="round" />
      <motion.path initial={false} animate={{ d }} transition={{ type: 'spring', stiffness: 320, damping: 22 }} fill="none" stroke={C.paper} strokeWidth={5.5} strokeLinecap="round" />
      <motion.circle initial={false} animate={{ cx: hx, cy: hy }} transition={{ type: 'spring', stiffness: 320, damping: 22 }} r={9} fill={C.paper} stroke={INK} strokeWidth={W} />
    </motion.g>
  )
}

function Shoe({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x} ${y + 8} Q${x} ${y - 2} ${x + 10} ${y - 2} H${x + 14} Q${x + 24} ${y - 2} ${x + 25} ${y + 8} Z`} fill={C.peri} stroke={INK} strokeWidth={W} strokeLinejoin="round" />
      <rect x={x - 1.5} y={y + 7} width={28} height={6} rx={3} fill={C.paper} stroke={INK} strokeWidth={W} />
      <path d={`M${x + 8} ${y + 2} l4 -2.6 M${x + 13} ${y + 2} l4 -2.6`} stroke={C.paper} strokeWidth={1.8} strokeLinecap="round" />
    </g>
  )
}

function useBlink(on: boolean) {
  const [b, setB] = useState(false)
  useEffect(() => {
    if (!on) return
    let t: number
    const loop = () => {
      t = window.setTimeout(() => {
        setB(true)
        window.setTimeout(() => setB(false), 130)
        loop()
      }, 2400 + Math.random() * 2600)
    }
    loop()
    return () => clearTimeout(t)
  }, [on])
  return b
}

import { useMotionValue } from 'motion/react'
function useZero() {
  return useMotionValue(0)
}
