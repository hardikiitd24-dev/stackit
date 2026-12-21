// PDF tools: everything runs here on the device with pdf-lib (and fflate for Office metadata).
import {
  PDFDocument, PDFPage, PDFFont, PDFDict, PDFName, PDFRef, PDFStream, PDFPageLeaf, PDFPageTree, PDFEmbeddedPage,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList, type PDFField,
  StandardFonts, degrees, rgb,
} from '@cantoo/pdf-lib'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { ToolError, type FileIn, type Opt, type Result, type ToolDef } from './types'
import { base, ext, out, pages } from './util'
import { Fonts, type Style } from './fonts'
import * as PL from '@cantoo/pdf-lib'

// ---------- small helpers ----------
type O = Record<string, string | number | boolean>
export const str = (v: unknown) => String(v ?? '').trim()
const num = (v: unknown, def: number, what: string) => {
  const s = str(v); if (s === '') return def
  const n = Number(s); if (!Number.isFinite(n)) throw new ToolError(`${what} must be a number`)
  return n
}
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const isPdf = (b: Uint8Array) => new TextDecoder('latin1').decode(b.subarray(0, 1024)).includes('%PDF-')
export const named = (f: FileIn, what: string) => `${base(f.name)} ${what}.pdf`
const MM = 72 / 25.4
const A4: [number, number] = [595.28, 841.89], LETTER: [number, number] = [612, 792]

/** pdf-lib leaves a few things behind after decrypting: the old trailer/encryption objects, and sometimes the Info link. */
function tidyDecrypted(doc: PDFDocument) {
  const ctx = doc.context; let infoRef: PDFRef | undefined
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    const d = obj instanceof PDFDict ? obj : obj instanceof PDFStream ? obj.dict : undefined
    if (!d) continue
    const enc = d.get(PDFName.of('Encrypt'))
    if (enc) { const i = d.get(PDFName.of('Info')); if (i instanceof PDFRef) infoRef = i; if (enc instanceof PDFRef) ctx.delete(enc); ctx.delete(ref); continue }
    if (d.get(PDFName.of('Filter')) === PDFName.of('Standard') && d.get(PDFName.of('O'))) { ctx.delete(ref); continue }
    if (!infoRef && obj instanceof PDFDict && !d.get(PDFName.of('Type')) && ['Title', 'Author', 'Producer', 'Creator', 'CreationDate'].some((k) => d.get(PDFName.of(k)))) infoRef = ref
  }
  delete ctx.trailerInfo.Encrypt
  if (!ctx.trailerInfo.Info && infoRef && ctx.lookup(infoRef) instanceof PDFDict) ctx.trailerInfo.Info = infoRef
}

const LOCKED = (f: FileIn) => `${f.name} is locked with a password. Unlock it first with Unlock PDF`

/** Opens a PDF for editing, with plain messages for the usual problems. */
export async function open(f: FileIn): Promise<PDFDocument> {
  if (!isPdf(f.bytes)) throw new ToolError(ext(f.name) === 'pdf' ? `${f.name} looks damaged. Try Repair PDF first` : `${f.name} is not a PDF`)
  let doc: PDFDocument
  try { doc = await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false }) } catch { throw new ToolError(`${f.name} looks damaged. Try Repair PDF first`) }
  if (!doc.isEncrypted) return doc
  // Some PDFs are encrypted with an empty open password (they open freely but block editing). Those we can still work on.
  try { doc = await PDFDocument.load(f.bytes, { password: '', updateMetadata: false }) } catch { throw new ToolError(LOCKED(f)) }
  tidyDecrypted(doc); return doc
}
export const save = (doc: PDFDocument) => doc.save({ useObjectStreams: true })

/** Page selection: empty means every page. Duplicates removed, order kept. */
function pick(spec: unknown, count: number): number[] {
  const s = str(spec); if (!s || /^all$/i.test(s)) return [...Array(count).keys()]
  return [...new Set(pages(s, count))]
}
/** Zero-based indexes → "1-3, 5" */
function label(idx: number[]) {
  const parts: string[] = []
  for (let i = 0; i < idx.length; i++) {
    let j = i; while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++
    parts.push(j > i ? `${idx[i] + 1}-${idx[j] + 1}` : `${idx[i] + 1}`); i = j
  }
  return `${idx.length === 1 ? 'page' : 'pages'} ${parts.join(', ')}`
}
const sameOrder = (idx: number[], count: number) => idx.length === count && idx.every((v, i) => v === i)

function copyMeta(src: PDFDocument, dst: PDFDocument) {
  try {
    const t = src.getTitle(), a = src.getAuthor(), s = src.getSubject(), c = src.getCreator()
    if (t) dst.setTitle(t); if (a) dst.setAuthor(a); if (s) dst.setSubject(s); if (c) dst.setCreator(c)
  } catch { /* unreadable metadata is not worth failing over */ }
}
async function pagesInto(src: PDFDocument, idx: number[]) {
  const d = await PDFDocument.create({ updateMetadata: false }); copyMeta(src, d)
  for (const p of await d.copyPages(src, idx)) d.addPage(p)
  return d
}

// ---------- drawing upright on any page, whatever its rotation ----------
export type View = { x: number; y: number; w: number; h: number; r: number; W: number; H: number }
export function view(p: PDFPage): View {
  const b = p.getCropBox(), r = (((p.getRotation().angle % 360) + 360) % 360)
  const swap = r === 90 || r === 270
  return { x: b.x, y: b.y, w: b.width, h: b.height, r, W: swap ? b.height : b.width, H: swap ? b.width : b.height }
}
/** (X, Y) measured from the bottom-left of the page as the reader sees it → page coordinates */
export function at(v: View, X: number, Y: number) {
  switch (v.r) {
    case 90: return { x: v.x + v.w - Y, y: v.y + X }
    case 180: return { x: v.x + v.w - X, y: v.y + v.h - Y }
    case 270: return { x: v.x + Y, y: v.y + v.h - X }
    default: return { x: v.x + X, y: v.y + Y }
  }
}
type Ink = { font: PDFFont; size: number; color?: ReturnType<typeof rgb>; opacity?: number; angle?: number }
function write(p: PDFPage, v: View, s: string, X: number, Y: number, k: Ink) {
  const q = at(v, X, Y)
  p.drawText(s, { x: q.x, y: q.y, size: k.size, font: k.font, color: k.color ?? rgb(0, 0, 0), opacity: k.opacity, rotate: degrees((k.angle ?? 0) + v.r) })
}
/** Writes text in any script: each run in its font, in reading order, along the text's angle. Text must be cleaned. */
export function writeAny(p: PDFPage, v: View, fk: Fonts, style: Style, s: string, X: number, Y: number, k: Omit<Ink, 'font'>) {
  const a = ((k.angle ?? 0) * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), lay = fk.layout(s, style, k.size)
  for (const pc of lay.pieces) { const q = at(v, X + ux * pc.dx, Y + uy * pc.dx); fk.draw(p, pc.font, pc.text, { x: q.x, y: q.y, size: k.size, color: k.color ?? rgb(0, 0, 0), opacity: k.opacity, rotate: (k.angle ?? 0) + v.r }) }
  return lay.width
}
function line(p: PDFPage, v: View, X1: number, Y1: number, X2: number, Y2: number, thickness: number, color: ReturnType<typeof rgb>) {
  p.drawLine({ start: at(v, X1, Y1), end: at(v, X2, Y2), thickness, color })
}
/** Says plainly which text couldn't be drawn instead of writing “?” into someone's document. */
export function drawable(fk: Fonts, what: string) {
  if (fk.miss.n) throw new ToolError(`The ${what} has characters StackIt can't draw yet, like emoji`)
}
/** Draw an embedded page scaled to fit a box (X, Y, bw, bh in sheet coordinates), centred, turned the way the reader saw it */
function fit(sheet: PDFPage, e: PDFEmbeddedPage, r: number, X: number, Y: number, bw: number, bh: number) {
  const swap = r === 90 || r === 270, vw = swap ? e.height : e.width, vh = swap ? e.width : e.height
  const s = Math.min(bw / vw, bh / vh), ox = X + (bw - vw * s) / 2, oy = Y + (bh - vh * s) / 2
  const [x, y, a] = r === 90 ? [ox, oy + vh * s, -90] : r === 180 ? [ox + vw * s, oy + vh * s, 180] : r === 270 ? [ox + vw * s, oy, 90] : [ox, oy, 0]
  sheet.drawPage(e, { x, y, xScale: s, yScale: s, rotate: degrees(a) })
}
const boxOf = (p: PDFPage) => { const b = p.getCropBox(); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height } }

const pagesOpt = (label = 'Pages', hint = 'Leave empty for all pages. Example: 1-3, 5'): Opt => ({ key: 'pages', label, kind: 'pages', hint })
const one = (files: FileIn[]) => files[0]

// ---------- Office metadata (docx / xlsx / pptx) ----------
const CORE_TAGS: [string, string][] = [
  ['dc:creator', 'author'], ['cp:lastModifiedBy', 'last edited by'], ['dc:title', 'title'], ['dc:subject', 'subject'], ['cp:keywords', 'keywords'],
  ['dc:description', 'comments'], ['cp:category', 'category'], ['cp:contentStatus', 'status'], ['dcterms:created', 'created date'],
  ['dcterms:modified', 'modified date'], ['cp:lastPrinted', 'last printed date'], ['cp:revision', 'revision number'], ['dc:identifier', 'identifier'],
]
const APP_TAGS: [string, string][] = [['Company', 'company'], ['Manager', 'manager'], ['HyperlinkBase', 'link base']]
function dropTags(xml: string, tags: [string, string][], found: string[]) {
  for (const [tag, name] of tags) {
    const re = new RegExp(`<${tag}(\\s[^>]*)?(/>|>([\\s\\S]*?)</${tag}>)`, 'g')
    xml = xml.replace(re, (_m, _a, _b, inner) => { if (inner && inner.trim()) found.push(name); return '' })
  }
  return xml
}
async function officeMetadata(f: FileIn): Promise<Result> {
  let z: Record<string, Uint8Array>
  try { z = unzipSync(f.bytes) } catch { throw new ToolError(`${f.name} looks damaged or is not a real ${ext(f.name).toUpperCase()} file`) }
  if (!z['[Content_Types].xml']) throw new ToolError(`${f.name} is not a real ${ext(f.name).toUpperCase()} file`)
  const found: string[] = []
  if (z['docProps/core.xml']) z['docProps/core.xml'] = strToU8(dropTags(strFromU8(z['docProps/core.xml']), CORE_TAGS, found))
  if (z['docProps/app.xml']) z['docProps/app.xml'] = strToU8(dropTags(strFromU8(z['docProps/app.xml']), APP_TAGS, found))
  if (z['docProps/custom.xml']) {
    delete z['docProps/custom.xml']; found.push('custom properties')
    z['[Content_Types].xml'] = strToU8(strFromU8(z['[Content_Types].xml']).replace(/<Override[^>]*PartName="\/docProps\/custom\.xml"[^>]*\/>/g, ''))
    if (z['_rels/.rels']) z['_rels/.rels'] = strToU8(strFromU8(z['_rels/.rels']).replace(/<Relationship[^>]*Target="\/?docProps\/custom\.xml"[^>]*\/>/g, ''))
  }
  if (!found.length) return { files: [], text: 'This file has no personal details to remove. Nothing was changed.', note: 'Nothing to remove' }
  return { files: [out(`${base(f.name)} clean.${ext(f.name)}`, zipSync(z))], note: `Removed ${[...new Set(found)].join(', ')}` }
}

// ---------- PDF metadata ----------
const INFO_NAMES: Record<string, string> = { Title: 'title', Author: 'author', Subject: 'subject', Keywords: 'keywords', Creator: 'creator', Producer: 'producer', CreationDate: 'created date', ModDate: 'modified date' }
async function pdfMetadata(f: FileIn): Promise<Result> {
  const doc = await open(f), ctx = doc.context, found: string[] = []
  const info = ctx.trailerInfo.Info ? ctx.lookup(ctx.trailerInfo.Info) : undefined
  if (info instanceof PDFDict) {
    for (const k of info.keys()) { const n = k.asString().slice(1); found.push(INFO_NAMES[n] ?? n) }
    if (ctx.trailerInfo.Info instanceof PDFRef) ctx.delete(ctx.trailerInfo.Info)
  }
  delete ctx.trailerInfo.Info
  const strip = (d: PDFDict) => {
    for (const k of ['Metadata', 'PieceInfo']) { const v = d.get(PDFName.of(k)); if (v) { if (v instanceof PDFRef) ctx.delete(v); d.delete(PDFName.of(k)); if (k === 'Metadata') found.push('XMP metadata') } }
  }
  strip(doc.catalog); for (const p of doc.getPages()) strip(p.node)
  if (!found.length) return { files: [], text: 'This PDF has no metadata to remove. Nothing was changed.', note: 'Nothing to remove' }
  return { files: [out(named(f, 'clean'), await save(doc))], note: `Removed ${[...new Set(found)].join(', ')}` }
}

// ---------- forms ----------
function kindOf(fl: PDFField): string | undefined {
  if (fl instanceof PDFTextField) return 'text'
  if (fl instanceof PDFCheckBox) return 'checkbox'
  if (fl instanceof PDFDropdown || fl instanceof PDFRadioGroup || fl instanceof PDFOptionList) return 'choice'
  return undefined // buttons and signature fields can't be filled with text
}
const choices = (fl: PDFField) => (fl instanceof PDFDropdown || fl instanceof PDFRadioGroup || fl instanceof PDFOptionList ? fl.getOptions() : [])
function formOf(doc: PDFDocument, f: FileIn) {
  let fields: PDFField[] = []
  try { if (doc.catalog.get(PDFName.of('AcroForm'))) fields = doc.getForm().getFields() } catch { fields = [] }
  if (!fields.length) throw new ToolError(`${f.name} has no form fields`)
  return fields
}

// ---------- the tools ----------
export const tools: ToolDef[] = [
  {
    id: 'merge', accept: ['pdf'], minFiles: 2, maxFiles: 20,
    run: async (files) => {
      const dst = await PDFDocument.create({ updateMetadata: false })
      for (const f of files) { const src = await open(f); for (const p of await dst.copyPages(src, src.getPageIndices())) dst.addPage(p) }
      return { files: [out(named(files[0], 'merged'), await save(dst))], note: `Merged ${files.length} files, ${plural(dst.getPageCount(), 'page')}` }
    },
  },
  {
    id: 'split', accept: ['pdf'],
    options: [
      { key: 'mode', label: 'How to split', kind: 'select', default: 'every', choices: [
        { value: 'every', label: 'Every page' }, { value: 'ranges', label: 'By ranges' }, { value: 'extract', label: 'Extract pages into one file' }] },
      { key: 'pages', label: 'Pages', kind: 'pages', hint: 'For ranges: 1-2, 3-5 makes two files. For extract: the pages to keep, like 1-3, 5' },
    ],
    run: async (files, o) => {
      const f = one(files), src = await open(f), n = src.getPageCount(), mode = str(o.mode) || 'every'
      const groups: number[][] = []
      if (mode === 'every') {
        if (n < 2) throw new ToolError('This PDF has only one page, so there is nothing to split')
        for (let i = 0; i < n; i++) groups.push([i])
      } else if (mode === 'ranges') {
        const parts = str(o.pages).split(',').map((s) => s.trim()).filter(Boolean)
        if (!parts.length) throw new ToolError('Write the ranges, like 1-2, 3-5')
        for (const part of parts) groups.push([...new Set(pages(part, n))])
      } else if (mode === 'extract') {
        groups.push([...new Set(pages(str(o.pages), n))])
      } else throw new ToolError('Choose how to split the file')
      if (groups.length === 1 && sameOrder(groups[0], n)) throw new ToolError('That is every page, so the file would not change')
      const outs = []
      for (const g of groups) outs.push(out(named(f, label(g)), await save(await pagesInto(src, g))))
      return { files: outs, note: mode === 'extract' ? `Extracted ${plural(groups[0].length, 'page')} into one file` : `Split into ${plural(outs.length, 'file')}` }
    },
  },
  {
    id: 'remove-pages', accept: ['pdf'],
    options: [{ key: 'pages', label: 'Pages to remove', kind: 'pages', required: true, hint: 'Example: 2, 4-6' }],
    run: async (files, o) => {
      const f = one(files), doc = await open(f), n = doc.getPageCount()
      if (!str(o.pages)) throw new ToolError('Write the pages to remove, like 2, 4-6')
      const del = [...new Set(pages(str(o.pages), n))]
      if (del.length >= n) throw new ToolError("You can't remove every page. Leave at least one")
      for (const i of [...del].sort((a, b) => b - a)) doc.removePage(i)
      return { files: [out(named(f, 'pages removed'), await save(doc))], note: `Removed ${plural(del.length, 'page')}, ${n - del.length} left` }
    },
  },
  {
    id: 'reorder', accept: ['pdf'],
    options: [{ key: 'order', label: 'New page order', kind: 'pages', required: true, hint: 'List every page once, like 3, 1, 2, 4-5' }],
    run: async (files, o) => {
      const f = one(files), doc = await open(f), n = doc.getPageCount()
      if (!str(o.order)) throw new ToolError(`Write the new order using every page once, like ${n > 2 ? `3, 1, 2${n > 3 ? `, 4-${n}` : ''}` : '2, 1'}`)
      const order = pages(str(o.order), n), seen = new Set<number>()
      for (const i of order) { if (seen.has(i)) throw new ToolError(`Page ${i + 1} is listed twice. List every page once`); seen.add(i) }
      const missing = [...Array(n).keys()].filter((i) => !seen.has(i))
      if (missing.length) throw new ToolError(`The order is missing ${label(missing)}. List every page once`)
      if (sameOrder(order, n)) throw new ToolError('That is the order the pages are already in')
      const ps = doc.getPages()
      // Pages can inherit size and resources from the page list; pin them on each page before moving it.
      for (const p of ps) for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
        const key = PDFName.of(k); if (!p.node.get(key)) { const v = p.node.getInheritableAttribute(key); if (v) p.node.set(key, v) }
      }
      // Rebuild the page list flat, in the new order (pdf-lib's removePage deletes the page object, so it can't be reused)
      const rootRef = doc.catalog.get(PDFName.of('Pages')), root = doc.catalog.Pages()
      root.set(PDFName.of('Kids'), doc.context.obj(order.map((i) => ps[i].ref)))
      root.set(PDFName.of('Count'), doc.context.obj(n))
      for (const p of ps) p.node.set(PDFName.of('Parent'), rootRef!)
      return { files: [out(named(f, 'reordered'), await save(doc))], note: `Put ${plural(n, 'page')} in the new order` }
    },
  },
  {
    id: 'rotate', accept: ['pdf'],
    options: [
      pagesOpt('Pages to rotate'),
      { key: 'angle', label: 'Turn', kind: 'select', default: '90', choices: [
        { value: '90', label: '90° clockwise' }, { value: '180', label: 'Upside down (180°)' }, { value: '270', label: '90° anticlockwise' }] },
    ],
    run: async (files, o) => {
      const f = one(files), doc = await open(f), idx = pick(o.pages, doc.getPageCount()), a = Number(str(o.angle) || 90)
      if (![90, 180, 270].includes(a)) throw new ToolError('Choose 90, 180 or 270 degrees')
      for (const i of idx) { const p = doc.getPage(i); p.setRotation(degrees((p.getRotation().angle + a) % 360)) }
      const turn = a === 90 ? '90° clockwise' : a === 180 ? '180°' : '90° anticlockwise'
      return { files: [out(named(f, 'rotated'), await save(doc))], note: `Rotated ${plural(idx.length, 'page')} ${turn}` }
    },
  },
  {
    id: 'crop', accept: ['pdf'],
    options: [
      { key: 'top', label: 'Top (mm)', kind: 'number', default: 10, min: 0 },
      { key: 'right', label: 'Right (mm)', kind: 'number', default: 10, min: 0 },
      { key: 'bottom', label: 'Bottom (mm)', kind: 'number', default: 10, min: 0 },
      { key: 'left', label: 'Left (mm)', kind: 'number', default: 10, min: 0 },
      pagesOpt('Pages to crop'),
    ],
    run: async (files, o) => {
      const f = one(files), doc = await open(f), idx = pick(o.pages, doc.getPageCount())
      const m = (['top', 'right', 'bottom', 'left'] as const).map((k) => { const v = num(o[k], 10, `The ${k} margin`); if (v < 0) throw new ToolError('Margins can’t be negative'); return v * MM })
      if (m.every((v) => v === 0)) throw new ToolError('Set at least one margin above 0 mm')
      for (const i of idx) {
        const p = doc.getPage(i), b = p.getCropBox(), r = (((p.getRotation().angle % 360) + 360) % 360)
        // m is [top, right, bottom, left] as the reader sees it; turn it into the page's own sides
        const shift = r / 90, [t, rt, bt, lf] = [0, 1, 2, 3].map((s) => m[(s + shift) % 4])
        // own side s shows up as visual side (s + rotation): own top = visual (top+shift)
        const w = b.width - lf - rt, h = b.height - t - bt
        if (w < 10 || h < 10) throw new ToolError(`The margins are bigger than page ${i + 1}`)
        p.setCropBox(b.x + lf, b.y + bt, w, h)
      }
      return { files: [out(named(f, 'cropped'), await save(doc))], note: `Trimmed the margins of ${plural(idx.length, 'page')}` }
    },
  },
  {
    id: 'insert-pages', accept: ['pdf'], minFiles: 2, maxFiles: 2,
    options: [{ key: 'after', label: 'Insert after page', kind: 'number', min: 0, hint: '0 puts them at the start. Leave empty to add them at the end' }],
    run: async (files, o) => {
      const [fa, fb] = files, doc = await open(fa), add = await open(fb), n = doc.getPageCount()
      const after = num(o.after, n, 'The page number')
      if (!Number.isInteger(after) || after < 0 || after > n) throw new ToolError(`Choose a page from 0 to ${n}. ${fa.name} has ${plural(n, 'page')}`)
      const ps = await doc.copyPages(add, add.getPageIndices())
      ps.forEach((p, k) => doc.insertPage(after + k, p))
      const where = after === 0 ? 'at the start' : after === n ? 'at the end' : `after page ${after}`
      return { files: [out(named(fa, 'with pages added'), await save(doc))], note: `Inserted ${plural(ps.length, 'page')} ${where}, ${doc.getPageCount()} in total` }
    },
  },
  {
    id: 'page-numbers', accept: ['pdf'],
    options: [
      { key: 'position', label: 'Position', kind: 'select', default: 'bottom-center', choices: [
        { value: 'bottom-center', label: 'Bottom centre' }, { value: 'bottom-right', label: 'Bottom right' }, { value: 'top-right', label: 'Top right' }] },
      { key: 'start', label: 'Start at', kind: 'number', default: 1, min: 0 },
      { key: 'format', label: 'Format', kind: 'select', default: 'n', choices: [{ value: 'n', label: '1' }, { value: 'of', label: 'Page 1 of N' }] },
    ],
    run: async (files, o) => {
      const f = one(files), doc = await open(f), font = await doc.embedFont(StandardFonts.Helvetica), ps = doc.getPages()
      const start = num(o.start, 1, 'The start number'); if (!Number.isInteger(start) || start < 0) throw new ToolError('Start at a whole number, like 1')
      const total = start + ps.length - 1, pos = str(o.position) || 'bottom-center', size = 10
      ps.forEach((p, i) => {
        const v = view(p), t = str(o.format) === 'of' ? `Page ${start + i} of ${total}` : `${start + i}`, tw = font.widthOfTextAtSize(t, size)
        const X = pos === 'bottom-center' ? (v.W - tw) / 2 : v.W - 36 - tw, Y = pos === 'top-right' ? v.H - 30 : 22
        write(p, v, t, X, Y, { font, size, color: rgb(0.25, 0.25, 0.25) })
      })
      return { files: [out(named(f, 'numbered'), await save(doc))], note: `Numbered ${plural(ps.length, 'page')}, ${start} to ${total}` }
    },
  },
  {
    id: 'watermark', accept: ['pdf'],
    options: [
      { key: 'text', label: 'Watermark text', kind: 'text', required: true, hint: 'Example: CONFIDENTIAL' },
      { key: 'opacity', label: 'Opacity', kind: 'number', default: 0.15, min: 0.05, max: 1, hint: '0.05 is faint, 1 is solid' },
      { key: 'style', label: 'Style', kind: 'select', default: 'diagonal', choices: [{ value: 'diagonal', label: 'Diagonal' }, { value: 'flat', label: 'Flat' }] },
    ],
    run: async (files, o) => {
      const text = str(o.text); if (!text) throw new ToolError('Type the watermark text')
      let op = num(o.opacity, 0.15, 'Opacity'); if (op > 1 && op <= 100) op /= 100
      if (op <= 0 || op > 1) throw new ToolError('Opacity must be between 0.05 and 1')
      const f = one(files), doc = await open(f), font = await doc.embedFont(StandardFonts.HelveticaBold), fk = Fonts.make(doc, PL, { r: font })
      await fk.need(text); const t = fk.clean(text); drawable(fk, 'watermark text')
      const w1 = fk.layout(t, 'r', 1).width, diag = str(o.style) !== 'flat'
      for (const p of doc.getPages()) {
        const v = view(p), a = diag ? Math.atan2(v.H, v.W) : 0
        const size = Math.min(diag ? Math.hypot(v.W, v.H) * 0.62 / w1 : v.W * 0.8 / w1, diag ? 150 : 110)
        const tw = w1 * size, cap = size * 0.7, ux = Math.cos(a), uy = Math.sin(a)
        const X = v.W / 2 - ux * tw / 2 + uy * cap / 2, Y = v.H / 2 - uy * tw / 2 - ux * cap / 2
        writeAny(p, v, fk, 'r', t, X, Y, { size, color: rgb(0.5, 0.5, 0.5), opacity: op, angle: (a * 180) / Math.PI })
      }
      return { files: [out(named(f, 'watermarked'), await save(doc))], note: `Added “${text}” to ${plural(doc.getPageCount(), 'page')}` }
    },
  },
  {
    id: 'header-footer', accept: ['pdf'],
    options: [
      { key: 'header', label: 'Header text', kind: 'text', hint: 'Shown at the top of every page' },
      { key: 'footer', label: 'Footer text', kind: 'text', hint: 'Shown at the bottom of every page' },
    ],
    run: async (files, o) => {
      const head = str(o.header), foot = str(o.footer)
      if (!head && !foot) throw new ToolError('Type a header, a footer, or both')
      const f = one(files), doc = await open(f), fk = Fonts.make(doc, PL, { r: await doc.embedFont(StandardFonts.Helvetica) })
      await fk.need(head + foot); const ht = fk.clean(head), ft = fk.clean(foot); drawable(fk, head && foot ? 'header or footer' : head ? 'header' : 'footer')
      const grey = rgb(0.42, 0.42, 0.42)
      for (const p of doc.getPages()) {
        const v = view(p)
        const put = (t: string, top: boolean) => {
          const size = Math.min(9, (v.W - 60) / fk.layout(t, 'r', 1).width), tw = fk.layout(t, 'r', size).width
          writeAny(p, v, fk, 'r', t, (v.W - tw) / 2, top ? v.H - 22 - size * 0.7 : 20, { size, color: grey })
        }
        if (head) put(ht, true); if (foot) put(ft, false)
      }
      const what = head && foot ? 'a header and footer' : head ? 'a header' : 'a footer'
      return { files: [out(named(f, 'with header and footer'), await save(doc))], note: `Added ${what} to ${plural(doc.getPageCount(), 'page')}` }
    },
  },
  {
    id: 'sign', accept: ['pdf'],
    options: [
      { key: 'name', label: 'Your name', kind: 'text', required: true },
      { key: 'page', label: 'Page', kind: 'number', min: 1, hint: 'Leave empty for the last page' },
      { key: 'position', label: 'Position', kind: 'select', default: 'bottom-right', choices: [{ value: 'bottom-right', label: 'Bottom right' }, { value: 'bottom-left', label: 'Bottom left' }] },
    ],
    run: async (files, o) => {
      const name = str(o.name); if (!name) throw new ToolError('Type your name to sign')
      const f = one(files), doc = await open(f), n = doc.getPageCount()
      const pg = num(o.page, n, 'The page'); if (!Number.isInteger(pg) || pg < 1 || pg > n) throw new ToolError(`Page ${pg} is not in this ${n}-page file`)
      const script = await doc.embedFont(StandardFonts.TimesRomanBoldItalic), small = await doc.embedFont(StandardFonts.Helvetica)
      const fk = Fonts.make(doc, PL, { r: script, b: script }); await fk.need(name); const nm = fk.clean(name); drawable(fk, 'name')
      const p = doc.getPage(pg - 1), v = view(p), ink = rgb(0.07, 0.14, 0.42)
      let size = 24; const date = `Signed ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
      size = Math.min(size, (v.W * 0.45) / fk.layout(nm, 'b', 1).width)
      const nw = fk.layout(nm, 'b', size).width, bw = Math.max(nw + 16, 160), X = str(o.position) === 'bottom-left' ? 48 : v.W - 48 - bw, Y = 60
      writeAny(p, v, fk, 'b', nm, X + 8, Y + 6, { size, color: ink })
      line(p, v, X, Y, X + bw, Y, 0.6, rgb(0.3, 0.3, 0.3))
      write(p, v, date, X, Y - 12, { font: small, size: 8, color: rgb(0.4, 0.4, 0.4) })
      return { files: [out(named(f, 'signed'), await save(doc))], note: `Signed page ${pg} as ${name} (a typed signature)` }
    },
  },
  {
    id: 'fill', accept: ['pdf'],
    options: [{ key: 'values', label: 'Values', kind: 'textarea', hint: 'One per line: Field name = value. Leave empty to see the fields. Checkboxes take yes or no' }],
    run: async (files, o) => {
      const f = one(files), doc = await open(f), fields = formOf(doc, f).filter((x) => kindOf(x))
      if (!fields.length) throw new ToolError(`${f.name} has no fields that can be typed into`)
      const raw = str(o.values)
      if (!raw) {
        const rows = fields.map((x) => {
          const k = kindOf(x), c = choices(x)
          return `${x.getName()}${k === 'checkbox' ? ' (yes or no)' : k === 'choice' ? ` (one of: ${c.join(', ')})` : ''}`
        })
        return { files: [], text: `This form has ${plural(fields.length, 'field')}:\n${rows.join('\n')}\n\nWrite one per line, like:\n${fields[0].getName()} = ${kindOf(fields[0]) === 'checkbox' ? 'yes' : kindOf(fields[0]) === 'choice' ? choices(fields[0])[0] ?? '' : 'your answer'}`, note: `Found ${plural(fields.length, 'field')}` }
      }
      const byName = new Map(fields.map((x) => [x.getName().trim().toLowerCase(), x]))
      let filled = 0, helv: PDFFont | undefined
      for (const ln of raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
        const eq = ln.indexOf('=')
        if (eq < 1) throw new ToolError(`“${ln}” needs an equals sign, like Full name = Asha`)
        const key = ln.slice(0, eq).trim(), val = ln.slice(eq + 1).trim(), fl = byName.get(key.toLowerCase())
        if (!fl) throw new ToolError(`There is no field called “${key}”. Fields: ${fields.map((x) => x.getName()).join(', ')}`)
        try {
          if (fl instanceof PDFTextField) {
            const max = fl.getMaxLength(); if (max !== undefined && val.length > max) throw new ToolError(`“${fl.getName()}” takes at most ${max} characters`)
            const fk = Fonts.make(doc, PL, { r: (helv ??= await doc.embedFont(StandardFonts.Helvetica)) }); await fk.need(val)
            fk.clean(val); drawable(fk, `value for “${fl.getName()}”`)
            // a form box draws its text in one font: use the one that has every letter, when the built-in font doesn't
            const need = [...val].filter((c) => !/\s/.test(c) && !fk.cs.has(c.codePointAt(0)!))
            const face = need.length ? fk.faces.find((x) => need.every((c) => x.has.has(c.codePointAt(0)!))) : undefined
            if (need.length && !face) throw new ToolError(`The value for “${fl.getName()}” mixes scripts a form box can't show together. Fill it with one script`)
            fl.setText(val); if (face) fl.updateAppearances(face.reg)
          } else if (fl instanceof PDFCheckBox) {
            if (/^(yes|y|true|on|checked|x|1|tick)$/i.test(val)) fl.check()
            else if (/^(no|n|false|off|unchecked|0|)$/i.test(val)) fl.uncheck()
            else throw new ToolError(`Write yes or no for “${fl.getName()}”`)
          } else if (fl instanceof PDFDropdown || fl instanceof PDFRadioGroup || fl instanceof PDFOptionList) {
            const opts = fl.getOptions(), hit = opts.find((c) => c.toLowerCase() === val.toLowerCase())
            if (hit) fl.select(hit)
            else if (fl instanceof PDFDropdown && fl.isEditable()) fl.select(val)
            else throw new ToolError(`“${val}” is not a choice for “${fl.getName()}”. Choices: ${opts.join(', ')}`)
          }
        } catch (e) { if (e instanceof ToolError) throw e; throw new ToolError(`Couldn't fill “${fl.getName()}” with that value`) }
        filled++
      }
      let bytes: Uint8Array
      try { bytes = await save(doc) } catch { throw new ToolError("Some values use characters this form can't show. Use Latin letters, numbers and common punctuation") }
      return { files: [out(named(f, 'filled'), bytes)], note: `Filled ${plural(filled, 'field')}` }
    },
  },
  {
    id: 'flatten', accept: ['pdf'],
    run: async (files) => {
      const f = one(files), doc = await open(f), n = formOf(doc, f).length
      try { doc.getForm().flatten(); doc.catalog.delete(PDFName.of('AcroForm')) } catch { throw new ToolError("This form couldn't be flattened. It may be damaged") }
      return { files: [out(named(f, 'flattened'), await save(doc))], note: `Flattened ${plural(n, 'form field')}; they can no longer be edited` }
    },
  },
  {
    id: 'metadata', accept: ['pdf', 'docx', 'xlsx', 'pptx'],
    run: async (files) => {
      const f = one(files), e = ext(f.name)
      if (e === 'docx' || e === 'xlsx' || e === 'pptx') return officeMetadata(f)
      if (e === 'pdf' || isPdf(f.bytes)) return pdfMetadata(f)
      throw new ToolError('Choose a PDF, Word, Excel or PowerPoint file')
    },
  },
  {
    id: 'protect', accept: ['pdf'],
    options: [{ key: 'password', label: 'Password', kind: 'password', required: true, hint: 'You will need it to open the file. It cannot be recovered if you forget it' }],
    run: async (files, o) => {
      const pw = String(o.password ?? ''); if (!pw) throw new ToolError('Type a password')
      const f = one(files)
      if (isPdf(f.bytes)) { try { if ((await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false })).isEncrypted) throw new ToolError(`${f.name} already has a password. Unlock it first to change it`) } catch (e) { if (e instanceof ToolError) throw e } }
      const doc = await open(f)
      doc.encrypt({ userPassword: pw, ownerPassword: pw, algorithm: 'AES-256' })
      return { files: [out(named(f, 'protected'), await save(doc))], note: 'Locked with AES-256. The PDF now asks for the password to open' }
    },
  },
  {
    id: 'unlock', accept: ['pdf'],
    options: [{ key: 'password', label: 'Password', kind: 'password', required: true }],
    run: async (files, o) => {
      const f = one(files), pw = String(o.password ?? '')
      if (!isPdf(f.bytes)) throw new ToolError(`${f.name} is not a PDF`)
      let probe: PDFDocument
      try { probe = await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false }) } catch { throw new ToolError(`${f.name} looks damaged`) }
      if (!probe.isEncrypted) throw new ToolError(`${f.name} has no password, so there is nothing to unlock`)
      const tryPw = async (p: string) => {
        try { return await PDFDocument.load(f.bytes, { password: p, updateMetadata: false }) } catch (e) {
          const m = String((e as Error)?.message ?? e); if (/password/i.test(m)) return null
          throw new ToolError("This PDF uses a kind of protection this tool can't open")
        }
      }
      let doc = pw ? await tryPw(pw) : null, note = 'Removed the password. The copy opens without one'
      if (!doc) {
        doc = await tryPw('')
        if (!doc) throw new ToolError(pw ? 'Wrong password' : 'Type the password')
        note = 'This PDF opened without a password; removed its editing and printing limits'
      }
      tidyDecrypted(doc)
      return { files: [out(named(f, 'unlocked'), await save(doc))], note }
    },
  },
  {
    id: 'page-size', accept: ['pdf'],
    options: [{ key: 'size', label: 'Page size', kind: 'select', default: 'a4', choices: [{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }] }],
    run: async (files, o) => {
      const f = one(files), src = await open(f), letter = str(o.size) === 'letter', [tw, th] = letter ? LETTER : A4, nameOf = letter ? 'US Letter' : 'A4'
      const ps = src.getPages(), near = (a: number, b: number) => Math.abs(a - b) < 1.5
      if (ps.every((p) => { const v = view(p); return (near(v.W, tw) && near(v.H, th)) || (near(v.W, th) && near(v.H, tw)) })) throw new ToolError(`Every page is already ${nameOf}`)
      const dst = await PDFDocument.create({ updateMetadata: false }); copyMeta(src, dst)
      const embs = await dst.embedPages(ps, ps.map(boxOf))
      ps.forEach((p, i) => {
        const v = view(p), land = v.W > v.H, [W, H] = land ? [th, tw] : [tw, th]
        fit(dst.addPage([W, H]), embs[i], v.r, 0, 0, W, H)
      })
      return { files: [out(named(f, nameOf), await save(dst))], note: `Fitted ${plural(ps.length, 'page')} to ${nameOf}` }
    },
  },
  {
    id: 'n-up', accept: ['pdf'],
    options: [{ key: 'per', label: 'Pages per sheet', kind: 'select', default: '2', choices: [{ value: '2', label: '2 per sheet' }, { value: '4', label: '4 per sheet' }] }],
    run: async (files, o) => {
      const f = one(files), src = await open(f), per = str(o.per) === '4' ? 4 : 2, ps = src.getPages()
      const dst = await PDFDocument.create({ updateMetadata: false }); copyMeta(src, dst)
      const embs = await dst.embedPages(ps, ps.map(boxOf))
      const [W, H] = per === 2 ? [A4[1], A4[0]] : A4, cols = 2, rows = per / 2, m = 20, gap = 14
      const cw = (W - 2 * m - gap * (cols - 1)) / cols, ch = (H - 2 * m - gap * (rows - 1)) / rows
      let sheet: PDFPage | undefined
      ps.forEach((p, i) => {
        const k = i % per; if (k === 0) sheet = dst.addPage([W, H])
        const c = k % cols, r = Math.floor(k / cols)
        fit(sheet!, embs[i], view(p).r, m + c * (cw + gap), H - m - (r + 1) * ch - r * gap, cw, ch)
      })
      return { files: [out(named(f, `${per}-up`), await save(dst))], note: `Put ${plural(ps.length, 'page')} on ${plural(dst.getPageCount(), 'sheet')}, ${per} per sheet` }
    },
  },
  {
    id: 'repair', accept: ['pdf'],
    run: async (files) => {
      const f = one(files), BAD = `${f.name} is too damaged to repair`
      if (!isPdf(f.bytes)) throw new ToolError(ext(f.name) === 'pdf' ? BAD : `${f.name} is not a PDF`)
      let src: PDFDocument
      try { src = await PDFDocument.load(f.bytes, { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false, capNumbers: true }) } catch { throw new ToolError(BAD) }
      if (src.isEncrypted) throw new ToolError(`${f.name} is locked with a password. Unlock it first, then repair it`)
      let count = 0
      try { count = src.getPageCount() } catch { count = 0 }
      if (!count) {
        // The page list is broken: rebuild it from the page objects that are still there.
        try {
          const ctx = src.context, tree = PDFPageTree.withContext(ctx), treeRef = ctx.register(tree)
          const leaves = ctx.enumerateIndirectObjects().filter(([, obj]) => obj instanceof PDFPageLeaf || (obj instanceof PDFDict && obj.get(PDFName.of('Type')) === PDFName.of('Page')))
          leaves.sort((a, b) => a[0].objectNumber - b[0].objectNumber)
          for (const [ref, obj] of leaves) { (obj as PDFDict).set(PDFName.of('Parent'), treeRef); tree.pushLeafNode(ref) }
          src.catalog.set(PDFName.of('Pages'), treeRef)
          ;(src as unknown as { pageCache: { invalidate(): void } }).pageCache.invalidate()
          count = src.getPageCount()
        } catch { count = 0 }
      }
      if (!count) throw new ToolError(BAD)
      const dst = await PDFDocument.create({ updateMetadata: false }); copyMeta(src, dst)
      let lost = 0
      for (let i = 0; i < count; i++) { try { const [p] = await dst.copyPages(src, [i]); dst.addPage(p) } catch { lost++ } }
      if (!dst.getPageCount()) throw new ToolError(BAD)
      let bytes: Uint8Array
      try { bytes = await save(dst) } catch { throw new ToolError(BAD) }
      return { files: [out(named(f, 'repaired'), bytes)], note: `Rebuilt the file with ${plural(dst.getPageCount(), 'page')}${lost ? `; ${plural(lost, 'page')} could not be saved` : ''}` }
    },
  },
]
