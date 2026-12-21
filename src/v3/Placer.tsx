// Point at the page: tap to put text, a note or a checkbox there; drag to draw a box, a highlight or a field;
// draw freehand with the pen. Gives the tool its "marks" (see engine/markup.ts): places as fractions of the page.
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Undo2, X } from 'lucide-react'
import type { MarkKind } from '../engine/types'
import { loadEngine } from './Runner'

type Mark = { t: MarkKind; page: number; x: number; y: number; w?: number; h?: number; text?: string; size?: number; color?: string; bold?: boolean; file?: number; points?: [number, number][]; name?: string }
const LABEL: Record<MarkKind, string> = {
  text: 'Text', image: 'Picture', box: 'White box', highlight: 'Highlight', underline: 'Underline', strike: 'Cross out',
  note: 'Note', ink: 'Pen', 'field-text': 'Text field', 'field-date': 'Date field', 'field-check': 'Checkbox',
}
const DRAG: MarkKind[] = ['box', 'highlight', 'underline', 'strike', 'field-text', 'field-date', 'image']
const TAP: MarkKind[] = ['text', 'note', 'field-check', 'image']
const COLOR: Partial<Record<MarkKind, string>> = { highlight: '#ffdb33', underline: '#d9381e', strike: '#d9381e', ink: '#2f5fb3', note: '#ffd23f' }
const INK = ['#111111', '#d9381e', '#2f5fb3', '#1f7a4d']

export function Placer({ pdf, kinds, pictures, value, set }: { pdf: File; kinds: MarkKind[]; pictures: File[]; value: string; set: (v: string) => void }) {
  const [pages, setPages] = useState<string[]>([]), [count, setCount] = useState(0), [at, setAt] = useState(0)
  const [mode, setMode] = useState<MarkKind>(kinds[0]), [text, setText] = useState(''), [size, setSize] = useState(14), [color, setColor] = useState(INK[0])
  const [pic, setPic] = useState(1), [live, setLive] = useState<Mark | null>(null)
  const marks: Mark[] = (() => { try { return JSON.parse(value || '[]') } catch { return [] } })()
  const put = (ms: Mark[]) => set(JSON.stringify(ms))
  const box = useRef<HTMLDivElement>(null), start = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => { // page pictures, drawn here by the engine
    let on = true; setPages([])
    loadEngine().then(async (e) => {
      const pv = await e.previewOf({ name: pdf.name, type: pdf.type, bytes: new Uint8Array(await pdf.arrayBuffer()) }, 60, 900)
      if (on) { setPages(pv.pages.map((p) => URL.createObjectURL(new Blob([p as BlobPart], { type: 'image/jpeg' })))); setCount(pv.count) }
    })
    return () => { on = false }
  }, [pdf])
  useEffect(() => () => pages.forEach(URL.revokeObjectURL), [pages])

  const frac = (ev: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) } }
  const page = at + 1, scale = () => (box.current?.clientWidth ?? 600) / 595 // points to screen pixels, close enough for a preview
  const needsText = mode === 'text' || mode === 'note'
  const down = (ev: React.PointerEvent) => {
    if (needsText && !text.trim()) return
    (ev.target as Element).setPointerCapture?.(ev.pointerId); const p = frac(ev); start.current = p
    if (mode === 'ink') setLive({ t: 'ink', page, x: 0, y: 0, points: [[p.x, p.y]], color, size: 2 })
  }
  const move = (ev: React.PointerEvent) => {
    const s = start.current; if (!s) return; const p = frac(ev)
    if (mode === 'ink') setLive((m) => (m ? { ...m, points: [...m.points!, [p.x, p.y]] } : m))
    else if (DRAG.includes(mode)) setLive(rect(mode, s, p))
  }
  const up = (ev: React.PointerEvent) => {
    const s = start.current; start.current = null; if (!s) return; const p = frac(ev), moved = Math.hypot(p.x - s.x, p.y - s.y) > 0.01
    let m: Mark | null = null
    if (mode === 'ink') m = live && live.points!.length > 1 ? live : null
    else if (moved && DRAG.includes(mode)) m = rect(mode, s, p)
    else if (!moved && TAP.includes(mode)) m = mode === 'field-check' ? { t: mode, page, x: s.x, y: s.y } : mode === 'image' ? { t: 'image', page, x: s.x, y: s.y, w: 0.25, file: pic } : { t: mode, page, x: s.x, y: s.y, text: text.trim(), size, color: mode === 'text' ? color : undefined }
    else if (!moved) m = rect(mode, { x: s.x - 0.1, y: s.y - 0.012 }, { x: s.x + 0.1, y: s.y + 0.012 }) // a tap on a drag tool: a small default box
    setLive(null); if (m) put([...marks, m])
  }
  const rect = (t: MarkKind, a: { x: number; y: number }, b: { x: number; y: number }): Mark => ({
    t, page, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), color: COLOR[t], ...(t === 'image' ? { file: pic } : {}),
  })
  const here = [...marks.map((m, i) => ({ m, i })), ...(live ? [{ m: live, i: -1 }] : [])].filter(({ m }) => m.page === page)

  return (
    <div className="pl">
      <div className="pl__tools" role="toolbar" aria-label="What to add">
        {kinds.map((k) => <button key={k} className={`chip${mode === k ? ' is-on' : ''}`} aria-pressed={mode === k} onClick={() => setMode(k)}>{LABEL[k]}</button>)}
      </div>
      {needsText && <div className="pl__row">
        <input className="pl__text" value={text} onChange={(e) => setText(e.target.value)} placeholder={mode === 'note' ? 'Write the note, then tap the page' : 'Type the text, then tap the page'} />
        {mode === 'text' && <><label className="pl__size">Size <input type="number" min={6} max={72} value={size} onChange={(e) => setSize(+e.target.value || 14)} /></label>
          {INK.map((c) => <button key={c} className={`pl__dot${color === c ? ' is-on' : ''}`} style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => setColor(c)} />)}</>}
      </div>}
      {mode === 'image' && (pictures.length ? pictures.length > 1 && <div className="pl__row">
        <select value={pic} onChange={(e) => setPic(+e.target.value)}>{pictures.map((f, i) => <option key={f.name + i} value={i + 1}>{f.name}</option>)}</select></div>
        : <p className="pl__hint">Add a JPG or PNG along with the PDF to place it.</p>)}
      <p className="pl__hint">{needsText ? 'Tap where it should go.' : mode === 'ink' ? 'Draw on the page.' : mode === 'field-check' ? 'Tap where each checkbox goes.' : mode === 'image' ? 'Tap, or drag the size you want.' : 'Drag over the area.'}</p>

      <div className="pl__page">
        {pages[at] ? <div ref={box} className="pl__sheet" onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ touchAction: 'none' }}>
          <img src={pages[at]} alt={`Page ${page}`} draggable={false} />
          {here.map(({ m, i }) => <MarkView key={i} m={m} k={scale()} onRemove={i >= 0 ? () => put(marks.filter((_, j) => j !== i)) : undefined} />)}
        </div> : <div className="pv pv--wait">Getting the pages ready…</div>}
      </div>
      <div className="pl__nav">
        <button className="btn sm ghost" disabled={at === 0} onClick={() => setAt(at - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <span>Page {page} of {count || '…'}{pages.length < count ? ` (first ${pages.length} shown)` : ''}</span>
        <button className="btn sm ghost" disabled={at >= pages.length - 1} onClick={() => setAt(at + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
        <span className="pl__count">{marks.length ? `${marks.length} added` : 'Nothing added yet'}</span>
        <button className="btn sm ghost" disabled={!marks.length} onClick={() => put(marks.slice(0, -1))}><Undo2 size={15} /> Undo</button>
      </div>
    </div>
  )
}

function MarkView({ m, k, onRemove }: { m: Mark; k: number; onRemove?: () => void }) {
  const pos = { left: `${m.x * 100}%`, top: `${m.y * 100}%` }
  const del = onRemove && <button className="pl__x" aria-label="Remove" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onRemove() }}><X size={12} /></button>
  if (m.t === 'ink') return <svg className="pl__ink" viewBox="0 0 1 1" preserveAspectRatio="none"><polyline points={m.points!.map((p) => p.join(',')).join(' ')} fill="none" stroke={m.color} strokeWidth={0.004} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2.5 }} /></svg>
  if (m.t === 'text') return <div className="pl__m pl__m--text" style={{ ...pos, fontSize: (m.size ?? 14) * k, color: m.color }}>{m.text}{del}</div>
  if (m.t === 'note') return <div className="pl__m pl__m--note" style={pos} title={m.text}>✎{del}</div>
  if (m.t === 'field-check') return <div className="pl__m pl__m--check" style={{ ...pos, width: 18 * k, height: 18 * k }}>{del}</div>
  const cls = { box: 'box', highlight: 'hl', underline: 'ul', strike: 'st', 'field-text': 'field', 'field-date': 'field', image: 'pic' }[m.t as string] ?? 'box'
  return <div className={`pl__m pl__m--${cls}`} style={{ ...pos, width: `${(m.w ?? 0.25) * 100}%`, height: m.h != null ? `${m.h * 100}%` : `${(m.w ?? 0.25) * 70}%` }}>{m.t === 'field-date' ? 'Date' : m.t === 'image' ? 'Picture' : ''}{del}</div>
}
