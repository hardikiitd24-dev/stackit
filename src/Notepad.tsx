import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { TOOLS, type Cat } from './data'
import type { Pad as PadT, PadPage } from './three/Pad'

// The services notepad. A real pad in WebGL: pages bend and curl as they turn.
// Pages turn only while you scroll or swipe over the pad itself; at the first
// or last page the page carries on scrolling. When you stop, it settles on the
// nearest page. Buttons, arrow keys and the page list do the same.

const PAGES: { title: string; note: string; cats: Cat[]; hand: string }[] = [
  { title: 'Convert to and from PDF', note: 'Word, Excel, PowerPoint, photos, text and web pages to PDF, and editable files back out.', cats: ['to-pdf', 'from-pdf'], hand: 'same layout, every device' },
  { title: 'Word, slides and sheets', note: 'Old formats to new, handouts and notes from decks, CSV and JSON, cleaner tables.', cats: ['word', 'slides', 'sheets'], hand: 'pick the handout you need' },
  { title: 'Pages in order', note: 'Merge, split, extract, reorder, rotate, crop. Then fix, resize and print.', cats: ['organize', 'fix'], hand: 'three files, one PDF' },
  { title: 'Make it smaller', note: 'Compress PDFs and photos to the exact size a form asks for, one or a hundred.', cats: ['optimize', 'limit'], hand: 'fits the 2 MB form' },
  { title: 'Edit, fill and sign', note: 'Add text and images, highlight, number pages, fill forms, sign, flatten.', cats: ['edit', 'sign'], hand: 'no printer needed' },
  { title: 'Ready to share', note: 'Passwords, permanent redaction, metadata removal, side-by-side compare.', cats: ['secure'], hand: 'hide the account number' },
  { title: 'Photos and scans', note: 'Phone photos of paper to clean PDFs, searchable text, every image format.', cats: ['scan', 'image', 'photo'], hand: 'from a photo to a clean page' },
  { title: 'Text and packages', note: 'Count, compare and clean text. Zip, unzip and rename files in bulk.', cats: ['text', 'package'], hand: 'twelve files, one attachment' },
  { title: 'Read it faster', note: 'Summaries, answers with page references, translation that keeps the layout.', cats: ['read'], hand: 'the gist in three lines' },
]

const DATA: PadPage[] = PAGES.map((p) => {
  const tools = TOOLS.filter((t) => p.cats.includes(t.cat)).map((t) => t.name)
  return { title: p.title, note: p.note, tools: tools.slice(0, 6), more: Math.max(0, tools.length - 6), hand: p.hand }
})

const PX_PER_PAGE = 460

export function Notepad() {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pad = useRef<PadT | null>(null)
  const pos = useRef(0)
  const [page, setPage] = useState(0)
  const [failed, setFailed] = useState(false)
  const N = DATA.length

  const set = (v: number) => {
    pos.current = Math.min(N - 1, Math.max(0, v))
    pad.current?.setProgress(pos.current)
    const r = Math.round(pos.current)
    setPage((p) => (p === r ? p : r))
  }

  useEffect(() => {
    let alive = true
    let io: IntersectionObserver | undefined
    let ro: ResizeObserver | undefined
    Promise.all([
      document.fonts.load('700 66px "Funnel Display"'),
      document.fonts.load('400 30px "Funnel Sans"'),
      document.fonts.load('600 30px "Funnel Sans"'),
      document.fonts.load('700 44px Caveat'),
      import('./three/Pad'),
    ]).then(([, , , , mod]) => {
      if (!alive || !canvas.current) return
      try {
        const p = new mod.Pad(canvas.current, DATA)
        pad.current = p
        io = new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? p.start() : p.stop()))
        io.observe(canvas.current)
        ro = new ResizeObserver(() => p.resize())
        ro.observe(canvas.current)
      } catch {
        setFailed(true)
      }
    }).catch(() => setFailed(true))
    return () => { alive = false; io?.disconnect(); ro?.disconnect(); pad.current?.dispose(); pad.current = null }
  }, [])

  // wheel and swipe, only over the pad
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    let idle = 0
    const settle = () => { window.clearTimeout(idle); idle = window.setTimeout(() => set(Math.round(pos.current)), 140) }
    const canTurn = (dy: number) => (dy > 0 ? pos.current < N - 1 - 0.001 : pos.current > 0.001)
    const wheel = (e: WheelEvent) => {
      const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY
      if (!canTurn(dy)) return // let the page scroll on
      e.preventDefault()
      set(pos.current + dy / PX_PER_PAGE)
      settle()
    }
    let y0 = 0
    const tstart = (e: TouchEvent) => { y0 = e.touches[0].clientY }
    const tmove = (e: TouchEvent) => {
      const y = e.touches[0].clientY
      const dy = (y0 - y) * 2.2
      if (!canTurn(dy)) return
      e.preventDefault()
      y0 = y
      set(pos.current + dy / PX_PER_PAGE)
    }
    const tend = () => set(Math.round(pos.current))
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('touchstart', tstart, { passive: true })
    el.addEventListener('touchmove', tmove, { passive: false })
    el.addEventListener('touchend', tend)
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', tstart); el.removeEventListener('touchmove', tmove); el.removeEventListener('touchend', tend); window.clearTimeout(idle) }
  }, [N])

  const go = (i: number) => set(i)

  return (
    <section className="padsec" id="services">
      <div className="padsec__copy">
        <h2>Everything it can do</h2>
        <p className="padsec__hint">Scroll over the pad to turn the pages.</p>
        <ol className="padsec__list">
          {PAGES.map((p, i) => (
            <li key={i}><button className={i === page ? 'is-on' : ''} aria-current={i === page ? 'page' : undefined} onClick={() => go(i)}>{p.title}</button></li>
          ))}
        </ol>
        <div className="padsec__nav">
          <button className="iconbtn" onClick={() => go(page - 1)} disabled={page === 0} aria-label="Previous page"><ArrowLeft size={18} /></button>
          <span>{page + 1} of {N}</span>
          <button className="iconbtn" onClick={() => go(page + 1)} disabled={page === N - 1} aria-label="Next page"><ArrowRight size={18} /></button>
        </div>
      </div>
      <div className="padsec__pad" ref={wrap} tabIndex={0} aria-label={`Notepad, page ${page + 1} of ${N}: ${PAGES[page].title}`}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(page + 1) } if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(page - 1) } }}>
        {failed ? (
          <div className="padsec__flat">
            <h3>{PAGES[page].title}</h3>
            <p>{PAGES[page].note}</p>
            <ul>{DATA[page].tools.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        ) : (
          <canvas ref={canvas} className="padsec__gl" />
        )}
      </div>
    </section>
  )
}
