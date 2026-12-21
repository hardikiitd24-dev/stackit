import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ThemeSwitch } from './ThemeSwitch'
import { ArrowDown, ArrowDownToLine, ArrowRight, Check, ChevronDown, HardDrive, KeyRound, MousePointer2, Scissors, Search, ShieldCheck, Trash2, UserX, X, Download } from 'lucide-react'
import { CATS, FAMILIES, KINDS, SAMPLES, TOOLS, slugOf, loadHistory, prettySize, saveHistory, suggest, type Kind, type Pick, type Tool } from '../data'
import { read, sampleReading, type Reading } from '../v2/read'
import { Runner, loadEngine } from './Runner'
import { clearRecents, download, loadRecents, removeRecent, useRecents } from './recents'
import { Preview as RecentPreview, Thumb as RecentThumb, label, pagesLine } from './Preview'

const EASE = [0.16, 1, 0.3, 1] as const
const reduceNow = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: reduceNow() ? 'auto' : 'smooth', block: 'start' })

/* ---------------------------------------------------------------- the popular tools, each with its character */
type Block = { tool: string; name: string; line: string; bg: string }
// ordered by published usage (Smallpdf: compress 34%, sign 19%, PDF to Word 16%) and search demand for JPG to PDF
const BLOCKS: Block[] = [
  { tool: 'compress', name: 'Compress PDF', line: 'Shrink big PDFs to fit email and upload limits.', bg: '#f1f4fd' },
  { tool: 'img-pdf', name: 'JPG to PDF', line: 'Put photos of receipts or ID cards into one PDF.', bg: '#fdf7e8' },
  { tool: 'sign', name: 'Sign PDF', line: 'Add your signature without printing anything.', bg: '#eef7f1' },
  { tool: 'pdf-word', name: 'PDF to Word', line: 'Turn a PDF back into a document you can edit.', bg: '#fdf1ef' },
  { tool: 'merge', name: 'Merge PDF', line: 'Put several PDFs together, in the order you choose.', bg: '#fdf2f1' },
  { tool: 'word-pdf', name: 'Word to PDF', line: 'Send a CV or letter that looks the same everywhere.', bg: '#f0f4fd' },
  { tool: 'split', name: 'Split PDF', line: 'Split into parts, or pull out just the pages you need.', bg: '#fdf7e8' },
  { tool: 'excel-pdf', name: 'Excel to PDF', line: 'Fit wide sheets onto printable pages.', bg: '#eef7f1' },
  { tool: 'ppt-pdf', name: 'PowerPoint to PDF', line: 'Share slides without fonts or layouts breaking.', bg: '#fdf3ea' },
  { tool: 'ocr', name: 'OCR', line: 'Make a scanned PDF searchable and copyable.', bg: '#eef7f6' },
  { tool: 'protect', name: 'Protect PDF', line: 'Lock a PDF with a password before you share it.', bg: '#f3f0fd' },
  { tool: 'img-resize', name: 'Resize image', line: 'Hit exact pixel sizes for forms and profiles.', bg: '#f0f4fd' },
]
const blockFor = (id: string) => BLOCKS.find((b) => b.tool === id)
const toolById = (id: string) => TOOLS.find((t) => t.id === id)!

/* ---------------------------------------------------------------- file-type icons in each format's colour (drawn, not official logos) */
const KCOL: Record<Kind, string> = { pdf: '#e5281d', word: '#3b6fd8', excel: '#2f9e4f', csv: '#2f9e4f', ppt: '#e8742a', image: '#f0a91f', heic: '#8f6ad8', text: '#6b6b78', html: '#6b6b78', epub: '#a2652a', json: '#6b6b78', zip: '#9a7d4a' }
function FileIcon({ kind, size = 28, label }: { kind: Kind; size?: number; label?: string }) {
  const tag = label ?? KINDS[kind].tag
  return (
    <svg className="ficon" width={size} height={size * 1.22} viewBox="0 0 44 54" role="img" aria-label={`${KINDS[kind].label} file`}>
      <path d="M6 2h22l12 12v34a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" fill={KCOL[kind]} stroke="#1e1b1b" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M28 2v8a4 4 0 0 0 4 4h8" fill="#fff" fillOpacity=".55" stroke="#1e1b1b" strokeWidth="2.2" strokeLinejoin="round" />
      <text x="21" y="41" textAnchor="middle" fontFamily="Figtree, sans-serif" fontWeight="800" fontSize={tag.length > 3 ? 9.5 : 11.5} fill="#fff">{tag}</text>
    </svg>
  )
}
// StackIt: a cylinder built from three discs; the middle one, in the accent, slides out the way the right tool is picked
type Shade = { side: [string, string, string]; top: [string, string] }
const DEEP: Shade = { side: ['#14806f', '#0c6457', '#063d35'], top: ['#2f9c87', '#1d8571'] }
const LIT: Shade = { side: ['#14806f', '#0c6457', '#063d35'], top: ['#7fd3c0', '#4db6a0'] }
const PICK: Shade = { side: ['#f7894a', '#ea580c', '#a63c06'], top: ['#ffd2b0', '#fb9a5c'] }
function Disc({ id, cy, shade }: { id: string; cy: number; shade: Shade }) {
  const cx = 27, rx = 18, ry = 6.84, h = 11
  const band = `M${cx - rx} ${cy}V${cy + h}A${rx} ${ry} 0 0 0 ${cx + rx} ${cy + h}V${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`
  return (
    <>
      <defs>
        <linearGradient id={`${id}s`} x1="0" x2="1"><stop offset="0" stopColor={shade.side[0]} /><stop offset=".55" stopColor={shade.side[1]} /><stop offset="1" stopColor={shade.side[2]} /></linearGradient>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={shade.top[0]} /><stop offset="1" stopColor={shade.top[1]} /></linearGradient>
      </defs>
      <path d={band} fill={`url(#${id}s)`} />
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${id}t)`} />
      <path d={`M${cx - rx + 0.5} ${cy + 0.35}A${rx - 0.5} ${ry - 0.25} 0 0 0 ${cx + rx - 0.5} ${cy + 0.35}`} fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth=".8" />
    </>
  )
}
const PICK_MOTION = {
  whole: { x: 0, transition: { type: 'spring', duration: 0.4, bounce: 0.15 } },
  picked: { x: 10, transition: { type: 'spring', duration: 0.7, bounce: 0.25, delay: 0.5 } },
  hover: { x: 0, transition: { type: 'spring', duration: 0.4, bounce: 0.15 } },
  out: { x: 10, transition: { type: 'spring', duration: 0.5, bounce: 0.2 } },
} as const
const Brand = () => {
  const reduce = useReducedMotion()
  const [ready, setReady] = useState(false) // the half-second wait is for page load only
  return (
    <motion.a className="brand" href="#top" aria-label="StackIt, home" initial={reduce ? 'out' : 'whole'} animate={ready || reduce ? 'out' : 'picked'}
      onAnimationComplete={(v) => { if (v === 'picked') setReady(true) }} whileHover={reduce ? undefined : 'hover'}>
      <Mark />StackIt
    </motion.a>
  )
}
const Mark = ({ size = 30 }: { size?: number }) => {
  const id = 'm' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <g className="mark__d0"><Disc id={id + 'a'} cy={40.16} shade={DEEP} /></g>
      <motion.g className="mark__pick" variants={PICK_MOTION}><Disc id={id + 'b'} cy={26.16} shade={PICK} /></motion.g>
      <g className="mark__d2"><Disc id={id + 'c'} cy={12.16} shade={LIT} /></g>
    </svg>
  )
}

/* ---------------------------------------------------------------- what a tool will produce, from the real file */
function outcome(t: Tool, f: Reading, files: Reading[]): string {
  const mb = f.size / 1048576
  switch (t.id) {
    case 'compress': return `${prettySize(f.size)} now. Choose how small it needs to be`
    case 'ocr': return f.scanned || f.hasText === false ? `${f.pages ?? 'All'} scanned page${f.pages === 1 ? '' : 's'} become searchable text` : 'This PDF already has selectable text'
    case 'merge': return files.length > 1 ? `${files.length} files into one PDF` : 'Add more files to join them into one'
    case 'split': return f.pages ? `Pick from ${f.pages} pages` : 'Pick the pages you need'
    case 'pdf-word': return f.scanned || f.hasText === false ? 'Reads the scanned text, then makes a Word file' : 'An editable Word file'
    case 'word-pdf': return 'A PDF that opens the same on every device'
    case 'heic-jpg': return 'A JPG that opens on any computer or form'
    case 'img-resize': return f.width ? `${f.width} × ${f.height} now. Set the size you need` : 'Set the exact size you need'
    case 'img-pdf': return `${files.length} image${files.length > 1 ? 's' : ''} into one PDF`
    default: return t.desc
  }
}
function describe(f: Reading, n: number) {
  if (n > 1) return `${n} files ready`
  if (f.scanned || f.hasText === false) return `A ${f.pages ?? 1}-page scan`
  const kind = f.kind ? KINDS[f.kind].label : 'file'
  if (f.width) return `A ${f.width} × ${f.height} ${kind}`
  if (f.pages) return `A ${f.pages}-page ${kind}`
  return `Your ${kind}`
}

/* ---------------------------------------------------------------- tool search: every word must hit; names count most */
// a word in the text starts with what was typed: "word" finds Word, not passWORD
const begins = (text: string, w: string) => text.split(/[^a-z0-9]+/).some((x) => x.startsWith(w))
function score(t: Tool, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const name = t.name.toLowerCase(), desc = `${t.desc} ${t.out}`.toLowerCase()
  const kinds = t.from.flatMap((k) => [KINDS[k].tag, KINDS[k].label, ...KINDS[k].ext]).join(' ').toLowerCase()
  let total = 0
  for (const w of words) {
    const s = (name.startsWith(w) ? 5 : 0) + (begins(name, w) ? 3 : 0) + (begins(kinds, w) ? 2 : 0) + (begins(desc, w) ? 1 : 0)
    if (!s) return 0
    total += s
  }
  return total
}

export default function App() {
  const [raw, setRaw] = useState<File[]>([]) // the files themselves, for running tools
  const [files, setFiles] = useState<Reading[]>([])
  const [sample, setSample] = useState<string | null>(null)
  const [prefer, setPrefer] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [over, setOver] = useState(false)
  const [history, setHistory] = useState(loadHistory)
  const picker = useRef<HTMLInputElement>(null)
  const pending = useRef<string | null>(null)

  const take = useCallback(async (list: FileList | File[] | null, label: string | null = null, tool: string | null = null) => {
    let got: Reading[] = []
    if (label) { got = SAMPLES.find((s) => s.label === label)!.files.map((f, i) => sampleReading(f, i)); setRaw([]) }
    else if (list?.length) { setReading(true); const picked = [...list].slice(0, 20); setRaw(picked); got = await Promise.all(picked.slice(0, 12).map(read)) }
    setReading(false)
    if (!got.length) return
    setPrefer(tool); setSample(label); setFiles(got)
    requestAnimationFrame(() => go('board'))
  }, [])

  // open the file picker, limited to the types a tool takes (or anything)
  const choose = (tool: string | null = null) => {
    pending.current = tool
    const input = picker.current!
    input.accept = tool ? toolById(tool).from.flatMap((k) => KINDS[k].ext.map((e) => '.' + e)).join(',') : ''
    input.value = ''
    input.click()
  }
  // a format icon: pick a file of just that type
  const chooseKinds = (kinds: Kind[]) => {
    pending.current = null
    const input = picker.current!
    input.accept = kinds.flatMap((k) => KINDS[k].ext.map((e) => '.' + e)).join(',')
    input.value = ''
    input.click()
  }
  // a tool from a block or the search: use the open file if it fits, otherwise ask for one
  // the tool engine loads quietly once the page is idle, so we know which tools work before anyone taps one
  const [ready, setReady] = useState<Set<string> | null>(null)
  useEffect(() => { const ric = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500)); const id = ric(() => { loadEngine().then((e) => setReady(new Set(Object.keys(e.ENGINE)))) }); return () => (window.cancelIdleCallback ?? window.clearTimeout)(id) }, [])
  const openTool = (id: string) => {
    const f = files[0]
    if (f?.kind && toolById(id).from.includes(f.kind)) { setPrefer(null); requestAnimationFrame(() => setPrefer(id)); go('board'); return }
    if (ready && !ready.has(id)) { setSoon(id); return } // not built yet: say so at once, instead of opening a file picker first
    choose(id)
  }
  const [soon, setSoon] = useState<string | null>(null)

  // the whole page takes a drop
  useEffect(() => {
    let depth = 0
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(true) } }
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setOver(false) }
    const dragover = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => { e.preventDefault(); depth = 0; setOver(false); take(e.dataTransfer?.files ?? null, null, PAGE_TOOL?.id ?? null) }
    addEventListener('dragenter', enter); addEventListener('dragleave', leave); addEventListener('dragover', dragover); addEventListener('drop', drop)
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragleave', leave); removeEventListener('dragover', dragover); removeEventListener('drop', drop) }
  }, [take])

  const record = (kind: string, id: string) => { const h = { ...history, [`${kind}:${id}`]: (history[`${kind}:${id}`] ?? 0) + 1 }; setHistory(h); saveHistory(h) }

  return (
    <>
      <header className="nav wrap">
        <Brand />
        <nav aria-label="Sections"><a href="#tools">Tools</a><a href="#privacy">Privacy</a></nav>
        <ThemeSwitch />
        <button className="btn sm" onClick={() => choose()}>Choose a file</button>
      </header>
      <main id="top">
        <section className="wrap stage">
          <div id="board" className="board" data-over={over || undefined}>
            <AnimatePresence mode="popLayout" initial={false}>
              {files.length ? (
                <motion.div key={files[0].name + files.length} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                  <Result files={files} raw={raw} sample={sample} prefer={prefer} history={history} record={record} clear={() => { setFiles([]); setSample(null); setPrefer(null) }} choose={choose} use={(fs, id) => take(fs, null, id)} />
                </motion.div>
              ) : (
                <motion.div key="hero" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                  <Hero choose={choose} chooseKinds={chooseKinds} reading={reading} openTool={openTool} over={over} />
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence>{over && files.length > 0 && <motion.div className="dropveil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.16 }}><span>Drop to read your file</span></motion.div>}</AnimatePresence>
          </div>
        </section>
        <Recents />
        <Tools openTool={openTool} />
        <Privacy />
      </main>
      <footer className="foot wrap">
        <Brand />
        <p className="small">Files are read and converted in your browser, never uploaded.</p>
        <nav className="foot-links small" aria-label="Legal"><a href="./privacy.html">Privacy policy</a><a href="./terms.html">Terms of use</a></nav>
        <nav className="foot-tools" aria-label="Every tool">
          {CATS.map((c) => { const ts = TOOLS.filter((t) => t.cat === c.id); return ts.length ? (
            <div key={c.id}><h3>{c.name}</h3><ul>{ts.map((t) => <li key={t.id}><a href={`./${slugOf(t)}`} aria-current={PAGE_TOOL?.id === t.id ? 'page' : undefined}>{t.name}</a></li>)}</ul></div>
          ) : null })}
        </nav>
      </footer>
      <AnimatePresence>{soon && <Soon id={soon} close={() => setSoon(null)} pickAnyway={() => { const id = soon; setSoon(null); choose(id) }} />}</AnimatePresence>
      <input ref={picker} type="file" multiple hidden onChange={(e) => { if (e.target.files?.length) take(e.target.files, null, pending.current) }} />
    </>
  )
}

/* ---------------------------------------------------------------- the board, empty: what StackIt is */
const FORMATS: [Kind, string, Kind[]][] = [['pdf', 'PDF', ['pdf']], ['word', 'Word', ['word']], ['excel', 'Excel', ['excel', 'csv']], ['ppt', 'PowerPoint', ['ppt']], ['image', 'Image', ['image']], ['heic', 'iPhone photo', ['heic']]]
/** On a tool's own page (such as /compress-pdf) this is that tool; on the home page, null. */
const PAGE_TOOL: Tool | null = (() => {
  const id = document.querySelector('meta[name="stackit:tool"]')?.getAttribute('content')
  return id ? TOOLS.find((t) => t.id === id) ?? null : null
})()
const HEADLINE = 'Convert, compress and sign your documents'
const TOKENS = ['Convert,', 'compress', 'and', 'sign', 'your', 'documents']
const MARKED = new Set([5])
const takesOf = (t: Tool) => {
  const k = [...new Set(t.from)].map((x) => KINDS[x].plural)
  return 'Takes ' + (k.length > 1 ? `${k.slice(0, -1).join(', ')} or ${k[k.length - 1]}` : k[0])
}

function Hero({ choose, chooseKinds, reading, openTool, over }: { choose: (t?: string | null) => void; chooseKinds: (k: Kind[]) => void; reading: boolean; openTool: (id: string) => void; over: boolean }) {
  const reduce = useReducedMotion()
  const open = (e?: React.SyntheticEvent) => { e?.stopPropagation(); if (!reading) choose(PAGE_TOOL?.id ?? null) }
  // a soft light follows the mouse: a separate layer moved with transform, so the browser never repaints the box
  const mx = useMotionValue(0), my = useMotionValue(0), box = useRef<HTMLDivElement>(null)
  const sx = useSpring(mx, { stiffness: 140, damping: 22, mass: 0.6 }), sy = useSpring(my, { stiffness: 140, damping: 22, mass: 0.6 })
  useEffect(() => { const r = box.current?.getBoundingClientRect(); if (r) { mx.jump(r.width * 0.5); my.jump(r.height * 0.4) } }, [mx, my])
  const track = (e: React.PointerEvent) => { if (reduce || e.pointerType !== 'mouse') return; const r = e.currentTarget.getBoundingClientRect(); mx.set(e.clientX - r.left); my.set(e.clientY - r.top) }
  return (
    <div className="hero hero--drop">
      <div className="hero__head">
        {PAGE_TOOL ? <motion.h1 initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }}>{PAGE_TOOL.name}</motion.h1> : <h1 aria-label={HEADLINE}>
          {TOKENS.map((w, i) => (
            <motion.span key={i} aria-hidden className={MARKED.has(i) ? 'mark' : undefined}
              initial={reduce ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.07, duration: 0.8, ease: EASE }}>
              {w}{' '}
            </motion.span>
          ))}
        </h1>}
        <motion.p className="lead" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.6, ease: EASE }}>
          {PAGE_TOOL ? `${PAGE_TOOL.desc} It runs on your device: your file is never uploaded.` : 'Drop a file and StackIt reads it right on your device, then lists the tools that fit it best.'}
        </motion.p>
      </div>
      <motion.div className="dz" data-over={over || undefined} data-busy={reading || undefined} role="button"
        ref={box} onPointerMove={track} tabIndex={0} aria-label="Drop a file here, or press Enter to choose one"
        onClick={() => open()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}
        initial={reduce ? false : { opacity: 0, y: 14, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.22, duration: 0.6, ease: EASE }}>
        <span className="dz__glow" aria-hidden><motion.span className="dz__light" style={{ x: sx, y: sy }} /></span>
        <svg className="dz__border" aria-hidden><rect x="1" y="1" rx="19" ry="19" /></svg>
        {reading && <span className="dz__scan" aria-hidden><i /></span>}
        <span className="dz__icon"><ArrowDownToLine size={28} /></span>
        <strong className="dz__title">{reading ? 'Reading your file…' : over ? 'Let go to read it' : <><span className="t-drop">Drop a file here</span><span className="t-touch">Choose a file</span></>}</strong>
        <span className="dz__sub">{PAGE_TOOL ? `${takesOf(PAGE_TOOL)}. It stays on your device.` : 'PDF, Word, Excel, PowerPoint or a photo. It stays on your device.'}</span>
        <button className="btn" onClick={open} disabled={reading}>Choose a file</button>
        {!PAGE_TOOL && <div className="formats" role="group" aria-label="Choose a file by type" onClick={(e) => e.stopPropagation()}>
          {FORMATS.map(([k, label, kinds], i) => (
            <button key={k} className="fmt" style={{ ['--i' as string]: i }} onClick={() => chooseKinds(kinds)} aria-label={`Choose ${label === 'iPhone photo' ? 'an' : 'a'} ${label} file`} title={`Choose ${label === 'iPhone photo' ? 'an' : 'a'} ${label} file`}>
              <FileIcon kind={k} label={k === 'image' ? 'JPG' : undefined} size={28} /><span>{label}</span>
            </button>
          ))}
        </div>}
      </motion.div>
      <div className="hero__search"><span>Know the tool you need?</span><Finder openTool={openTool} /></div>
    </div>
  )
}

function Finder({ openTool, hint, kind }: { openTool: (id: string) => void; hint?: string; kind?: Kind | null }) {
  const [q, setQ] = useState('')
  const fit = (t: Tool) => (kind && t.from.includes(kind) ? 4 : 0) // tools that take the open file rank higher, below an exact name match
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  const found = useMemo(() => (q.trim() ? TOOLS.map((t) => [t, score(t, q)] as const).filter(([, s]) => s > 0).map(([t, s]) => [t, s + fit(t)] as const).sort((a, b) => b[1] - a[1]).map(([t]) => t) : []), [q, kind])
  const shown = found.slice(0, 6)
  useEffect(() => setAt(0), [q])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { const tag = document.activeElement?.tagName; if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') { e.preventDefault(); field.current?.focus() } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  const pick = (t: Tool) => { setOpen(false); setQ(''); openTool(t.id) }
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAt((a) => Math.min(a + 1, shown.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter' && shown[at]) { e.preventDefault(); pick(shown[at]) }
    else if (e.key === 'Escape') setOpen(false)
  }
  const show = open && q.trim().length > 0
  return (
    <div className="finder">
      <label className="finder__field">
        <Search size={18} aria-hidden />
        <input ref={field} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={keys}
          placeholder={hint ?? `Search ${TOOLS.length} tools, like split or rotate`} aria-label="Search tools" role="combobox" aria-expanded={show} aria-controls="finder-list"
          aria-activedescendant={show && shown[at] ? `fi-${shown[at].id}` : undefined} />
        <kbd>/</kbd>
      </label>
      <AnimatePresence>
        {show && (
          <motion.div className="finder__pop" initial={{ opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.15, ease: EASE }}>
            {shown.length ? (
              <ul id="finder-list" role="listbox">
                {shown.map((t, i) => (
                  <li key={t.id} id={`fi-${t.id}`} role="option" aria-selected={i === at} data-at={i === at || undefined} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setAt(i)} onClick={() => pick(t)}>
                    <FileIcon kind={t.from[0]} size={22} />
                    <span><strong>{t.name}</strong><small>{t.desc}</small></span>
                  </li>
                ))}
              </ul>
            ) : <p className="finder__none">No tool matches "{q}". Try compress, sign or merge.</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ---------------------------------------------------------------- the board, with a file on it */
function Result({ files, raw, sample, prefer, history, record, clear, choose, use }: { files: Reading[]; raw: File[]; sample: string | null; prefer: string | null; history: Record<string, number>; record: (k: string, id: string) => void; clear: () => void; choose: (tool?: string | null) => void; use: (files: File[], tool: string) => void }) {
  const f = files[0]
  const ranked = useMemo(() => suggest(files, history), [files]) // ranked once per file
  const [chosen, setChosen] = useState<string | null>(prefer)
  useEffect(() => { setChosen(prefer) }, [prefer])
  const lead: Pick | undefined = chosen ? ranked.find((p) => p.tool.id === chosen) ?? { tool: toolById(chosen), score: 0, why: '' } : undefined
  const list = (lead ? [lead, ...ranked.filter((p) => p.tool.id !== chosen)] : ranked).slice(0, 4)
  const top = list[0]
  // a tool found in the search: if it takes this file, it becomes the top pick, ready to run; otherwise ask for a file it takes
  const topRef = useRef<HTMLDivElement>(null)
  const pickTool = (id: string) => {
    if (f.kind && toolById(id).from.includes(f.kind)) {
      setChosen(id)
      requestAnimationFrame(() => topRef.current?.closest('.result__tools')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }))
    } else choose(id)
  }
  const facts = [f.kind ? KINDS[f.kind].label : 'Unknown type', files.length > 1 ? `${files.length} files` : prettySize(f.size), f.pages ? `${f.pages} page${f.pages > 1 ? 's' : ''}` : null, f.pageSize, f.width ? `${f.width} × ${f.height}` : null, f.scanned || f.hasText === false ? 'Scanned' : null].filter(Boolean) as string[]
  return (
    <div className="result">
      <div className="result__file">
        <motion.div className="result__thumb" initial={{ opacity: 0, y: 14, rotate: -3 }} animate={{ opacity: 1, y: 0, rotate: -1.5 }} transition={{ duration: 0.45, ease: EASE }}>
          <img src={f.thumbs[0]} alt={`First page of ${f.name}`} />
          {f.kind && <span className="result__tag"><FileIcon kind={f.kind} size={34} /></span>}
        </motion.div>
        <div className="result__meta">
          <h2>{describe(f, files.length)}</h2>
          <p className="result__name">{files.length > 1 ? `${f.name} and ${files.length - 1} more` : f.name}{sample ? ' (sample)' : ''}</p>
          <ul className="facts">{facts.map((x, i) => <motion.li key={x} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 + [0, 0.04, 0.07, 0.09, 0.11, 0.12][Math.min(i, 5)], duration: 0.32, ease: EASE }}>{x}</motion.li>)}</ul>
          <div className="result__again"><button className="link" onClick={() => choose()}>Choose another file</button><button className="iconbtn" onClick={clear} aria-label="Remove this file"><X size={16} /></button></div>
        </div>
        <div className="result__find">
          <Finder hint={files.length > 1 ? 'Find a tool for these files' : 'Find a tool for this file'} openTool={pickTool} kind={f.kind} />
        </div>
      </div>
      <div className="result__tools">
        <h3>Recommended for this file</h3>
        {top && (
          <motion.div ref={topRef} key={top.tool.id} className="pick pick--top" initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', duration: 0.5, bounce: 0.18, delay: 0.1 }}>
            <FileIcon kind={top.tool.from[0]} size={34} />
            <div className="pick__text">
              <strong>{blockFor(top.tool.id)?.name ?? top.tool.name}</strong>
              <span>{outcome(top.tool, f, files)}</span>
              {top.why && <em className="pick__why">{top.why}</em>}
              {raw.length ? <span onClickCapture={() => f.kind && record(f.kind, top.tool.id)}><Runner key={top.tool.id} tool={top.tool.id} files={raw} label={blockFor(top.tool.id)?.name ?? top.tool.name} next={(out) => <Finder hint={`Use another tool on ${out.length > 1 ? 'these results' : 'this result'}`} openTool={(id) => use(out, id)} />} /></span>
                : <p className="run__msg">This is a sample. Choose your own file to run the tool.</p>}
            </div>
          </motion.div>
        )}
        <ul className="picks">
          {list.slice(1).map((p, i) => (
            <motion.li key={p.tool.id} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 + i * 0.035, duration: 0.3, ease: EASE, layout: { type: 'spring', duration: 0.4, bounce: 0.1 } }}><button className="pick" onClick={() => setChosen(p.tool.id)}>
              <FileIcon kind={p.tool.from[0]} size={26} />
              <span className="pick__text"><strong>{blockFor(p.tool.id)?.name ?? p.tool.name}</strong><span>{outcome(p.tool, f, files)}</span></span>
              <ArrowRight size={18} className="pick__go" />
            </button></motion.li>
          ))}
        </ul>
        <p className="small">Everything runs in this browser. Your files are not uploaded.</p>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- popular tools as illustrated blocks */
function Tools({ openTool }: { openTool: (id: string) => void }) {
  const reduce = useReducedMotion()
  return (
    <section id="tools" className="wrap section">
      <h2 className="h2">Popular tools</h2>
      <p className="sub">Pick a tool and add your file. Every other tool is in the full list below.</p>
      <div className="grid">
        {BLOCKS.map((b, i) => {
          const t = toolById(b.tool)
          return (
            <motion.button key={b.tool} className="card" onClick={() => openTool(b.tool)} aria-label={`${b.name}: ${b.line}`}
              onViewportEnter={(e) => { if (!reduce && matchMedia('(hover: none)').matches) window.setTimeout(() => (e?.target as HTMLElement | undefined)?.setAttribute('data-play', ''), 500) }}
              whileHover={reduce ? undefined : { y: -6, transition: { type: 'spring', duration: 0.35, bounce: 0.2 } }}
              whileTap={reduce ? undefined : { scale: 0.985, transition: { duration: 0.12 } }}
              initial={reduce ? false : { opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2, margin: '0px 0px -10% 0px' }}
              transition={{ duration: 0.6, ease: EASE, delay: [0, 0.05, 0.08, 0.1][i % 4] }}>
              <div className="pv pv--card" style={{ '--tint': b.bg } as CSSProperties} aria-hidden><Preview tool={b.tool} /></div>
              <span className="card__name">{b.name}</span>
              <span className="card__line">{b.line}</span>
              <span className="card__foot"><span className="card__go">Choose a file <ArrowRight size={16} /></span><span className="card__kinds">{[...new Set(t.from)].slice(0, 3).map((k) => <FileIcon key={k} kind={k} size={22} />)}</span></span>
            </motion.button>
          )
        })}
      </div>
      <AllTools openTool={openTool} />
    </section>
  )
}

const TAB_NAMES: Record<string, string> = { pdf: 'PDF tools', office: 'Office tools', images: 'Image tools', read: 'Summarise and translate' }

// every tool, grouped the way people look for them; opens with one button under the popular ones
function AllTools({ openTool }: { openTool: (id: string) => void }) {
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(() => location.hash === '#all-tools')
  const [built, setBuilt] = useState(false)
  useEffect(() => { const ric = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1200)); const id = ric(() => setBuilt(true)); return () => (window.cancelIdleCallback ?? window.clearTimeout)(id) }, [])
  const [fam, setFam] = useState<string>('all')
  const [q, setQ] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onHash = () => { if (location.hash === '#all-tools') setOpen(true) }
    addEventListener('hashchange', onHash); return () => removeEventListener('hashchange', onHash)
  }, [])
  const needle = q.trim().toLowerCase()
  const groups = CATS.filter((c) => fam === 'all' || c.family === fam).map((c) => ({
    cat: c,
    tools: TOOLS.filter((t) => t.cat === c.id && (!needle || `${t.name} ${t.desc}`.toLowerCase().includes(needle))),
  })).filter((g) => g.tools.length > 0)
  const shown = groups.reduce((n, g) => n + g.tools.length, 0)
  const count = (f: string) => TOOLS.filter((t) => CATS.find((c) => c.id === t.cat)?.family === f).length
  const toggle = () => setOpen((o) => { if (!o) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })); return !o })
  return (
    <div className="all" id="all-tools">
      <button className="all__toggle" aria-expanded={open} aria-controls="all-tools-panel" onClick={toggle}>
        {open ? 'Hide the full list' : `See all ${TOOLS.length} tools`}<ChevronDown size={18} className="all__chev" />
      </button>
      {/* the list is built once while the page is idle and then only shown or hidden, so opening it never stalls */}
      {(built || open) && (
          <div id="all-tools-panel" ref={panel} className="all__panel" hidden={!open}>
            <div className="all__inner">
              <div className="all__bar">
                <div className="all__tabs" role="tablist" aria-label="Tool families">
                  {[{ id: 'all', name: 'All tools' }, ...FAMILIES.map((f) => ({ id: f.id, name: TAB_NAMES[f.id] ?? f.name }))].map((f) => (
                    <button key={f.id} role="tab" aria-selected={fam === f.id} className="all__tab" onClick={() => setFam(f.id)}>
                      {fam === f.id && <motion.span layoutId="all-tab" className="all__tabbg" transition={{ type: 'spring', duration: 0.35, bounce: 0.12 }} />}
                      <span>{f.name}</span><small>{f.id === 'all' ? TOOLS.length : count(f.id)}</small>
                    </button>
                  ))}
                </div>
                <label className="all__find"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter this list" aria-label="Filter the tool list" /></label>
              </div>
              {shown === 0 ? <p className="all__empty">No tool matches “{q}”. Try a file type, like Excel, or an action, like rotate.</p> : (
                <div className="all__groups">
                  {groups.map((g, gi) => (
                    <section key={g.cat.id} className="all__group" style={{ ['--gi' as string]: Math.min(gi, 6) }}>
                      <h3>{g.cat.name} <small>{g.tools.length}</small></h3>
                      <ul>
                        {g.tools.map((t) => (
                          <li key={t.id}><button className="all__tool" onClick={() => openTool(t.id)} title={t.desc}>
                            <FileIcon kind={t.from[0]} size={22} /><span>{t.name}</span><ArrowRight size={15} className="all__go" />
                          </button></li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
      )}
    </div>
  )
}

function Recents() {
  const list = useRecents(), [open, setOpen] = useState<string | null>(null)
  useEffect(() => { loadRecents() }, [])
  if (!list.length) return null
  const when = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  return (
    <section id="recents" className="wrap section" aria-labelledby="recents-h">
      <div className="recents__head">
        <div><h2 id="recents-h" className="h2">Recents</h2><p className="sub">Your latest results, kept in this browser only. Nothing is uploaded.</p></div>
        <button className="link" onClick={() => { if (confirm('Remove every recent file from this browser?')) clearRecents() }}>Clear all</button>
      </div>
      <ul className="recents__list">{list.map((r) => (
        <li key={r.id} className={`recents__item${open === r.id ? ' is-open' : ''}`}>
          <button className="thumb-btn" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} aria-label={`Preview ${r.name}`} style={{ all: 'unset', cursor: 'pointer' }}><RecentThumb r={r} /></button>
          <div>
            <b title={r.name}>{r.name}</b>
            <small>{[label(r.name), pagesLine(r), when(r.at)].filter(Boolean).join(' · ')}</small>
            <div className="recents__acts">
              <button className="main" onClick={() => download(r.name, r.file)}><Download size={14} /> Download</button>
              <button onClick={() => removeRecent(r.id)} aria-label={`Remove ${r.name}`}><Trash2 size={14} /> Remove</button>
            </div>
          </div>
          {open === r.id && <div className="recents__open"><RecentPreview r={r} /></div>}
        </li>
      ))}</ul>
    </section>
  )
}

function Privacy() {
  const points = [
    [HardDrive, 'Read on your device', 'Every tool runs in your browser. Your files never leave your device.'],
    [UserX, 'No account needed', 'Nothing to sign up for. Your recent tool picks are remembered in this browser only.'],
    [ShieldCheck, 'Your files are not kept', 'Close the tab and the file is gone. To forget your tool picks too, clear this site\'s data in your browser.'],
  ] as const
  return (
    <section id="privacy" className="wrap section">
      <div className="privacy">
        <div><h2 className="h2">Private by design</h2><p className="sub">Built for documents people actually care about: contracts, IDs, payslips and transcripts.</p></div>
        <ul>{points.map(([Icon, h, p]) => <li key={h}><Icon size={20} /><div><strong>{h}</strong><p>{p}</p></div></li>)}</ul>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- live interface previews for each tool */
function Thumb({ kind, w = 46 }: { kind: Kind | 'photo'; w?: number }) {
  const h = kind === 'ppt' || kind === 'photo' ? w * 0.72 : w * 1.3
  return (
    <span className={`th th--${kind}`} style={{ width: w, height: h }}>
      {kind === 'excel' && <span className="th__grid">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</span>}
      {kind === 'ppt' && <span className="th__chart"><i style={{ height: '40%' }} /><i style={{ height: '65%' }} /><i style={{ height: '90%' }} /></span>}
      {kind === 'photo' && <span className="th__photo" />}
      {(kind === 'pdf' || kind === 'word' || kind === 'image' || kind === 'heic' || kind === 'text') && <span className="th__lines"><i /><i /><i /><i /></span>}
      {kind !== 'photo' && kind !== 'ppt' && <b className="th__tag" style={{ background: KCOL[kind as Kind] }}>{KINDS[kind as Kind].tag}</b>}
    </span>
  )
}
const Chip = ({ kind, name, meta }: { kind: Kind; name: string; meta?: string }) => <span className="chip2"><FileIcon kind={kind} size={18} /><span><b>{name}</b>{meta && <small>{meta}</small>}</span></span>
function Convert({ from }: { from: Kind | 'photo' }) {
  const to = from === 'pdf' ? 'word' : 'pdf'
  return <div className="pv__row"><Thumb kind={from} /><span className="pv__to"><ArrowRight size={18} /></span><Thumb kind={to} w={52} /></div>
}
function Preview({ tool }: { tool: string }) {
  switch (tool) {
    case 'compress': return (
      <div className="pv__stack">
        <div className="sz"><span>Before</span><i /><b>8.4 MB</b></div>
        <div className="sz sz--after"><span>After</span><i style={{ ['--cut' as string]: '69%' }} /><b>2.6 MB</b></div>
      </div>)
    case 'merge': return (
      <div className="pv__row"><span className="pv__col"><Chip kind="pdf" name="Offer.pdf" /><Chip kind="pdf" name="ID.pdf" /><Chip kind="pdf" name="Payslip.pdf" /></span><span className="pv__to"><ArrowRight size={18} /></span><Chip kind="pdf" name="All.pdf" meta="7 pages" /></div>)
    case 'split': return (
      <div className="pv__stack"><div className="pages">{[1, 2, 3, 4, 5, 6].map((n) => <span key={n} className={n === 4 ? 'cut' : undefined}>{n}</span>)}</div><div className="pv__labels"><span>Pages 1–3</span><Scissors size={15} /><span>Pages 4–6</span></div></div>)
    case 'sign': return (
      <div className="doc"><span className="doc__l" /><span className="doc__l" /><span className="doc__l doc__l--s" />
        <span className="sig"><svg viewBox="0 0 120 34" aria-hidden><path pathLength={1} d="M4 26c10-16 16 4 24-8s12 10 20-2 14-6 18 4 16-10 24-6 12 8 24 2" fill="none" stroke="#1f3b8a" strokeWidth="2.4" strokeLinecap="round" /></svg></span>
        <span className="doc__line" /><span className="pill pill--ok"><Check size={12} /> Signed</span></div>)
    case 'word-pdf': return <Convert from="word" />
    case 'pdf-word': return <Convert from="pdf" />
    case 'excel-pdf': return <Convert from="excel" />
    case 'ppt-pdf': return <Convert from="ppt" />
    case 'img-pdf': return <div className="pv__row"><span className="pv__col pv__col--photos"><Thumb kind="photo" w={44} /><Thumb kind="photo" w={44} /></span><span className="pv__to"><ArrowRight size={18} /></span><Thumb kind="pdf" w={52} /></div>
    case 'ocr': return (
      <div className="doc doc--scan"><span className="doc__l" /><span className="doc__l sel">Rent is due on the 1st</span><span className="doc__l" /><span className="doc__l doc__l--s" /><span className="cursor"><MousePointer2 size={16} /></span><span className="pill">Copy text</span></div>)
    case 'protect': return (
      <div className="pv__stack pv__stack--c"><Chip kind="pdf" name="Contract.pdf" meta="Protected" /><span className="pw"><KeyRound size={14} /><i>••••••••</i></span></div>)
    case 'img-resize': return (
      <div className="pv__row"><span className="dim"><Thumb kind="photo" w={64} /><small>4032 × 3024</small></span><span className="pv__to"><ArrowRight size={18} /></span><span className="dim"><span className="th th--photo th--sq"><span className="th__photo" /></span><small>600 × 600</small></span></div>)
    default: return null
  }
}

/* ---------------------------------------------------------------- a tool that is listed but not built yet */
function Soon({ id, close, pickAnyway }: { id: string; close: () => void; pickAnyway: () => void }) {
  const t = toolById(id), ok = useRef<HTMLButtonElement>(null)
  useEffect(() => { ok.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [close])
  return (
    <motion.div className="soon" role="dialog" aria-modal="true" aria-labelledby="soon-t" onClick={close}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.16 }}>
      <motion.div className="soon__card" onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }} transition={{ duration: 0.2, ease: EASE }}>
        <h3 id="soon-t">{t.name} isn’t ready yet</h3>
        <p>This draft reads your file and suggests the tools that fit it. The tools themselves aren’t connected yet, so nothing is converted.</p>
        <div className="soon__row">
          <button className="btn btn--ghost" onClick={pickAnyway}>See suggestions for a file</button>
          <button ref={ok} className="btn" onClick={close}>OK</button>
        </div>
      </motion.div>
    </motion.div>
  )
}
