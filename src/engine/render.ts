// Render family: tools that need to read or draw PDF pages (pdf.js), all on this device.
import type { FileIn, FileOut, ToolDef } from './types'
import { ToolError } from './types'
import { out, base, ext, size, bytes, text as decode, pages as pageSpec } from './util'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

// ───────────────────────── pdf.js, loaded once ─────────────────────────
// The ONE place that knows where pdf.js, its worker and its data files come from. Swap here for a single-file bundle.
type Pdfjs = typeof import('pdfjs-dist')
// Only the file addresses are bundled; a CJK character map or standard font is fetched (locally) when a PDF needs it.
// Lazy: each address is its own tiny module, so the app's engine doesn't carry 2.5 MB of character maps at startup.
const CMAPS = import.meta.glob('../../node_modules/pdfjs-dist/cmaps/*.bcmap', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>
const FONTS = import.meta.glob('../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>
async function asset(table: Record<string, () => Promise<string>>, file: string) {
  const key = Object.keys(table).find((k) => k.endsWith('/' + file)); if (!key) throw new Error(`Missing ${file}`)
  return new Uint8Array(await (await fetch(await table[key]())).arrayBuffer())
}
/** In the app, pdf.js's worker code runs on this thread and is loaded only when a PDF is first read (see webview-entry.ts). */
export async function pdfWorkerHere() {
  const g = globalThis as unknown as { __stackitPdfWorker?: () => Promise<unknown>; pdfjsWorker?: unknown }
  if (g.__stackitPdfWorker && !g.pdfjsWorker) g.pdfjsWorker = await g.__stackitPdfWorker()
  return !!g.__stackitPdfWorker
}
class CMapFactory { constructor(_: unknown) {} async fetch({ name }: { name: string }) { return { cMapData: await asset(CMAPS, name + '.bcmap'), isCompressed: true } } }
class FontFactory { constructor(_: unknown) {} async fetch({ filename }: { filename: string }) { return asset(FONTS, filename) } }
let pdfjsP: Promise<{ lib: Pdfjs; worker: InstanceType<Pdfjs['PDFWorker']> }> | null = null
function getPdfjs() {
  return (pdfjsP ??= (async () => {
    const here = await pdfWorkerHere()
    const [lib, w] = await Promise.all([import('pdfjs-dist'), here ? { default: '' } : import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
    lib.GlobalWorkerOptions.workerSrc = w.default
    return { lib, worker: new lib.PDFWorker() } // one worker shared by every document
  })())
}

// ───────────────────────── small helpers ─────────────────────────
const isPdf = (f: FileIn) => { const h = decode(f.bytes.subarray(0, 1024)); return h.includes('%PDF') }
function needPdf(f: FileIn) { if (!isPdf(f)) throw new ToolError(`${f.name} is not a PDF`) }
async function openPdf(f: FileIn): Promise<PDFDocumentProxy> {
  needPdf(f)
  const { lib, worker } = await getPdfjs()
  const task = lib.getDocument({ data: f.bytes.slice(), worker, CMapReaderFactory: CMapFactory, StandardFontDataFactory: FontFactory, isEvalSupported: false, verbosity: 0 } as Parameters<Pdfjs['getDocument']>[0])
  try { return await task.promise } catch (e) {
    const n = (e as Error)?.name
    if (n === 'PasswordException') throw new ToolError('This PDF is locked with a password. Unlock it first')
    throw new ToolError(`${f.name} could not be read. The PDF may be damaged`)
  }
}
async function eachPage<T>(doc: PDFDocumentProxy, idx: number[], fn: (p: PDFPageProxy, i: number) => Promise<T>): Promise<T[]> {
  const res: T[] = []
  for (const i of idx) { const p = await doc.getPage(i + 1); try { res.push(await fn(p, i)) } finally { p.cleanup() } }
  return res
}
const all = (n: number) => Array.from({ length: n }, (_, i) => i)
const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`
const listPages = (idx: number[]) => idx.map((i) => i + 1).join(', ')

type Canvas = OffscreenCanvas | HTMLCanvasElement
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
function makeCanvas(w: number, h: number): Canvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c
}
const ctx2d = (c: Canvas) => c.getContext('2d', { alpha: false }) as Ctx
async function encode(c: Canvas, type: 'image/jpeg' | 'image/png', q = 0.85): Promise<Uint8Array> {
  const blob = 'convertToBlob' in c ? await c.convertToBlob({ type, quality: q })
    : await new Promise<Blob>((res, rej) => (c as HTMLCanvasElement).toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, q))
  return new Uint8Array(await blob.arrayBuffer())
}
const release = (c: Canvas) => { c.width = 0; c.height = 0 }
const MAX_PX = 16_000_000 // iPhone Safari refuses canvases above ~16.7 million pixels

type Drawn = { canvas: Canvas; ctx: Ctx; vp: ReturnType<PDFPageProxy['getViewport']>; wPt: number; hPt: number }
/** Draw one page at dpi (shrunk if it would be too many pixels). Caller must release(canvas). */
async function drawPage(page: PDFPageProxy, dpi: number): Promise<Drawn> {
  const { lib } = await getPdfjs()
  const v1 = page.getViewport({ scale: 1 })
  let s = dpi / 72; const px = v1.width * s * v1.height * s; if (px > MAX_PX) s *= Math.sqrt(MAX_PX / px)
  const vp = page.getViewport({ scale: s })
  const canvas = makeCanvas(Math.max(1, Math.floor(vp.width)), Math.max(1, Math.floor(vp.height))), ctx = ctx2d(canvas)
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx as CanvasRenderingContext2D, viewport: vp, annotationMode: lib.AnnotationMode.ENABLE }).promise
  return { canvas, ctx, vp, wPt: v1.width, hPt: v1.height }
}
function toGrey(d: Drawn) {
  const img = d.ctx.getImageData(0, 0, d.canvas.width, d.canvas.height), p = img.data
  for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 77 + p[i + 1] * 150 + p[i + 2] * 29) >> 8; p[i] = p[i + 1] = p[i + 2] = g }
  d.ctx.putImageData(img, 0, 0)
}

type PageJob = null | { dpi: number; q: number; paint?: (d: Drawn) => void | Promise<void> }
/** New PDF: pages with a job become pictures, the rest are copied as they are. */
async function rebuild(f: FileIn, doc: PDFDocumentProxy, job: (i: number, p: PDFPageProxy) => PageJob | Promise<PageJob>): Promise<Uint8Array> {
  const { PDFDocument } = await import('@cantoo/pdf-lib')
  const outDoc = await PDFDocument.create(); let src: Awaited<ReturnType<typeof PDFDocument.load>> | null = null
  for (const i of all(doc.numPages)) {
    const page = await doc.getPage(i + 1)
    try {
      const j = await job(i, page)
      if (!j) {
        if (!src) src = await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false })
        const [cp] = await outDoc.copyPages(src, [i]); outDoc.addPage(cp); continue
      }
      const d = await drawPage(page, j.dpi)
      try {
        await j.paint?.(d)
        const img = await outDoc.embedJpg(await encode(d.canvas, 'image/jpeg', j.q))
        outDoc.addPage([d.wPt, d.hPt]).drawImage(img, { x: 0, y: 0, width: d.wPt, height: d.hPt })
      } finally { release(d.canvas) }
    } finally { page.cleanup() }
  }
  return outDoc.save({ useObjectStreams: true })
}

// ───────────────────────── text with positions ─────────────────────────
type TItem = { s: string; x: number; y: number; w: number; size: number; bold: boolean; italic: boolean; eol: boolean }
/** Text pieces in top-left page coordinates (points, y down). fonts=true also reads bold/italic (slower). */
async function textItems(page: PDFPageProxy, fonts = false): Promise<TItem[]> {
  if (fonts) await page.getOperatorList()
  const tc = await page.getTextContent(), vp = page.getViewport({ scale: 1 }), res: TItem[] = []
  for (const it of tc.items as { str?: string; transform: number[]; width: number; fontName: string; hasEOL?: boolean }[]) {
    if (typeof it.str !== 'string') continue
    const [, , c, d, e, f] = it.transform, [x, y] = vp.convertToViewportPoint(e, f)
    let bold = false, italic = false
    if (fonts && page.commonObjs.has(it.fontName)) {
      const fo = page.commonObjs.get(it.fontName) as { name?: string; bold?: boolean; black?: boolean; italic?: boolean }
      bold = !!(fo.bold || fo.black) || /bold|black|heavy|semibold|demi/i.test(fo.name ?? '')
      italic = !!fo.italic || /italic|oblique/i.test(fo.name ?? '')
    }
    res.push({ s: it.str, x, y, w: it.width, size: Math.hypot(c, d) || 10, bold, italic, eol: !!it.hasEOL })
  }
  return res
}
/** Every page's text pieces as the reader sees the page (y down, rotation applied), in points, with the page size. */
export async function pageTexts(f: FileIn) {
  const doc = await openPdf(f)
  try {
    return await eachPage(doc, all(doc.numPages), async (p) => { const v = p.getViewport({ scale: 1 }); return { W: v.width, H: v.height, items: await textItems(p) } })
  } finally { await doc.destroy() }
}
type Seg = { x: number; x1: number; text: string; size: number; bold: boolean; italic: boolean; runs: { t: string; bold: boolean; italic: boolean }[] }
type Line = { y: number; x: number; x1: number; size: number; segs: Seg[] }
const lineText = (l: Line, sep = ' ') => l.segs.map((s) => s.text).join(sep).trim()
function addTo(l: Line, it: TItem) {
  const last = l.segs[l.segs.length - 1], gap = it.x - l.x1, sz = Math.max(it.size, l.size)
  if (!it.s.trim()) { if (last && !/\s$/.test(last.text)) { last.text += ' '; last.runs[last.runs.length - 1].t += ' ' } return } // pdf.js fills gaps with spaces: never let them bridge columns
  if (!last || gap > 1.1 * sz) l.segs.push({ x: it.x, x1: it.x + it.w, text: it.s.trimStart(), size: it.size, bold: it.bold, italic: it.italic, runs: [{ t: it.s.trimStart(), bold: it.bold, italic: it.italic }] })
  else {
    const space = gap > 0.12 * sz && !/\s$/.test(last.text) && !/^\s/.test(it.s) ? ' ' : ''
    last.text += space + it.s; last.x1 = Math.max(last.x1, it.x + it.w); last.size = Math.max(last.size, it.size)
    last.bold &&= it.bold || !it.s.trim(); last.italic &&= it.italic || !it.s.trim()
    const r = last.runs[last.runs.length - 1]
    if (r.bold === it.bold && r.italic === it.italic) r.t += space + it.s; else last.runs.push({ t: space + it.s, bold: it.bold, italic: it.italic })
  }
  l.x1 = Math.max(l.x1, it.x + it.w); l.size = Math.max(l.size, it.size)
}
const tidy = (ls: Line[]) => ls.filter((l) => { l.segs = l.segs.filter((s) => (s.text = s.text.trimEnd()).length); return l.segs.length })
/** Lines in the order the PDF writes them: keeps columns of text together. */
function streamLines(items: TItem[]): Line[] {
  const lines: Line[] = []; let cur: Line | null = null
  for (const it of items) {
    if (!it.s) { if (it.eol) cur = null; continue }
    if (!it.s.trim() && !cur) continue
    if (!cur || Math.abs(it.y - cur.y) > 0.5 * Math.max(it.size, cur.size) || it.x < cur.x1 - 3 * it.size) { cur = { y: it.y, x: it.x, x1: it.x, size: it.size, segs: [] }; lines.push(cur) }
    addTo(cur, it); if (it.eol) cur = null
  }
  return tidy(lines)
}
/** Lines grouped by height on the page, left to right: best for tables. */
function geoLines(items: TItem[]): Line[] {
  const hs = items.filter((i) => i.s.trim()).sort((a, b) => a.y - b.y || a.x - b.x), rows: TItem[][] = []
  for (const it of hs) { const r = rows[rows.length - 1]; if (r && Math.abs(r[0].y - it.y) < 0.45 * Math.max(r[0].size, it.size)) r.push(it); else rows.push([it]) }
  return tidy(rows.map((r) => { r.sort((a, b) => a.x - b.x); const l: Line = { y: r[0].y, x: r[0].x, x1: r[0].x, size: 0, segs: [] }; for (const it of r) addTo(l, it); return l }))
}
type Block = { table: string[][] } | { line: Line }
/** Runs of 3+ lines that share 2+ column gaps become tables. */
function findTables(lines: Line[], minCols = 2): Block[] {
  const blocks: Block[] = []; let i = 0
  while (i < lines.length) {
    if (lines[i].segs.length >= 2) {
      let j = i + 1
      while (j < lines.length && lines[j].segs.length >= 2 && Math.abs(lines[j].y - lines[j - 1].y) < 3.5 * Math.max(lines[j].size, lines[j - 1].size)) j++
      if (j - i >= 3) {
        const run = lines.slice(i, j), iv = run.flatMap((l) => l.segs.map((s) => [s.x, s.x1])).sort((a, b) => a[0] - b[0]), cols: number[][] = []
        for (const [a, b] of iv) { const c = cols[cols.length - 1]; if (c && a <= c[1] + 2) c[1] = Math.max(c[1], b); else cols.push([a, b]) }
        if (cols.length >= minCols) {
          blocks.push({ table: run.map((l) => { const cells = cols.map(() => ''); for (const s of l.segs) { const m = (s.x + s.x1) / 2, k = Math.max(0, cols.findIndex((c) => m >= c[0] - 2 && m <= c[1] + 2)); cells[k] = cells[k] ? `${cells[k]} ${s.text}` : s.text } return cells }) })
          i = j; continue
        }
      }
    }
    blocks.push({ line: lines[i] }); i++
  }
  return blocks
}
const NO_TEXT = 'This PDF has no text in it, only scanned pictures'
/** Every page's pieces of text, in reading order, as boxes (top-left points, y at the baseline), with the page size. */
export async function pageSegs(f: FileIn) {
  const doc = await openPdf(f)
  try {
    return await eachPage(doc, all(doc.numPages), async (p) => {
      const v = p.getViewport({ scale: 1 }), lines = streamLines(await textItems(p))
      return { W: v.width, H: v.height, segs: lines.flatMap((l) => l.segs.map((s) => ({ text: s.text, x: s.x, x1: s.x1, y: l.y, size: s.size, bold: s.bold }))) }
    })
  } finally { await doc.destroy() }
}

// ───────────────────────── tools ─────────────────────────
const pdfToImages: ToolDef = {
  id: 'pdf-jpg', accept: ['pdf'],
  options: [
    { key: 'format', label: 'Picture type', kind: 'select', choices: [{ value: 'jpg', label: 'JPG' }, { value: 'png', label: 'PNG' }], default: 'jpg' },
    { key: 'quality', label: 'Quality', kind: 'select', choices: [{ value: '150', label: 'Standard (150 dpi)' }, { value: '300', label: 'High (300 dpi)' }], default: '150' },
    { key: 'pages', label: 'Pages', kind: 'pages', hint: 'Leave empty for every page, or write 1-3, 5', default: '' },
  ],
  async run([f], o) {
    const doc = await openPdf(f)
    try {
      const idx = String(o.pages ?? '').trim() ? pageSpec(String(o.pages), doc.numPages) : all(doc.numPages)
      const png = o.format === 'png', dpi = Number(o.quality) || 150, b = base(f.name)
      const files = await eachPage(doc, idx, async (p, i) => {
        const d = await drawPage(p, dpi)
        try { return out(`${b} page ${i + 1}.${png ? 'png' : 'jpg'}`, await encode(d.canvas, png ? 'image/png' : 'image/jpeg', 0.9)) } finally { release(d.canvas) }
      })
      return { files, note: `${plural(files.length, 'page')} saved as ${png ? 'PNG' : 'JPG'} at ${dpi} dpi` }
    } finally { await doc.destroy() }
  },
}

/** Small pictures of a PDF's first pages, for previews: up to `max` pages, `width` pixels wide, as JPG. */
export async function pdfThumbs(f: FileIn, max: number, width: number) {
  const doc = await openPdf(f)
  try {
    const pages = await eachPage(doc, all(Math.min(max, doc.numPages)), async (p) => {
      const d = await drawPage(p, (width / p.getViewport({ scale: 1 }).width) * 72)
      try { return await encode(d.canvas, 'image/jpeg', 0.8) } finally { release(d.canvas) }
    })
    return { pages, count: doc.numPages }
  } finally { await doc.destroy() }
}

async function pdfLines(doc: PDFDocumentProxy) {
  const perPage = await eachPage(doc, all(doc.numPages), async (p) => streamLines(await textItems(p)))
  return { perPage, empty: perPage.flatMap((l, i) => (l.length ? [] : [i])) }
}
const pdfToText: ToolDef = {
  id: 'pdf-txt', accept: ['pdf'],
  async run([f]) {
    const doc = await openPdf(f)
    try {
      const { perPage, empty } = await pdfLines(doc)
      if (empty.length === doc.numPages) throw new ToolError(`${NO_TEXT}. Use OCR to read it`)
      const txt = perPage.map((ls) => ls.map((l) => lineText(l, '\t')).join('\n')).join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
      const words = txt.split(/\s+/).filter(Boolean).length
      const note = `Text from ${plural(doc.numPages - empty.length, 'page')}, ${plural(words, 'word')}` + (empty.length ? `. Page${empty.length > 1 ? 's' : ''} ${listPages(empty)} had no text (scanned pictures)` : '')
      return { files: [out(`${base(f.name)}.txt`, bytes(txt))], note, text: txt.length > 600 ? txt.slice(0, 600).trimEnd() + '…' : txt }
    } finally { await doc.destroy() }
  },
}

/** Every picture painted on a page, as RGBA canvases. */
async function pageImages(page: PDFPageProxy, lib: Pdfjs): Promise<Canvas[]> {
  const ops = await page.getOperatorList(), { OPS, ImageKind } = lib, res: Canvas[] = []
  const getObj = (name: string) => new Promise<unknown>((resolve) => {
    const store = name.startsWith('g_') ? page.commonObjs : page.objs
    const t = setTimeout(() => resolve(null), 5000)
    try { store.get(name, (v: unknown) => { clearTimeout(t); resolve(v) }) } catch { clearTimeout(t); resolve(null) }
  })
  for (let k = 0; k < ops.fnArray.length; k++) {
    const fn = ops.fnArray[k], args = ops.argsArray[k]
    let img: { width: number; height: number; kind?: number; data?: Uint8ClampedArray | Uint8Array; bitmap?: ImageBitmap } | null = null
    if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) img = (await getObj(args[0])) as typeof img
    else if (fn === OPS.paintInlineImageXObject) img = args[0]
    if (!img || img.width < 16 || img.height < 16) continue
    const c = makeCanvas(img.width, img.height), ctx = c.getContext('2d') as Ctx
    if (img.bitmap) ctx.drawImage(img.bitmap, 0, 0)
    else if (img.data) {
      const id = ctx.createImageData(img.width, img.height), dst = id.data, src = img.data, n = img.width * img.height
      if (img.kind === ImageKind.RGBA_32BPP) dst.set(src.subarray(0, n * 4))
      else if (img.kind === ImageKind.RGB_24BPP) for (let i = 0, j = 0; i < n; i++, j += 3) { dst[i * 4] = src[j]; dst[i * 4 + 1] = src[j + 1]; dst[i * 4 + 2] = src[j + 2]; dst[i * 4 + 3] = 255 }
      else if (img.kind === ImageKind.GRAYSCALE_1BPP) {
        const row = (img.width + 7) >> 3
        for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const on = (src[y * row + (x >> 3)] >> (7 - (x & 7))) & 1, o = (y * img.width + x) * 4; dst[o] = dst[o + 1] = dst[o + 2] = on ? 255 : 0; dst[o + 3] = 255 }
      } else continue
      ctx.putImageData(id, 0, 0)
    } else continue
    res.push(c)
  }
  return res
}
const hash = (b: Uint8Array) => { let h = 2166136261; for (let i = 0; i < b.length; i += 7) h = Math.imul(h ^ b[i], 16777619); return `${b.length}:${h >>> 0}` }
const extractImages: ToolDef = {
  id: 'extract-images', accept: ['pdf'],
  async run([f]) {
    const doc = await openPdf(f), { lib } = await getPdfjs()
    try {
      const files: FileOut[] = [], seen = new Set<string>(), onPages = new Set<number>(), b = base(f.name)
      await eachPage(doc, all(doc.numPages), async (p, i) => {
        for (const c of await pageImages(p, lib)) {
          const png = await encode(c, 'image/png'); release(c)
          const h = hash(png); if (seen.has(h)) continue
          seen.add(h); onPages.add(i); files.push(out(`${b} image ${files.length + 1}.png`, png))
        }
      })
      if (!files.length) throw new ToolError('This PDF has no pictures in it')
      return { files, note: `Found ${plural(files.length, 'picture')} on ${plural(onPages.size, 'page')}` }
    } finally { await doc.destroy() }
  },
}

/** Share of the page covered by pictures (0–1), and whether there are any. */
async function imageCover(page: PDFPageProxy, lib: Pdfjs) {
  const ops = await page.getOperatorList(), { OPS } = lib, v = page.getViewport({ scale: 1 })
  const mul = (m: number[], n: number[]) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
  let ctm = [1, 0, 0, 1, 0, 0]; const stack: number[][] = []; let area = 0, count = 0
  for (let k = 0; k < ops.fnArray.length; k++) {
    const fn = ops.fnArray[k], a = ops.argsArray[k]
    if (fn === OPS.save) stack.push(ctm)
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm
    else if (fn === OPS.transform) ctm = mul(ctm, a)
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(a?.[0]) || ArrayBuffer.isView(a?.[0])) ctm = mul(ctm, Array.from(a[0] as number[])) }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageXObjectRepeat) {
      count++; const det = Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])
      area += fn === OPS.paintImageXObjectRepeat ? det * Math.abs(a[1] * a[2]) * Math.max(1, (a[3]?.length ?? 2) / 2) : det
    }
  }
  return { count, cover: Math.min(1, area / (v.width * v.height)) }
}
const LADDER: [number, number][] = [[150, 0.72], [120, 0.6], [100, 0.5], [85, 0.42], [72, 0.35]]
const compress: ToolDef = {
  id: 'compress', accept: ['pdf'],
  options: [
    { key: 'mode', label: 'How much', kind: 'select', default: 'balanced', choices: [
      { value: 'basic', label: 'Basic (keeps text, lossless)' }, { value: 'balanced', label: 'Balanced (shrinks photo pages, keeps text pages)' }, { value: 'strong', label: 'Strong (smallest, pages become pictures)' }] },
    { key: 'target', label: 'Target size in MB', kind: 'number', min: 0, hint: 'Optional. Leave empty to skip' },
  ],
  async run([f], o) {
    const doc = await openPdf(f), { lib } = await getPdfjs(), inSize = f.bytes.length, mode = String(o.mode || 'balanced')
    try {
      const target = Number(o.target) > 0 ? Number(o.target) * 1048576 : 0
      const tries: { b: Uint8Array; how: string }[] = []
      const basic = async () => {
        const { PDFDocument } = await import('@cantoo/pdf-lib')
        const d = await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false })
        if (d.isEncrypted) throw new ToolError('This PDF is locked. Unlock it first, then compress it')
        tries.push({ b: await d.save({ useObjectStreams: true }), how: 'basic' })
      }
      const raster = async (dpi: number, q: number) => tries.push({ b: await rebuild(f, doc, () => ({ dpi, q })), how: `${dpi} dpi` })
      await basic()
      if (mode === 'strong') await raster(110, 0.6)
      if (mode === 'balanced') {
        let changed = 0
        const b = await rebuild(f, doc, async (_, p) => {
          const { count, cover } = await imageCover(p, lib); if (!count) return null
          const chars = (await p.getTextContent()).items.reduce((n, it) => n + ('str' in it ? it.str.length : 0), 0)
          if (cover >= 0.3 || chars < 80) { changed++; return { dpi: 150, q: 0.72 } }
          return null
        })
        if (changed) tries.push({ b, how: 'balanced' })
      }
      const best = () => tries.reduce((a, b) => (b.b.length < a.b.length ? b : a))
      if (target && best().b.length > target) {
        for (const [dpi, q] of LADDER.filter(([d]) => mode !== 'strong' || d < 110)) { await raster(dpi, q); if (best().b.length <= target) break }
      }
      const win = best(), smaller = win.b.length < inSize
      const pct = Math.round((1 - win.b.length / inSize) * 100)
      const res = smaller ? win.b : f.bytes
      let note = smaller ? `${size(inSize)} → ${size(win.b.length)} (${pct}% smaller)` : 'Already as small as it gets'
      if (smaller && win.how !== 'basic' && win.how !== 'balanced') note += '. Pages are now pictures'
      if (target && res.length > target) note += `. Could not get under ${size(target)}`
      return { files: [out(`${base(f.name)} compressed.pdf`, res)], note }
    } finally { await doc.destroy() }
  },
}

const grayscale: ToolDef = {
  id: 'grayscale', accept: ['pdf'],
  async run([f]) {
    const doc = await openPdf(f)
    try {
      const b = await rebuild(f, doc, () => ({ dpi: 200, q: 0.8, paint: toGrey }))
      return { files: [out(`${base(f.name)} grey.pdf`, b)], note: `${plural(doc.numPages, 'page')} in grey. The text is now part of the picture, so it can't be selected` }
    } finally { await doc.destroy() }
  },
}

let measurer: Ctx | null = null
const measure = (s: string, sz: number) => { measurer ??= ctx2d(makeCanvas(8, 8)); measurer.font = `${sz}px sans-serif`; return measurer.measureText(s).width }
const redact: ToolDef = {
  id: 'redact', accept: ['pdf'],
  options: [{ key: 'words', label: 'Words to hide', kind: 'text', required: true, hint: 'Separate with commas, like Asha Rao, 1,200' }],
  async run([f], o) {
    const words = String(o.words ?? '').split(/,(?!\d{3}\b)/).map((w) => w.trim().toLowerCase()).filter(Boolean)
    if (!words.length) throw new ToolError('Write the words to hide, separated by commas')
    const doc = await openPdf(f)
    try {
      type Box = number[][] // 4 corners in PDF space
      const hits: Box[][] = []; let anyText = false
      await eachPage(doc, all(doc.numPages), async (p, i) => {
        const tc = await p.getTextContent(), boxes: Box[] = []
        for (const it of tc.items as { str?: string; transform: number[]; width: number }[]) {
          if (!it.str) continue; anyText ||= !!it.str.trim()
          const low = it.str.toLowerCase(), [a, b, c, d, e, ff] = it.transform, fs = Math.hypot(c, d) || 10, la = Math.hypot(a, b) || 1
          const ux = a / la, uy = b / la, vx = c / fs, vy = d / fs, full = measure(it.str, fs) || 1
          for (const w of words) for (let k = low.indexOf(w); k >= 0; k = low.indexOf(w, k + w.length)) {
            const x0 = (measure(it.str.slice(0, k), fs) / full) * it.width - 0.05 * fs, x1 = (measure(it.str.slice(0, k + w.length), fs) / full) * it.width + 0.05 * fs
            const pt = (s: number, t: number) => [e + ux * s + vx * t, ff + uy * s + vy * t]
            boxes.push([pt(x0, -0.28 * fs), pt(x1, -0.28 * fs), pt(x1, 1.0 * fs), pt(x0, 1.0 * fs)])
          }
        }
        hits[i] = boxes
      })
      const total = hits.reduce((n, b) => n + b.length, 0), pagesHit = hits.flatMap((b, i) => (b.length ? [i] : []))
      if (!total) throw new ToolError(anyText ? `Could not find ${words.map((w) => `“${w}”`).join(', ')} in this PDF` : `${NO_TEXT}, so words can't be found. Run OCR first`)
      const b = await rebuild(f, doc, (i) => hits[i].length ? { dpi: 200, q: 0.85, paint: (d) => {
        d.ctx.fillStyle = '#000'
        for (const box of hits[i]) { d.ctx.beginPath(); box.forEach(([x, y], k) => { const [px, py] = d.vp.convertToViewportPoint(x, y); if (k) d.ctx.lineTo(px, py); else d.ctx.moveTo(px, py) }); d.ctx.closePath(); d.ctx.fill(); d.ctx.lineWidth = 2; d.ctx.strokeStyle = '#000'; d.ctx.stroke() }
      } } : null)
      return { files: [out(`${base(f.name)} redacted.pdf`, b)], note: `Hid ${plural(total, 'match', 'matches')} on ${plural(pagesHit.length, 'page')}. ${pagesHit.length === 1 ? 'That page is' : 'Those pages are'} now pictures, so the words are gone for good`, text: `${plural(total, 'match', 'matches')} hidden on page${pagesHit.length > 1 ? 's' : ''} ${listPages(pagesHit)}` }
    } finally { await doc.destroy() }
  },
}

const pdfToWord: ToolDef = {
  id: 'pdf-word', accept: ['pdf'],
  async run([f]) {
    const doc = await openPdf(f)
    try {
      const perPage = await eachPage(doc, all(doc.numPages), async (p) => streamLines(await textItems(p, true)))
      const empty = perPage.flatMap((l, i) => (l.length ? [] : [i]))
      if (empty.length === doc.numPages) throw new ToolError(`${NO_TEXT}. Run OCR first, then convert it`)
      const D = await import('docx')
      // body size = the size most characters use
      const tally = new Map<number, number>(); for (const l of perPage.flat()) { const k = Math.round(l.size); tally.set(k, (tally.get(k) ?? 0) + lineText(l).length) }
      const body = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11
      const kids: (InstanceType<typeof D.Paragraph> | InstanceType<typeof D.Table>)[] = []
      let headings = 0, tables = 0
      perPage.forEach((lines, pi) => {
        let first = pi > 0
        const push = (x: InstanceType<typeof D.Paragraph> | InstanceType<typeof D.Table>) => { kids.push(x); first = false }
        const maxW = Math.max(1, ...lines.map((l) => l.x1 - l.x))
        let para: Line[] = []
        const flush = () => {
          if (!para.length) return
          const runs: { t: string; bold: boolean; italic: boolean }[] = []
          para.forEach((l, k) => {
            for (const [si, s] of l.segs.entries()) for (const [ri, r] of s.runs.entries()) {
              let t = r.t; if (ri === 0 && (si > 0 || k > 0)) { const prev = runs[runs.length - 1]; if (prev && /-$/.test(prev.t) && /^[a-z]/.test(t)) prev.t = prev.t.slice(0, -1); else t = ' ' + t.trimStart() }
              runs.push({ t, bold: r.bold, italic: r.italic })
            }
          })
          const ratio = para[0].size / body, short = para.length <= 2 && lineText(para[0]).length < 90
          const heading = short && ratio >= 1.6 ? D.HeadingLevel.HEADING_1 : short && ratio >= 1.15 ? D.HeadingLevel.HEADING_2 : undefined
          if (heading) headings++
          push(new D.Paragraph({ heading, pageBreakBefore: first, spacing: { before: heading ? 240 : 0, after: 120 }, children: runs.map((r) => new D.TextRun({ text: r.t, bold: heading ? undefined : r.bold, italics: r.italic, size: heading ? undefined : Math.round(Math.min(36, Math.max(14, para[0].size * 2))) })) }))
          para = []
        }
        for (const blk of findTables(lines, 3)) {
          if ('table' in blk) {
            flush(); tables++
            push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: blk.table.map((r, ri) => new D.TableRow({ children: r.map((c) => new D.TableCell({ children: [new D.Paragraph({ children: [new D.TextRun({ text: c, bold: ri === 0 })] })] })) })) }))
            continue
          }
          const l = blk.line, prev = para[para.length - 1]
          const joins = prev && Math.abs(l.size - prev.size) < 0.12 * prev.size && l.y - prev.y > 0 && l.y - prev.y < 1.9 * prev.size && !((prev.x1 - prev.x) < 0.7 * maxW && /[.:!?]$/.test(lineText(prev))) && prev.size / body < 1.15
          if (!joins) flush()
          para.push(l)
        }
        flush()
        if (!lines.length) kids.push(new D.Paragraph({ pageBreakBefore: pi > 0, children: [] }))
      })
      const docx = new D.Document({ creator: 'StackIt', sections: [{ children: kids }] })
      const b = new Uint8Array(await D.Packer.toArrayBuffer(docx))
      const note = `${plural(doc.numPages, 'page')} turned into an editable Word file` + (headings || tables ? ` with ${[headings && plural(headings, 'heading'), tables && plural(tables, 'table')].filter(Boolean).join(' and ')}` : '') + (empty.length ? `. Page${empty.length > 1 ? 's' : ''} ${listPages(empty)} had no text (scanned)` : '')
      return { files: [out(`${base(f.name)}.docx`, b)], note }
    } finally { await doc.destroy() }
  },
}

type Cell = string | number | { t: 'n'; v: number; z: string }
/** Numbers become real numbers; 1,200 keeps its thousands separator as a format. */
const asCell = (s: string): Cell => (s.length > 15 ? s : /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? { t: 'n', v: Number(s.replace(/,/g, '')), z: s.includes('.') ? '#,##0.00' : '#,##0' } : /^-?\d+(\.\d+)?$/.test(s) && !/^0\d/.test(s) ? Number(s) : s)
async function tablesOf(f: FileIn) {
  const doc = await openPdf(f)
  try {
    const pagesBlocks = await eachPage(doc, all(doc.numPages), async (p) => findTables(geoLines(await textItems(p))))
    if (pagesBlocks.every((b) => !b.length)) throw new ToolError(`${NO_TEXT}. Run OCR first, then convert it`)
    return pagesBlocks
  } finally { await doc.destroy() }
}
async function xlsxOf(sheets: { name: string; rows: Cell[][] }[]) {
  const XLSX = await import('xlsx'), wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows)
    const widths: number[] = []; s.rows.forEach((r) => r.forEach((c, i) => (widths[i] = Math.min(60, Math.max(widths[i] ?? 8, String(typeof c === 'object' ? c.v : c).length + 3)))))
    ws['!cols'] = widths.map((wch) => ({ wch }))
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31))
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
}
const pdfToExcel: ToolDef = {
  id: 'pdf-excel', accept: ['pdf'],
  async run([f]) {
    const pb = await tablesOf(f), nT = pb.flat().filter((b) => 'table' in b).length
    const sheets = pb.map((blocks, i) => ({ name: `Page ${i + 1}`, rows: blocks.flatMap((b) => ('table' in b ? b.table.map((r) => r.map(asCell)) : [[lineText(b.line)]])) }))
    const note = nT ? `Found ${plural(nT, 'table')}. One sheet per page, table cells in their own columns` : 'No tables found, so each line of text is in its own row'
    return { files: [out(`${base(f.name)}.xlsx`, await xlsxOf(sheets))], note }
  },
}
const pdfTable: ToolDef = {
  id: 'pdf-table', accept: ['pdf'],
  options: [{ key: 'format', label: 'Save as', kind: 'select', default: 'xlsx', choices: [{ value: 'xlsx', label: 'Excel (.xlsx)' }, { value: 'csv', label: 'CSV' }] }],
  async run([f], o) {
    const pb = await tablesOf(f), b = base(f.name)
    let found = pb.flatMap((blocks, pi) => blocks.flatMap((x) => ('table' in x ? [{ page: pi + 1, rows: x.table.map((r) => r.map(asCell)) }] : [])))
    const none = !found.length
    if (none) found = [{ page: 0, rows: pb.flat().map((x) => ('line' in x ? [lineText(x.line)] : [])) }]
    const note = none ? 'No tables found, so each line of text is in its own row' : `Found ${plural(found.length, 'table')} on ${plural(new Set(found.map((t) => t.page)).size, 'page')}`
    if (o.format === 'csv') {
      const XLSX = await import('xlsx')
      const files = found.map((t, i) => out(found.length > 1 ? `${b} table ${i + 1}.csv` : `${b}${none ? '' : ' table'}.csv`, bytes('﻿' + XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(t.rows), { rawNumbers: true }))))
      return { files, note }
    }
    const sheets = found.map((t, i) => ({ name: none ? 'Text' : `Table ${i + 1} (page ${t.page})`, rows: t.rows }))
    return { files: [out(`${b}${none ? '' : ' tables'}.xlsx`, await xlsxOf(sheets))], note }
  },
}

const pdfToPpt: ToolDef = {
  id: 'pdf-ppt', accept: ['pdf'],
  options: [{ key: 'shape', label: 'Slide shape', kind: 'select', default: '16x9', choices: [{ value: '16x9', label: 'Wide (16:9)' }, { value: '4x3', label: 'Standard (4:3)' }] }],
  async run([f], o) {
    const doc = await openPdf(f)
    try {
      const { default: PptxGenJS } = await import('pptxgenjs'), pptx = new PptxGenJS()
      const wide = o.shape !== '4x3'; pptx.layout = wide ? 'LAYOUT_16x9' : 'LAYOUT_4x3'
      const W = 10, H = wide ? 5.625 : 7.5
      await eachPage(doc, all(doc.numPages), async (p) => {
        const d = await drawPage(p, 150)
        try {
          const jpg = await encode(d.canvas, 'image/jpeg', 0.85), s = Math.min(W / d.wPt, H / d.hPt), w = d.wPt * s, h = d.hPt * s
          let bin = ''; for (let i = 0; i < jpg.length; i += 0x8000) bin += String.fromCharCode(...jpg.subarray(i, i + 0x8000))
          pptx.addSlide().addImage({ data: 'image/jpeg;base64,' + btoa(bin), x: (W - w) / 2, y: (H - h) / 2, w, h })
        } finally { release(d.canvas) }
      })
      const b = (await pptx.write({ outputType: 'uint8array' })) as Uint8Array
      return { files: [out(`${base(f.name)}.pptx`, new Uint8Array(b))], note: `${plural(doc.numPages, 'slide')}, one page on each. Slides show the pages as pictures` }
    } finally { await doc.destroy() }
  },
}

// ── compare ──
type Op = { t: '=' | '-' | '+'; a?: string; b?: string }
/** Myers diff on two lists (compared with eq keys). Returns null if they differ too much to diff in memory. */
function myers(a: string[], b: string[], ka = a, kb = b, limit = 3000): Op[] | null {
  let s = 0; while (s < a.length && s < b.length && ka[s] === kb[s]) s++
  let ea = a.length, eb = b.length; while (ea > s && eb > s && ka[ea - 1] === kb[eb - 1]) { ea--; eb-- }
  const N = ea - s, M = eb - s, MAX = N + M, off = MAX + 1, v = new Int32Array(2 * MAX + 3), trace: Int32Array[] = []
  const A = (i: number) => ka[s + i], B = (j: number) => kb[s + j]
  let D = -1
  for (let d = 0; d <= MAX && D < 0; d++) {
    if (d > limit) return null
    trace.push(v.slice(off - d - 1, off + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1, y = x - k
      while (x < N && y < M && A(x) === B(y)) { x++; y++ }
      v[off + k] = x; if (x >= N && y >= M) { D = d; break }
    }
  }
  const mid: Op[] = []; let x = N, y = M
  for (let d = D; d > 0; d--) {
    const pv = trace[d], g = (k: number) => pv[k + d + 1], k = x - y
    const pk = k === -d || (k !== d && g(k - 1) < g(k + 1)) ? k + 1 : k - 1, px = g(pk), py = px - pk
    while (x > px && y > py) { x--; y--; mid.push({ t: '=', a: a[s + x], b: b[s + y] }) }
    if (x === px) { y--; mid.push({ t: '+', b: b[s + y] }) } else { x--; mid.push({ t: '-', a: a[s + x] }) }
  }
  while (x > 0 && y > 0) { x--; y--; mid.push({ t: '=', a: a[s + x], b: b[s + y] }) }
  return [...a.slice(0, s).map((l, i) => ({ t: '=' as const, a: l, b: b[i] })), ...mid.reverse(), ...a.slice(ea).map((l, i) => ({ t: '=' as const, a: l, b: b[eb + i] }))]
}
async function linesOf(f: FileIn): Promise<string[]> {
  const e = ext(f.name)
  if (e === 'pdf' || (!e && isPdf(f))) {
    const doc = await openPdf(f)
    try { const { perPage, empty } = await pdfLines(doc); if (empty.length === doc.numPages) throw new ToolError(`${f.name} has no text in it, only scanned pictures. Run OCR first`); return perPage.flat().map((l) => lineText(l)) } finally { await doc.destroy() }
  }
  let t: string
  if (e === 'docx') {
    const mammoth = await import('mammoth')
    try { t = (await mammoth.extractRawText({ arrayBuffer: f.bytes.slice().buffer as ArrayBuffer })).value } catch { throw new ToolError(`${f.name} could not be read as a Word file`) }
  } else if (['txt', 'md', 'csv', 'html', 'htm', 'json'].includes(e)) t = decode(f.bytes)
  else throw new ToolError(`${f.name} can't be compared. Use PDF, Word (.docx) or text files`)
  return t.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim())
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
function wordMarks(a: string, b: string): [string, string] {
  const ta = a.split(/(\s+)/), tb = b.split(/(\s+)/), ops = myers(ta, tb, ta, tb, 400)
  if (!ops) return [`<del>${esc(a)}</del>`, `<ins>${esc(b)}</ins>`]
  let l = '', r = ''
  for (const o of ops) { if (o.t === '=') { l += esc(o.a!); r += esc(o.b!) } else if (o.t === '-') l += o.a!.trim() ? `<del>${esc(o.a!)}</del>` : esc(o.a!); else r += o.b!.trim() ? `<ins>${esc(o.b!)}</ins>` : esc(o.b!) }
  return [l, r]
}
const compare: ToolDef = {
  id: 'compare', accept: ['pdf', 'docx', 'txt', 'md'], minFiles: 2, maxFiles: 2,
  async run([fa, fb]) {
    const [a, b] = [await linesOf(fa), await linesOf(fb)]
    const ops: Op[] = myers(a, b, a.map(norm), b.map(norm), 6000) ?? [...a.map((l) => ({ t: '-' as const, a: l })), ...b.map((l) => ({ t: '+' as const, b: l }))]
    // pair removals with additions next to them as "changed"
    type Row = { t: '=' | '~' | '-' | '+'; a?: string; b?: string; na?: number; nb?: number }
    const rows: Row[] = []; let ia = 0, ib = 0
    for (let i = 0; i < ops.length;) {
      if (ops[i].t === '=') { rows.push({ t: '=', a: ops[i].a, b: ops[i].b, na: ++ia, nb: ++ib }); i++; continue }
      const del: string[] = [], add: string[] = []
      while (i < ops.length && ops[i].t !== '=') { if (ops[i].t === '-') del.push(ops[i].a!); else add.push(ops[i].b!); i++ }
      for (let k = 0; k < Math.max(del.length, add.length); k++) {
        if (k < del.length && k < add.length) rows.push({ t: '~', a: del[k], b: add[k], na: ++ia, nb: ++ib })
        else if (k < del.length) rows.push({ t: '-', a: del[k], na: ++ia })
        else rows.push({ t: '+', b: add[k], nb: ++ib })
      }
    }
    const n = { '~': 0, '+': 0, '-': 0 }; for (const r of rows) if (r.t !== '=') n[r.t]++
    const same = !n['~'] && !n['+'] && !n['-']
    const summary = same ? 'The two files have the same text' : `${plural(n['~'], 'line')} changed, ${n['+']} added, ${n['-']} removed`
    // report: side by side, long unchanged stretches folded
    const show = rows.map((r, i) => r.t !== '=' || rows.slice(Math.max(0, i - 2), i + 3).some((x) => x.t !== '='))
    let body = '', folded = 0
    const fold = () => { if (folded) body += `<tr class="fold"><td colspan="4">${plural(folded, 'line')} the same</td></tr>`; folded = 0 }
    rows.forEach((r, i) => {
      if (!show[i]) { folded++; return } fold()
      const [l, rr] = r.t === '~' ? wordMarks(r.a!, r.b!) : [r.a != null ? esc(r.a) : '', r.b != null ? esc(r.b) : '']
      const cl = { '=': '', '~': 'chg', '-': 'del', '+': 'add' }[r.t]
      body += `<tr class="${cl}"><td class="n">${r.na ?? ''}</td><td class="l">${l}</td><td class="n">${r.nb ?? ''}</td><td class="r">${rr}</td></tr>`
    })
    fold()
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(fa.name)} vs ${esc(fb.name)}</title><style>
body{font:14px/1.5 system-ui,-apple-system,sans-serif;margin:24px;color:#1a1a1a}h1{font-size:18px;margin:0 0 4px}p{margin:0 0 16px;color:#555}
table{border-collapse:collapse;width:100%;table-layout:fixed}td{padding:3px 8px;vertical-align:top;white-space:pre-wrap;word-break:break-word;border-bottom:1px solid #eee}
td.n{color:#999;text-align:right;font-size:12px}th{text-align:left;padding:6px 8px;border-bottom:2px solid #ddd}
tr.add td.r,tr.chg td.r{background:#e6f6ea}tr.del td.l,tr.chg td.l{background:#fdecec}ins{background:#b5e8c0;text-decoration:none}del{background:#f6c4c4}
tr.fold td{color:#888;text-align:center;font-size:12px;background:#fafafa}</style></head><body>
<h1>${esc(fa.name)} → ${esc(fb.name)}</h1><p>${esc(summary)}. Removed text is red on the left, added text is green on the right.</p>
<table><colgroup><col style="width:3.5em"><col><col style="width:3.5em"><col></colgroup><thead><tr><th></th><th>${esc(fa.name)}</th><th></th><th>${esc(fb.name)}</th></tr></thead><tbody>${body}</tbody></table></body></html>`
    return { files: [out(`${base(fa.name)} vs ${base(fb.name)}.html`, bytes(html))], note: summary, text: summary }
  },
}

// ── OCR (tesseract.js, fully offline: worker, wasm core and English data are local files) ──
// Loaded only when OCR runs: about 3 MB of engine + 3 MB of English data.
async function getTesseract() {
  const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]))
  const [T, worker, core, eng] = await Promise.all([
    import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'),
    simd ? import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url') : import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
    import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
  ])
  // In the app the three files are shipped with the app and handed over as blob URLs (the single-file engine leaves them out).
  const given = (globalThis as unknown as { __stackitOcr?: { worker: string; core: string; lang: string } }).__stackitOcr
  const paths = given ?? { worker: worker.default, core: core.default, lang: eng.default }
  if (!paths.worker) throw new ToolError('Reading text is still getting ready. Try again in a moment.')
  // tesseract.js fetches `${langPath}/eng.traineddata.gz`; a trailing # makes that suffix a fragment, so the bundled file is fetched as is.
  return (T.default ?? T).createWorker('eng', 1, { workerPath: paths.worker, corePath: paths.core, langPath: paths.lang + '#', workerBlobURL: false, cacheMethod: 'none', gzip: true })
}
type OcrPage = { text: string; words: { t: string; x0: number; y0: number; x1: number; y1: number }[]; conf: number }
const ocr: ToolDef = {
  id: 'ocr', accept: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
  options: [{ key: 'output', label: 'Save as', kind: 'select', default: 'pdf', choices: [{ value: 'pdf', label: 'Searchable PDF' }, { value: 'txt', label: 'Text (.txt)' }] }],
  async run([f], o) {
    const pdfIn = isPdf(f), b = base(f.name)
    if (!pdfIn && !['jpg', 'jpeg', 'png', 'webp'].includes(ext(f.name))) throw new ToolError(`${f.name} can't be read. Use a PDF or a photo (JPG, PNG, WebP)`)
    const doc = pdfIn ? await openPdf(f) : null
    let tess: Awaited<ReturnType<typeof getTesseract>> | null = null
    try {
      tess = await getTesseract()
      const read = async (c: Canvas): Promise<OcrPage> => {
        const png = await encode(c, 'image/png')
        const r = await tess!.recognize(new Blob([png as BlobPart], { type: 'image/png' }), {}, { text: true, blocks: true })
        const words = (r.data.blocks ?? []).flatMap((bl) => bl.paragraphs.flatMap((pa) => pa.lines.flatMap((li) => li.words))).filter((w) => w.text.trim() && w.confidence > 20).map((w) => ({ t: w.text, ...w.bbox }))
        return { text: r.data.text, words, conf: r.data.confidence }
      }
      const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib')
      const outDoc = await PDFDocument.create(), font = await outDoc.embedFont(StandardFonts.Helvetica)
      const src = pdfIn ? await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false }) : null
      const texts: string[] = [], kept: number[] = [], confs: number[] = []
      const addPage = async (c: Canvas, wPt: number, hPt: number, pg: OcrPage) => {
        const page = outDoc.addPage([wPt, hPt]), k = wPt / c.width
        const e = Math.min(1, (wPt / 72) * 150 / c.width) // read at 300 dpi, keep the picture at 150 dpi
        let jpg: Uint8Array
        if (e < 1) { const sm = makeCanvas(Math.round(c.width * e), Math.round(c.height * e)); ctx2d(sm).drawImage(c, 0, 0, sm.width, sm.height); jpg = await encode(sm, 'image/jpeg', 0.75); release(sm) } else jpg = await encode(c, 'image/jpeg', 0.75)
        page.drawImage(await outDoc.embedJpg(jpg), { x: 0, y: 0, width: wPt, height: hPt })
        for (const w of pg.words) {
          const t = w.t.replace(/[^\x20-\x7e\xa0-\xff]/g, '?'), h = (w.y1 - w.y0) * k, wd = (w.x1 - w.x0) * k
          const sz = Math.min(1.6 * h, Math.max(0.5 * h, wd / Math.max(1e-3, font.widthOfTextAtSize(t, 1))))
          page.drawText(t, { x: w.x0 * k, y: hPt - w.y1 * k + 0.2 * h, size: sz, font, opacity: 0 })
        }
      }
      if (doc) {
        for (const i of all(doc.numPages)) {
          const p = await doc.getPage(i + 1)
          try {
            const own = streamLines(await textItems(p))
            if (own.map((l) => lineText(l)).join('').length >= 20) { // page already has real text
              kept.push(i); texts.push(own.map((l) => lineText(l)).join('\n'))
              if (src) { const [cp] = await outDoc.copyPages(src, [i]); outDoc.addPage(cp) }
              continue
            }
            const d = await drawPage(p, 300)
            try { const pg = await read(d.canvas); texts.push(pg.text.trim()); confs.push(pg.conf); await addPage(d.canvas, d.wPt, d.hPt, pg) } finally { release(d.canvas) }
          } finally { p.cleanup() }
        }
      } else {
        let bmp: ImageBitmap
        try { bmp = await createImageBitmap(new Blob([f.bytes as BlobPart])) } catch { throw new ToolError(`${f.name} could not be opened as a picture`) }
        let s = Math.min(1, Math.sqrt(MAX_PX / (bmp.width * bmp.height)))
        const c = makeCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s)), cx = ctx2d(c)
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
        try {
          const pg = await read(c); texts.push(pg.text.trim()); confs.push(pg.conf)
          s = 842 / Math.max(c.width, c.height); await addPage(c, c.width * s, c.height * s, pg)
        } finally { release(c) }
      }
      if (doc && kept.length === doc.numPages) throw new ToolError('This PDF already has text you can select and search, so it does not need OCR')
      const txt = texts.join('\n\n').trim()
      const words = txt.split(/\s+/).filter(Boolean).length
      if (!words) throw new ToolError('No text could be read. The picture may be too blurry, or it has no words')
      const conf = confs.length ? Math.round(confs.reduce((a, c) => a + c, 0) / confs.length) : 0
      let note = `Read ${plural(words, 'word')}` + (doc ? ` from ${plural(doc.numPages - kept.length, 'page')}` : '') + (confs.length ? `, about ${conf}% sure` : '')
      if (kept.length) note += `. Page${kept.length > 1 ? 's' : ''} ${listPages(kept)} already had text and ${kept.length > 1 ? 'were' : 'was'} kept`
      const file = o.output === 'txt' ? out(`${b} text.txt`, bytes(txt + '\n')) : out(`${b} searchable.pdf`, await outDoc.save({ useObjectStreams: true }))
      return { files: [file], note, text: txt.length > 600 ? txt.slice(0, 600).trimEnd() + '…' : txt }
    } finally { await tess?.terminate(); await doc?.destroy() }
  },
}

export const tools: ToolDef[] = [pdfToImages, pdfToText, extractImages, compress, grayscale, redact, pdfToWord, pdfToExcel, pdfTable, pdfToPpt, compare, ocr]
