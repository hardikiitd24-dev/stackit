import { useEffect, useRef, useState } from 'react'
import type { Desk as DeskT, DeskFile, DeskSample } from './Desk'
import type { Mood } from './paper'

// React wrapper: owns the canvas, starts the scene when it is on screen,
// forwards mood, pointer and files. If WebGL is unavailable it renders `fallback`.
export function DeskScene({ mood, files, done, className, fallback, samples = [], onPick, picked }: { mood: Mood; files: DeskFile[]; done: boolean; className?: string; fallback: React.ReactNode; samples?: DeskSample[]; onPick?: (label: string) => void; picked?: string | null }) {
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null)
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  const ref = useRef<HTMLCanvasElement>(null)
  const desk = useRef<DeskT | null>(null)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    let io: IntersectionObserver | undefined
    let ro: ResizeObserver | undefined
    const move = (e: PointerEvent) => desk.current?.setLook((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1)
    import('./Desk').then(({ Desk }) => {
      if (!alive || !ref.current) return
      try {
        const d = new Desk(ref.current, { samples, onPick: (l) => pickRef.current?.(l), onHover: (l, x, y) => setTip(l ? { label: l, x, y } : null) })
        desk.current = d
        if (import.meta.env.DEV) (window as any).__desk = d
        try { document.documentElement.style.setProperty('--wood', `url(${d.bakeWood()})`) } catch { /* plain colour stays */ }
        io = new IntersectionObserver(([en]) => (en.isIntersecting && !document.hidden ? d.start() : d.stop()))
        io.observe(ref.current)
        ro = new ResizeObserver(() => d.resize())
        ro.observe(ref.current)
        addEventListener('pointermove', move)
        requestAnimationFrame(() => setReady(true))
      } catch {
        setFailed(true)
      }
    }).catch(() => setFailed(true))
    const vis = () => (document.hidden ? desk.current?.stop() : desk.current?.start())
    document.addEventListener('visibilitychange', vis)
    return () => {
      alive = false
      io?.disconnect(); ro?.disconnect()
      removeEventListener('pointermove', move)
      document.removeEventListener('visibilitychange', vis)
      desk.current?.dispose()
      desk.current = null
    }
  }, [])

  useEffect(() => { desk.current?.setMood(mood) }, [mood, ready])
  useEffect(() => {
    if (!desk.current) return
    if (files.length) desk.current.drop(files, picked ?? undefined)
    else desk.current.clearDropped()
  }, [files, ready])
  useEffect(() => { desk.current?.stamp(done) }, [done, ready])

  const base = import.meta.env.BASE_URL
  const poster = (
    <img className="hero__poster" alt="" aria-hidden decoding="async" {...{ fetchpriority: "high" }}
      src={`${base}desk-poster.jpg`} srcSet={`${base}desk-poster-narrow.jpg 1520w, ${base}desk-poster.jpg 2400w`} sizes="100vw" />
  )
  void fallback
  if (failed) return poster
  return (
    <>
      {poster}
      <canvas ref={ref} className={className} data-ready={ready || undefined} aria-label="A desk at night under a lamp, with an in-tray, a folded card with a face, and sample files you can click" role="img" />
      {tip && <span className="desk-tip" style={{ left: tip.x, top: tip.y }}>Try it: {tip.label}</span>}
    </>
  )
}
