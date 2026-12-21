import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Camera, Check, ChevronLeft, Copy, FileDown, Image as ImageIcon, Images, Lock, Plus, RefreshCw, RotateCw, X, Zap, ZapOff } from 'lucide-react'
import { FILTERS, applyFilter, countObjects, detect, suggest, toPdfPages, warp, type Box, type FilterId, type Pt, type Quad } from './engine'

type Step = 'camera' | 'adjust' | 'filter' | 'count'
export type Mode = 'doc' | 'count'
const SHEET = [0.32, 0.72, 0, 1] as const
const OUT = [0.23, 1, 0.32, 1] as const
const MAX = 2400 // longest side kept from the photo

const canvasOf = (src: CanvasImageSource, w: number, h: number) => {
  const k = Math.min(1, MAX / Math.max(w, h))
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k)
  c.getContext('2d', { willReadFrequently: true })!.drawImage(src, 0, 0, c.width, c.height)
  return c
}
const urlOf = (c: HTMLCanvasElement, q = 0.9) => new Promise<string>((r) => c.toBlob((b) => r(URL.createObjectURL(b!)), 'image/jpeg', q))
const pts = (q: Quad) => q.map((p) => `${p.x},${p.y}`).join(' ')
const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `Scan ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}` }
const save = (blob: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }

export default function Scanner({ onClose, onUse }: { onClose: () => void; onUse: (f: File) => void }) {
  const reduce = useReducedMotion()
  const [step, setStep] = useState<Step>('camera')
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null)
  const [quad, setQuad] = useState<Quad | null>(null)
  const [found, setFound] = useState(false)
  const [page, setPage] = useState<HTMLCanvasElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<Mode>('doc')
  const [pages, setPages] = useState<HTMLCanvasElement[]>([]) // finished pages, for a multi-page PDF
  const library = useRef<HTMLInputElement>(null), snap = useRef<HTMLInputElement>(null)

  useEffect(() => { // the page behind stays put; Escape closes
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', key)
    return () => { document.body.style.overflow = prev; removeEventListener('keydown', key) }
  }, [onClose])

  const takePhoto = useCallback((c: HTMLCanvasElement) => {
    navigator.vibrate?.(25) // a short buzz where the phone supports it
    if (mode === 'count') { setPhoto(c); setStep('count'); return }
    const r = detect(c, c.width, c.height)
    setPhoto(c); setQuad(r.quad); setFound(r.found); setStep('adjust')
  }, [mode])
  const fromFile = async (f?: File) => {
    if (!f) return
    const bmp = await createImageBitmap(f)
    takePhoto(canvasOf(bmp, bmp.width, bmp.height))
  }
  const straighten = async () => {
    if (!photo || !quad) return
    setBusy(true); await new Promise((r) => setTimeout(r, 30))
    setPage(warp(photo, quad)); setBusy(false); setStep('filter')
  }

  return (
    <motion.div className="scan" role="dialog" aria-modal="true" aria-label="Scan a document"
      initial={reduce ? { opacity: 0 } : { y: '100%' }} animate={reduce ? { opacity: 1 } : { y: 0, transition: { duration: 0.5, ease: SHEET } }}
      exit={reduce ? { opacity: 0 } : { y: '100%', transition: { duration: 0.3, ease: SHEET } }}>
      <input ref={library} type="file" accept="image/*" hidden onChange={(e) => { fromFile(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={snap} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { fromFile(e.target.files?.[0]); e.target.value = '' }} />
      <header className="scan__bar">
        {step === 'camera'
          ? <button className="scan__icon" onClick={onClose} aria-label="Close the scanner"><X size={22} /></button>
          : <button className="scan__icon" onClick={() => setStep(step === 'filter' ? 'adjust' : 'camera')} aria-label="Back"><ChevronLeft size={24} /></button>}
        <ol className="scan__steps" aria-label="Steps">
          {(mode === 'doc' ? [['camera', 'Capture'], ['adjust', 'Crop'], ['filter', 'Filter']] : [['camera', 'Capture'], ['count', 'Count']]).map(([s, l]) => <li key={s} aria-current={step === s ? 'step' : undefined}>{l}</li>)}
        </ol>
        <span className="scan__icon" aria-hidden />
      </header>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={step} className="scan__body"
          initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.3, ease: OUT } }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, x: -24, transition: { duration: 0.18 } }}>
          {step === 'camera' && <CameraView onShot={takePhoto} onLibrary={() => library.current?.click()} onNative={() => snap.current?.click()} mode={mode} setMode={setMode} pages={pages.length} />}
          {step === 'adjust' && photo && quad && <Adjust photo={photo} quad={quad} found={found} onChange={setQuad} onRetake={() => setStep('camera')} onNext={straighten} busy={busy} />}
          {step === 'filter' && page && <Filters page={page} setPage={setPage} onUse={onUse} pages={pages} onAddPage={(c) => { setPages((p) => [...p, c]); setStep('camera') }} />}
          {step === 'count' && photo && <CountView photo={photo} onRetake={() => setStep('camera')} />}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

/* ---------------------------------------------------------------- the phone's own sensors: tilt for a level, motion for steadiness */
function useSensors() {
  const [tilt, setTilt] = useState<{ b: number; g: number } | null>(null)
  const [steady, setSteady] = useState(true) // unknown counts as steady, so auto-capture still works without sensors
  const [need, setNeed] = useState(false)
  const last = useRef<{ b: number; g: number } | null>(null), mags = useRef<number[]>([])
  const start = useCallback(() => {
    const o = (e: DeviceOrientationEvent) => { if (e.beta != null && e.gamma != null) last.current = { b: e.beta, g: e.gamma } }
    const m = (e: DeviceMotionEvent) => { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return
      const v = Math.hypot(a.x!, a.y!, a.z!); const arr = mags.current; arr.push(v); if (arr.length > 12) arr.shift() }
    addEventListener('deviceorientation', o); addEventListener('devicemotion', m)
    const t = setInterval(() => { // ten updates a second is plenty for a bubble and a steadiness check
      if (last.current) setTilt({ ...last.current })
      const arr = mags.current; if (arr.length >= 6) setSteady(Math.max(...arr) - Math.min(...arr) < 0.6)
    }, 100)
    return () => { removeEventListener('deviceorientation', o); removeEventListener('devicemotion', m); clearInterval(t) }
  }, [])
  useEffect(() => {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent
    if (DOE?.requestPermission) { setNeed(true); return } // iPhone asks first
    return start()
  }, [start])
  const ask = async () => {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent
    try { if ((await DOE!.requestPermission!()) === 'granted') { setNeed(false); start() } } catch { /* stays off */ }
  }
  return { tilt, steady, need, ask }
}

/* ---------------------------------------------------------------- capture: live camera, the page outlined as it is found */
const HOLD = 1200 // ms the page must stay found and the phone steady before auto-capture fires
function CameraView({ onShot, onLibrary, onNative, mode, setMode, pages }: { onShot: (c: HTMLCanvasElement) => void; onLibrary: () => void; onNative: () => void; mode: Mode; setMode: (m: Mode) => void; pages: number }) {
  const reduce = useReducedMotion()
  const video = useRef<HTMLVideoElement>(null), poly = useRef<SVGPolygonElement>(null), svg = useRef<SVGSVGElement>(null)
  const [state, setState] = useState<'starting' | 'live' | 'none'>('starting')
  const [found, setFound] = useState(false)
  const [flash, setFlash] = useState(0)
  const [auto, setAuto] = useState(true)
  const [hold, setHold] = useState(0) // 0..1, how close auto-capture is
  const [torch, setTorch] = useState<null | boolean>(null) // null: this camera has no torch
  const track = useRef<MediaStreamTrack | null>(null)
  const sensors = useSensors()
  const level = !sensors.tilt || (Math.abs(sensors.tilt.b) < 14 && Math.abs(sensors.tilt.g) < 14)
  const ready = useRef({ auto, steady: sensors.steady, level, mode }); ready.current = { auto, steady: sensors.steady, level, mode }
  const shoot = useCallback(() => {
    const v = video.current; if (!v || !v.videoWidth) return
    setFlash((f) => f + 1); setHold(0)
    onShot(canvasOf(v, v.videoWidth, v.videoHeight))
  }, [onShot])
  const shootRef = useRef(shoot); shootRef.current = shoot
  useEffect(() => {
    let stream: MediaStream | null = null, timer = 0, raf = 0, alive = true, since = 0
    let cur: Quad | null = null, target: Quad | null = null
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera')
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
        if (!alive) { stream.getTracks().forEach((t) => t.stop()); return }
        track.current = stream.getVideoTracks()[0]
        const caps = (track.current.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean }
        if (caps.torch) setTorch(false)
        const v = video.current!; v.srcObject = stream; await v.play(); setState('live')
        const look = () => { // about five looks a second is enough, and cheap
          if (v.readyState >= 2 && v.videoWidth && ready.current.mode === 'doc') {
            svg.current?.setAttribute('viewBox', `0 0 ${v.videoWidth} ${v.videoHeight}`)
            const r = detect(v, v.videoWidth, v.videoHeight); target = r.found ? r.quad : null; setFound(r.found)
            const go = r.found && ready.current.auto && ready.current.steady && ready.current.level
            if (go) { since ||= performance.now(); const k = Math.min(1, (performance.now() - since) / HOLD); setHold(k); if (k >= 1) { since = 0; shootRef.current(); return } }
            else { since = 0; setHold(0) }
          } else { target = null; setFound(false); setHold(0) }
          timer = window.setTimeout(look, 200)
        }
        look()
        const draw = () => { // the outline glides to each new find instead of jumping
          if (target) { cur = cur ? cur.map((p, i) => ({ x: p.x + (target![i].x - p.x) * 0.25, y: p.y + (target![i].y - p.y) * 0.25 })) as Quad : target; poly.current?.setAttribute('points', pts(cur)) }
          else poly.current?.setAttribute('points', '')
          raf = requestAnimationFrame(draw)
        }
        draw()
      } catch { if (alive) setState('none') }
    })()
    return () => { alive = false; clearTimeout(timer); cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()) }
  }, [])
  const toggleTorch = async () => {
    if (torch === null || !track.current) return
    try { await track.current.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch) } catch { setTorch(null) }
  }
  const status = mode === 'count' ? 'Fit the things you want to count in the frame'
    : !level ? 'Hold the phone flat over the page'
    : found ? (auto ? (sensors.steady ? 'Page found. Hold still' : 'Page found. Hold the phone still') : 'Page found. Tap the button')
    : 'Point the camera at a page'
  const R = 34, C = 2 * Math.PI * R
  return (
    <div className="cam">
      <div className="cam__view">
        {state !== 'none' && <video ref={video} playsInline muted />}
        {state === 'live' && (
          <svg ref={svg} className="cam__overlay" preserveAspectRatio="xMidYMid slice" aria-hidden>
            <polygon ref={poly} className={found ? 'is-found' : ''} points="" />
          </svg>
        )}
        {state === 'live' && (
          <div className="cam__tools">
            {torch !== null && <button className="scan__chip" onClick={toggleTorch} aria-pressed={torch}>{torch ? <Zap size={16} /> : <ZapOff size={16} />}{torch ? 'Flash on' : 'Flash off'}</button>}
            {mode === 'doc' && <button className="scan__chip" onClick={() => setAuto((a) => !a)} aria-pressed={auto}>{auto ? 'Auto capture' : 'Manual'}</button>}
            {sensors.need && <button className="scan__chip" onClick={sensors.ask}>Use the level</button>}
          </div>
        )}
        {state === 'live' && sensors.tilt && mode === 'doc' && (
          <div className={'cam__level' + (level ? ' is-level' : '')} aria-hidden>
            <i style={{ transform: `translate(${Math.max(-16, Math.min(16, sensors.tilt.g))}px, ${Math.max(-16, Math.min(16, sensors.tilt.b))}px)` }} />
          </div>
        )}
        {state === 'starting' && <p className="cam__note">Starting the camera…</p>}
        {state === 'none' && (
          <div className="cam__none">
            <Camera size={32} />
            <strong>The camera isn't available here</strong>
            <span>Take a photo with your phone's camera, or pick one you already have.</span>
            <div className="cam__noneActs"><button className="btn" onClick={onNative}><Camera size={18} /> Take a photo</button><button className="btn alt" onClick={onLibrary}><Images size={18} /> Choose a photo</button></div>
          </div>
        )}
        <AnimatePresence>{flash > 0 && <motion.i key={flash} className="cam__flash" initial={{ opacity: 0.85 }} animate={{ opacity: 0, transition: { duration: 0.35 } }} />}</AnimatePresence>
        {state === 'live' && <p className={'cam__status' + (found && level ? ' is-found' : '')} aria-live="polite">{status}</p>}
      </div>
      <div className="cam__modes" role="radiogroup" aria-label="What to scan">
        {([['doc', 'Document'], ['count', 'Count']] as [Mode, string][]).map(([m, l]) => (
          <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>
            {mode === m && <motion.span layoutId="cam-mode" className="cam__modebg" transition={reduce ? { duration: 0 } : { type: 'spring', duration: 0.35, bounce: 0.15 }} />}<span>{l}</span>
          </button>
        ))}
      </div>
      <div className="cam__controls">
        <button className="scan__round" onClick={onLibrary} aria-label="Choose a photo you already have"><Images size={22} /></button>
        <motion.button className="cam__shutter" onClick={shoot} disabled={state !== 'live'} whileTap={{ scale: 0.92 }} aria-label="Take the photo">
          <svg viewBox="0 0 76 76" aria-hidden><circle cx="38" cy="38" r={R} className="cam__ring" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - hold) }} /></svg>
          <span />
        </motion.button>
        {pages > 0 ? <span className="scan__round cam__pages" aria-label={`${pages} pages so far`}>{pages}</span> : <span className="scan__round is-ghost" aria-hidden />}
      </div>
      <p className="scan__private"><Lock size={14} /> Photos stay on this device. Nothing is uploaded.</p>
    </div>
  )
}

/* ---------------------------------------------------------------- count: things inside an area you set */
function CountView({ photo, onRetake }: { photo: HTMLCanvasElement; onRetake: () => void }) {
  const W = photo.width, H = photo.height, r = Math.max(W, H) / 60
  const [url, setUrl] = useState('')
  const [box, setBox] = useState<Box>({ x: W * 0.05, y: H * 0.05, w: W * 0.9, h: H * 0.9 })
  const [marks, setMarks] = useState<Pt[]>([])
  const [auto, setAuto] = useState(0)
  const [copied, setCopied] = useState(false)
  const svg = useRef<SVGSVGElement>(null), live = useRef(box), drag = useRef<{ i: number; start: Pt; b: Box } | null>(null)
  useEffect(() => { let u = ''; urlOf(photo, 0.85).then((x) => { u = x; setUrl(x) }); return () => URL.revokeObjectURL(u) }, [photo])
  const recount = useCallback((b: Box) => { const m = countObjects(photo, b); setMarks(m); setAuto(m.length) }, [photo])
  useEffect(() => { recount(box) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const toSvg = (e: React.PointerEvent | React.MouseEvent) => { const m = svg.current!.getScreenCTM()!.inverse(); const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: p.x, y: p.y } }
  const paint = (b: Box) => {
    const s = svg.current; if (!s) return
    s.querySelector('.cnt__dim')!.setAttribute('d', `M0 0H${W}V${H}H0Z M${b.x} ${b.y}H${b.x + b.w}V${b.y + b.h}H${b.x}Z`)
    const fr = s.querySelector('.cnt__box')!; fr.setAttribute('x', String(b.x)); fr.setAttribute('y', String(b.y)); fr.setAttribute('width', String(b.w)); fr.setAttribute('height', String(b.h))
    const cs = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]
    s.querySelectorAll('.cnt__h').forEach((c, i) => { c.setAttribute('cx', String(cs[i][0])); c.setAttribute('cy', String(cs[i][1])) })
  }
  useEffect(() => { live.current = box; paint(box) })
  const down = (i: number) => (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); drag.current = { i, start: toSvg(e), b: live.current } }
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    const p = toSvg(e), dx = p.x - d.start.x, dy = p.y - d.start.y, b = d.b, min = Math.max(W, H) * 0.05
    let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h
    if (d.i === 0 || d.i === 3) x1 = Math.min(x2 - min, Math.max(0, b.x + dx)); else x2 = Math.max(x1 + min, Math.min(W, b.x + b.w + dx))
    if (d.i === 0 || d.i === 1) y1 = Math.min(y2 - min, Math.max(0, b.y + dy)); else y2 = Math.max(y1 + min, Math.min(H, b.y + b.h + dy))
    live.current = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }; paint(live.current)
  }
  const up = () => { if (!drag.current) return; drag.current = null; setBox(live.current); recount(live.current) }
  const tap = (e: React.MouseEvent) => { const p = toSvg(e); const b = live.current
    if (p.x < b.x || p.y < b.y || p.x > b.x + b.w || p.y > b.y + b.h) return
    setMarks((m) => [...m, p]) }
  const saveImage = async () => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!
    x.drawImage(photo, 0, 0); x.lineWidth = r / 4; x.strokeStyle = '#7fe0c9'; x.strokeRect(box.x, box.y, box.w, box.h)
    marks.forEach((m, i) => { x.beginPath(); x.arc(m.x, m.y, r * 0.55, 0, Math.PI * 2); x.fillStyle = '#0b5f54'; x.fill(); x.lineWidth = r / 6; x.strokeStyle = '#fff'; x.stroke()
      x.fillStyle = '#fff'; x.font = `700 ${r * 0.55}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(i + 1), m.x, m.y + 1) })
    x.fillStyle = 'rgb(11 95 84 / .9)'; x.fillRect(0, 0, r * 9, r * 2.6); x.fillStyle = '#fff'; x.font = `700 ${r * 1.4}px system-ui`; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(`${marks.length} counted`, r * 0.6, r * 1.3)
    save(await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.9)), stamp().replace('Scan', 'Count') + '.jpg')
  }
  const copy = async () => { try { await navigator.clipboard.writeText(String(marks.length)); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* not allowed here */ } }
  const edits = marks.length - auto
  return (
    <div className="crop cnt">
      <div className="cnt__head">
        <strong className="cnt__n" aria-live="polite">{marks.length}</strong>
        <span>{marks.length === 1 ? 'item' : 'items'} in the area{edits !== 0 && <small> · {auto} found, {edits > 0 ? `${edits} added` : `${-edits} removed`}</small>}</span>
      </div>
      <p className="crop__note">Drag the corners to set the area. Tap to add one it missed, tap a dot to remove it.</p>
      <div className="crop__stage">
        {url && <img src={url} alt="Your photo" draggable={false} />}
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="crop__svg" onClick={tap} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <path className="crop__dim cnt__dim" fillRule="evenodd" d="" />
          <rect className="cnt__box" style={{ strokeWidth: r / 5 }} />
          {marks.map((m, i) => (
            <g key={i} className="cnt__m" onClick={(e) => { e.stopPropagation(); setMarks((ms) => ms.filter((_, j) => j !== i)) }}>
              <circle cx={m.x} cy={m.y} r={r * 0.55} style={{ strokeWidth: r / 6 }} />
              {marks.length < 160 && <text x={m.x} y={m.y} dy="0.35em" style={{ fontSize: r * 0.55 }}>{i + 1}</text>}
            </g>
          ))}
          {[0, 1, 2, 3].map((i) => <circle key={i} className="crop__h cnt__h" r={r} style={{ strokeWidth: r / 3.5 }} onPointerDown={down(i)} onClick={(e) => e.stopPropagation()} aria-label={`Area corner ${i + 1}`} />)}
        </svg>
      </div>
      <div className="scan__acts">
        <button className="btn ghost" onClick={onRetake}>Retake</button>
        <button className="btn ghost" onClick={() => recount(live.current)}><RefreshCw size={17} /> Count again</button>
        <button className="btn ghost" onClick={copy}>{copied ? <><Check size={17} /> Copied</> : <><Copy size={17} /> Copy number</>}</button>
        <button className="btn" onClick={saveImage}><ImageIcon size={18} /> Save image</button>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- crop: four corners, placed for you, draggable */
function Adjust({ photo, quad, found, onChange, onRetake, onNext, busy }: { photo: HTMLCanvasElement; quad: Quad; found: boolean; onChange: (q: Quad) => void; onRetake: () => void; onNext: () => void; busy: boolean }) {
  const [url, setUrl] = useState('')
  const svg = useRef<SVGSVGElement>(null), q = useRef<Quad>(quad), loupe = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  useEffect(() => { let u = ''; urlOf(photo, 0.85).then((x) => { u = x; setUrl(x) }); return () => URL.revokeObjectURL(u) }, [photo])
  const W = photo.width, H = photo.height, r = Math.max(W, H) / 60
  const paint = () => { // direct writes while the finger moves; React only hears about it on release
    const s = svg.current; if (!s) return
    s.querySelector('.crop__shape')!.setAttribute('points', pts(q.current))
    s.querySelector('.crop__dim')!.setAttribute('d', `M0 0H${W}V${H}H0Z M${q.current.map((p) => `${p.x} ${p.y}`).join(' L')}Z`)
    s.querySelectorAll<SVGCircleElement>('.crop__h').forEach((c, i) => { c.setAttribute('cx', String(q.current[i].x)); c.setAttribute('cy', String(q.current[i].y)) })
    s.querySelectorAll<SVGRectElement>('.crop__e').forEach((e, i) => { // edge handles sit mid-side, turned along the side
      const a = q.current[i], b = q.current[(i + 1) % 4], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI
      e.setAttribute('x', String(mx - r * 1.3)); e.setAttribute('y', String(my - r * 0.45)); e.setAttribute('transform', `rotate(${ang} ${mx} ${my})`)
    })
  }
  useEffect(() => { q.current = quad; paint() }) // keep in step with the parent's quad
  const toSvg = (e: React.PointerEvent) => { const m = svg.current!.getScreenCTM()!.inverse(); const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: Math.min(W, Math.max(0, p.x)), y: Math.min(H, Math.max(0, p.y)) } }
  const grab = useRef({ dx: 0, dy: 0 })
  const edgeStart = useRef<{ p: { x: number; y: number }; q: Quad } | null>(null)
  const edgeDown = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId)
    edgeStart.current = { p: toSvg(e), q: q.current }; setDrag(4 + i)
  }
  const edgeMove = (i: number) => (e: React.PointerEvent) => { // a whole side moves; both of its corners follow
    if (drag !== 4 + i || !edgeStart.current) return
    const p = toSvg(e), st = edgeStart.current, j = (i + 1) % 4
    let dx = p.x - st.p.x, dy = p.y - st.p.y
    for (const k of [i, j]) { dx = Math.min(W - st.q[k].x, Math.max(-st.q[k].x, dx)); dy = Math.min(H - st.q[k].y, Math.max(-st.q[k].y, dy)) }
    const n = [...st.q] as Quad; n[i] = { x: st.q[i].x + dx, y: st.q[i].y + dy }; n[j] = { x: st.q[j].x + dx, y: st.q[j].y + dy }
    q.current = n; paint()
  }
  const down = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId)
    const p = toSvg(e); grab.current = { dx: q.current[i].x - p.x, dy: q.current[i].y - p.y } // keep the offset from where it was grabbed
    setDrag(i); moveLoupe(i)
  }
  const move = (i: number) => (e: React.PointerEvent) => {
    if (drag !== i) return
    const p = toSvg(e); const n = [...q.current] as Quad
    n[i] = { x: Math.min(W, Math.max(0, p.x + grab.current.dx)), y: Math.min(H, Math.max(0, p.y + grab.current.dy)) }
    q.current = n; paint(); moveLoupe(i)
  }
  const up = () => { if (drag === null) return; setDrag(null); edgeStart.current = null; onChange(q.current) }
  const moveLoupe = (i: number) => { // a magnifier, so the corner can be placed on the page edge exactly
    const l = loupe.current; if (!l) return
    const z = 2.6, size = 112, img = svg.current!.getBoundingClientRect(), sc = img.width / W
    l.style.backgroundSize = `${W * sc * z}px ${H * sc * z}px`
    l.style.backgroundPosition = `${-(q.current[i].x * sc * z - size / 2)}px ${-(q.current[i].y * sc * z - size / 2)}px`
  }
  return (
    <div className="crop">
      <p className={'crop__note' + (found ? ' is-found' : '')}>{found ? <><Check size={16} /> Page edges found. Drag a corner or a side to adjust.</> : 'No clear page edge found. Drag the corners or sides onto the page.'}</p>
      <div className="crop__stage">
        {url && <img src={url} alt="Your photo" draggable={false} />}
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="crop__svg">
          <path className="crop__dim" fillRule="evenodd" d="" />
          <polygon className="crop__shape" points="" style={{ strokeWidth: r / 5 }} />
          {quad.map((_, i) => (
            <rect key={'e' + i} className={'crop__e' + (drag === 4 + i ? ' is-drag' : '')} width={r * 2.6} height={r * 0.9} rx={r * 0.45} style={{ strokeWidth: r / 4 }}
              onPointerDown={edgeDown(i)} onPointerMove={edgeMove(i)} onPointerUp={up} onPointerCancel={up} aria-label={`Side ${i + 1}`} />
          ))}
          {quad.map((p, i) => (
            <circle key={i} className={'crop__h' + (drag === i ? ' is-drag' : '')} cx={p.x} cy={p.y} r={r} style={{ strokeWidth: r / 3.5 }}
              onPointerDown={down(i)} onPointerMove={move(i)} onPointerUp={up} onPointerCancel={up} aria-label={`Corner ${i + 1}`} />
          ))}
        </svg>
        <AnimatePresence>{drag !== null && drag < 4 && url && (
          <motion.div ref={loupe} className="crop__loupe" style={{ backgroundImage: `url(${url})` }} aria-hidden
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1, transition: { duration: 0.15 } }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.1 } }}><i /></motion.div>
        )}</AnimatePresence>
      </div>
      <div className="scan__acts">
        <button className="btn ghost" onClick={onRetake}>Retake</button>
        <button className="btn" onClick={onNext} disabled={busy}>{busy ? 'Straightening…' : <>Straighten page <ArrowRight size={18} /></>}</button>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- filter: one is suggested and already on */
function Filters({ page, setPage, onUse, pages, onAddPage }: { page: HTMLCanvasElement; setPage: (c: HTMLCanvasElement) => void; onUse: (f: File) => void; pages: HTMLCanvasElement[]; onAddPage: (c: HTMLCanvasElement) => void }) {
  const reduce = useReducedMotion()
  const pick = useMemo(() => suggest(page), [page])
  const [chosen, setChosen] = useState<FilterId>(pick.id)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [view, setView] = useState<{ id: FilterId; url: string } | null>(null)
  const cache = useRef(new Map<FilterId, HTMLCanvasElement>())
  const [saving, setSaving] = useState('')
  useEffect(() => { // small previews of every filter
    cache.current.clear(); setChosen(pick.id)
    const s = 220 / Math.max(page.width, page.height)
    const small = document.createElement('canvas'); small.width = Math.round(page.width * s); small.height = Math.round(page.height * s)
    small.getContext('2d')!.drawImage(page, 0, 0, small.width, small.height)
    const t: Record<string, string> = {}; for (const f of FILTERS) t[f.id] = applyFilter(small, f.id).toDataURL('image/jpeg', 0.8)
    setThumbs(t)
  }, [page, pick.id])
  const full = useCallback((id: FilterId) => { let c = cache.current.get(id); if (!c) { c = applyFilter(page, id); cache.current.set(id, c) } return c }, [page])
  useEffect(() => { let u = ''; const c = full(chosen); urlOf(c).then((x) => { u = x; setView({ id: chosen, url: x }) }); return () => { setTimeout(() => URL.revokeObjectURL(u), 600) } }, [chosen, full])
  const rotate = () => { const c = document.createElement('canvas'); c.width = page.height; c.height = page.width; const x = c.getContext('2d')!; x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(page, 0, 0); setPage(c) }
  const name = useMemo(stamp, [])
  const jpg = () => new Promise<Blob>((r) => full(chosen).toBlob((b) => r(b!), 'image/jpeg', 0.88))
  const act = async (kind: 'pdf' | 'jpg' | 'use') => {
    setSaving(kind)
    const all = [...pages, full(chosen)]
    if (kind === 'pdf') save(await toPdfPages(all), name + '.pdf')
    if (kind === 'jpg') save(await jpg(), name + '.jpg')
    if (kind === 'use') onUse(new File([await toPdfPages(all)], name + '.pdf', { type: 'application/pdf' }))
    setSaving('')
  }
  return (
    <div className="flt">
      <div className="flt__stage">
        <AnimatePresence mode="popLayout" initial={false}>
          {view && <motion.img key={view.url} src={view.url} alt="Your scanned page" className="flt__page"
            initial={reduce ? { opacity: 0 } : { opacity: 0, filter: 'blur(6px)' }} animate={{ opacity: 1, filter: 'blur(0px)', transition: { duration: 0.25 } }} exit={{ opacity: 0, transition: { duration: 0.2 } }} />}
        </AnimatePresence>
        <button className="scan__round flt__rotate" onClick={rotate} aria-label="Turn the page a quarter turn"><RotateCw size={20} /></button>
      </div>
      {pages.length > 0 && <p className="flt__pages">Page {pages.length + 1} of {pages.length + 1}. The PDF will have all {pages.length + 1} pages.</p>}
      <p className="flt__why"><b>Suggested: {FILTERS.find((f) => f.id === pick.id)!.name}.</b> {pick.why}</p>
      <div className="flt__list" role="radiogroup" aria-label="Filter">
        {FILTERS.map((f) => (
          <button key={f.id} role="radio" aria-checked={chosen === f.id} className="flt__opt" onClick={() => setChosen(f.id)}>
            <span className="flt__thumb">{thumbs[f.id] && <img src={thumbs[f.id]} alt="" />}{chosen === f.id && <motion.i layoutId="flt-ring" className="flt__ring" transition={{ type: 'spring', duration: 0.35, bounce: 0.15 }} />}</span>
            <span className="flt__name">{f.name}</span>
            {f.id === pick.id && <span className="flt__tag">Suggested</span>}
          </button>
        ))}
      </div>
      <div className="scan__acts">
        <button className="btn ghost" onClick={() => onAddPage(full(chosen))} disabled={!!saving}><Plus size={18} /> Add page</button>
        <button className="btn ghost" onClick={() => act('jpg')} disabled={!!saving}><ImageIcon size={18} /> Save JPG</button>
        <button className="btn ghost" onClick={() => act('pdf')} disabled={!!saving}><FileDown size={18} /> {pages.length ? `Save ${pages.length + 1}-page PDF` : 'Save PDF'}</button>
        <button className="btn" onClick={() => act('use')} disabled={!!saving}>{saving === 'use' ? 'Opening…' : <>See tools for it <ArrowRight size={18} /></>}</button>
      </div>
    </div>
  )
}
