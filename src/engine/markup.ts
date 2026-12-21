// Tools that put things on PDF pages where you point: add text, pictures and white-out (edit), highlights, notes and
// drawings as real PDF annotations (annotate), and fillable form fields, placed by you or found on the page (form-fields).
// Also PDF/A, the archive format. Everything runs here on the device with pdf-lib.
//
// Marks are placed as fractions of the page as the reader sees it: x and y from the top-left corner, 0 to 1.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFPage, PDFRawStream, PDFRef, PDFStream, PDFString, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib'
import * as PL from '@cantoo/pdf-lib'
import { ToolError, type FileIn, type Opt, type Result, type ToolDef, type MarkKind } from './types'
import { out } from './util'
import { Fonts } from './fonts'
import { at, drawable, named, open, plural, save, str, view, writeAny, type View } from './pdf'

export type Mark = {
  t: MarkKind; page: number // page number, from 1
  x: number; y: number; w?: number; h?: number // top-left corner and size, as fractions of the page
  text?: string; size?: number; color?: string; bold?: boolean
  file?: number // image marks: which picture, counting the files after the PDF from 1
  points?: [number, number][] // ink: the path, as fractions of the page
  name?: string // form fields: the field's name
}

// ---------- reading marks ----------
function marksOf(o: Record<string, string | number | boolean>, allowed: MarkKind[], pages: number): Mark[] {
  let raw: unknown
  try { raw = JSON.parse(String(o.marks || '[]')) } catch { throw new ToolError('The placed items could not be read. Place them again') }
  if (!Array.isArray(raw)) throw new ToolError('The placed items could not be read. Place them again')
  const clamp = (n: unknown) => Math.min(1, Math.max(0, Number(n) || 0))
  return raw.filter((m): m is Mark => !!m && typeof m === 'object' && allowed.includes((m as Mark).t)).map((m) => ({
    ...m, page: Math.min(pages, Math.max(1, Math.round(Number(m.page) || 1))), x: clamp(m.x), y: clamp(m.y),
    w: m.w == null ? undefined : clamp(m.w), h: m.h == null ? undefined : clamp(m.h),
    points: Array.isArray(m.points) ? m.points.filter((p) => Array.isArray(p) && p.length === 2).map(([a, b]) => [clamp(a), clamp(b)] as [number, number]) : undefined,
  }))
}
function hex(c: string | undefined, def: [number, number, number]): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(c ?? ''); if (!m) return def
  const n = parseInt(m[1], 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
/** A mark's box in page coordinates (points), whatever the page's rotation: [left, bottom, right, top]. */
function rectOf(v: View, m: Mark, defW = 0.2, defH = 0.04) {
  const X0 = m.x * v.W, X1 = (m.x + (m.w ?? defW)) * v.W, Ytop = v.H - m.y * v.H, Ybot = v.H - (m.y + (m.h ?? defH)) * v.H
  const a = at(v, X0, Ybot), b = at(v, X1, Ytop)
  return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)] as [number, number, number, number]
}
const pointOf = (v: View, x: number, y: number) => at(v, x * v.W, v.H - y * v.H)
const pageAt = (doc: PDFDocument, m: Mark) => doc.getPage(m.page - 1)

// ---------- annotations, with their own appearance so every viewer shows them ----------
function appearance(doc: PDFDocument, bbox: number[], ops: string, blend?: string) {
  const res: Record<string, unknown> = {}
  if (blend) res.ExtGState = { G0: doc.context.obj({ Type: 'ExtGState', BM: blend }) }
  const st = doc.context.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: bbox, Resources: doc.context.obj(res as never) })
  return doc.context.register(st)
}
function addAnnot(doc: PDFDocument, page: PDFPage, dict: Record<string, unknown>) {
  const now = PDFString.fromDate(new Date())
  const ref = doc.context.register(doc.context.obj({ Type: 'Annot', F: 4, M: now, T: PDFHexString.fromText('StackIt'), P: page.ref, ...dict } as never))
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
  if (annots) annots.push(ref); else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]))
}
const f2 = (n: number) => +n.toFixed(2)

function annotate(doc: PDFDocument, m: Mark) {
  const page = pageAt(doc, m), v = view(page), [r, g, b] = hex(m.color, m.t === 'highlight' ? [1, 0.86, 0.2] : m.t === 'note' ? [1, 0.82, 0.25] : [0.85, 0.15, 0.1])
  const C = [r, g, b], text = m.text ? PDFHexString.fromText(m.text) : undefined
  if (m.t === 'highlight' || m.t === 'underline' || m.t === 'strike') {
    const [x1, y1, x2, y2] = rectOf(v, m), w = x2 - x1, h = y2 - y1
    const ops = m.t === 'highlight' ? `/G0 gs ${r} ${g} ${b} rg 0 0 ${f2(w)} ${f2(h)} re f`
      : `${r} ${g} ${b} RG ${f2(Math.max(0.8, h * 0.07))} w 0 ${f2(m.t === 'strike' ? h / 2 : h * 0.08)} m ${f2(w)} ${f2(m.t === 'strike' ? h / 2 : h * 0.08)} l S`
    const ap = appearance(doc, [0, 0, f2(w), f2(h)], ops, m.t === 'highlight' ? 'Multiply' : undefined)
    addAnnot(doc, page, { Subtype: m.t === 'highlight' ? 'Highlight' : m.t === 'underline' ? 'Underline' : 'StrikeOut', Rect: [x1, y1, x2, y2].map(f2), QuadPoints: [x1, y2, x2, y2, x1, y1, x2, y1].map(f2), C, Contents: text, AP: { N: ap } })
  } else if (m.t === 'note') {
    const p = pointOf(v, m.x, m.y), s = 20, x1 = p.x, y1 = p.y - s
    const ops = `${r} ${g} ${b} rg 0.45 0.35 0.05 RG 0.8 w 0.5 0.5 19 19 re B 0.45 0.35 0.05 RG 1 w 4 14 m 16 14 l S 4 10 m 16 10 l S 4 6 m 12 6 l S`
    const ap = appearance(doc, [0, 0, s, s], ops)
    addAnnot(doc, page, { Subtype: 'Text', Rect: [x1, y1, x1 + s, y1 + s].map(f2), Contents: text ?? PDFHexString.fromText(''), Name: 'Comment', Open: false, C, AP: { N: ap } })
  } else if (m.t === 'ink' && m.points && m.points.length > 1) {
    const pts = m.points.map(([x, y]) => pointOf(v, x, y)), wd = Math.max(0.5, Math.min(12, Number(m.size) || 2))
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), x1 = Math.min(...xs) - wd, y1 = Math.min(...ys) - wd, x2 = Math.max(...xs) + wd, y2 = Math.max(...ys) + wd
    const path = pts.map((q, i) => `${f2(q.x - x1)} ${f2(q.y - y1)} ${i ? 'l' : 'm'}`).join(' ')
    const ap = appearance(doc, [0, 0, f2(x2 - x1), f2(y2 - y1)], `${r} ${g} ${b} RG ${wd} w 1 J 1 j ${path} S`)
    addAnnot(doc, page, { Subtype: 'Ink', Rect: [x1, y1, x2, y2].map(f2), InkList: [pts.flatMap((q) => [f2(q.x), f2(q.y)])], BS: { W: wd }, C, AP: { N: ap } })
  }
}

// ---------- edit: text, pictures and white boxes drawn into the page ----------
async function pictureOf(doc: PDFDocument, f: FileIn) {
  const e = (f.name.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase(), b = f.bytes
  if (e === 'jpg' || e === 'jpeg' || (b[0] === 0xff && b[1] === 0xd8)) return doc.embedJpg(b)
  if (e === 'png' || (b[0] === 0x89 && b[1] === 0x50)) return doc.embedPng(b)
  try { // other pictures (WebP, HEIC on iPhone, GIF…): redrawn as PNG first
    const bmp = await createImageBitmap(new Blob([b as BlobPart], { type: f.type || 'image/*' }))
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d')!.drawImage(bmp, 0, 0)
    const png = await new Promise<Blob>((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error('png'))), 'image/png'))
    return doc.embedPng(new Uint8Array(await png.arrayBuffer()))
  } catch { throw new ToolError(`${f.name} could not be read as a picture. Use a JPG or PNG`) }
}
const editTool: ToolDef = {
  id: 'edit', accept: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'gif'], minFiles: 1, maxFiles: 6,
  options: [{ key: 'marks', label: 'On the page', kind: 'marks', marks: ['text', 'image', 'box'], hint: 'Tap the page to add text, a picture or a white box that covers what is under it' }],
  run: async (files, o) => {
    const [f, ...pics] = files; if (!/\.pdf$/i.test(f.name)) throw new ToolError('Put the PDF first, then any pictures to place on it')
    const doc = await open(f), marks = marksOf(o, ['text', 'image', 'box'], doc.getPageCount())
    if (!marks.length) throw new ToolError('Tap the page to add text, a picture or a white box first')
    const fk = Fonts.make(doc, PL, { r: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold) })
    const texts = marks.filter((m) => m.t === 'text').map((m) => String(m.text ?? '')).join('\n')
    if (texts) { await fk.need(texts); fk.clean(texts); drawable(fk, 'text') }
    const imgs = new Map<number, Awaited<ReturnType<typeof pictureOf>>>()
    for (const m of marks.filter((x) => x.t === 'box')) { // white-out first, so text placed on top shows
      const page = pageAt(doc, m), v = view(page), [x1, y1, x2, y2] = rectOf(v, m), [r, g, b] = hex(m.color, [1, 1, 1])
      page.drawRectangle({ x: x1, y: y1, width: x2 - x1, height: y2 - y1, color: rgb(r, g, b) })
    }
    for (const m of marks.filter((x) => x.t === 'image')) {
      const n = Math.max(1, Math.round(Number(m.file) || 1)), pic = pics[n - 1]; if (!pic) throw new ToolError('Add the picture to place, after the PDF')
      if (!imgs.has(n)) imgs.set(n, await pictureOf(doc, pic))
      const im = imgs.get(n)!, page = pageAt(doc, m), v = view(page)
      const W = (m.w ?? 0.25) * v.W, H = m.h != null ? m.h * v.H : W * (im.height / im.width), q = at(v, m.x * v.W, v.H - m.y * v.H - H)
      page.drawImage(im, { x: q.x, y: q.y, width: W, height: H, rotate: degrees(v.r) })
    }
    for (const m of marks.filter((x) => x.t === 'text')) {
      const page = pageAt(doc, m), v = view(page), size = Math.min(200, Math.max(4, Number(m.size) || 12)), [r, g, b] = hex(m.color, [0, 0, 0])
      fk.clean(String(m.text ?? '')).split('\n').forEach((ln, i) => {
        if (ln) writeAny(page, v, fk, m.bold ? 'b' : 'r', ln, m.x * v.W, v.H - m.y * v.H - size * 0.85 - i * size * 1.25, { size, color: rgb(r, g, b) })
      })
    }
    const n = (t: MarkKind) => marks.filter((m) => m.t === t).length
    const said = [n('text') && plural(n('text'), 'text box'), n('image') && plural(n('image'), 'picture'), n('box') && plural(n('box'), 'white box')].filter(Boolean).join(', ')
    return { files: [out(named(f, 'edited'), await save(doc))], note: `Added ${said}` }
  },
}

// ---------- annotate ----------
const annotateTool: ToolDef = {
  id: 'annotate', accept: ['pdf'],
  options: [{ key: 'marks', label: 'Marks', kind: 'marks', marks: ['highlight', 'underline', 'strike', 'note', 'ink'], hint: 'Drag over text to highlight it, or tap to leave a note' }],
  run: async ([f], o) => {
    const doc = await open(f), marks = marksOf(o, ['highlight', 'underline', 'strike', 'note', 'ink'], doc.getPageCount())
    if (!marks.length) throw new ToolError('Highlight, underline, draw or add a note on the page first')
    marks.forEach((m) => annotate(doc, m))
    const notes = marks.filter((m) => m.t === 'note').length, rest = marks.length - notes
    return { files: [out(named(f, 'annotated'), await save(doc))], note: [rest && plural(rest, 'mark'), notes && plural(notes, 'note')].filter(Boolean).join(' and ') + ' added. They show in any PDF reader and can be removed there' }
  },
}

// ---------- fillable fields ----------
type Found = { page: number; rect: [number, number, number, number]; kind: 'text' | 'check'; name: string } // rect: reader top-left points [x, y, w, h]
/** About how wide a letter is, in em, in common fonts like Helvetica and Times: enough to find where a blank starts. */
function charW(c: string) {
  if (c === '_') return 0.556
  if (/[.,:;'!|ijlI ]/.test(c)) return 0.278
  if (/[ft()\[\]r-]/.test(c)) return 0.333
  if (/[mwMW]/.test(c)) return 0.86
  if (/[A-Z]/.test(c)) return 0.68
  if (/[0-9]/.test(c)) return 0.556
  if (/[☐□❏▢]/.test(c)) return 0.8
  return 0.53
}
/** Blanks on the page: runs of underscores or dots ("Name: ______") and empty boxes (☐, [ ]). */
async function findBlanks(f: FileIn): Promise<Found[]> {
  const { pageTexts } = await import('./render'), pages = await pageTexts(f), found: Found[] = []
  pages.forEach((pg, pi) => {
    const items = pg.items.filter((it) => it.s.trim())
    for (const it of items) {
      // where each letter sits: letters differ in width, so share the piece's width out by typical letter widths
      const at = [0]; for (const ch of it.s) at.push(at[at.length - 1] + charW(ch))
      const scale = it.w / Math.max(1e-6, at[at.length - 1]), xOf = (i: number) => it.x + at[i] * scale
      const re = /_{3,}|\.{6,}|…{3,}|[☐□❏▢]|\[\s?\]/g
      let mm: RegExpExecArray | null
      while ((mm = re.exec(it.s))) {
        const x = xOf(mm.index), w = xOf(mm.index + mm[0].length) - x, box = /[☐□❏▢[]/.test(mm[0])
        // the label: text just before the blank on this line, or the piece to its left
        let label = it.s.slice(0, mm.index).replace(/[_.…:\s]+$/, '').split(/[_.…]{3,}/).pop()?.trim() ?? ''
        if (!label) { const left = items.filter((o) => Math.abs(o.y - it.y) < it.size * 0.6 && o.x + o.w <= x + 1).sort((a, b) => b.x - a.x)[0]; label = left?.s.replace(/[:\s]+$/, '').trim() ?? '' }
        if (box) { const s = it.size * 0.9; found.push({ page: pi + 1, rect: [x, it.y - s * 0.85, s, s], kind: 'check', name: label || `Box ${found.length + 1}` }) }
        else if (w > it.size * 1.5) found.push({ page: pi + 1, rect: [x, it.y - it.size * 1.05, w, it.size * 1.35], kind: 'text', name: label || `Field ${found.length + 1}` })
      }
    }
  })
  return found
}
const formTool: ToolDef = {
  id: 'form-fields', accept: ['pdf'],
  options: [
    { key: 'find', label: 'Find blanks for me', kind: 'toggle', default: true, hint: 'Lines like “Name: ______” and empty boxes ☐ become fields' },
    { key: 'marks', label: 'Your own fields', kind: 'marks', marks: ['field-text', 'field-date', 'field-check'], hint: 'Drag a box where people should type, or tap for a checkbox' },
  ],
  run: async ([f], o) => {
    const doc = await open(f), form = doc.getForm(), marks = marksOf(o, ['field-text', 'field-date', 'field-check'], doc.getPageCount())
    const font = await doc.embedFont(StandardFonts.Helvetica), used = new Set(form.getFields().map((x) => x.getName()))
    const unique = (n: string) => { const b = (n || 'Field').replace(/[.]/g, ' ').slice(0, 60).trim() || 'Field'; let k = b, i = 2; while (used.has(k)) k = `${b} ${i++}`; used.add(k); return k }
    let added = 0
    const place = (pageNo: number, kind: 'text' | 'check' | 'date', name: string, x1: number, y1: number, x2: number, y2: number) => {
      const page = doc.getPage(pageNo - 1), rot = degrees(view(page).r), box = { x: x1, y: y1, width: x2 - x1, height: y2 - y1, rotate: rot, borderWidth: 0, backgroundColor: rgb(0.93, 0.96, 1) }
      if (kind === 'check') { const c = form.createCheckBox(unique(name)); c.addToPage(page, { ...box, borderWidth: 1, borderColor: rgb(0.3, 0.3, 0.3) }) }
      else { const t = form.createTextField(unique(kind === 'date' ? name || 'Date' : name)); t.addToPage(page, { ...box, font }); if (y2 - y1 > 40) t.enableMultiline(); t.setFontSize(0) }
      added++
    }
    if (o.find !== false && o.find !== 'false') {
      for (const b of await findBlanks(f)) {
        const page = doc.getPage(b.page - 1), v = view(page), [x, y, w, h] = b.rect
        const p = at(v, x, v.H - y - h), q = at(v, x + w, v.H - y)
        place(b.page, b.kind, b.name, Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y))
      }
    }
    for (const m of marks) {
      const page = pageAt(doc, m), v = view(page), check = m.t === 'field-check'
      const [x1, y1, x2, y2] = rectOf(v, { ...m, w: m.w ?? (check ? 18 / v.W : 0.3), h: m.h ?? (check ? 18 / v.H : 24 / v.H) })
      place(m.page, check ? 'check' : m.t === 'field-date' ? 'date' : 'text', m.name ?? '', x1, y1, x2, y2)
    }
    if (!added) throw new ToolError(o.find !== false && o.find !== 'false' ? 'No blanks like “Name: ______” or ☐ were found. Place the fields yourself on the page' : 'Place at least one field on the page first')
    form.updateFieldAppearances(font)
    return { files: [out(named(f, 'fillable'), await save(doc))], note: `${plural(added, 'fillable field')} added. Open it in any PDF reader, or Fill a PDF form, to type in it` }
  },
}

// ---------- PDF/A-2b ----------
/** A small sRGB colour profile (ICC v2), which PDF/A needs to say how the colours should look. */
function srgbProfile(): Uint8Array {
  const tags: [string, Uint8Array][] = []
  const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  const s15 = (v: number) => be32(Math.round(v * 65536) >>> 0)
  const xyz = (x: number, y: number, z: number) => new Uint8Array([...[0x58, 0x59, 0x5a, 0x20], 0, 0, 0, 0, ...s15(x), ...s15(y), ...s15(z)])
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
  const desc = (s: string) => new Uint8Array([...ascii('desc'), 0, 0, 0, 0, ...be32(s.length + 1), ...ascii(s), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...new Array(67).fill(0)])
  const text = (s: string) => new Uint8Array([...ascii('text'), 0, 0, 0, 0, ...ascii(s), 0])
  const curve = new Uint8Array(12 + 2 * 1024); curve.set(ascii('curv')); curve.set(be32(1024), 8)
  for (let i = 0; i < 1024; i++) { const c = i / 1023, v = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4, n = Math.round(v * 65535); curve[12 + 2 * i] = n >> 8; curve[13 + 2 * i] = n & 255 }
  tags.push(['desc', desc('sRGB IEC61966-2.1')], ['cprt', text('No copyright, use freely')], ['wtpt', xyz(0.9642, 1, 0.8249)],
    ['rXYZ', xyz(0.4361, 0.2225, 0.0139)], ['gXYZ', xyz(0.3851, 0.7169, 0.0971)], ['bXYZ', xyz(0.1431, 0.0606, 0.7141)], ['rTRC', curve], ['gTRC', curve], ['bTRC', curve])
  const pad = (n: number) => (n + 3) & ~3
  let offset = 128 + 4 + tags.length * 12; const placed = new Map<Uint8Array, number>(), table: number[] = [...be32(tags.length)], body: Uint8Array[] = []
  for (const [sig, data] of tags) {
    if (!placed.has(data)) { placed.set(data, offset); const p = new Uint8Array(pad(data.length)); p.set(data); body.push(p); offset += p.length }
    table.push(...ascii(sig), ...be32(placed.get(data)!), ...be32(data.length))
  }
  const size = offset, head = new Uint8Array(128)
  head.set(be32(size), 0); head.set(be32(0x02100000), 8); head.set(ascii('mntrRGB XYZ '), 12)
  head.set([0x07, 0xd0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0], 24); head.set(ascii('acsp'), 36)
  head.set(s15(0.9642), 68); head.set(s15(1), 72); head.set(s15(0.8249), 76)
  const icc = new Uint8Array(size); icc.set(head); icc.set(table, 128); let p = 128 + table.length; for (const b of body) { icc.set(b, p); p += b.length }
  return icc
}
const xmlEsc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)
const isoDate = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z')
/** Helvetica, Arial and the like, which PDFs often use without including: replaced with Liberation Sans, which has the same letter widths. */
const SANS = /^(?:[A-Z]{6}\+)?(Helvetica|Arial|ArialMT)(?:[-,](Bold|Oblique|Italic|BoldOblique|BoldItalic))?(?:MT)?$/i
async function liberation(style: string) {
  const name = /bold/i.test(style) ? (/oblique|italic/i.test(style) ? 'BoldItalic' : 'Bold') : /oblique|italic/i.test(style) ? 'Italic' : 'Regular'
  const urls = import.meta.glob('../../node_modules/pdfjs-dist/standard_fonts/LiberationSans-*.ttf', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>
  const key = Object.keys(urls).find((k) => k.endsWith(`LiberationSans-${name}.ttf`))!
  return { name: `LiberationSans${name === 'Regular' ? '' : '-' + name}`, bytes: new Uint8Array(await (await fetch(await urls[key]())).arrayBuffer()) }
}
type Fixes = { fonts: string[]; badFonts: Set<string>; dropped: string[] }
async function embedMissingFont(doc: PDFDocument, font: PDFDict, fx: Fixes) {
  const sub = font.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText() ?? ''
  if (sub === 'Type3') return
  const base = font.lookupMaybe(PDFName.of('BaseFont'), PDFName)?.decodeText() ?? '?'
  const target = sub === 'Type0' ? (font.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray)?.lookup(0) as PDFDict | undefined) : font
  const fd = target?.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict)
  if (fd && (fd.has(PDFName.of('FontFile')) || fd.has(PDFName.of('FontFile2')) || fd.has(PDFName.of('FontFile3')))) return
  const m = sub === 'Type1' || sub === 'TrueType' ? SANS.exec(base) : null
  if (!m) { fx.badFonts.add(base.replace(/^[A-Z]{6}\+/, '')); return }
  const { name, bytes } = await liberation(m[2] ?? ''), fk = (await import('@cantoo/fontkit')).default ?? (await import('@cantoo/fontkit'))
  const ttf = (fk as unknown as { create: (b: Uint8Array) => { unitsPerEm: number; ascent: number; descent: number; capHeight: number; bbox: { minX: number; minY: number; maxX: number; maxY: number }; italicAngle: number; glyphForCodePoint: (c: number) => { advanceWidth: number }; numGlyphs: number; getGlyph: (i: number) => { name: string; advanceWidth: number } } }).create(bytes)
  const k = 1000 / ttf.unitsPerEm, cp1252 = new TextDecoder('windows-1252')
  // widths for codes 32-255 as the font will draw them: WinAnsi, with any /Differences glyph names applied
  const diff = new Map<number, string>(), enc = doc.context.lookup(font.get(PDFName.of('Encoding')))
  if (enc instanceof PDFDict) { let code = 0; enc.lookupMaybe(PDFName.of('Differences'), PDFArray)?.asArray().forEach((x) => { if (x instanceof PDFNumber) code = x.asNumber(); else if (x instanceof PDFName) diff.set(code++, x.decodeText()) }) }
  let byName: Map<string, number> | null = null
  const widthOf = (code: number) => {
    const g = diff.get(code)
    if (g) { byName ??= new Map(Array.from({ length: ttf.numGlyphs }, (_, i) => [ttf.getGlyph(i).name, i] as [string, number])); const id = byName.get(g); if (id != null) return Math.round(ttf.getGlyph(id).advanceWidth * k) }
    return Math.round(ttf.glyphForCodePoint(cp1252.decode(new Uint8Array([code])).codePointAt(0)!).advanceWidth * k)
  }
  const ctx = doc.context, file = ctx.register(ctx.flateStream(bytes, { Length1: bytes.length }))
  const desc = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: name, Flags: 32 | (/italic/i.test(name) ? 64 : 0), FontBBox: [ttf.bbox.minX, ttf.bbox.minY, ttf.bbox.maxX, ttf.bbox.maxY].map((n) => Math.round(n * k)),
    ItalicAngle: ttf.italicAngle, Ascent: Math.round(ttf.ascent * k), Descent: Math.round(ttf.descent * k), CapHeight: Math.round(ttf.capHeight * k), StemV: /bold/i.test(name) ? 140 : 80, FontFile2: file }))
  font.set(PDFName.of('Subtype'), PDFName.of('TrueType')); font.set(PDFName.of('BaseFont'), PDFName.of(name)); font.set(PDFName.of('FirstChar'), PDFNumber.of(32)); font.set(PDFName.of('LastChar'), PDFNumber.of(255))
  font.set(PDFName.of('Widths'), ctx.obj(Array.from({ length: 224 }, (_, i) => widthOf(i + 32)))); font.set(PDFName.of('FontDescriptor'), desc)
  if (!(enc instanceof PDFDict)) font.set(PDFName.of('Encoding'), PDFName.of('WinAnsiEncoding'))
  else enc.set(PDFName.of('BaseEncoding'), PDFName.of('WinAnsiEncoding'))
  if (!fx.fonts.includes(base)) fx.fonts.push(base)
}
/** Walk every resource dictionary (pages, form pictures, annotation looks, the form's own) and fix what PDF/A forbids. */
async function fixResources(doc: PDFDocument, res: PDFDict | undefined, fx: Fixes, seen: Set<PDFDict>) {
  if (!res || seen.has(res)) return; seen.add(res)
  const fonts = res.lookupMaybe(PDFName.of('Font'), PDFDict)
  if (fonts) for (const [, v] of fonts.entries()) { const fd = doc.context.lookup(v); if (fd instanceof PDFDict) await embedMissingFont(doc, fd, fx) }
  const xo = res.lookupMaybe(PDFName.of('XObject'), PDFDict)
  if (xo) for (const [, v] of xo.entries()) {
    const s = doc.context.lookup(v); const d = s instanceof PDFStream ? s.dict : undefined; if (!d) continue
    if (d.has(PDFName.of('Interpolate'))) d.set(PDFName.of('Interpolate'), PL.PDFBool.False)
    d.delete(PDFName.of('OPI')); d.delete(PDFName.of('Alternates'))
    if (d.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText() === 'PS') fx.dropped.push('PostScript')
    await fixResources(doc, d.lookupMaybe(PDFName.of('Resources'), PDFDict), fx, seen)
  }
  const gs = res.lookupMaybe(PDFName.of('ExtGState'), PDFDict)
  if (gs) for (const [, v] of gs.entries()) { const g = doc.context.lookup(v); if (g instanceof PDFDict) { g.delete(PDFName.of('TR')); if (g.lookupMaybe(PDFName.of('TR2'), PDFName)?.decodeText() !== 'Default') g.delete(PDFName.of('TR2')) } }
}
const BAD_ANNOTS = new Set(['Movie', 'Sound', 'Screen', '3D', 'RichMedia', 'FileAttachment'])
const pdfaTool: ToolDef = {
  id: 'pdf-pdfa', accept: ['pdf'],
  run: async ([f]) => {
    const doc = await open(f), ctx = doc.context, cat = doc.catalog, fx: Fixes = { fonts: [], badFonts: new Set(), dropped: [] }, seen = new Set<PDFDict>()
    // things PDF/A doesn't allow at all: scripts, actions on opening, attached files, XFA forms
    const names = cat.lookupMaybe(PDFName.of('Names'), PDFDict)
    if (names?.has(PDFName.of('JavaScript'))) { names.delete(PDFName.of('JavaScript')); fx.dropped.push('scripts') }
    if (names?.has(PDFName.of('EmbeddedFiles'))) { names.delete(PDFName.of('EmbeddedFiles')); fx.dropped.push('attached files') }
    const oa = ctx.lookup(cat.get(PDFName.of('OpenAction'))); if (oa instanceof PDFDict) cat.delete(PDFName.of('OpenAction'))
    cat.delete(PDFName.of('AA')); cat.delete(PDFName.of('NeedsRendering'))
    const ocp = cat.lookupMaybe(PDFName.of('OCProperties'), PDFDict)?.lookupMaybe(PDFName.of('D'), PDFDict); if (ocp && !ocp.has(PDFName.of('Name'))) ocp.set(PDFName.of('Name'), PDFHexString.fromText('Default'))
    const acro = cat.lookupMaybe(PDFName.of('AcroForm'), PDFDict)
    if (acro) {
      if (acro.has(PDFName.of('XFA'))) { acro.delete(PDFName.of('XFA')); fx.dropped.push('XFA form data') }
      try { doc.getForm().updateFieldAppearances() } catch { /* fields keep their own look */ }
      acro.delete(PDFName.of('NeedAppearances'))
      await fixResources(doc, acro.lookupMaybe(PDFName.of('DR'), PDFDict), fx, seen)
    }
    for (const page of doc.getPages()) {
      page.node.delete(PDFName.of('AA'))
      await fixResources(doc, page.node.Resources(), fx, seen)
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray); if (!annots) continue
      const keep: (PDFRef | PDFDict)[] = []
      for (let i = 0; i < annots.size(); i++) {
        const raw = annots.get(i), a = ctx.lookup(raw); if (!(a instanceof PDFDict)) continue
        const sub = a.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText() ?? ''
        if (BAD_ANNOTS.has(sub)) { fx.dropped.push(`${sub.toLowerCase()} items`); continue }
        a.set(PDFName.of('F'), PDFNumber.of(((a.lookupMaybe(PDFName.of('F'), PDFNumber)?.asNumber() ?? 0) | 4) & ~(1 | 2 | 32)))
        a.delete(PDFName.of('AA')); a.delete(PDFName.of('CA')) // CA isn't allowed below 1 on annotations' own colour in older readers; the look stays in AP
        const act = a.lookupMaybe(PDFName.of('A'), PDFDict), s = act?.lookupMaybe(PDFName.of('S'), PDFName)?.decodeText()
        if (s && !['GoTo', 'GoToR', 'URI', 'Thread', 'Named', 'SubmitForm'].includes(s)) a.delete(PDFName.of('A'))
        if (sub !== 'Popup' && sub !== 'Link' && !a.has(PDFName.of('AP'))) { const r = a.lookupMaybe(PDFName.of('Rect'), PDFArray)?.asRectangle(); a.set(PDFName.of('AP'), ctx.obj({ N: appearance(doc, [0, 0, f2(r?.width ?? 1), f2(r?.height ?? 1)], '') })) }
        const ap = a.lookupMaybe(PDFName.of('AP'), PDFDict)
        for (const k of ['N', 'R', 'D']) { const x = ap?.lookup(PDFName.of(k)); const sts = x instanceof PDFStream ? [x] : x instanceof PDFDict ? x.values().map((y) => ctx.lookup(y)).filter((y): y is PDFStream => y instanceof PDFStream) : []; for (const st of sts) await fixResources(doc, st.dict.lookupMaybe(PDFName.of('Resources'), PDFDict), fx, seen) }
        if (ap) { ap.delete(PDFName.of('R')); ap.delete(PDFName.of('D')) }
        keep.push(raw as PDFRef)
      }
      page.node.set(PDFName.of('Annots'), ctx.obj(keep))
    }
    if (fx.badFonts.size) throw new ToolError(`This PDF uses fonts it doesn't include (${[...fx.badFonts].slice(0, 3).join(', ')}${fx.badFonts.size > 3 ? '…' : ''}), and StackIt can only add Helvetica and Arial. Print it to PDF from the app that made it, then convert that`)
    // the colour profile, and the description PDF/A readers check
    const icc = ctx.register(ctx.flateStream(srgbProfile(), { N: 3 }))
    cat.set(PDFName.of('OutputIntents'), ctx.obj([ctx.obj({ Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'), Info: PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: icc })]))
    const now = new Date(), title = doc.getTitle() ?? f.name.replace(/\.pdf$/i, ''), author = doc.getAuthor(), creator = doc.getCreator() ?? 'StackIt', producer = 'StackIt (pdf-lib)'
    const created = doc.getCreationDate() ?? now
    doc.setTitle(title); doc.setCreator(creator); doc.setProducer(producer); doc.setCreationDate(created); doc.setModificationDate(now)
    const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>application/pdf</dc:format><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title>${author ? `<dc:creator><rdf:Seq><rdf:li>${xmlEsc(author)}</rdf:li></rdf:Seq></dc:creator>` : ''}</rdf:Description>
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>${xmlEsc(creator)}</xmp:CreatorTool><xmp:CreateDate>${isoDate(created)}</xmp:CreateDate><xmp:ModifyDate>${isoDate(now)}</xmp:ModifyDate><xmp:MetadataDate>${isoDate(now)}</xmp:MetadataDate></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>${xmlEsc(producer)}</pdf:Producer></rdf:Description>
</rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`
    const meta = PDFRawStream.of(ctx.obj({ Type: 'Metadata', Subtype: 'XML', Length: new TextEncoder().encode(xmp).length }), new TextEncoder().encode(xmp))
    cat.set(PDFName.of('Metadata'), ctx.register(meta))
    if (!ctx.trailerInfo.ID) { const id = PDFHexString.of(Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')); ctx.trailerInfo.ID = ctx.obj([id, id]) }
    const bytes = await doc.save({ useObjectStreams: false, updateFieldAppearances: false, addDefaultPage: false })
    const done = ['PDF/A-2b archive file', fx.fonts.length ? `${plural(fx.fonts.length, 'missing font')} added` : '', [...new Set(fx.dropped)].length ? `removed ${[...new Set(fx.dropped)].join(', ')}` : ''].filter(Boolean)
    return { files: [out(named(f, 'PDF-A'), bytes)], note: done.join('. ') } satisfies Result
  },
}
void (null as unknown as Opt)
export const tools: ToolDef[] = [editTool, annotateTool, formTool, pdfaTool]
export { str }
