import { AnimatePresence, LayoutGroup, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Check, ChevronDown, Download, FileUp, RotateCcw, Search, X } from 'lucide-react'
import { CATS, FAMILIES, KINDS, SAMPLES, TOOLS, loadHistory, prettySize, probe, saveHistory, suggest, type Family, type Kind, type Pick, type Probe, type Tool } from './data'
import { Mascot, type Mood } from './art/Mascot'
import { Arrow, Briefcase, Cap, Dot, FileFriend, House, Lock, Passport, Phone, Ring, Sparkle, Squiggle, Tray } from './art/Friends'
import { C, KIND_ART } from './art/ink'
import { Envelope, PipCard, PipMark, Sticker } from './real'
import { DeskScene } from './three/DeskScene'
import { Notepad } from './Notepad'

gsap.registerPlugin(ScrollTrigger)

const EASE = [0.23, 1, 0.32, 1] as const

type Phase = 'idle' | 'hover' | 'reading' | 'ranked' | 'working' | 'done'

export default function App() {
  const [files, setFiles] = useState<Probe[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [history, setHistory] = useState(loadHistory)
  const heroRef = useRef<HTMLElement>(null)

  const [picked, setPicked] = useState<string | null>(null)
  const take = useCallback(async (list: Probe[] | FileList, sample: string | null = null) => {
    setPicked(sample)
    const probes = Array.isArray(list) ? list : await Promise.all([...list].map(probe))
    if (!probes.length) return
    setFiles(probes)
    setPhase('reading')
    heroRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.setTimeout(() => setPhase('ranked'), 1300)
  }, [])

  const clear = () => {
    setFiles([])
    setPhase('idle')
  }

  // the whole window is the drop target
  useEffect(() => {
    let depth = 0
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      depth++
      setPhase((p) => (p === 'reading' || p === 'working' ? p : 'hover'))
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setPhase((p) => (p === 'hover' ? (files.length ? 'ranked' : 'idle') : p))
    }
    const over = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => {
      e.preventDefault()
      depth = 0
      if (e.dataTransfer?.files.length) take(e.dataTransfer.files)
      else setPhase(files.length ? 'ranked' : 'idle')
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [files.length, take])

  const record = (kind: Kind, id: string) => {
    const h = { ...history, [`${kind}:${id}`]: (history[`${kind}:${id}`] ?? 0) + 1 }
    setHistory(h)
    saveHistory(h)
  }

  return (
    <>
      <Nav />
      <main>
        <Hero anchor={heroRef} files={files} phase={phase} setPhase={setPhase} take={take} clear={clear} history={history} record={record} picked={picked} />
        <Notepad />
        <HowItPicks />
        <Catalog />
        <Jobs onTry={(label) => take(SAMPLES.find((s) => s.label === label)!.files, label)} />
        <Privacy />
        <Shortcuts history={history} reset={() => { setHistory({}); saveHistory({}) }} />
        <Faq />
      </main>
      <Footer />
      <DropVeil on={phase === 'hover'} />
    </>
  )
}

/* ------------------------------------------------------------------ nav */

function Nav() {
  return (
    <header className="nav">
      <a className="nav__brand" href="#top" aria-label="DocDrop home">
        <PipMark />
        DocDrop
      </a>
      <nav className="nav__links" aria-label="Sections">
        <a href="#services">What it does</a>
        <a href="#how">How it picks</a>
        <a href="#tools">All {TOOLS.length} tools</a>
        <a href="#privacy">Privacy</a>
      </nav>
      <a className="btn btn--ink btn--sm" href="#top">Drop a file</a>
    </header>
  )
}

/* ------------------------------------------------------------------ hero */

type HeroProps = {
  files: Probe[]
  phase: Phase
  setPhase: (p: Phase) => void
  take: (l: Probe[] | FileList, sample?: string | null) => void
  picked?: string | null
  clear: () => void
  history: Record<string, number>
  record: (k: Kind, id: string) => void
}

const Hero = ({ anchor, files, phase, setPhase, take, clear, history, record, picked }: HeroProps & { anchor: React.Ref<HTMLElement> }) => {
  const input = useRef<HTMLInputElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const lookX = useSpring(mx, { stiffness: 120, damping: 18 })
  const lookY = useSpring(my, { stiffness: 120, damping: 18 })

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const r = stage.current?.getBoundingClientRect()
      if (!r) return
      const cx = r.left + r.width / 2
      const cy = r.top + r.height * 0.42
      mx.set(Math.max(-1, Math.min(1, (e.clientX - cx) / (r.width * 0.7))))
      my.set(Math.max(-1, Math.min(1, (e.clientY - cy) / (r.height * 0.7))))
    }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [mx, my])

  const mood: Mood = phase === 'hover' ? 'curious' : phase === 'reading' ? 'reading' : phase === 'working' ? 'working' : phase === 'done' ? 'happy' : phase === 'ranked' ? 'wave' : 'idle'
  const has = files.length > 0
  const deskFiles = useMemo(() => files.map((f) => ({ name: f.name, kind: f.kind })), [files])

  return (
    <section className="hero" id="top" ref={anchor}>
      <div className="hero__copy">
        <motion.h1 initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
          Every file has<br />
          <span className="hero__em">a next step.</span>
        </motion.h1>

        <AnimatePresence mode="wait" initial={false}>
          {!has ? (
            <motion.div key="intro" className="hero__intro" initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }} transition={{ duration: 0.28, ease: EASE }}>
              <p className="hero__lede">Put a PDF, Word file, deck, sheet or phone photo in the tray. The tools people use most for it line up, best one first. {TOOLS.length} tools, nothing to sign up for.</p>
              <div className="hero__actions">
                <button className="btn btn--brass btn--lg" onClick={() => input.current?.click()}>
                  <FileUp size={19} strokeWidth={2.2} /> Choose a file
                </button>
                <span className="hero__or">or drop it anywhere</span>
                <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && take(e.target.files)} />
              </div>
              <p className="hero__try">
                <span>No file handy? Click one on the desk, or try</span>{' '}
                {SAMPLES.map((s, i) => (
                  <span key={s.label}><button className="hero__trylink" onClick={() => take(s.files, s.label)}>{s.label}</button>{i < SAMPLES.length - 1 ? ', ' : '.'}</span>
                ))}
              </p>
            </motion.div>
          ) : (
            <motion.div key="result" initial={{ opacity: 0, y: 16, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: 8, filter: 'blur(4px)' }} transition={{ duration: 0.3, ease: EASE }}>
              <Result files={files} phase={phase} setPhase={setPhase} clear={clear} history={history} record={record} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <DeskScene className="hero__gl" mood={mood} files={deskFiles} done={phase === 'done'} picked={picked} samples={SAMPLES.map((x) => ({ label: x.label, name: x.files[0].name, kind: x.files[0].kind }))} onPick={(l) => take(SAMPLES.find((x) => x.label === l)!.files, l)} fallback={
      <div className="desk" ref={stage}>
          <Blob phase={phase} />
          <Floaters lookX={lookX} lookY={lookY} phase={phase} />
          <div className="desk__pip">
            <Mascot mood={mood} lookX={lookX} lookY={lookY} size={230} />
          </div>
          <AnimatePresence>
            {has && (
              <motion.div key={files[0].name} className="desk__file" initial={{ y: -260, x: 60, rotate: -18, opacity: 0 }} animate={{ y: 0, x: 0, rotate: -6, opacity: 1 }} exit={{ y: 40, opacity: 0, transition: { duration: 0.2 } }} transition={{ type: 'spring', stiffness: 160, damping: 16 }}>
                {files.slice(0, 3).map((f, i) => (
                  <div key={i} className="desk__sheet" style={{ transform: `translate(${i * 10}px, ${i * -8}px) rotate(${i * 5}deg)`, zIndex: 3 - i }}>
                    <FileFriend kind={f.kind ?? 'text'} size={34} face={phase === 'done' ? 'smile' : 'o'} />
                    <span>{f.name}</span>
                  </div>
                ))}
                {phase === 'reading' && <motion.i className="desk__scan" initial={{ top: '0%' }} animate={{ top: ['0%', '100%', '0%'] }} transition={{ duration: 1.2, ease: 'easeInOut' }} />}
              </motion.div>
            )}
          </AnimatePresence>
          <motion.div className="desk__tray" animate={{ y: phase === 'hover' ? -10 : 0, scale: phase === 'hover' ? 1.04 : 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}>
            <Tray glow={phase === 'hover'} width={330} />
          </motion.div>
          <AnimatePresence>
            {!has && phase !== 'hover' && (
              <motion.div className="desk__note" initial={{ opacity: 0, rotate: -4, y: 6 }} animate={{ opacity: 1, rotate: -4, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: 0.8, duration: 0.4 }}>
                <span>Put it in my tray!</span>
                <Arrow width={70} />
              </motion.div>
            )}
            {phase === 'done' && (
              <motion.div className="desk__burst" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
                <Sparkle size={56} />
                <Sparkle size={34} style={{ position: 'absolute', left: 250, top: 40 }} />
                <Dot r={6} color={C.tomato} style={{ position: 'absolute', left: 40, top: 80 }} />
                <Dot r={5} color={C.leaf} style={{ position: 'absolute', left: 290, top: 120 }} />
                <Ring r={6} style={{ position: 'absolute', left: 210, top: -10 }} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
  } />
    </section>
  )
}

function Blob({ phase }: { phase: Phase }) {
  const fill = phase === 'hover' ? C.sunPale : phase === 'done' ? C.leafPale : C.periPale
  return (
    <svg className="desk__blob" viewBox="0 0 600 560" aria-hidden>
      <motion.path
        animate={{
          fill,
          d: phase === 'hover'
            ? 'M300 20 C450 10 590 110 580 280 C570 450 450 550 290 545 C130 540 15 440 22 280 C30 120 150 30 300 20 Z'
            : 'M310 40 C460 30 570 140 560 290 C548 440 440 530 290 520 C140 510 40 420 45 270 C50 120 160 50 310 40 Z',
        }}
        transition={{ duration: 0.6, ease: EASE }}
      />
    </svg>
  )
}

const FLOAT: { kind: Kind; x: number; y: number; d: number; r: number; s: number }[] = [
  { kind: 'pdf', x: 6, y: 6, d: 1.4, r: -12, s: 58 },
  { kind: 'ppt', x: 80, y: 8, d: 0.8, r: 10, s: 50 },
  { kind: 'image', x: 88, y: 46, d: 1.1, r: 14, s: 46 },
  { kind: 'excel', x: 0, y: 32, d: 0.6, r: -8, s: 44 },
  { kind: 'word', x: 72, y: 70, d: 1.6, r: -6, s: 40 },
]

function Floaters({ lookX, lookY, phase }: { lookX: ReturnType<typeof useSpring>; lookY: ReturnType<typeof useSpring>; phase: Phase }) {
  const reduce = useReducedMotion()
  return (
    <>
      {FLOAT.map((f, i) => (
        <Floater key={i} f={f} i={i} lookX={lookX} lookY={lookY} excited={phase === 'hover'} reduce={!!reduce} />
      ))}
      <Sparkle size={44} className="desk__spark" />
      <Ring r={7} className="desk__ring1" />
      <Dot r={6} color={C.tomato} className="desk__dot1" />
      <Dot r={5} color={C.leaf} className="desk__dot2" />
    </>
  )
}

function Floater({ f, i, lookX, lookY, excited, reduce }: { f: (typeof FLOAT)[number]; i: number; lookX: any; lookY: any; excited: boolean; reduce: boolean }) {
  const x = useTransform(lookX, (v: number) => v * -14 * f.d)
  const y = useTransform(lookY, (v: number) => v * -12 * f.d)
  return (
    <motion.div className="floater" style={{ left: `${f.x}%`, top: `${f.y}%`, x, y }}>
      <motion.div
        animate={reduce ? { rotate: f.r } : excited ? { rotate: [f.r, f.r + 12, f.r - 8, f.r], y: [0, -14, 0] } : { rotate: [f.r, f.r + 4, f.r], y: [0, -8, 0] }}
        transition={excited ? { duration: 0.6, repeat: Infinity } : { duration: 3 + i * 0.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <FileFriend kind={f.kind} size={f.s} face={excited ? 'o' : i % 3 === 2 ? 'sleep' : 'smile'} />
      </motion.div>
    </motion.div>
  )
}

function DropVeil({ on }: { on: boolean }) {
  return (
    <AnimatePresence>
      {on && (
        <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <motion.div className="veil__card" initial={{ scale: 0.94, y: 10 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 24 }}>
            Let go to drop it in the tray
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ------------------------------------------------------------------ result */

function Result({ files, phase, setPhase, clear, history, record }: Omit<HeroProps, 'take'>) {
  const f = files[0]
  const kind = f.kind
  const [chosen, setChosen] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const picks = useMemo(() => suggest(files, history), [files]) // rank once per drop; your clicks reorder below
  useEffect(() => { setChosen(null); setMore(false) }, [files])

  const ordered: Pick[] = useMemo(() => {
    if (!chosen) return picks
    const c = picks.find((p) => p.tool.id === chosen)!
    return [c, ...picks.filter((p) => p.tool.id !== chosen)]
  }, [picks, chosen])

  if (!kind) {
    return (
      <div className="result">
        <FileHead files={files} clear={clear} />
        <p className="result__none">We don't know this file type yet. Browse all the tools below, or try a PDF, Word, slides, spreadsheet or photo.</p>
      </div>
    )
  }

  const shown = more ? ordered : ordered.slice(0, 4)
  const top = ordered[0]
  const run = () => {
    record(kind, top.tool.id)
    setPhase('working')
    window.setTimeout(() => setPhase('done'), 1700)
  }
  const pick = (id: string) => {
    setChosen(id)
    setPhase('ranked')
  }

  return (
    <div className="result">
      <FileHead files={files} clear={clear} />
      <LayoutGroup>
        <motion.ol className="picks" layout>
          {shown.map((p, i) => (
            <motion.li
              key={p.tool.id}
              layout
              className={`pick${i === 0 ? ' pick--top' : ''}`}
              style={i === 0 ? ({ '--tint': KIND_ART[kind].pale } as React.CSSProperties) : undefined}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ layout: { type: 'spring', stiffness: 380, damping: 32 }, opacity: { delay: phase === 'reading' ? 0.2 : i * 0.06 }, y: { delay: i * 0.06, duration: 0.4, ease: EASE } }}
            >
              <motion.span layout="position" className="pick__rank">{i + 1}</motion.span>
              <motion.div layout="position" className="pick__body">
                {i === 0 && phase === 'done' ? (
                  <>
                    <strong>{outName(f.name, top.tool.out)}</strong>
                    <span className="pick__why"><Check size={14} strokeWidth={3} /> Ready. Made with {top.tool.name}.</span>
                  </>
                ) : (
                  <>
                    <strong>{p.tool.name}</strong>
                    <span className="pick__why">{p.why}</span>
                  </>
                )}
                {i === 0 && phase === 'working' && (
                  <span className="pick__bar"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.6, ease: [0.65, 0, 0.35, 1] }} /></span>
                )}
              </motion.div>
              {i === 0 ? (
                phase === 'done' ? (
                  <button className="btn btn--leaf" onClick={() => setPhase('ranked')}>
                    <Download size={17} strokeWidth={2.4} /> Download
                  </button>
                ) : (
                  <button className="btn btn--ink" onClick={run} disabled={phase === 'working'}>
                    {phase === 'working' ? 'Working…' : <>Use this <ArrowRight size={17} strokeWidth={2.4} /></>}
                  </button>
                )
              ) : (
                <button className="pick__open" onClick={() => pick(p.tool.id)} aria-label={`Move ${p.tool.name} to the top`}>
                  Pick <ArrowRight size={15} strokeWidth={2.2} />
                </button>
              )}
            </motion.li>
          ))}
        </motion.ol>
      </LayoutGroup>
      <div className="result__foot">
        {ordered.length > 4 && (
          <button className="link" onClick={() => setMore((m) => !m)}>
            {more ? 'Show fewer' : `See all ${ordered.length} tools for this file`}
            <motion.span animate={{ rotate: more ? 180 : 0 }} style={{ display: 'inline-flex' }}><ChevronDown size={16} /></motion.span>
          </button>
        )}
        <span className="result__note">{phase === 'done' ? 'This draft shows the flow; the file itself is not converted yet.' : 'Ranked from example numbers plus your own picks on this device.'}</span>
      </div>
    </div>
  )
}

function FileHead({ files, clear }: { files: Probe[]; clear: () => void }) {
  const f = files[0]
  const facts = [
    f.kind ? KINDS[f.kind].label : 'Unknown type',
    prettySize(files.reduce((a, b) => a + b.size, 0)),
    f.pages ? `${f.pages} page${f.pages > 1 ? 's' : ''}` : null,
    f.scanned ? 'Scanned' : null,
    f.locked ? 'Password protected' : null,
    files.length > 1 ? `${files.length} files` : null,
  ].filter(Boolean)
  return (
    <div className="fhead">
      <Sticker kind={f.kind ?? 'text'} big />
      <div className="fhead__text">
        <strong>{files.length > 1 ? `${f.name} + ${files.length - 1} more` : f.name}</strong>
        <span className="fhead__facts">
          {facts.map((t, i) => (
            <motion.span key={t as string} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 + i * 0.08, duration: 0.25 }}>{t}</motion.span>
          ))}
        </span>
      </div>
      <button className="iconbtn" onClick={clear} aria-label="Remove file"><X size={18} strokeWidth={2.4} /></button>
    </div>
  )
}

function outName(name: string, out: string) {
  const base = name.replace(/\.[^.]+$/, '')
  const ext = out.toLowerCase().includes('pdf') ? 'pdf' : out.toLowerCase().includes('word') ? 'docx' : out.toLowerCase().includes('jpg') ? 'jpg' : out.toLowerCase().split(/\s/)[0]
  return `${base}.${ext}`
}

/* ------------------------------------------------------------------ how it picks (scroll story) */

const CLUES = [
  { title: 'What it is', text: 'The file type, from its name and its first bytes.', chip: 'Word file', color: C.peri },
  { title: 'How big it is', text: 'Over a typical upload limit? Compress moves up.', chip: '18.4 MB', color: C.tomato },
  { title: 'What is inside', text: 'Pages, a password, or a scan with no real text.', chip: 'Scanned, 6 pages', color: C.sun },
  { title: 'What you did last time', text: 'Your own picks on this device count the most.', chip: 'You picked this twice', color: C.leaf },
]
const BARS = [
  [{ n: 'Word to PDF', w: 62 }, { n: 'Compress', w: 30 }, { n: 'Make it searchable', w: 22 }, { n: 'Sign', w: 18 }],
  [{ n: 'Compress', w: 70 }, { n: 'Word to PDF', w: 50 }, { n: 'Make it searchable', w: 22 }, { n: 'Sign', w: 16 }],
  [{ n: 'Make it searchable', w: 76 }, { n: 'Compress', w: 62 }, { n: 'Word to PDF', w: 40 }, { n: 'Sign', w: 14 }],
  [{ n: 'Make it searchable', w: 80 }, { n: 'Sign', w: 72 }, { n: 'Compress', w: 52 }, { n: 'Word to PDF', w: 30 }],
]

function HowItPicks() {
  const wrap = useRef<HTMLElement>(null)
  const [step, setStep] = useState(0)
  const [prog, setProg] = useState(0)
  useEffect(() => {
    const st = ScrollTrigger.create({
      trigger: wrap.current,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (s) => {
        setProg(s.progress)
        setStep(Math.min(3, Math.floor(s.progress * 4)))
      },
    })
    return () => st.kill()
  }, [])
  const bars = BARS[step]
  return (
    <section className="how" id="how" ref={wrap}>
      <div className="how__pin">
        <div className="how__copy">
          <h2>How it picks the right tool</h2>
          <p className="how__lede">Four clues, all read on your device. Scroll to watch the list change.</p>
          <ol className="clues">
            {CLUES.map((c, i) => (
              <li key={c.title} className={i === step ? 'is-on' : i < step ? 'is-past' : ''}>
                <span className="clues__dot" style={{ background: i <= step ? c.color : undefined }} />
                <div>
                  <strong>{c.title}</strong>
                  <span>{c.text}</span>
                </div>
              </li>
            ))}
          </ol>
          <div className="how__track"><i style={{ transform: `scaleY(${prog})` }} /></div>
        </div>
        <div className="how__art">
          <div className="how__board">
            <div className="how__head">
              <PipCard mood={step === 3 ? 'happy' : 'reading'} size={150} />
              <AnimatePresence mode="popLayout">
                <motion.span key={step} className="how__chip" style={{ background: CLUES[step].color }} initial={{ opacity: 0, y: 12, rotate: -6 }} animate={{ opacity: 1, y: 0, rotate: -3 }} exit={{ opacity: 0, y: -10 }} transition={{ type: 'spring', stiffness: 400, damping: 22 }}>
                  {CLUES[step].chip}
                </motion.span>
              </AnimatePresence>
            </div>
            <LayoutGroup>
              <ol className="how__bars">
                {[...bars].map((b, i) => (
                  <motion.li key={b.n} layout transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
                    <span className="how__rank">{i + 1}</span>
                    <span className="how__name">{b.n}</span>
                    <span className="how__bar"><motion.i animate={{ width: `${b.w}%` }} transition={{ duration: 0.5, ease: EASE }} style={{ background: i === 0 ? C.peri : C.periPale }} /></span>
                  </motion.li>
                ))}
              </ol>
            </LayoutGroup>
            <span className="how__foot">Example numbers</span>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ catalog */

function Catalog() {
  const [fam, setFam] = useState<Family | 'all'>('all')
  const [q, setQ] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault()
        field.current?.focus()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const match = (t: Tool) => !q || `${t.name} ${t.desc} ${t.out}`.toLowerCase().includes(q.toLowerCase())
  const groups = CATS.filter((c) => fam === 'all' || c.family === fam)
    .map((c) => ({ c, tools: TOOLS.filter((t) => t.cat === c.id && match(t)) }))
    .filter((g) => g.tools.length)
  const total = groups.reduce((n, g) => n + g.tools.length, 0)
  return (
    <section className="cat" id="tools">
      <div className="cat__top">
        <h2>All {TOOLS.length} tools, if you already know what you want</h2>
        <label className="search">
          <Search size={18} strokeWidth={2.2} />
          <input ref={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a tool, like compress or sign" aria-label="Search tools" />
          <kbd>/</kbd>
        </label>
      </div>
      <div className="fams" role="group" aria-label="Tool families">
        {[{ id: 'all' as const, name: 'Everything' }, ...FAMILIES].map((f) => (
          <button key={f.id} className="fam" aria-pressed={fam === f.id} onClick={() => setFam(f.id)}>{f.name}</button>
        ))}
      </div>
      <LayoutGroup>
        {groups.map(({ c, tools }) => (
          <motion.div key={c.id} layout="position" className="cat__group" transition={{ type: 'spring', stiffness: 260, damping: 32 }}>
            <h3>{c.name} <span>{c.blurb}</span></h3>
            <ul className="grid">
              {tools.map((t) => {
                const k = t.from[0]
                return (
                  <motion.li key={t.id} className="tool" initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 0.35, ease: EASE }}>
                    <div className="tool__art">
                      <Sticker kind={k} />
                      <svg width="22" height="12" viewBox="0 0 26 12" aria-hidden><path d="M2 6 H22 M17 1.5 L22 6 L17 10.5" fill="none" stroke="#5a524a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      <span className="tool__out">{t.out}</span>
                    </div>
                    <strong>{t.name}</strong>
                    <span>{t.desc}</span>
                  </motion.li>
                )
              })}
            </ul>
          </motion.div>
        ))}
      </LayoutGroup>
      {!total && <p className="cat__empty">No tool matches "{q}". Try fewer words.</p>}
    </section>
  )
}

/* ------------------------------------------------------------------ everyday jobs (drag carousel) */

const JOBS: { title: string; tab: string; steps: string[]; files: { kind: Kind; name: string }[]; sample: string }[] = [
  { title: 'Applying for a job', tab: 'Job', steps: ['CV in Word', 'to PDF', 'under 2 MB'], files: [{ kind: 'word', name: 'CV.docx' }, { kind: 'pdf', name: 'Cover letter.pdf' }], sample: 'Word file' },
  { title: 'A visa or ID form', tab: 'Visa', steps: ['Passport scan', 'proof of address', 'one PDF'], files: [{ kind: 'pdf', name: 'Passport scan.pdf' }, { kind: 'pdf', name: 'Bank statement.pdf' }], sample: '3 PDFs' },
  { title: 'Class notes and slides', tab: 'Study', steps: ['Big lecture PDF', 'compress', 'send it'], files: [{ kind: 'ppt', name: 'Lecture 4.pptx' }, { kind: 'pdf', name: 'Semester notes.pdf' }], sample: 'Big PDF' },
  { title: 'Renting a flat', tab: 'Home', steps: ['Scanned lease', 'make searchable', 'sign it'], files: [{ kind: 'pdf', name: 'Lease scan.pdf' }, { kind: 'image', name: 'Meter photo.jpg' }], sample: 'Scanned PDF' },
  { title: 'Photos from your phone', tab: 'Photos', steps: ['iPhone photos', 'to JPG', 'into one PDF'], files: [{ kind: 'heic', name: 'IMG_4821.HEIC' }, { kind: 'heic', name: 'IMG_4822.HEIC' }], sample: 'iPhone photo' },
]

function Jobs({ onTry }: { onTry: (label: string) => void }) {
  const track = useRef<HTMLDivElement>(null)
  const [bound, setBound] = useState(0)
  useEffect(() => {
    const m = () => {
      const t = track.current
      if (t) setBound(Math.min(0, t.parentElement!.clientWidth - t.scrollWidth))
    }
    m()
    window.addEventListener('resize', m)
    return () => window.removeEventListener('resize', m)
  }, [])
  return (
    <section className="jobs">
      <div className="jobs__top">
        <h2>Made for the paperwork in your life</h2>
        <p>Drag the cards. Each one opens the tools for that job.</p>
      </div>
      <div className="jobs__viewport">
        <motion.div ref={track} className="jobs__track" drag="x" dragConstraints={{ left: bound, right: 0 }} dragElastic={0.08}>
          {JOBS.map((j, i) => (
            <motion.article key={j.title} className="job" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ delay: i * 0.07, duration: 0.5, ease: EASE }} whileHover={{ y: -6, rotate: i % 2 ? 0.6 : -0.6 }}>
              <div className="job__papers">
                {j.files.map((f, k) => (
                  <span key={k} className="job__paper" style={{ rotate: `${(k ? 2.5 : -2.5)}deg`, left: k * 52, top: k * 12 }}>
                    <Sticker kind={f.kind} /> <em>{f.name}</em>
                  </span>
                ))}
              </div>
              <span className="job__tab">{j.tab}</span>
              <h3>{j.title}</h3>
              <ol className="job__steps">
                {j.steps.map((s, k) => <li key={k}>{s}</li>)}
              </ol>
              <button className="btn btn--line" onClick={() => onTry(j.sample)}>Try with a sample <ArrowRight size={16} strokeWidth={2.2} /></button>
            </motion.article>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ privacy */

function Privacy() {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, margin: '-120px' })
  return (
    <section className="privacy" id="privacy">
      <div className="privacy__art" ref={ref}>
        <Envelope sealed={seen} />
      </div>
      <div className="privacy__copy">
        <h2>Your files stay with you</h2>
        <p>Reading a file and ranking tools happens in your browser. Nothing is uploaded to do it. When a tool needs our server, like turning Word into PDF, we will say so before anything leaves your device.</p>
        <ul className="facts">
          <li><strong>No account</strong><span>Open the page and drop.</span></li>
          <li><strong>Picks stay local</strong><span>Your history lives in this browser only.</span></li>
          <li><strong>Clear it any time</strong><span>One button, below.</span></li>
        </ul>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ shortcuts (local history) */

function Shortcuts({ history, reset }: { history: Record<string, number>; reset: () => void }) {
  const items = Object.entries(history).sort((a, b) => b[1] - a[1]).slice(0, 8)
  return (
    <section className="shortcuts">
      <div>
        <h2>Your shortcuts</h2>
        <p>Tools you use move to the top the next time you drop the same kind of file.</p>
      </div>
      <div className="shortcuts__box">
        <AnimatePresence mode="popLayout">
          {items.length ? (
            items.map(([k, n]) => {
              const [kind, id] = k.split(':') as [Kind, string]
              const t = TOOLS.find((x) => x.id === id)
              if (!t) return null
              return (
                <motion.span key={k} layout className="shortcut" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                  <Sticker kind={kind} /> {t.name} <em>{n}×</em>
                </motion.span>
              )
            })
          ) : (
            <motion.div key="empty" className="shortcuts__empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <span>Nothing yet. Use a tool above and it will show up here.</span>
            </motion.div>
          )}
        </AnimatePresence>
        {items.length > 0 && <button className="link" onClick={reset}><RotateCcw size={15} /> Clear my history</button>}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ faq */

const QA = [
  { q: 'Is it free?', a: 'Yes, every tool in this draft is free to use. If that ever changes for heavy use, it will be written on the tool before you start.' },
  { q: 'Where do my files go?', a: 'For reading and ranking, nowhere: it happens in your browser. Tools that need a server will say so before you run them.' },
  { q: 'Why did it suggest that tool?', a: 'Each suggestion shows its reason: the file type, its size, what is inside it, or that you picked it before.' },
  { q: 'Does it work on my phone?', a: 'Yes. Tap Choose a file to pick from your photos, files or downloads.' },
  { q: 'Which file types does it understand?', a: 'PDF, Word, PowerPoint, Excel, CSV, images, iPhone photos (HEIC), text, web pages and eBooks.' },
]

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section className="faq">
      <h2>Questions people ask</h2>
      <div className="faq__list">
        {QA.map((x, i) => (
          <div key={x.q} className={`qa${open === i ? ' is-open' : ''}`}>
            <button className="qa__q" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
              {x.q}
              <motion.span animate={{ rotate: open === i ? 45 : 0 }} transition={{ duration: 0.2, ease: EASE }} className="qa__plus">+</motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open === i && (
                <motion.div className="qa__a" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: EASE }}>
                  <p>{x.a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ footer */

function Footer() {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { margin: '-80px' })
  return (
    <footer className="foot">
      <div className="foot__inner">
        <div className="foot__cta">
          <h2>Got a file waiting?</h2>
          <a className="btn btn--sun btn--lg" href="#top">Drop it in the tray <ArrowRight size={18} strokeWidth={2.4} /></a>
        </div>
        <div className="foot__word" ref={ref}>
          <span>DocDrop</span>
          <motion.div className="foot__pip" initial={{ y: 120 }} animate={seen ? { y: 0 } : { y: 120 }} transition={{ type: 'spring', stiffness: 140, damping: 14 }}>
            <PipCard mood={seen ? 'happy' : 'idle'} size={170} wave={seen} />
          </motion.div>
        </div>
        <div className="foot__row">
          <span>A draft by DocDrop. Popularity numbers are examples.</span>
        </div>
      </div>
    </footer>
  )
}
