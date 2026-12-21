import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { CATS, FAMILIES, KINDS, SAMPLES, TOOLS, loadHistory, prettySize, saveHistory, suggest, type Family, type Pick, type Tool } from '../data'
import { read, sampleReading, type Reading } from './read'
import { samplePage, toJpeg } from './doc'
import type { Intake3D } from './Intake3D'

const EASE = [0.23, 1, 0.32, 1] as const
type Run = 'idle' | 'busy' | 'done'

export default function App() {
  const [files, setFiles] = useState<Reading[]>([])
  const [sample, setSample] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [over, setOver] = useState(false)
  const [history, setHistory] = useState(loadHistory)
  const intake = useRef<Intake3D | null>(null)
  const demo = useRef<HTMLElement>(null)

  const [prefer, setPrefer] = useState<string | null>(null)
  const [catQ, setCatQ] = useState('')
  const toolPick = useRef<HTMLInputElement>(null)
  const pending = useRef<Tool | null>(null)
  const take = useCallback(async (list: FileList | null, label: string | null = null, tool: string | null = null) => {
    let got: Reading[] = []
    if (label) got = SAMPLES.find((s) => s.label === label)!.files.map((f, i) => sampleReading(f, i))
    else if (list?.length) { setReading(true); got = await Promise.all([...list].slice(0, 12).map(read)) }
    if (!got.length) return
    setPrefer(tool)
    setSample(label)
    setFiles(got)
    setReading(false)
    intake.current?.setPage(got[0].thumbs[0], true)
    // let the page land in the glass, then bring the reading into view, unless they are already scrolling
    let moved = false
    const mark = () => { moved = true }
    addEventListener('wheel', mark, { once: true, passive: true }); addEventListener('touchmove', mark, { once: true, passive: true })
    const y0 = scrollY
    window.setTimeout(() => {
      removeEventListener('wheel', mark); removeEventListener('touchmove', mark)
      if (moved || Math.abs(scrollY - y0) > 40) return
      demo.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    }, 1100)
  }, [])

  // the whole window takes a drop
  useEffect(() => {
    let depth = 0
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(true); intake.current?.setHover(true) } }
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) { setOver(false); intake.current?.setHover(false) } }
    const overH = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => { e.preventDefault(); depth = 0; setOver(false); intake.current?.setHover(false); take(e.dataTransfer?.files ?? null) }
    addEventListener('dragenter', enter); addEventListener('dragleave', leave); addEventListener('dragover', overH); addEventListener('drop', drop)
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragleave', leave); removeEventListener('dragover', overH); removeEventListener('drop', drop) }
  }, [take])

  // a tool in the list: use the file already open if the tool takes it, otherwise ask for one of the right type
  const openTool = (t: Tool) => {
    const f = files[0]
    if (f?.kind && t.from.includes(f.kind)) {
      setPrefer(null); requestAnimationFrame(() => setPrefer(t.id))
      demo.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
      return
    }
    pending.current = t
    const input = toolPick.current!
    input.accept = t.from.flatMap((k) => KINDS[k].ext.map((e) => '.' + e)).join(',')
    input.value = ''
    input.click()
  }

  const record = (kind: string, id: string) => {
    const h = { ...history, [`${kind}:${id}`]: (history[`${kind}:${id}`] ?? 0) + 1 }
    setHistory(h); saveHistory(h)
  }

  return (
    <>
      <Nav />
      <main>
        <Opening intake={intake} take={take} reading={reading} openTool={openTool} showAll={(q) => { setCatQ(q); document.getElementById('tools')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }) }} />
        <TryIt anchor={demo} files={files} sample={sample} prefer={prefer} history={history} record={record} take={take} clear={() => { setFiles([]); setSample(null); intake.current?.setPage(null) }} />
        <PortalMatch file={files[0] ?? null} />
        <Catalogue openTool={openTool} q={catQ} setQ={setCatQ} />
        <Closing take={take} over={over} />
      </main>
      <Footer />
      <input ref={toolPick} type="file" multiple hidden onChange={(e) => { const t = pending.current; if (e.target.files?.length && t) take(e.target.files, null, t.id) }} />
      <AnimatePresence>
        {over && (
          <motion.div className="v-veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
            <span>Release to read it in your browser</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

/* ------------------------------------------------------------ nav */
function Mark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="7" y="2.5" width="10" height="11" rx="2" fill="currentColor" opacity=".92" />
      <path d="M3.5 13.5v4a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M3.5 13.5h5l1.2 2h4.6l1.2-2h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function Nav() {
  return (
    <header className="v-nav">
      <a href="#top" rel="home" className="v-brand"><Mark />DocDrop</a>
      <nav className="v-links" aria-label="Sections">
        <a href="#try">Samples</a>
        <a href="#portal">Upload rules</a>
        <a href="#tools">All {TOOLS.length} tools</a>
      </nav>
      <a href="#top" className="v-navcta">Choose a file</a>
    </header>
  )
}

/* ------------------------------------------------------------ opening */
function Opening({ intake, take, reading, openTool, showAll }: { intake: React.MutableRefObject<Intake3D | null>; take: (l: FileList | null, s?: string | null) => void; reading: boolean; openTool: (t: Tool) => void; showAll: (q: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [ready, setReady] = useState(false)
  const reduce = useReducedMotion()
  useEffect(() => {
    let io: IntersectionObserver | undefined, ro: ResizeObserver | undefined, alive = true
    import('./Intake3D').then(({ Intake3D }) => {
      if (!alive || !canvas.current) return
      try {
        const x = new Intake3D(canvas.current); intake.current = x
        io = new IntersectionObserver(([e]) => (e.isIntersecting ? x.start() : x.stop())); io.observe(canvas.current)
        ro = new ResizeObserver(() => x.resize()); ro.observe(canvas.current)
        requestAnimationFrame(() => setReady(true))
      } catch { /* no WebGL: the poster stays */ }
    })
    return () => { alive = false; io?.disconnect(); ro?.disconnect(); intake.current?.dispose(); intake.current = null }
  }, [intake])
  const words = ['Drop a file to see', 'what you can do with it']
  return (
    <section className="v-open" id="top">
      <div className="v-open__stage">
        <img className="v-open__poster" src={`${import.meta.env.BASE_URL}intake-poster.jpg`} alt="" aria-hidden data-hide={ready || undefined} />
        <canvas ref={canvas} className="v-open__gl" data-ready={ready || undefined} aria-label="A slab of glass lit from behind, holding a page" role="img"
          onClick={() => input.current?.click()} onPointerEnter={() => intake.current?.setHover(true)} onPointerLeave={() => intake.current?.setHover(false)} />
      </div>
      <h1 className="v-title" aria-label={words.join(' ')}>
        {words.map((w, i) => (
          <motion.span key={w} aria-hidden initial={reduce ? false : { opacity: 0, y: 24, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ delay: 0.1 + i * 0.11, duration: 0.6, ease: EASE }}>{w}</motion.span>
        ))}
      </h1>
      <motion.p className="v-context" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.22, duration: 0.5, ease: EASE }}>
        PDFs, Word files, slides, sheets and phone photos, read in your browser. The likeliest jobs are listed first, with what each one will produce.
      </motion.p>
      <motion.div className="v-action" initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.26, duration: 0.45, ease: EASE }}>
        <button type="button" className="ts-button" onClick={() => input.current?.click()} disabled={reading}>{reading ? 'Reading…' : 'Choose a file'}</button>
        <input ref={input} type="file" multiple hidden onChange={(e) => take(e.target.files)} />
        <button className="v-secondary" onClick={() => take(null, 'Scanned PDF')}>Try a sample file</button>
        <ToolFinder openTool={openTool} showAll={showAll} />
      </motion.div>
    </section>
  )
}

/* ------------------------------------------------------------ try it: the reading */
function outcome(t: Tool, f: Reading, files: Reading[]): string {
  const mb = f.size / 1048576
  switch (t.id) {
    case 'compress': return `${prettySize(f.size)} to about ${prettySize(f.size * (mb > 8 ? 0.14 : 0.32))}`
    case 'compress-target': return mb > 2 ? `Under 2 MB, from ${prettySize(f.size)}` : 'Already under 2 MB'
    case 'ocr': return f.hasText === false || f.scanned ? `${f.pages ?? 'All'} scanned page${f.pages === 1 ? '' : 's'} become searchable text` : 'Text layer already present'
    case 'merge': return files.length > 1 ? `${files.length} files into 1 PDF, ${files.reduce((n, x) => n + (x.pages ?? 1), 0)} pages` : 'Add more PDFs to join them into one'
    case 'split': return f.pages ? `${f.pages} pages, pick the ranges` : 'Pick the ranges'
    case 'pdf-word': return f.hasText === false || f.scanned ? 'Reads the scanned text, then makes a Word file' : 'An editable Word file, same layout'
    case 'word-pdf': return `${f.pages ?? 'Same'} page${f.pages === 1 ? '' : 's'}, fonts kept, opens anywhere`
    case 'heic-jpg': return 'JPG that opens on any computer or form'
    case 'img-compress': return f.width ? `${f.width}×${f.height}, about ${prettySize(f.size * 0.25)}` : `About ${prettySize(f.size * 0.25)}`
    case 'img-pdf': return `${files.length} image${files.length > 1 ? 's' : ''} into one PDF`
    case 'page-size': return f.pageSize && f.pageSize !== 'A4' ? `${f.pageSize} to A4` : 'A4 or Letter'
    default: return t.desc
  }
}

function describe(f: Reading, n: number) {
  if (n > 1) return `${n} files, ${prettySize(f.size)} and more`
  const kind = f.kind === 'heic' || f.kind === 'image' ? 'photo' : f.kind === 'ppt' ? 'slide deck' : f.kind === 'excel' ? 'spreadsheet' : f.kind === 'word' ? 'Word file' : 'PDF'
  if (f.scanned || f.hasText === false) return `A ${f.pages ?? 1}-page scan with no text layer`
  if (f.width) return `A ${f.width} × ${f.height} ${kind}, ${prettySize(f.size)}`
  if (f.pages) return `A ${f.pages}-page ${kind}, ${prettySize(f.size)}`
  return `A ${prettySize(f.size)} ${kind}`
}

function TryIt({ anchor, files, sample, prefer, history, record, take, clear }: { anchor: React.Ref<HTMLElement>; files: Reading[]; sample: string | null; prefer: string | null; history: Record<string, number>; record: (k: string, id: string) => void; take: (l: FileList | null, s?: string | null) => void; clear: () => void }) {
  const f = files[0]
  const picks: Pick[] = useMemo(() => (f ? suggest(files, history) : []), [files]) // ranked once per drop
  const [chosen, setChosen] = useState<string | null>(null)
  const [run, setRun] = useState<Run>('idle')
  const [more, setMore] = useState(false)
  useEffect(() => { setChosen(prefer); setRun('idle'); setMore(false) }, [files, prefer])
  const lead: Pick | undefined = chosen ? picks.find((p) => p.tool.id === chosen) ?? (TOOLS.find((t) => t.id === chosen) && { tool: TOOLS.find((t) => t.id === chosen)!, score: 0, why: '' }) : undefined
  const ordered = lead ? [lead, ...picks.filter((p) => p.tool.id !== chosen)] : picks
  const shown = more ? ordered.slice(0, 9) : ordered.slice(0, 4)
  const go = () => { if (!f?.kind) return; record(f.kind, ordered[0].tool.id); setRun('busy'); window.setTimeout(() => setRun('done'), 1500) }

  const facts = f ? [
    f.kind ? KINDS[f.kind].label : 'Unknown type',
    files.length > 1 ? `${files.length} files, ${prettySize(files.reduce((n, x) => n + x.size, 0))}` : prettySize(f.size),
    f.pages ? `${f.pages} page${f.pages > 1 ? 's' : ''}` : null,
    f.pageSize,
    f.width ? `${f.width} × ${f.height} px` : null,
    f.hasText === true ? 'Has a text layer' : f.hasText === false || f.scanned ? 'Scanned, no text layer' : null,
    f.locked ? 'Password protected' : null,
  ].filter(Boolean) as string[] : []

  return (
    <section className="v-try" id="try" ref={anchor}>
      <div className="v-try__head">
        <h2>{f ? describe(f, files.length) : 'Drop a file to see its tools'}</h2>
        {f ? <p>{sample ? 'A sample file, read' : 'Read'} in your browser without uploading anything.</p> : <p>Drop any file on the page, or open a sample:</p>}
        {!f && (
          <div className="v-samples">
            {SAMPLES.map((s) => <button key={s.label} className="v-chip" onClick={() => take(null, s.label)}><span className={`v-tag v-tag--${s.files[0].kind}`}>{KINDS[s.files[0].kind!].tag}</span>{s.label}</button>)}
          </div>
        )}
      </div>
      <AnimatePresence mode="popLayout" initial={false}>
        {f && (
          <motion.div key={f.name + files.length} className="v-read" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE } }} exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE } }}>
            <div className="v-pages">
              <motion.div className="v-pages__main" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.45, ease: EASE }} style={{ ['--more' as string]: (f.pages ?? 1) > 1 || files.length > 1 ? 1 : 0 }}><img src={f.thumbs[0]} alt={`First page of ${f.name}`} /></motion.div>
              {f.thumbs.length > 1 && <div className="v-pages__rest">{f.thumbs.slice(1).map((t, i) => <img key={i} src={t} alt="" />)}</div>}
            </div>
            <div className="v-file">
              <div className="v-file__name"><strong>{files.length > 1 ? `${f.name} and ${files.length - 1} more` : f.name}</strong><button className="v-x" onClick={clear} aria-label="Remove"><X size={16} /></button></div>
              <ul className="v-facts">{facts.map((x, i) => <motion.li key={x} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.08 + [0, 0.03, 0.05, 0.06, 0.07, 0.08, 0.09][Math.min(i, 6)], duration: 0.22, ease: EASE }}>{x}</motion.li>)}</ul>
              {f.kind ? (
                <LayoutGroup>
                  <ol className="v-picks">
                    {shown.map((p, i) => (
                      <motion.li key={p.tool.id} layout className={`v-pick${i === 0 ? ' v-pick--top' : ''}`} initial={{ opacity: 0, y: i === 0 ? 14 : 6 }} animate={{ opacity: 1, y: 0 }} transition={{ layout: { type: 'spring', stiffness: 420, damping: 36 }, opacity: { delay: i === 0 ? 0.12 : 0.18 + Math.min(i, 3) * 0.025, duration: 0.25 }, y: { delay: i === 0 ? 0.12 : 0.18 + Math.min(i, 3) * 0.025, duration: i === 0 ? 0.4 : 0.3, ease: EASE } }}>
                        {i === 0 ? (<>
                          <div className="v-pick__text">
                            <strong>{run === 'done' ? `Ready: ${p.tool.name}` : p.tool.name}</strong>
                            <span className="v-pick__out">{outcome(p.tool, f, files)}</span>
                            {run === 'busy' && <span className="v-bar"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.4, ease: 'linear' }} /></span>}
                          </div>
                          <button className="v-run" onClick={go} disabled={run === 'busy'} data-done={run === 'done' || undefined}>{run === 'done' ? <><Check size={15} /> Done</> : run === 'busy' ? 'Running' : <>Run <ArrowRight size={15} /></>}</button>
                        </>) : (
                          <button className="v-pickrow" onClick={() => { setChosen(p.tool.id); setRun('idle') }} aria-label={`Move ${p.tool.name} to the top`}>
                            <span className="v-pick__text"><strong>{p.tool.name}</strong><span className="v-pick__out">{outcome(p.tool, f, files)}</span></span>
                            <ChevronRight size={18} className="v-pickrow__go" />
                          </button>
                        )}
                      </motion.li>
                    ))}
                  </ol>
                </LayoutGroup>
              ) : <p className="v-none">No tools match this file type yet. The full list is below.</p>}
              <div className="v-try__foot">
                {ordered.length > 4 && <button className="v-textbtn" onClick={() => setMore((m) => !m)}>{more ? 'Show fewer' : `Show ${ordered.length - 4} more`} <ChevronDown size={14} style={{ rotate: more ? '180deg' : '0deg' }} /></button>}
                {run === 'done' && <span className="v-note">Draft: this result is simulated, conversion is not connected yet</span>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

/* ------------------------------------------------------------ portal match */
type Rule = { id: string; label: string; ok: boolean; now: string; fix: string; to: string }
function parseRules(text: string, f: Reading): Rule[] {
  const t = text.toLowerCase()
  const out: Rule[] = []
  const formats = [...new Set((t.match(/\b(pdf|docx?|jpe?g|png)\b/g) ?? []).map((x) => (x.startsWith('jp') ? 'jpg' : x.startsWith('doc') ? 'docx' : x)))]
  const ext = (f.name.split('.').pop() ?? '').toLowerCase().replace('jpeg', 'jpg').replace(/^doc$/, 'docx')
  if (formats.length) {
    const ok = formats.includes(ext)
    out.push({ id: 'fmt', label: `${formats.map((x) => x.toUpperCase()).join(' or ')} only`, ok, now: ext.toUpperCase() || 'Unknown', fix: ok ? 'Already fine' : `Convert to ${formats[0].toUpperCase()}`, to: formats[0].toUpperCase() })
  }
  const m = t.match(/(\d+(?:\.\d+)?)\s*(kb|mb)/)
  if (m) {
    const lim = parseFloat(m[1]) * (m[2] === 'mb' ? 1048576 : 1024)
    const ok = f.size <= lim
    out.push({ id: 'size', label: `Max ${m[1]} ${m[2].toUpperCase()}`, ok, now: prettySize(f.size), fix: ok ? 'Already fine' : `Compress to under ${m[1]} ${m[2].toUpperCase()}`, to: prettySize(lim * 0.82) })
  }
  const page = t.match(/\b(a4|letter)\b/)
  if (page) {
    const want = page[1] === 'a4' ? 'A4' : 'Letter'
    const ok = !f.pageSize || f.pageSize === want
    out.push({ id: 'page', label: `${want} pages`, ok, now: f.pageSize ?? 'Not a page', fix: ok ? 'Already fine' : `Resize pages to ${want}`, to: want })
  }
  const px = t.match(/(\d{2,4})\s*[x×]\s*(\d{2,4})/)
  if (px) {
    const ok = f.width === +px[1] && f.height === +px[2]
    out.push({ id: 'px', label: `${px[1]} × ${px[2]} px`, ok, now: f.width ? `${f.width} × ${f.height}` : 'Not a photo', fix: ok ? 'Already fine' : `Crop and resize to ${px[1]} × ${px[2]}`, to: `${px[1]} × ${px[2]}` })
  }
  return out
}
const VERB: Record<string, string> = { fmt: 'Convert', size: 'Compress', page: 'Resize', px: 'Crop' }
const WRONG: Record<string, string> = { fmt: 'Wrong format', size: 'Too large', page: 'Wrong page size', px: 'Wrong dimensions' }
const DONE: Record<string, string> = { fmt: 'Converted', size: 'Compressed', page: 'Resized', px: 'Cropped' }
const RULE_EXAMPLES = ['University portal: PDF only, max 2 MB, A4', 'Visa photo: JPG, max 240 KB, 600 x 600 px', 'Job site: PDF or DOCX, max 5 MB']
const DEMO_FILE: Reading = { name: 'Transcript.docx', size: 4_400_000, kind: 'word', pages: 3, pageSize: 'Letter', thumbs: [] }

function PortalMatch({ file }: { file: Reading | null }) {
  const [text, setText] = useState(RULE_EXAMPLES[0])
  const [fixed, setFixed] = useState(0)
  const f = file ?? DEMO_FILE
  const rules = parseRules(text, f)
  const bad = rules.filter((r) => !r.ok)
  const timers = useRef<number[]>([])
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = [] }
  useEffect(() => { clearTimers(); setFixed(0) }, [text, file])
  useEffect(() => clearTimers, [])
  const fixAll = () => { clearTimers(); timers.current = bad.map((_, i) => window.setTimeout(() => setFixed(i + 1), 320 * (i + 1))) }
  const allOk = bad.length === 0 || fixed >= bad.length
  const thumb = useMemo(() => f.thumbs[0] ?? toJpeg(samplePage(f.name, f.kind), 160), [f])
  const portal = /:/.test(text) ? text.split(':')[0].trim().toLowerCase() : ''
  const verbs = [...new Set(bad.slice(fixed).map((r) => VERB[r.id]))]
  const fixLabel = verbs.length ? verbs.map((v, i) => (i ? v.toLowerCase() : v)).join(verbs.length > 2 ? ', ' : ' and ') : 'Fix'
  const status = (r: Rule, i: number) => r.ok ? 'ok' : fixed >= bad.indexOf(r) + 1 ? 'fixed' : 'bad'
  const after = { name: f.name, size: f.size, page: f.pageSize as string | undefined }
  for (const r of rules) if (!r.ok) {
    if (r.id === 'fmt') after.name = f.name.replace(/\.[^.]+$/, '.' + r.to.toLowerCase())
    if (r.id === 'size') after.size = Math.min(f.size, parseFloat(text.toLowerCase().match(/(\d+(?:\.\d+)?)\s*(kb|mb)/)![1]) * (/mb/.test(text.toLowerCase()) ? 1048576 : 1024) * 0.82)
    if (r.id === 'page') after.page = r.to
  }
  return (
    <section className="v-portal" id="portal">
      <div className="v-portal__head">
        <h2>Check your file against the upload rules</h2>
        <p>Paste the rules from the form you're uploading to, and {file ? 'your file' : 'the sample file'} is checked against each one.</p>
      </div>
      <div className="v-portal__in">
        <label htmlFor="rules" className="v-label">Rules from the form</label>
        <textarea id="rules" value={text} onChange={(e) => setText(e.target.value)} rows={1} spellCheck={false} />
        <div className="v-portal__ex"><span>Examples</span>{RULE_EXAMPLES.map((x) => <button key={x} className="v-textbtn" onClick={() => setText(x)}>{x.split(':')[0]}</button>)}</div>
      </div>
      <div className="v-flow">
        {rules.length === 0 ? <p className="v-none">No rules found. Paste something like "PDF only, max 2 MB".</p> : (
          <>
            <ol className="v-flow__rows">
              {rules.map((r, i) => {
                const st = status(r, i)
                return (
                  <li key={r.id} className="v-flow__row" data-st={st}>
                    <strong className="v-flow__rule">{r.label}</strong>
                    <span className="v-flow__check"><span className="v-rule__mark">{st === 'bad' ? '!' : <Check size={13} strokeWidth={3} />}</span>{st === 'ok' ? 'Passes' : st === 'fixed' ? DONE[r.id] : WRONG[r.id]}</span>
                    <span className="v-flow__val">{st === 'fixed' ? <><s>{r.now}</s><b>{r.to}</b></> : <b>{r.now}</b>}</span>
                  </li>
                )
              })}
            </ol>
            <div className="v-flow__file">
              <img src={thumb} alt="" />
              <div className="v-flow__meta"><em>Now</em><strong>{f.name}</strong><span>{prettySize(f.size)}{f.pageSize ? `, ${f.pageSize}` : ''}{!file ? ', sample' : ''}</span></div>
              <ArrowRight size={18} className="v-flow__arrow" />
              <div className="v-flow__meta" data-ready={allOk || undefined}><em>{allOk ? 'Fixed' : 'After fixes'}</em><strong>{after.name}</strong><span>{prettySize(after.size)}{after.page ? `, ${after.page}` : ''}</span></div>
              <button className="v-fix" data-ok={allOk || undefined} onClick={fixAll} disabled={allOk}>
                {allOk ? <><Check size={16} /> {portal ? `Ready for the ${portal}` : 'Ready to upload'}</> : fixLabel}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ tool search */
// every word must hit somewhere; names count most, then file types, then descriptions
function score(t: Tool, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const name = t.name.toLowerCase(), desc = `${t.desc} ${t.out}`.toLowerCase()
  const kinds = t.from.flatMap((k) => [KINDS[k].tag, KINDS[k].label, ...KINDS[k].ext]).join(' ').toLowerCase()
  let total = 0
  for (const w of words) {
    const s = (name.startsWith(w) ? 5 : 0) + (name.includes(w) ? 3 : 0) + (kinds.includes(w) ? 2 : 0) + (desc.includes(w) ? 1 : 0)
    if (!s) return 0
    total += s
  }
  return total
}

function ToolFinder({ openTool, showAll }: { openTool: (t: Tool) => void; showAll: (q: string) => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const all = useMemo(() => (q.trim() ? TOOLS.map((t) => [t, score(t, q)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([t]) => t) : []), [q])
  const shown = all.slice(0, 6)
  useEffect(() => setAt(0), [q])
  const go = (t: Tool) => { setOpen(false); openTool(t) }
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAt((a) => Math.min(a + 1, shown.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter' && shown[at]) { e.preventDefault(); go(shown[at]) }
    else if (e.key === 'Escape') setOpen(false)
  }
  const show = open && q.trim().length > 0
  return (
    <div className="v-finder">
      <label className="v-search v-finder__field">
        <Search size={17} />
        <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={keys}
          placeholder={`Or search ${TOOLS.length} tools, like compress or sign`} aria-label="Search tools" role="combobox" aria-expanded={show} aria-controls="finder-list" aria-activedescendant={show && shown[at] ? `finder-${shown[at].id}` : undefined} />
        <kbd>/</kbd>
      </label>
      <AnimatePresence>
        {show && (
          <motion.div className="v-finder__pop" initial={{ opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.15, ease: EASE }}>
            {shown.length ? (
              <ul id="finder-list" role="listbox">
                {shown.map((t, i) => (
                  <li key={t.id} id={`finder-${t.id}`} role="option" aria-selected={i === at} data-at={i === at || undefined}
                    onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setAt(i)} onClick={() => go(t)}>
                    <span className={`v-tag v-tag--${t.from[0]}`}>{KINDS[t.from[0]].tag}</span>
                    <span className="v-finder__text"><strong>{t.name}</strong><span>{t.desc}</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="v-finder__none">No tool matches "{q}". Try compress, sign or merge.</p>}
            {all.length > shown.length && <button className="v-finder__all" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); showAll(q) }}>Show all {all.length} matches</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ------------------------------------------------------------ catalogue */
function Catalogue({ openTool, q, setQ }: { openTool: (t: Tool) => void; q: string; setQ: (q: string) => void }) {
  const [fam, setFam] = useState<Family | 'all'>('all')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') { e.preventDefault(); const top = document.querySelector<HTMLInputElement>('.v-finder input'); (top && top.getBoundingClientRect().bottom > 64 ? top : field.current)?.focus() } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  const match = (t: Tool) => !q.trim() || score(t, q) > 0
  const groups = CATS.filter((c) => fam === 'all' || c.family === fam).map((c) => ({ c, tools: TOOLS.filter((t) => t.cat === c.id && match(t)) })).filter((g) => g.tools.length)
  return (
    <section className="v-cat" id="tools">
      <div className="v-cat__head">
        <div className="v-cat__intro">
        <h2>All {TOOLS.length} tools</h2>
        <p>Every tool for PDFs, Office files and photos, grouped by job. Press / to search.</p>
        <label className="v-search"><Search size={17} /><input ref={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools" aria-label="Search tools" /><kbd>/</kbd></label>
        </div>
        <img className="v-cat__art" src={`${import.meta.env.BASE_URL}pile.jpg`} alt="A spreadsheet, a slide, a photo and a letter lying on a desk" width={1170} height={620} loading="lazy" />
      </div>
      <div className="v-fams" role="group" aria-label="Families">
        {[{ id: 'all' as const, name: 'All' }, ...FAMILIES].map((x) => <button key={x.id} className="v-fam" aria-pressed={fam === x.id} onClick={() => setFam(x.id)}>{x.name}</button>)}
      </div>
      {groups.map(({ c, tools }) => (
        <div key={c.id} className="v-cat__group">
          <h3>{c.name}<span>{tools.length}</span></h3>
          <ul>
            {tools.map((t) => (
              <li key={t.id}>
                <button className="v-tool" onClick={() => openTool(t)} aria-label={`${t.name}: ${t.desc}`}>
                  <span className={`v-tag v-tag--${t.from[0]}`}>{KINDS[t.from[0]].tag}</span>
                  <span className="v-tool__text"><span className="v-tool__name">{t.name}</span><span className="v-tool__desc">{t.desc}</span></span>
                  <span className="v-tool__out">Makes {t.out}</span>
                  <ChevronRight size={18} className="v-tool__go" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!groups.length && <p className="v-none">No tools match "{q}"</p>}
    </section>
  )
}

/* ------------------------------------------------------------ closing */
function Closing({ take, over }: { take: (l: FileList | null) => void; over: boolean }) {
  const pick = useRef<HTMLInputElement>(null)
  return (
    <section className="v-close">
      <div className="v-close__copy v-zone" data-over={over || undefined}>
        <h2 className="v-close__title">Another file? Drop it anywhere on this page</h2>
        <p>Nothing is uploaded. Close the tab and it's gone.</p>
        <div className="v-close__acts"><button className="ts-button" onClick={() => pick.current?.click()}>Choose a file</button><a className="v-secondary" href="#try">Try a sample file</a></div>
        <input ref={pick} type="file" multiple hidden onChange={(e) => take(e.target.files)} />
        <div className="v-zone__formats">{['pdf', 'word', 'ppt', 'excel', 'image', 'heic'].map((k) => <span key={k} className={`v-tag v-tag--${k}`}>{KINDS[k as keyof typeof KINDS].tag}</span>)}</div>
      </div>
      <img className="v-close__art" src={`${import.meta.env.BASE_URL}drop-still.jpg`} alt="A page sliding into a slab of glass" width={760} height={819} loading="lazy" />
    </section>
  )
}

function Footer() {
  return (
    <footer className="v-foot">
      <div>
        <span className="v-brand"><Mark />DocDrop</span>
        <p>Your files are read in your browser and never leave it.</p>
      </div>
      <div><h4>Start</h4><ul><li><a href="#top">Drop a file</a></li><li><a href="#try">Try a sample</a></li><li><a href="#portal">Check upload rules</a></li></ul></div>
      <div><h4>Tools</h4><ul>{FAMILIES.map((f) => <li key={f.id}><a href="#tools">{f.name}</a></li>)}</ul></div>
      <div><h4>Formats</h4><ul><li>PDF, Word, PowerPoint</li><li>Excel, CSV, text</li><li>JPG, PNG, HEIC</li></ul></div>
      <div className="v-foot__base"><span>© 2026 DocDrop. Runs in your browser.</span><span>Draft: ranking uses example popularity.</span></div>
    </footer>
  )
}
