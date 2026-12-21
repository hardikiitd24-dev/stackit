// Office documents, slides and sheets: Word, PowerPoint, Excel, CSV, EPUB, HTML. Everything runs on this device.
import type { FileIn, FileOut, Opt, Result, ToolDef } from './types'
import { ToolError } from './types'
import { base, ext, out, size, text as dec, bytes as enc, pages } from './util'
import { unzipSync, zipSync, type Zippable } from 'fflate'
import type { PDFDocument, PDFFont, PDFPage, PDFImage } from '@cantoo/pdf-lib'
import { Fonts, isRtl, visualOrder, breakable, mirror, textOf, NO_SPACES, type Style } from './fonts'

// ---------------------------------------------------------------- libraries, loaded only when a tool needs them
const L = {
  pdf: () => import('@cantoo/pdf-lib'),
  xlsx: () => import('xlsx'),
  docx: () => import('docx'),
  pptx: async () => (await import('pptxgenjs')).default,
  mammoth: async (): Promise<any> => {
    // @ts-ignore: the browser bundle has no type file
    const m: any = await import('mammoth/mammoth.browser.js')
    return m.default ?? m
  },
}
type Pdf = Awaited<ReturnType<typeof L.pdf>>

// ---------------------------------------------------------------- small helpers
type Zip = Record<string, Uint8Array>
const isCFB = (b: Uint8Array) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0
const isZipB = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const plural = (n: number, w: string, ws = w + 's') => `${n.toLocaleString('en')} ${n === 1 ? w : ws}`
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'sheet'

function unzip(b: Uint8Array, what: string): Zip {
  if (!isZipB(b)) throw new ToolError(`This isn't a ${what} file, or it is damaged`)
  try { return unzipSync(b) } catch { throw new ToolError(`This ${what} file is damaged and can't be opened`) }
}
const STORED = /\.(jpe?g|png|gif|zip|mp3|mp4|m4a|wdp|jfif)$/i
function zip(z: Zip, first?: string): Uint8Array {
  const o: Zippable = {}
  if (first && z[first]) o[first] = [z[first], { level: 0 }]
  for (const [k, v] of Object.entries(z)) if (k !== first) o[k] = [v, { level: STORED.test(k) ? 0 : 6 }]
  return zipSync(o)
}

// XML
const NS = {
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  pr: 'http://schemas.openxmlformats.org/package/2006/relationships',
  ct: 'http://schemas.openxmlformats.org/package/2006/content-types',
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  s: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
}
function xml(b: Uint8Array | string): Document {
  const d = new DOMParser().parseFromString(typeof b === 'string' ? b : dec(b), 'application/xml')
  if (d.getElementsByTagName('parsererror').length) throw new ToolError('Part of this file is damaged and could not be read')
  return d
}
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
const xmlOut = (d: Document) => enc(DECL + new XMLSerializer().serializeToString(d).replace(/^<\?xml[^>]*\?>\s*/, ''))
const kids = (el: Element | null | undefined, name?: string) => (el ? Array.from(el.children).filter((c) => !name || c.localName === name) : [])
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] as Element | undefined
const all = (el: Element | Document | null | undefined, name: string) => (el ? Array.from(el.getElementsByTagNameNS('*', name)) : [])
const path = (el: Element | undefined, ...names: string[]) => { let c = el; for (const n of names) c = kid(c, n); return c }
const rid = (el: Element | undefined, name = 'id') => el?.getAttributeNS(NS.r, name) || ''
const num = (v: string | null | undefined, d = 0) => (v == null || v === '' || isNaN(+v) ? d : +v)

// OPC packages: relationships and content types
type Rel = { id: string; type: string; target: string; external: boolean }
const relsOf = (part: string) => { const i = part.lastIndexOf('/'); return part.slice(0, i + 1) + '_rels/' + part.slice(i + 1) + '.rels' }
function resolve(from: string, target: string) {
  let t = target; try { t = decodeURIComponent(target) } catch { /* keep */ }
  if (t.startsWith('/')) return t.slice(1)
  const parts = from.split('/').slice(0, -1)
  for (const s of t.split('/')) { if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s) }
  return parts.join('/')
}
function relTo(from: string, to: string) {
  const a = from.split('/').slice(0, -1), b = to.split('/'); let i = 0
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/')
}
function readRels(z: Zip, part: string): Rel[] {
  const f = z[relsOf(part)]; if (!f) return []
  return all(xml(f), 'Relationship').map((r) => {
    const external = r.getAttribute('TargetMode') === 'External', t = r.getAttribute('Target') || ''
    return { id: r.getAttribute('Id') || '', type: r.getAttribute('Type') || '', target: external ? t : resolve(part, t), external }
  })
}
function writeRels(z: Zip, part: string, rels: Rel[]) {
  z[relsOf(part)] = enc(DECL + `<Relationships xmlns="${NS.pr}">` + rels.map((r) =>
    `<Relationship Id="${esc(r.id)}" Type="${esc(r.type)}" Target="${esc(r.external ? r.target : relTo(part, r.target))}"${r.external ? ' TargetMode="External"' : ''}/>`).join('') + '</Relationships>')
}
const relType = (r: Rel, t: string) => r.type.endsWith('/' + t)
const nextRid = (rels: Rel[]) => { let n = 1; const ids = new Set(rels.map((r) => r.id)); while (ids.has('rId' + n)) n++; return 'rId' + n }

class Types {
  d: Document
  constructor(z: Zip) { this.d = xml(z['[Content_Types].xml'] ?? enc(`<Types xmlns="${NS.ct}"/>`)) }
  private find(tag: string, attr: string, v: string) { return all(this.d, tag).find((e) => e.getAttribute(attr)!.toLowerCase() === v.toLowerCase()) }
  of(part: string) { return this.find('Override', 'PartName', '/' + part)?.getAttribute('ContentType') ?? this.find('Default', 'Extension', ext(part))?.getAttribute('ContentType') ?? undefined }
  override(part: string) { return this.find('Override', 'PartName', '/' + part)?.getAttribute('ContentType') ?? undefined }
  set(part: string, ct: string) { this.drop(part); const e = this.d.createElementNS(NS.ct, 'Override'); e.setAttribute('PartName', '/' + part); e.setAttribute('ContentType', ct); this.d.documentElement.appendChild(e) }
  drop(part: string) { this.find('Override', 'PartName', '/' + part)?.remove() }
  ensureDefault(x: string, ct: string) {
    if (!x || this.find('Default', 'Extension', x)) return
    const e = this.d.createElementNS(NS.ct, 'Default'); e.setAttribute('Extension', x); e.setAttribute('ContentType', ct)
    this.d.documentElement.insertBefore(e, this.d.documentElement.firstChild)
  }
  save(z: Zip) { z['[Content_Types].xml'] = xmlOut(this.d) }
}
const IMG_CT: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', emf: 'image/x-emf', wmf: 'image/x-wmf', svg: 'image/svg+xml', webp: 'image/webp' }

/** Free name for a new part: ppt/slides/slide7.xml, ppt/media/image12.png … */
function freeName(z: Zip, want: string, taken: Set<string>) {
  const m = want.match(/^(.*?)(\d*)(\.[^./]+)$/); if (!m) return want
  const used = (n: string) => n in z || taken.has(n) || Object.keys(z).some((k) => k.toLowerCase() === n.toLowerCase())
  if (!used(want)) return want
  for (let i = 1; ; i++) { const n = `${m[1]}${i}${m[3]}`; if (!used(n)) return n }
}

/**
 * Copies a part and everything it points to from one package into another, giving new names where needed.
 * `special` can redirect a relationship (return a target in dst) or drop it (return null); undefined = copy normally.
 */
type CopyCtx = { src: Zip; dst: Zip; srcT: Types; dstT: Types; map: Map<string, string>; taken: Set<string>; special?: (rel: Rel, from: string) => string | null | undefined }
function copyPart(c: CopyCtx, part: string): string {
  const done = c.map.get(part); if (done) return done
  if (!(part in c.src)) return part
  const name = freeName(c.dst, part, c.taken); c.taken.add(name); c.map.set(part, name)
  c.dst[name] = c.src[part]
  const ov = c.srcT.override(part); if (ov) c.dstT.set(name, ov)
  else { const ct = c.srcT.of(part); if (ct) c.dstT.ensureDefault(ext(part), ct) }
  const rels = readRels(c.src, part)
  if (rels.length) {
    const outR: Rel[] = []
    for (const r of rels) {
      if (r.external) { outR.push(r); continue }
      const sp = c.special?.(r, part)
      if (sp === null) continue
      outR.push({ ...r, target: sp ?? copyPart(c, r.target) })
    }
    writeRels(c.dst, name, outR)
  }
  return name
}

/** Removes every part that nothing points to any more (after slides were removed, for example). */
function sweep(z: Zip) {
  const keep = new Set<string>(['[Content_Types].xml', '_rels/.rels']), todo: string[] = []
  const visit = (rels: Rel[]) => { for (const r of rels) if (!r.external && !keep.has(r.target)) { keep.add(r.target); todo.push(r.target) } }
  visit(rootRels(z))
  while (todo.length) { const p = todo.pop()!; if (z[relsOf(p)]) keep.add(relsOf(p)); visit(readRels(z, p)) }
  const t = new Types(z); let n = 0
  for (const k of Object.keys(z)) if (!keep.has(k) && !k.endsWith('/')) { delete z[k]; t.drop(k); n++ }
  t.save(z); return n
}
// root rels are resolved against "" so targets like "ppt/presentation.xml" come out as-is
function rootRels(z: Zip): Rel[] {
  const f = z['_rels/.rels']; if (!f) return []
  return all(xml(f), 'Relationship').map((r) => ({ id: r.getAttribute('Id') || '', type: r.getAttribute('Type') || '', target: resolve('', r.getAttribute('Target') || ''), external: r.getAttribute('TargetMode') === 'External' }))
}

// ---------------------------------------------------------------- images
type Img = { bytes: Uint8Array; kind: 'png' | 'jpg'; w: number; h: number }
function imgInfo(b: Uint8Array): Img | null {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength); return { bytes: b, kind: 'png', w: v.getUint32(16), h: v.getUint32(20) }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3]
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { bytes: b, kind: 'jpg', h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] }
      i += 2 + (m >= 0xd0 && m <= 0xd9 ? 0 : len)
    }
  }
  return null
}
const sniffMime = (b: Uint8Array, name = '') => {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png'
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif'
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp'
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp'
  if (/\.svg$/i.test(name) || dec(b.subarray(0, 300)).includes('<svg')) return 'image/svg+xml'
  return IMG_CT[ext(name)] ?? ''
}
function makeCanvas(w: number, h: number) {
  if (typeof OffscreenCanvas !== 'undefined') { const c = new OffscreenCanvas(w, h); return { c, x: c.getContext('2d') as OffscreenCanvasRenderingContext2D } }
  const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, x: c.getContext('2d') as CanvasRenderingContext2D }
}
type AnyCanvas = ReturnType<typeof makeCanvas>['c']
type Ctx2D = ReturnType<typeof makeCanvas>['x']
async function canvasBytes(c: AnyCanvas, type: string, q?: number): Promise<Uint8Array> {
  const blob = 'convertToBlob' in c ? await c.convertToBlob({ type, quality: q }) : await new Promise<Blob>((res, rej) => (c as HTMLCanvasElement).toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), type, q))
  return new Uint8Array(await blob.arrayBuffer())
}
async function bitmap(b: Uint8Array, mime: string): Promise<ImageBitmap | HTMLImageElement | null> {
  const blob = new Blob([b as BlobPart], { type: mime })
  if (mime !== 'image/svg+xml') { try { return await createImageBitmap(blob) } catch { /* fall through */ } }
  if (typeof Image === 'undefined') return null
  const url = URL.createObjectURL(blob)
  try { return await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url }) } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
/** Any picture the browser can show → PNG or JPEG bytes we can put in a PDF or Word file. EMF/WMF give null. */
async function toImg(b: Uint8Array, name = ''): Promise<Img | null> {
  const i = imgInfo(b); if (i && i.w > 0 && i.h > 0) return i
  const mime = sniffMime(b, name); if (!mime || /emf|wmf|tiff/.test(mime)) return null
  const bm = await bitmap(b, mime); if (!bm) return null
  const w = Math.max(1, Math.round(bm.width || 300)), h = Math.max(1, Math.round(bm.height || 150)), sc = Math.min(1, 2400 / Math.max(w, h))
  const { c, x } = makeCanvas(Math.round(w * sc), Math.round(h * sc)); x.drawImage(bm as CanvasImageSource, 0, 0, c.width, c.height)
  return { bytes: await canvasBytes(c, 'image/png'), kind: 'png', w: c.width, h: c.height }
}
function dataUri(src: string): Uint8Array | null {
  const m = src.match(/^data:([^;,]*)(;base64)?,(.*)$/s); if (!m) return null
  try { return m[2] ? Uint8Array.from(atob(m[3].replace(/\s/g, '')), (c) => c.charCodeAt(0)) : enc(decodeURIComponent(m[3])) } catch { return null }
}

// ---------------------------------------------------------------- a simple document model shared by the PDF and Word writers
type Run = { text: string; b?: boolean; i?: boolean; u?: boolean; href?: string; mono?: boolean; _f?: PDFFont; _d?: 0 | 1 | 2 | 3; _x?: boolean }
type ListInfo = { ordered: boolean; level: number; n: number; id: number; cont?: boolean }
type Block =
  | { t: 'h'; level: number; runs: Run[] }
  | { t: 'p'; runs: Run[]; list?: ListInfo; quote?: boolean; pre?: boolean; center?: boolean; small?: boolean }
  | { t: 'table'; rows: Run[][][]; head: number }
  | { t: 'img'; img: Img; wPt?: number }
  | { t: 'pb' } | { t: 'hr' }
const plainRuns = (s: string): Run[] => [{ text: s }]
const runsText = (r: Run[]) => r.map((x) => x.text).join('')

// ---------------------------------------------------------------- PDF page layout (pdf-lib)
const PAGE: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] }
type Seg = { text: string; font: PDFFont; run: Run; w: number }
type Line = { segs: Seg[]; w: number }
class Flow {
  doc!: PDFDocument; P!: Pdf; f!: Record<Style, PDFFont>; fk!: Fonts
  get miss() { return this.fk.miss }
  base: [number, number] = PAGE.a4; pw = 0; ph = 0; m = 56; page!: PDFPage; y = 0; fresh = false
  private imgCache = new Map<Uint8Array, PDFImage>()
  static async make(pageSize: string | boolean | number = 'a4') {
    const f = new Flow(); f.P = await L.pdf(); f.doc = await f.P.PDFDocument.create()
    const S = f.P.StandardFonts
    f.f = { r: await f.doc.embedFont(S.Helvetica), b: await f.doc.embedFont(S.HelveticaBold), i: await f.doc.embedFont(S.HelveticaOblique), bi: await f.doc.embedFont(S.HelveticaBoldOblique), m: await f.doc.embedFont(S.Courier), mb: await f.doc.embedFont(S.CourierBold) }
    f.fk = Fonts.make(f.doc, f.P, f.f); f.base = PAGE[String(pageSize)] ?? PAGE.a4
    f.doc.setCreator('StackIt'); f.doc.setProducer('StackIt')
    return f
  }
  get W() { return this.pw - 2 * this.m }
  newPage(landscape = false) {
    const [a, b] = this.base; [this.pw, this.ph] = landscape ? [b, a] : [a, b]
    this.page = this.doc.addPage([this.pw, this.ph]); this.y = this.ph - this.m; this.fresh = true
  }
  ensurePage(landscape = false) { if (!this.page) this.newPage(landscape) }
  /** Loads fonts for any script in `text` the built-in fonts can't draw. Call before laying text out. */
  need(text: string) { return this.fk.need(text) }
  style(r: Run): Style { return r.mono ? (r.b ? 'mb' : 'm') : r.b ? (r.i ? 'bi' : 'b') : r.i ? 'i' : 'r' }
  font(r: Run) { return r._f ?? this.f[this.style(r)] }
  clean(s: string) { return this.fk.clean(s) }
  width(s: string, r: Run, size: number) { return r._f ? this.fk.width(r._f, s, size) : this.fk.measure(s, this.style(r), size) }
  /** Cleans runs and splits them where the font changes (Latin, Arabic, Chinese… each need their own). */
  split(runs: Run[]): Run[] { return runs.flatMap((run) => this.fk.pieces(this.clean(run.text), this.style(run)).map((p) => ({ ...run, text: p.text, _f: p.font, _d: p.dir, _x: p.extra }))) }
  /** Splits runs into lines no wider than `width`. Keeps spaces inside `pre` text. */
  wrap(runs: Run[], size: number, width: number, pre = false): Line[] {
    const lines: Line[] = []; let cur: Line = { segs: [], w: 0 }
    const push = () => { while (cur.segs.length && !pre && /^ +$/.test(cur.segs[cur.segs.length - 1].text)) cur.w -= cur.segs.pop()!.w; lines.push(cur); cur = { segs: [], w: 0 } }
    const add = (text: string, run: Run, w: number) => {
      const last = cur.segs[cur.segs.length - 1]
      if (last && last.run === run) { last.text += text; last.w += w } else cur.segs.push({ text, font: this.font(run), run, w })
      cur.w += w
    }
    for (const run of this.split(runs)) {
      for (const tok of (run.text.match(/\n| +|[^ \n]+/g) ?? []).flatMap(breakable)) {
        if (tok === '\n') { push(); continue }
        const w = this.width(tok, run, size)
        if (tok[0] === ' ') { if (cur.segs.length || pre) add(tok, run, w); continue }
        // closing punctuation in Chinese or Japanese hangs at the line's end rather than starting the next line
        const hang = /^[\p{Pe}\p{Pf}\p{Po}]/u.test(tok) && NO_SPACES.test(cur.segs[cur.segs.length - 1]?.text.slice(-1) ?? '')
        if (cur.w + w > width && cur.segs.some((s) => s.text.trim()) && !hang) push()
        if (w > width) { // a word longer than the line: cut it
          let chunk = ''
          for (const ch of tok) { const cw = this.width(chunk + ch, run, size); if (cw > width - cur.w && (chunk || cur.segs.length)) { if (chunk) add(chunk, run, this.width(chunk, run, size)); push(); chunk = ch } else chunk += ch }
          if (chunk) add(chunk, run, this.width(chunk, run, size))
        } else add(tok, run, w)
      }
    }
    if (cur.segs.length || !lines.length) push()
    return lines
  }
  drawLine(line: Line, x: number, baseline: number, size: number, color = [0.12, 0.12, 0.14], rtl = false) {
    const { rgb, PDFString } = this.P
    for (const s of visualOrder(line.segs, (g) => g.run._d ?? 1, rtl, (g) => ({ ...g, text: mirror(g.text) }))) {
      const link = s.run.href, col = link ? rgb(0.05, 0.33, 0.7) : rgb(color[0], color[1], color[2])
      // Noto fonts here have no italic: slant the regular letters instead (not for right-to-left scripts)
      const skew = s.run.i && s.run._x && s.run._d !== 2 ? 11 : undefined
      if (s.text.trim()) this.fk.draw(this.page, s.font, s.text, { x, y: baseline, size, color: col, xSkew: skew })
      if ((s.run.u || link) && s.text.trim()) this.page.drawLine({ start: { x, y: baseline - size * 0.12 }, end: { x: x + s.w, y: baseline - size * 0.12 }, thickness: size * 0.05, color: col })
      if (link && /^(https?:|mailto:)/i.test(link) && s.text.trim()) {
        const ctx = this.doc.context
        const a = ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, baseline - size * 0.25, x + s.w, baseline + size * 0.85], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(link) } })
        this.page.node.addAnnot(ctx.register(a))
      }
      x += s.w
    }
  }
  para(runs: Run[], o: { size?: number; x?: number; lead?: number; before?: number; after?: number; label?: string; color?: number[]; center?: boolean; pre?: boolean; keep?: number } = {}) {
    this.ensurePage()
    const size = o.size ?? 10.5, x0 = this.m + (o.x ?? 0), lh = size * (o.lead ?? 1.38), avail = this.W - (o.x ?? 0), lines = this.wrap(runs, size, avail, o.pre), rtl = isRtl(runsText(runs))
    if (!this.fresh) this.y -= o.before ?? 0
    if (o.keep && this.y - Math.min(lines.length, 2) * lh - o.keep < this.m && !this.fresh) this.newPage(this.pw > this.ph)
    lines.forEach((ln, i) => {
      if (this.y - lh < this.m) this.newPage(this.pw > this.ph)
      const bl = this.y - size * 1.02
      if (i === 0 && o.label) { const lb = this.clean(o.label).replace(/[^\x20-\xff•]/g, '-'), lw = this.f.r.widthOfTextAtSize(lb, size); this.page.drawText(lb, { x: rtl ? x0 + avail + 5 : x0 - lw - 5, y: bl, size, font: this.f.r, color: this.P.rgb(0.25, 0.25, 0.3) }) }
      this.drawLine(ln, o.center ? x0 + (avail - ln.w) / 2 : rtl ? x0 + avail - ln.w : x0, bl, size, o.color, rtl)
      this.y -= lh; this.fresh = false
    })
    this.y -= o.after ?? size * 0.55
  }
  space(h: number) { if (!this.fresh) this.y -= h; if (this.y < this.m) this.newPage(this.pw > this.ph) }
  rule() { this.ensurePage(); this.space(4); this.page.drawLine({ start: { x: this.m, y: this.y }, end: { x: this.pw - this.m, y: this.y }, thickness: 0.6, color: this.P.rgb(0.75, 0.75, 0.78) }); this.y -= 10 }
  async embed(img: Img): Promise<PDFImage | null> {
    const hit = this.imgCache.get(img.bytes); if (hit) return hit
    let e: PDFImage | null = null
    try { e = img.kind === 'png' ? await this.doc.embedPng(img.bytes) : await this.doc.embedJpg(img.bytes) } catch {
      const again = await toImg(img.bytes, img.kind === 'png' ? 'x.jpg' : 'x.png').catch(() => null) // re-encode through a canvas
      if (again && again.kind === 'png' && again.bytes !== img.bytes) try { e = await this.doc.embedPng(again.bytes) } catch { e = null }
    }
    if (e) this.imgCache.set(img.bytes, e)
    return e
  }
  async image(img: Img, wPt?: number) {
    this.ensurePage()
    const e = await this.embed(img); if (!e) return false
    const maxH = (this.ph - 2 * this.m) * (wPt ? 1 : 0.55)
    let w = Math.min(wPt ?? img.w * 0.75, this.W), h = (w * img.h) / img.w
    if (h > maxH) { w *= maxH / h; h = maxH }
    if (this.y - h < this.m) this.newPage(this.pw > this.ph)
    this.page.drawImage(e, { x: this.m, y: this.y - h, width: w, height: h }); this.y -= h + 8; this.fresh = false
    return true
  }
  /** A bordered table. `align` per column; header rows repeat on every page. */
  table(rows: Run[][][], o: { head?: number; size?: number; fill?: boolean; align?: ('l' | 'r')[]; widths?: number[] } = {}) {
    this.ensurePage()
    const size = o.size ?? 9.5, pad = size * 0.4, lh = size * 1.25, head = Math.min(o.head ?? 0, rows.length)
    const nc = Math.max(1, ...rows.map((r) => r.length)), { rgb } = this.P
    const widths = o.widths ?? this.colWidths(rows, nc, size, pad, this.W, o.fill, head)
    const lay = (row: Run[][], hdr: boolean) => {
      const cells = Array.from({ length: nc }, (_, c) => this.wrap((row[c] ?? []).map((r) => (hdr ? { ...r, b: true } : r)), size, Math.max(4, widths[c] - 2 * pad)))
      return { cells, h: Math.max(1, ...cells.map((l) => l.length)) * lh + 2 * pad }
    }
    const maxH = this.ph - 2 * this.m - 4
    const draw = (row: Run[][], hdr: boolean) => {
      let { cells, h } = lay(row, hdr)
      if (h > maxH) { const keep = Math.max(1, Math.floor((maxH - 2 * pad) / lh)); cells = cells.map((l) => l.slice(0, keep)); h = keep * lh + 2 * pad }
      if (this.y - h < this.m) { this.newPage(this.pw > this.ph); if (!hdr) for (let r = 0; r < head; r++) draw(rows[r], true) }
      let x = this.m
      cells.forEach((lines, c) => {
        const w = widths[c]
        this.page.drawRectangle({ x, y: this.y - h, width: w, height: h, borderColor: rgb(0.62, 0.64, 0.68), borderWidth: 0.5, color: hdr ? rgb(0.92, 0.93, 0.95) : undefined })
        const rtl = isRtl(runsText(row[c] ?? []))
        lines.forEach((ln, i) => this.drawLine(ln, (o.align?.[c] === 'r' && !hdr) || rtl ? x + w - pad - ln.w : x + pad, this.y - pad - i * lh - size * 0.95, size, undefined, rtl))
        x += w
      })
      this.y -= h; this.fresh = false
    }
    rows.forEach((r, i) => draw(r, i < head))
    this.y -= 10
  }
  colWidths(rows: Run[][][], nc: number, size: number, pad: number, avail: number, fill?: boolean, head = 0) {
    const min = Array(nc).fill(16), max = Array(nc).fill(16)
    rows.forEach((row, ri) => row.forEach((cell, c) => {
      const runs = ri < head ? cell.map((r) => ({ ...r, b: true })) : cell
      let lineW = 0, longest = 0
      for (const r of this.split(runs)) for (const tok of (r.text.match(/\n| +|[^ \n]+/g) ?? []).flatMap(breakable)) {
        if (tok === '\n') { max[c] = Math.max(max[c], lineW + 2 * pad); lineW = 0; continue }
        const w = this.width(tok, r, size); lineW += w; if (tok[0] !== ' ') longest = Math.max(longest, w)
      }
      max[c] = Math.max(max[c], Math.min(lineW + 2 * pad + 1, avail * 0.6)); min[c] = Math.max(min[c], Math.min(longest + 2 * pad + 1, avail * 0.3))
    }))
    const sMin = min.reduce((a, b) => a + b, 0), sMax = max.reduce((a, b) => a + b, 0)
    let w: number[]
    if (sMax <= avail) w = fill ? max.map((x) => (x * avail) / sMax) : max
    else if (sMin >= avail) w = min.map((x) => (x * avail) / sMin)
    else w = min.map((x, i) => x + ((max[i] - x) * (avail - sMin)) / (sMax - sMin))
    return w
  }
  async save() { return this.doc.save() }
}

/** Lays out the document model on pages. */
async function blocksToPdf(blocks: Block[], pageSize: string | number | boolean, title?: string) {
  const f = await Flow.make(pageSize); if (title) f.doc.setTitle(title)
  await f.need(textOf(blocks)); f.newPage(); let imgsLost = 0
  const HS = [20, 16, 13.5, 12, 11, 10.5]
  for (const b of blocks) {
    if (b.t === 'h') { const s = HS[Math.min(5, b.level - 1)]; f.para(b.runs.map((r) => ({ ...r, b: true })), { size: s, before: s * 0.8, after: s * 0.45, keep: 40, color: [0.08, 0.1, 0.2], lead: 1.25 }) }
    else if (b.t === 'p') {
      if (!runsText(b.runs).trim() && !b.pre) { f.space(6); continue }
      const lv = b.list ? b.list.level + 1 : 0, x = lv * 18 + (b.quote ? 18 : 0)
      const label = b.list && !b.list.cont ? (b.list.ordered ? `${b.list.n}.` : ['•', '-', '·'][b.list.level % 3]) : undefined
      f.para(b.pre ? b.runs.map((r) => ({ ...r, mono: true })) : b.runs, { x, label, pre: b.pre, size: b.pre ? 9 : b.small ? 9 : 10.5, center: b.center, color: b.quote || b.small ? [0.35, 0.36, 0.4] : undefined, after: b.list ? 3 : undefined })
    } else if (b.t === 'table') { if (b.rows.length) f.table(b.rows, { head: b.head, fill: true }) }
    else if (b.t === 'img') { if (!(await f.image(b.img, b.wPt))) imgsLost++ }
    else if (b.t === 'pb') { if (!f.fresh) f.newPage() }
    else if (b.t === 'hr') f.rule()
  }
  return { bytes: await f.save(), pages: f.doc.getPageCount(), miss: f.miss.n, imgsLost }
}
const chartNote = (n: number) => (n ? ` ${n === 1 ? 'One chart or SmartArt diagram is' : `${n} charts or SmartArt diagrams are`} left blank.` : '')
const missNote = (n: number) => (n ? ` ${plural(n, 'character')} no StackIt font can draw became “?”.` : '')

// ---------------------------------------------------------------- HTML → document model
const SKIP = new Set(['script', 'style', 'head', 'title', 'noscript', 'template', 'svg', 'math', 'iframe', 'object', 'embed', 'button', 'input', 'select', 'textarea', 'option', 'canvas', 'video', 'audio', 'map', 'nav'])
const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'figure', 'figcaption', 'address', 'center', 'body', 'html', 'dl', 'dt', 'dd', 'form', 'fieldset', 'legend', 'details', 'summary', 'caption'])
type ImgGetter = (src: string, el: Element) => Promise<Img | null>
async function htmlBlocks(root: Element, getImg: ImgGetter, keepNav = false): Promise<{ blocks: Block[]; lost: number }> {
  const blocks: Block[] = []; let runs: Run[] = [], lost = 0, listId = 0
  let meta: { list?: ListInfo; quote?: boolean; pre?: boolean; center?: boolean } = {}
  const lists: { ordered: boolean; n: number; id: number }[] = []
  let liMeta: ListInfo | null = null, quote = 0, pre = 0
  const flush = () => {
    const r = tidy(runs, pre > 0); runs = []
    if (r.length) { blocks.push({ t: 'p', runs: r, ...meta, quote: quote > 0 || undefined, pre: pre > 0 || undefined }); if (meta.list) liMeta = { ...meta.list, cont: true } }
    meta = liMeta ? { list: liMeta } : {}
  }
  const walk = async (n: Node, st: Run): Promise<void> => {
    if (n.nodeType === 3) { runs.push({ ...st, text: n.nodeValue ?? '' }); return }
    if (n.nodeType !== 1) return
    const el = n as Element, tag = el.localName.toLowerCase()
    if (SKIP.has(tag) && !(keepNav && tag === 'nav')) return
    if (el.getAttribute('hidden') != null || /display\s*:\s*none/i.test(el.getAttribute('style') ?? '')) return
    const kidsOf = async (s: Run) => { for (const c of Array.from(el.childNodes)) await walk(c, s) }
    const h = tag.match(/^h([1-6])$/)
    if (h) { flush(); await kidsOf(st); const r = tidy(runs, false); runs = []; if (r.length) blocks.push({ t: 'h', level: +h[1], runs: r }); return }
    switch (tag) {
      case 'br': runs.push({ ...st, text: '\n' }); return
      case 'hr': flush(); blocks.push({ t: 'hr' }); return
      case 'img': {
        const src = el.getAttribute('src') ?? ''; const im = src ? await getImg(src, el).catch(() => null) : null
        if (!im) { lost++; return }
        flush(); const wa = parseFloat(el.getAttribute('data-wpt') ?? '') || parseFloat(el.getAttribute('width') ?? '') * 0.75
        blocks.push({ t: 'img', img: im, wPt: wa > 0 ? wa : undefined }); return
      }
      case 'ul': case 'ol': case 'menu': {
        flush(); const outerLi = liMeta
        lists.push({ ordered: tag === 'ol', n: tag === 'ol' ? num(el.getAttribute('start'), 1) - 1 : 0, id: ++listId })
        await kidsOf(st); flush(); lists.pop(); liMeta = outerLi; meta = liMeta ? { list: liMeta } : {}; return
      }
      case 'li': {
        flush(); const l = lists[lists.length - 1] ?? { ordered: false, n: 0, id: ++listId }
        if (el.getAttribute('value')) l.n = num(el.getAttribute('value'), l.n + 1) - 1
        l.n++; const outer = liMeta
        liMeta = { ordered: l.ordered, level: Math.max(0, lists.length - 1), n: l.n, id: l.id }; meta = { list: liMeta }
        await kidsOf(st); flush(); liMeta = outer; meta = liMeta ? { list: liMeta } : {}; return
      }
      case 'table': {
        flush(); const rows: Run[][][] = []; let head = 0, headDone = false
        const trs = Array.from(el.querySelectorAll('tr')).filter((tr) => tr.closest('table') === el)
        for (const tr of trs) {
          const cells: Run[][] = []
          for (const td of Array.from(tr.children).filter((c) => /^t[dh]$/i.test(c.localName))) {
            const sub = await htmlBlocks(td, async () => null); lost += sub.lost
            const rr: Run[] = []
            for (const b of sub.blocks) { if (b.t === 'p' || b.t === 'h') { if (rr.length) rr.push({ text: '\n' }); rr.push(...(b.t === 'h' ? b.runs.map((r) => ({ ...r, b: true })) : b.runs)) } else if (b.t === 'table') for (const r of b.rows) { if (rr.length) rr.push({ text: '\n' }); rr.push({ text: r.map(runsText).join('  ') }) } }
            cells.push(rr)
            for (let k = 1; k < num(td.getAttribute('colspan'), 1) && k < 50; k++) cells.push([])
          }
          const isHead = tr.parentElement?.localName === 'thead' || (cells.length > 0 && Array.from(tr.children).every((c) => c.localName.toLowerCase() === 'th'))
          if (isHead && !headDone && rows.length === head) head++; else headDone = true
          if (cells.length) rows.push(cells)
        }
        if (rows.length) blocks.push({ t: 'table', rows, head })
        return
      }
      case 'pre': flush(); pre++; meta = { ...meta }; await kidsOf({ ...st, mono: true }); flush(); pre--; return
      case 'blockquote': flush(); quote++; await kidsOf(st); flush(); quote--; return
      case 'b': case 'strong': return kidsOf({ ...st, b: true })
      case 'i': case 'em': case 'cite': case 'dfn': case 'var': return kidsOf({ ...st, i: true })
      case 'u': case 'ins': return kidsOf({ ...st, u: true })
      case 'code': case 'kbd': case 'samp': case 'tt': return kidsOf({ ...st, mono: true })
      case 'a': { const href = el.getAttribute('href') ?? ''; return kidsOf(/^(https?:|mailto:)/i.test(href) ? { ...st, href } : st) }
    }
    if (BLOCK.has(tag)) {
      flush(); if (tag === 'center' || /text-align\s*:\s*center/i.test(el.getAttribute('style') ?? '') || el.getAttribute('align') === 'center') meta.center = true
      if (tag === 'dt' || tag === 'summary' || tag === 'legend') await kidsOf({ ...st, b: true }); else if (tag === 'dd') { quote++; await kidsOf(st); flush(); quote-- } else await kidsOf(st)
      flush(); return
    }
    await kidsOf(st)
  }
  await walk(root, { text: '' }); flush()
  return { blocks, lost }
}
/** Collapses whitespace like a browser does (unless `pre`), and drops empty runs. */
function tidy(runs: Run[], pre: boolean): Run[] {
  const outp: Run[] = []
  for (const r0 of runs) {
    const r = { ...r0, text: pre ? r0.text.replace(/\r\n?/g, '\n') : r0.text.replace(/[ \t\r\n\f]+/g, ' ') }
    if (!r.text) continue
    const prev = outp[outp.length - 1], prevT = prev ? prev.text : '\n'
    if (!pre && r.text[0] === ' ' && (prevT.endsWith(' ') || prevT.endsWith('\n'))) r.text = r.text.slice(1)
    if (!pre && r.text === '\n' && prev) prev.text = prev.text.replace(/ +$/, '')
    if (r.text) outp.push(r)
  }
  if (!pre) { while (outp.length && !outp[outp.length - 1].text.replace(/[ \n]+$/, '')) outp.pop(); if (outp.length) outp[outp.length - 1].text = outp[outp.length - 1].text.replace(/[ \n]+$/, '') }
  else { while (outp.length && /^\n*$/.test(outp[outp.length - 1].text)) outp.pop(); if (outp.length) outp[outp.length - 1].text = outp[outp.length - 1].text.replace(/\n+$/, '') }
  return outp.filter((r) => r.text)
}
function parseHtml(s: string) { return new DOMParser().parseFromString(s, 'text/html') }

// ---------------------------------------------------------------- document model → .docx (docx library)
async function blocksToDocx(blocks: Block[], title?: string): Promise<Uint8Array> {
  const D = await L.docx()
  const runsOf = (runs: Run[], extra: { bold?: boolean } = {}): any[] => runs.flatMap((r): any[] => {
    const parts = r.text.split('\n')
    const tr = parts.map((t, i) => new D.TextRun({ text: t, bold: r.b || extra.bold || undefined, italics: r.i || undefined, underline: r.u || r.href ? {} : undefined, font: r.mono ? 'Courier New' : undefined, color: r.href ? '0563C1' : undefined, break: i ? 1 : undefined }))
    return r.href ? [new D.ExternalHyperlink({ link: r.href, children: tr })] : tr
  })
  const children: any[] = []; const instances = new Map<number, number>()
  const HL = [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4, D.HeadingLevel.HEADING_5, D.HeadingLevel.HEADING_6]
  for (const b of blocks) {
    if (b.t === 'h') children.push(new D.Paragraph({ heading: HL[Math.min(5, b.level - 1)], children: runsOf(b.runs) }))
    else if (b.t === 'p') {
      const l = b.list
      const opts: any = { children: runsOf(b.runs), alignment: b.center ? D.AlignmentType.CENTER : undefined }
      if (l && !l.cont) {
        if (l.ordered) { if (!instances.has(l.id)) instances.set(l.id, instances.size + 1); opts.numbering = { reference: 'ol', level: Math.min(8, l.level), instance: instances.get(l.id) } }
        else opts.bullet = { level: Math.min(8, l.level) }
      } else if (l) opts.indent = { left: 720 * (l.level + 1) }
      if (b.quote) opts.indent = { left: 720 }
      if (b.pre) opts.children = runsOf(b.runs.map((r) => ({ ...r, mono: true })))
      children.push(new D.Paragraph(opts))
    } else if (b.t === 'table') {
      const nc = Math.max(1, ...b.rows.map((r) => r.length))
      children.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: b.rows.map((row, ri) => new D.TableRow({ tableHeader: ri < b.head || undefined, children: Array.from({ length: nc }, (_, c) => new D.TableCell({ shading: ri < b.head ? { fill: 'EEF0F3', type: D.ShadingType.CLEAR, color: 'auto' } : undefined, children: [new D.Paragraph({ children: runsOf(row[c] ?? [], { bold: ri < b.head }) })] })) })) }))
      children.push(new D.Paragraph({ children: [] }))
    } else if (b.t === 'img') {
      let w = b.wPt ? b.wPt / 0.75 : b.img.w; if (w > 620) w = 620
      const h = (w * b.img.h) / b.img.w, sc = h > 860 ? 860 / h : 1
      children.push(new D.Paragraph({ children: [new D.ImageRun({ type: b.img.kind, data: b.img.bytes, transformation: { width: Math.round(w * sc), height: Math.round(h * sc) } })] }))
    } else if (b.t === 'pb') children.push(new D.Paragraph({ children: [new D.PageBreak()] }))
    else if (b.t === 'hr') children.push(new D.Paragraph({ border: { bottom: { color: 'BBBBBB', space: 1, style: D.BorderStyle.SINGLE, size: 6 } }, children: [] }))
  }
  const hs = (id: string, name: string, size: number) => ({ id, name, basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size, bold: true, color: '1F2A44' }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true } })
  const doc = new D.Document({
    creator: 'StackIt', title: title ?? '',
    styles: { default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { after: 120, line: 264 } } } }, paragraphStyles: [hs('Heading1', 'Heading 1', 36), hs('Heading2', 'Heading 2', 30), hs('Heading3', 'Heading 3', 26), hs('Heading4', 'Heading 4', 24), hs('Heading5', 'Heading 5', 22), hs('Heading6', 'Heading 6', 22)] },
    numbering: { config: [{ reference: 'ol', levels: Array.from({ length: 9 }, (_, i) => ({ level: i, format: D.LevelFormat.DECIMAL, text: `%${i + 1}.`, alignment: D.AlignmentType.START, style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } } } })) }] },
    sections: [{ children: children.length ? children : [new D.Paragraph({ children: [] })] }],
  })
  return new Uint8Array(await D.Packer.toArrayBuffer(doc))
}

// ---------------------------------------------------------------- shared option lists
const pageOpt: Opt = { key: 'size', label: 'Page size', kind: 'select', choices: [{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }], default: 'a4' }
const levelOpt: Opt = { key: 'level', label: 'Compression', kind: 'select', choices: [{ value: 'balanced', label: 'Balanced' }, { value: 'small', label: 'Smallest file' }], default: 'balanced' }

function hasU16(b: Uint8Array, s: string) {
  const pat = Array.from(s).flatMap((c) => [c.charCodeAt(0), 0])
  outer: for (let i = 0; i < b.length - pat.length; i++) { for (let j = 0; j < pat.length; j++) if (b[i + j] !== pat[j]) continue outer; return true }
  return false
}
function legacyMessage(b: Uint8Array, want: 'Word' | 'PowerPoint' | 'Excel') {
  if (hasU16(b, 'EncryptedPackage')) return `This ${want} file has a password. Remove the password in ${want}, then try again`
  if (hasU16(b, 'WordDocument')) return want === 'Word' ? 'This looks like an old .doc file. Turn it into .docx with the Word .doc to .docx tool first' : `This is an old Word .doc file, not a ${want} file`
  if (hasU16(b, 'PowerPoint Document')) return want === 'PowerPoint' ? 'This looks like an old .ppt file. Save it as .pptx in PowerPoint or Keynote first' : `This is an old PowerPoint .ppt file, not a ${want} file`
  return `This is an old Office file, not a ${want} .${want === 'Word' ? 'docx' : 'pptx'} file`
}
function docxZip(f: FileIn): Zip {
  if (isCFB(f.bytes)) throw new ToolError(legacyMessage(f.bytes, 'Word'))
  const z = unzip(f.bytes, 'Word')
  if (!z['word/document.xml']) throw new ToolError(z['ppt/presentation.xml'] ? `${f.name} is a PowerPoint file, not a Word file` : z['xl/workbook.xml'] ? `${f.name} is an Excel file, not a Word file` : `${f.name} isn't a Word (.docx) file`)
  return z
}
const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer

/** .docx → document model, through mammoth's HTML. Picture widths come from the document itself. */
async function docxBlocks(f: FileIn) {
  const z = docxZip(f), mammoth = await L.mammoth(), x = dec(z['word/document.xml'])
  const extents = [...x.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g)].map((m) => +m[1] / 12700)
  const useExt = extents.length === (x.match(/<a:blip\b/g) ?? []).length && !/<v:imagedata\b/.test(x)
  let k = 0
  const res = await mammoth.convertToHtml({ arrayBuffer: ab(f.bytes) }, {
    convertImage: mammoth.images.imgElement(async (image: any) => {
      const i = k++; const src = `data:${image.contentType};base64,${await image.read('base64')}`
      return useExt && extents[i] ? { src, 'data-wpt': String(extents[i]) } : { src }
    }),
  })
  const d = parseHtml(res.value)
  const { blocks, lost } = await htmlBlocks(d.body, async (src) => { const b = dataUri(src); return b ? toImg(b) : null })
  return { blocks, lost, z }
}

/** Shrinks the pictures inside an Office file. Opaque PNGs become JPEGs (links are updated). */
async function compressMedia(z: Zip, prefix: string, level: string) {
  const maxDim = level === 'small' ? 1280 : 2000, q = level === 'small' ? 0.6 : 0.8
  const renames = new Map<string, string>(); let changed = 0
  for (const name of Object.keys(z).filter((k) => k.startsWith(prefix) && /\.(jpe?g|png|bmp)$/i.test(k))) {
    const b = z[name]; if (b.length < 30000) continue
    const mime = sniffMime(b, name); if (!/jpeg|png|bmp/.test(mime)) continue
    let bm: ImageBitmap | null = null
    try { bm = await createImageBitmap(new Blob([b as BlobPart], { type: mime }), { imageOrientation: 'none' } as ImageBitmapOptions) } catch { continue }
    const sc = Math.min(1, maxDim / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * sc)), h = Math.max(1, Math.round(bm.height * sc))
    const { c, x } = makeCanvas(w, h)
    let opaque = mime === 'image/jpeg' || mime === 'image/bmp'
    if (!opaque) { x.drawImage(bm, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; opaque = true; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { opaque = false; break } }
    if (opaque) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bm, 0, 0, w, h) }
    bm.close()
    let nb: Uint8Array, newName = name
    if (opaque) { nb = await canvasBytes(c, 'image/jpeg', q); if (!/\.jpe?g$/i.test(name)) newName = freeName(z, name.replace(/\.[^.]+$/, '.jpeg'), new Set()) }
    else { if (sc === 1) continue; nb = await canvasBytes(c, 'image/png') }
    if (nb.length >= b.length * 0.95) continue
    if (newName !== name) { delete z[name]; renames.set(name, newName) }
    z[newName] = nb; changed++
  }
  if (renames.size) {
    const t = new Types(z); t.ensureDefault('jpeg', 'image/jpeg')
    for (const old of renames.keys()) t.drop(old)
    for (const rp of Object.keys(z).filter((k) => k.endsWith('.rels'))) {
      const owner = rp.replace(/_rels\/([^/]*)\.rels$/, '$1'), d = xml(z[rp]); let hit = false
      for (const r of all(d, 'Relationship')) {
        if (r.getAttribute('TargetMode') === 'External') continue
        const tgt = resolve(owner, r.getAttribute('Target') || ''), nw = renames.get(tgt)
        if (nw) { r.setAttribute('Target', owner ? relTo(owner, nw) : nw); hit = true }
      }
      if (hit) z[rp] = xmlOut(d)
    }
    t.save(z)
  }
  return changed
}
async function compressTool(f: FileIn, o: Record<string, string | number | boolean>, kind: 'Word' | 'PowerPoint', prefix: string, name: string) {
  const z = kind === 'Word' ? docxZip(f) : pptxZip(f)
  const n = await compressMedia(z, prefix, String(o.level))
  const outB = zip(z, '[Content_Types].xml')
  if (!n || outB.length >= f.bytes.length) return { files: [out(name, f.bytes)], note: `${size(f.bytes.length)}: the pictures are already compact, so the file is unchanged` }
  return { files: [out(name, outB)], note: `${size(f.bytes.length)} → ${size(outB.length)} (${plural(n, 'picture')} made smaller)` }
}

// ---------------------------------------------------------------- Word merge, at the XML level
const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
const wv = (e: Element | undefined, a = 'val') => e?.getAttributeNS(NS.w, a) ?? ''
const setWv = (e: Element, v: string, a = 'val') => e.setAttributeNS(NS.w, 'w:' + a, v)
function relTarget(rels: Rel[], type: string) { return rels.find((r) => relType(r, type) && !r.external)?.target }

async function mergeDocx(files: FileIn[]) {
  const dst = docxZip(files[0]), dT = new Types(dst), dDoc = xml(dst['word/document.xml']), body = kid(dDoc.documentElement, 'body')!
  let finalSect = kids(body).pop(); if (!finalSect || finalSect.localName !== 'sectPr') { finalSect = dDoc.createElementNS(NS.w, 'w:sectPr'); body.appendChild(finalSect) }
  const dRels = readRels(dst, 'word/document.xml'), taken = new Set<string>()
  const stylesPart = relTarget(dRels, 'styles'), dStyles = stylesPart && dst[stylesPart] ? xml(dst[stylesPart]) : null
  const dStyleIds = new Set(all(dStyles, 'style').map((s) => wv(s, 'styleId')))
  let numPart = relTarget(dRels, 'numbering'), dNum = numPart && dst[numPart] ? xml(dst[numPart]) : null
  const notes: Record<string, { part?: string; d?: Document; rels?: Rel[] }> = {}
  let bm = Math.max(0, ...all(dDoc, 'bookmarkStart').map((e) => num(wv(e, 'id')))) + 1, dropped = 0
  for (const f of files.slice(1)) {
    const z = docxZip(f), sT = new Types(z), bDoc = xml(z['word/document.xml']), bBody = kid(bDoc.documentElement, 'body')!
    const bRels = readRels(z, 'word/document.xml'), ctx: CopyCtx = { src: z, dst, srcT: sT, dstT: dT, map: new Map(), taken }
    const items = kids(bBody), bSect = items[items.length - 1]?.localName === 'sectPr' ? items.pop() : undefined
    const nodes = bSect ? [...items, bSect] : items
    const every = (name: string) => nodes.flatMap((n) => (n.localName === name ? [n, ...all(n, name)] : all(n, name)))
    // comments can't follow along: drop their marks
    for (const n of ['commentRangeStart', 'commentRangeEnd']) every(n).forEach((e) => { e.remove(); dropped++ })
    every('commentReference').forEach((e) => (e.parentElement?.localName === 'r' ? e.parentElement : e).remove())
    for (const n of nodes) for (const e of [n, ...Array.from(n.getElementsByTagName('*'))]) { e.removeAttributeNS(W14, 'paraId'); e.removeAttributeNS(W14, 'textId') }
    const goBack = new Set(every('bookmarkStart').filter((e) => wv(e, 'name') === '_GoBack').map((e) => wv(e, 'id')))
    for (const e of [...every('bookmarkStart'), ...every('bookmarkEnd')]) { if (goBack.has(wv(e, 'id'))) { e.remove(); continue } setWv(e, String(num(wv(e, 'id')) + bm), 'id') }
    bm += 100000
    // relationships (pictures, links, charts, headers…) → copied with new ids
    const remap = (els: Element[], srcRels: Rel[], dstRels: Rel[]) => {
      const byId = new Map(srcRels.map((r) => [r.id, r])), memo = new Map<string, string>()
      for (const n of els) for (const e of [n, ...Array.from(n.getElementsByTagName('*'))]) for (const a of Array.from(e.attributes)) {
        if (a.namespaceURI !== NS.r) continue
        const r = byId.get(a.value); if (!r) continue
        let nid = memo.get(a.value)
        if (!nid) { nid = nextRid(dstRels); dstRels.push(r.external ? { ...r, id: nid } : { ...r, id: nid, target: copyPart(ctx, r.target) }); memo.set(a.value, nid) }
        a.value = nid
      }
    }
    remap(nodes, bRels, dRels)
    // styles the first document lacks
    const bStylesPart = relTarget(bRels, 'styles'), bStyles = bStylesPart && z[bStylesPart] ? xml(z[bStylesPart]) : null
    const imported: Element[] = []
    if (dStyles && bStyles) {
      const byId = new Map(all(bStyles, 'style').map((s) => [wv(s, 'styleId'), s]))
      const queue = [...every('pStyle'), ...every('rStyle'), ...every('tblStyle')].map((e) => wv(e)), seen = new Set<string>()
      while (queue.length) {
        const id = queue.pop()!; if (seen.has(id)) continue; seen.add(id)
        const s = byId.get(id); if (!s) continue
        for (const k of ['basedOn', 'link', 'next']) { const v = wv(kid(s, k)); if (v) queue.push(v) }
        if (!dStyleIds.has(id)) { const c = dStyles.importNode(s, true) as Element; dStyles.documentElement.appendChild(c); dStyleIds.add(id); imported.push(c) }
      }
    }
    // lists
    const numEls = [...every('numId'), ...imported.flatMap((s) => all(s, 'numId'))]
    const bNumPart = relTarget(bRels, 'numbering'), bNum = bNumPart && z[bNumPart] ? xml(z[bNumPart]) : null
    if (numEls.length && bNum) {
      if (!dNum) {
        numPart = 'word/numbering.xml'; dNum = xml(`<w:numbering xmlns:w="${NS.w}"/>`)
        dRels.push({ id: nextRid(dRels), type: REL + 'numbering', target: numPart, external: false })
        dT.set(numPart, 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml')
      }
      const root = dNum.documentElement
      let maxAbs = Math.max(-1, ...all(dNum, 'abstractNum').map((e) => num(wv(e, 'abstractNumId')))), maxNum = Math.max(0, ...all(dNum, 'num').map((e) => num(wv(e, 'numId'))))
      const absMap = new Map<string, string>(), numMap = new Map<string, string>()
      for (const e of numEls) {
        const old = wv(e); if (!old || old === '0') continue
        let nw = numMap.get(old)
        if (!nw) {
          const bn = all(bNum, 'num').find((n) => wv(n, 'numId') === old); if (!bn) continue
          const absOld = wv(kid(bn, 'abstractNumId'))
          let absNew = absMap.get(absOld)
          if (!absNew) {
            const ba = all(bNum, 'abstractNum').find((a) => wv(a, 'abstractNumId') === absOld); if (!ba) continue
            absNew = String(++maxAbs); absMap.set(absOld, absNew)
            const c = dNum.importNode(ba, true) as Element; setWv(c, absNew, 'abstractNumId')
            const nsid = kid(c, 'nsid'); if (nsid) setWv(nsid, Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0'))
            root.insertBefore(c, kids(root).find((k) => k.localName === 'num' || k.localName === 'numIdMacAtCleanup') ?? null)
          }
          nw = String(++maxNum); numMap.set(old, nw)
          const c = dNum.importNode(bn, true) as Element; setWv(c, nw, 'numId'); const an = kid(c, 'abstractNumId'); if (an) setWv(an, absNew)
          root.insertBefore(c, kids(root).find((k) => k.localName === 'numIdMacAtCleanup') ?? null)
        }
        setWv(e, nw)
      }
    }
    // footnotes and endnotes
    for (const kind of ['footnote', 'endnote'] as const) {
      const refs = every(kind + 'Reference'); if (!refs.length) continue
      const bPart = relTarget(bRels, kind + 's'); if (!bPart || !z[bPart]) { refs.forEach((r) => r.remove()); continue }
      const st = (notes[kind] ??= {})
      if (!st.part) { st.part = relTarget(dRels, kind + 's'); if (st.part && dst[st.part]) { st.d = xml(dst[st.part]); st.rels = readRels(dst, st.part) } }
      if (!st.d) { // the first document has none: bring the whole part over
        const p = copyPart(ctx, bPart); dRels.push({ id: nextRid(dRels), type: REL + kind + 's', target: p, external: false })
        st.part = p; st.d = xml(dst[p]); st.rels = readRels(dst, p); continue
      }
      const bNotes = xml(z[bPart]), bNoteRels = readRels(z, bPart)
      let max = Math.max(0, ...all(st.d, kind).map((e) => num(wv(e, 'id'))))
      for (const r of refs) {
        const src = all(bNotes, kind).find((e) => wv(e, 'id') === wv(r, 'id')); if (!src) { r.remove(); continue }
        const c = st.d.importNode(src, true) as Element; setWv(c, String(++max), 'id'); setWv(r, String(max), 'id')
        remap([c], bNoteRels, st.rels!); st.d.documentElement.appendChild(c)
      }
    }
    // the next document starts a new section with its own page setup
    const firstSect = every('sectPr')[0]
    if (firstSect) {
      let ty = kid(firstSect, 'type')
      if (!ty) { ty = bDoc.createElementNS(NS.w, 'w:type'); firstSect.insertBefore(ty, kids(firstSect).find((k) => !/^(headerReference|footerReference|footnotePr|endnotePr)$/.test(k.localName)) ?? null) }
      setWv(ty, 'nextPage')
    }
    const brk = dDoc.createElementNS(NS.w, 'w:p'), ppr = dDoc.createElementNS(NS.w, 'w:pPr'); brk.appendChild(ppr); ppr.appendChild(finalSect.cloneNode(true))
    body.insertBefore(brk, finalSect)
    for (const n of items) body.insertBefore(dDoc.importNode(n, true), finalSect)
    if (bSect) { const imp = dDoc.importNode(bSect, true) as Element; body.replaceChild(imp, finalSect); finalSect = imp }
  }
  all(dDoc, 'docPr').forEach((e, i) => e.setAttribute('id', String(i + 1)))
  dst['word/document.xml'] = xmlOut(dDoc); writeRels(dst, 'word/document.xml', dRels)
  if (dStyles && stylesPart) dst[stylesPart] = xmlOut(dStyles)
  if (dNum && numPart) dst[numPart] = xmlOut(dNum)
  for (const st of Object.values(notes)) if (st.d && st.part) { dst[st.part] = xmlOut(st.d); if (st.rels?.length) writeRels(dst, st.part, st.rels) }
  dT.save(dst)
  return { bytes: zip(dst, '[Content_Types].xml'), dropped }
}

// ---------------------------------------------------------------- old Word .doc (binary) → document model
async function docBlocks(b: Uint8Array): Promise<Block[]> {
  const X = await L.xlsx()
  let cfb: any; try { cfb = X.CFB.read(b, { type: 'array' }) } catch { throw new ToolError('This .doc file is damaged and can\'t be opened') }
  const get = (n: string): Uint8Array | null => { const e = X.CFB.find(cfb, n); return e?.content ? Uint8Array.from(e.content as ArrayLike<number>) : null }
  if (X.CFB.find(cfb, 'EncryptedPackage')) throw new ToolError('This Word file has a password. Remove the password in Word, then try again')
  const wd = get('WordDocument')
  if (!wd) throw new ToolError(X.CFB.find(cfb, 'Workbook') ? 'This is an Excel file, not a Word file' : X.CFB.find(cfb, 'PowerPoint Document') ? 'This is a PowerPoint file, not a Word file' : "This isn't a Word .doc file")
  const v = new DataView(wd.buffer, wd.byteOffset, wd.byteLength)
  if (v.getUint16(0, true) !== 0xa5ec) throw new ToolError("This isn't a Word .doc file")
  if (v.getUint16(2, true) < 0xc1) throw new ToolError('This .doc was made by Word 95 or older, which this tool can\'t read. Open it in Word and save it again')
  const flags = v.getUint16(10, true)
  if (flags & 0x0100) throw new ToolError('This Word file has a password. Remove the password in Word, then try again')
  const tb = get(flags & 0x0200 ? '1Table' : '0Table'); if (!tb) throw new ToolError('This .doc file is damaged and can\'t be opened')
  const t = new DataView(tb.buffer, tb.byteOffset, tb.byteLength)
  const ccpText = v.getInt32(0x4c, true), fcClx = v.getUint32(0x1a2, true)
  // piece table
  let i = fcClx
  while (tb[i] === 1) i += 3 + t.getUint16(i + 1, true)
  if (tb[i] !== 2) throw new ToolError('This .doc file is damaged and can\'t be opened')
  const lcb = t.getUint32(i + 1, true); i += 5
  const n = (lcb - 4) / 12, pieces: { cp: number; cpEnd: number; fc: number; c: boolean }[] = []
  for (let k = 0; k < n; k++) { const raw = t.getUint32(i + (n + 1) * 4 + k * 8 + 2, true), c = (raw & 0x40000000) !== 0; pieces.push({ cp: t.getUint32(i + k * 4, true), cpEnd: t.getUint32(i + (k + 1) * 4, true), fc: c ? (raw & 0x3fffffff) / 2 : raw, c }) }
  const cp1252 = new TextDecoder('windows-1252'), u16 = new TextDecoder('utf-16le')
  let txt = ''
  for (const p of pieces) { if (p.cp >= ccpText) break; const len = Math.min(p.cpEnd, ccpText) - p.cp; txt += p.c ? cp1252.decode(wd.subarray(p.fc, p.fc + len)) : u16.decode(wd.subarray(p.fc, p.fc + len * 2)) }
  const fcOf = (cp: number) => { const p = pieces.find((p) => cp >= p.cp && cp < p.cpEnd); return p ? p.fc + (cp - p.cp) * (p.c ? 1 : 2) : -1 }
  // paragraph properties: style, list level, table flag
  const runsP: { a: number; z: number; istd: number; ilvl: number; list: boolean; table: boolean; ttp: boolean }[] = []
  try {
    const fcB = v.getUint32(0x102, true), lcbB = v.getUint32(0x106, true), nb = (lcbB - 4) / 8
    for (let k = 0; k < nb; k++) {
      const pn = t.getUint32(fcB + (nb + 1) * 4 + k * 4, true) & 0x3fffff, pg = wd.subarray(pn * 512, pn * 512 + 512), pv = new DataView(pg.buffer, pg.byteOffset, 512)
      const crun = pg[511]
      for (let j = 0; j < crun; j++) {
        const bo = pg[(crun + 1) * 4 + j * 13] * 2; let istd = 0, ilvl = 0, list = false, table = false, ttp = false
        if (bo) {
          let cb = pg[bo], s = bo + 1; if (!cb) { cb = pg[bo + 1] * 2; s = bo + 2 } else cb = cb * 2 - 1
          istd = pv.getUint16(s, true); let q = s + 2; const end = s + cb
          while (q + 2 <= end) {
            const sprm = pv.getUint16(q, true), spra = sprm >> 13; q += 2
            const sz = [1, 1, 2, 4, 2, 2, -1, 3][spra]; const len = sz < 0 ? (sprm === 0xc615 ? (pg[q] === 255 ? 0 : pg[q] + 1) : pg[q] + 1) : sz
            if (sprm === 0x460b && pv.getUint16(q, true) > 0) list = true
            if (sprm === 0x260a) ilvl = pg[q]
            if (sprm === 0x2416 && pg[q]) table = true
            if (sprm === 0x2417 && pg[q]) ttp = true
            q += len
          }
        }
        runsP.push({ a: pv.getUint32(j * 4, true), z: pv.getUint32((j + 1) * 4, true), istd, ilvl, list, table, ttp })
      }
    }
  } catch { /* no paragraph properties: plain paragraphs */ }
  // style sheet: built-in ids 1-9 are Heading 1-9, 62 is Title
  const sti: number[] = []
  try {
    const fcS = v.getUint32(0xa2, true), cbStshi = t.getUint16(fcS, true), cstd = t.getUint16(fcS + 2, true)
    let p = fcS + 2 + cbStshi
    for (let k = 0; k < cstd; k++) { const cb = t.getUint16(p, true); sti.push(cb ? t.getUint16(p + 2, true) & 0x0fff : -1); p += 2 + cb }
  } catch { /* ignore */ }
  const propsAt = (cp: number) => { const fc = fcOf(cp); return runsP.find((r) => fc >= r.a && fc < r.z) }
  // walk the text
  const blocks: Block[] = []; let runs: Run[] = [], buf = '', href: string | undefined
  const fields: { code: string; res: boolean; href?: string }[] = []
  let rows: Run[][][] = [], row: Run[][] = [], cellParas: Run[] = [], lastCell = false
  const take = () => { if (buf) runs.push({ text: buf, href }); buf = ''; const r = runs; runs = []; return r }
  const endTable = () => { if (row.length) rows.push(row); if (rows.length) blocks.push({ t: 'table', rows, head: 0 }); rows = []; row = []; cellParas = [] }
  for (let cp = 0; cp < txt.length; cp++) {
    const ch = txt[cp]
    if (ch === '\x13') { if (buf) runs.push({ text: buf, href }); buf = ''; fields.push({ code: '', res: false }); continue }
    if (ch === '\x14') { const f = fields[fields.length - 1]; if (f) { f.res = true; const m = f.code.match(/HYPERLINK\s+"([^"]+)"/); if (m && /^(https?:|mailto:)/i.test(m[1])) { if (buf) runs.push({ text: buf, href }); buf = ''; f.href = m[1]; href = m[1] } } continue }
    if (ch === '\x15') { const f = fields.pop(); if (f?.href) { if (buf) runs.push({ text: buf, href }); buf = ''; href = fields.find((x) => x.href)?.href } continue }
    if (fields.some((f) => !f.res)) { fields[fields.length - 1].code += ch; continue }
    if (ch === '\r' || ch === '\x07' || ch === '\x0c') {
      const pr = propsAt(cp), r = take()
      if (ch === '\x07') {
        if (pr ? pr.ttp : lastCell && !runsText(r).trim() && !cellParas.length) { rows.push(row); row = []; lastCell = false } // end of a table row
        else { if (cellParas.length && r.length) cellParas.push({ text: '\n' }); row.push([...cellParas, ...r]); cellParas = []; lastCell = true }
        continue
      }
      if (pr?.table) { if (cellParas.length) cellParas.push({ text: '\n' }); cellParas.push(...r); continue }
      if (rows.length || row.length) endTable()
      lastCell = false
      const s = pr ? sti[pr.istd] ?? 0 : 0, text = runsText(r)
      if (text.trim()) {
        if (s >= 1 && s <= 9) blocks.push({ t: 'h', level: Math.min(6, s), runs: r })
        else if (s === 62) blocks.push({ t: 'h', level: 1, runs: r })
        else if (pr?.list || s === 47 || s === 49) blocks.push({ t: 'p', runs: r, list: { ordered: false, level: pr?.ilvl ?? 0, n: 1, id: 0 } })
        else blocks.push({ t: 'p', runs: r })
      } else blocks.push({ t: 'p', runs: [] })
      if (ch === '\x0c') blocks.push({ t: 'pb' })
      continue
    }
    if (ch === '\x0b') { buf += '\n'; continue }
    if (ch === '\x1e') { buf += '-'; continue }
    if (ch === '\x1f' || ch < ' ' && ch !== '\t') continue
    buf += ch
  }
  if (buf || runs.length) blocks.push({ t: 'p', runs: take() })
  endTable()
  // collapse runs of empty paragraphs
  return blocks.filter((b, k) => !(b.t === 'p' && !b.runs.length && (k === 0 || (blocks[k - 1].t === 'p' && !(blocks[k - 1] as { runs: Run[] }).runs.length))))
}

// ---------------------------------------------------------------- OpenDocument text (.odt) → document model
async function odtBlocks(z: Zip): Promise<{ blocks: Block[]; title?: string }> {
  if (!z['content.xml']) throw new ToolError("This isn't an OpenDocument text (.odt) file")
  const d = xml(z['content.xml']), sd = z['styles.xml'] ? xml(z['styles.xml']) : null
  const st = new Map<string, { b?: boolean; i?: boolean; u?: boolean; parent?: string; h?: number }>(), lists = new Map<string, boolean>()
  for (const doc of [sd, d]) {
    for (const s of all(doc, 'style')) {
      const tp = kid(s, 'text-properties'), a = (n: string) => tp?.getAttribute(n) ?? Array.from(tp?.attributes ?? []).find((x) => x.localName === n.split(':')[1])?.value
      const nm = s.getAttribute('style:name') ?? '', hm = nm.match(/^Heading_20_(\d)$/), ol = num(s.getAttribute('style:default-outline-level')) || (hm ? +hm[1] : nm === 'Title' ? 1 : 0)
      st.set(nm, { b: a('fo:font-weight') === 'bold' || undefined, i: a('fo:font-style') === 'italic' || undefined, u: !!a('style:text-underline-style') && a('style:text-underline-style') !== 'none' || undefined, parent: s.getAttribute('style:parent-style-name') ?? undefined, h: ol || undefined })
    }
    for (const l of all(doc, 'list-style')) lists.set(l.getAttribute('style:name') ?? '', kids(l)[0]?.localName === 'list-level-style-number')
  }
  const look = (name: string | null) => { let s = name ? st.get(name) : undefined; const r: Run = { text: '' }; for (let k = 0; s && k < 5; k++, s = s.parent ? st.get(s.parent) : undefined) { r.b ||= s.b; r.i ||= s.i; r.u ||= s.u } return r }
  const blocks: Block[] = []; let listId = 0
  const pics: Block[] = []
  const inline = (el: Element, base: Run, outp: Run[]) => {
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) { outp.push({ ...base, text: (n.nodeValue ?? '').replace(/\s+/g, ' ') }); continue }
      if (n.nodeType !== 1) continue
      const e = n as Element
      switch (e.localName) {
        case 's': outp.push({ ...base, text: ' '.repeat(num(e.getAttribute('text:c'), 1)) }); break
        case 'tab': outp.push({ ...base, text: '\t' }); break
        case 'line-break': outp.push({ ...base, text: '\n' }); break
        case 'span': { const s = look(e.getAttribute('text:style-name')); inline(e, { ...base, b: base.b || s.b, i: base.i || s.i, u: base.u || s.u }, outp); break }
        case 'a': { const h = e.getAttribute('xlink:href') ?? ''; inline(e, /^(https?:|mailto:)/i.test(h) ? { ...base, href: h } : base, outp); break }
        case 'note': case 'annotation': case 'bookmark': case 'bookmark-start': case 'bookmark-end': case 'soft-page-break': break
        case 'frame': {
          const im = kid(e, 'image'), href = im?.getAttribute('xlink:href') ?? ''
          const w = e.getAttribute('svg:width') ?? '', m = w.match(/([\d.]+)(cm|mm|in|pt)/), wPt = m ? +m[1] * ({ cm: 28.35, mm: 2.835, in: 72, pt: 1 } as Record<string, number>)[m[2]] : undefined
          if (href && z[href]) pics.push({ t: 'img', img: null as unknown as Img, wPt, src: href } as Block & { src: string })
          else inline(e, base, outp)
          break
        }
        default: inline(e, base, outp)
      }
    }
  }
  const para = (e: Element) => { const s = look(e.getAttribute('text:style-name')); const r: Run[] = []; inline(e, { text: '', b: s.b, i: s.i, u: s.u }, r); return tidy(r, false) }
  const walk = (el: Element, level: number, ordered: boolean, id: number) => {
    for (const e of kids(el)) {
      switch (e.localName) {
        case 'h': blocks.push({ t: 'h', level: Math.min(6, num(e.getAttribute('text:outline-level'), 1)), runs: para(e) }); break
        case 'p': {
          const r = para(e); let hs = st.get(e.getAttribute('text:style-name') ?? ''), hl = 0
          for (let k = 0; hs && k < 5 && !hl; k++, hs = hs.parent ? st.get(hs.parent) : undefined) hl = hs.h ?? 0
          blocks.push(hl && level < 0 ? { t: 'h', level: Math.min(6, hl), runs: r } : level >= 0 ? { t: 'p', runs: r, list: { ordered, level, n: 0, id } } : { t: 'p', runs: r }); break
        }
        case 'list': { const nm = e.getAttribute('text:style-name'); const o = nm && lists.has(nm) ? lists.get(nm)! : level >= 0 ? ordered : false; let k = 0; const lid = level >= 0 ? id : ++listId
          for (const it of kids(e, 'list-item').concat(kids(e, 'list-header'))) { k++; const start = blocks.length; walk(it, level + 1, o, lid); blocks.slice(start).forEach((b, j) => { if (b.t === 'p' && b.list && b.list.level === level + 1) { b.list.n = k; if (j > 0) b.list.cont = true } }) }
          break }
        case 'table': {
          const rows: Run[][][] = []; let head = 0
          const doRows = (p: Element, h: boolean) => { for (const r of kids(p)) { if (r.localName === 'table-row') { rows.push(kids(r).filter((c) => /table-cell$/.test(c.localName)).map((c) => kids(c, 'p').concat(kids(c, 'h')).flatMap((p, k) => (k ? [{ text: '\n' }, ...para(p)] : para(p))))); if (h) head++ } else if (/table-(header-)?rows|table-row-group/.test(r.localName)) doRows(r, h || r.localName === 'table-header-rows') } }
          doRows(e, false); if (rows.length) blocks.push({ t: 'table', rows, head }); break
        }
        case 'section': case 'index-body': case 'table-of-content': case 'illustration-index': case 'alphabetical-index': walk(e, level, ordered, id); break
      }
      for (const p of pics.splice(0)) blocks.push(p)
    }
  }
  const text = all(d, 'text').find((e) => e.parentElement?.localName === 'body')
  if (!text) throw new ToolError("This isn't an OpenDocument text (.odt) file")
  walk(text, -1, false, 0)
  for (const b of blocks as (Block & { src?: string })[]) if (b.t === 'img' && b.src) { b.img = (await toImg(z[b.src], b.src))!; delete b.src }
  return { blocks: blocks.filter((b) => b.t !== 'img' || b.img) }
}

// ---------------------------------------------------------------- Word → slides
type SlideDraft = { title: string; items: { text: string; level: number; bullet: boolean; ordered?: boolean; n?: number; bold?: boolean }[]; img?: Img; table?: string[][] }
function blocksToSlides(blocks: Block[], fallbackTitle: string): SlideDraft[] {
  const topLevel = blocks.some((b) => b.t === 'h' && b.level <= 2) ? 2 : blocks.some((b) => b.t === 'h') ? Math.min(...blocks.filter((b) => b.t === 'h').map((b) => (b as { level: number }).level)) : 0
  const slides: SlideDraft[] = []; let cur: SlideDraft | null = null
  const chars = (s: SlideDraft) => s.items.reduce((a, i) => a + i.text.length + 30, 0)
  const start = (title: string) => { cur = { title, items: [] }; slides.push(cur); return cur }
  const more = () => { const c = cur ?? start(fallbackTitle); return c }
  const room = (c: SlideDraft, n: number) => (chars(c) + n > 650 || c.items.length >= 9 || (c.img && chars(c) + n > 380) || c.table ? start(c.title.replace(/ \(continued\)$/, '') + ' (continued)') : c)
  for (const b of blocks) {
    if (b.t === 'h' && b.level <= topLevel) { start(runsText(b.runs).trim()); continue }
    if (b.t === 'h') { const c = room(more(), 60); c.items.push({ text: runsText(b.runs).trim(), level: 0, bullet: false, bold: true }); continue }
    if (b.t === 'p') { const t = runsText(b.runs).replace(/\s+/g, ' ').trim(); if (!t) continue; let c = room(more(), t.length); if (!topLevel && c.items.length >= 6) c = start(fallbackTitle + ' (continued)'); c.items.push({ text: t, level: b.list?.level ?? 0, bullet: !!b.list && !b.list.cont, ordered: b.list?.ordered, n: b.list?.n }); continue }
    if (b.t === 'img') { let c = more(); if (c.img || c.table || chars(c) > 380) c = start(c.title.replace(/ \(continued\)$/, '') + ' (continued)'); c.img = b.img; continue }
    if (b.t === 'table') { let c = more(); if (c.items.length || c.img || c.table) c = start(c.title.replace(/ \(continued\)$/, '') + ' (continued)'); c.table = b.rows.slice(0, 14).map((r) => r.map((x) => runsText(x).trim())); continue }
  }
  return slides.filter((s) => s.title || s.items.length || s.img || s.table)
}
async function slidesToPptx(slides: SlideDraft[], title: string) {
  const P = await L.pptx(); const p = new P(); p.layout = 'LAYOUT_16x9'; p.title = title; p.company = ''
  const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
  for (const s of slides) {
    const sl = p.addSlide(); sl.background = { color: 'FFFFFF' }
    sl.addText(s.title || title, { x: 0.5, y: 0.25, w: 9, h: 0.85, fontSize: s.title.length > 60 ? 22 : 28, bold: true, color: '1F2A44', fontFace: 'Calibri', valign: 'middle' })
    const total = s.items.reduce((a, i) => a + i.text.length, 0)
    const fs = total < 220 ? 20 : total < 400 ? 18 : total < 560 ? 16 : 14
    const bodyW = s.img ? 5.3 : 9
    if (s.items.length) sl.addText(s.items.map((i) => ({ text: i.text, options: { bullet: i.bullet ? (i.ordered ? { type: 'number' as const, numberStartAt: i.n ?? 1 } : true) : false, indentLevel: i.level, bold: i.bold, breakLine: true, paraSpaceAfter: 6 } })), { x: 0.5, y: 1.2, w: bodyW, h: s.table ? 1.2 : 4.1, fontSize: fs, color: '2B2B2B', fontFace: 'Calibri', valign: 'top' })
    if (s.img) {
      const bw = s.items.length ? 3.6 : 9, bh = 4.1, r = Math.min(bw / s.img.w, bh / s.img.h), w = s.img.w * r, h = s.img.h * r
      sl.addImage({ data: `image/${s.img.kind === 'jpg' ? 'jpeg' : 'png'};base64,${b64(s.img.bytes)}`, x: (s.items.length ? 5.9 : 0.5) + (bw - w) / 2, y: 1.2 + (bh - h) / 2, w, h })
    }
    if (s.table) { const nc = Math.max(...s.table.map((r) => r.length)); sl.addTable(s.table.map((r, ri) => Array.from({ length: nc }, (_, c) => ({ text: r[c] ?? '', options: { bold: ri === 0, fill: ri === 0 ? { color: 'EEF0F3' } : undefined } }))), { x: 0.5, y: s.items.length ? 2.5 : 1.25, w: 9, fontSize: s.table.length > 8 ? 10 : 12, fontFace: 'Calibri', border: { type: 'solid', pt: 0.75, color: '9A9EA6' }, color: '2B2B2B' }) }
  }
  return (await p.write({ outputType: 'uint8array' })) as Uint8Array
}

// ---------------------------------------------------------------- PowerPoint (.pptx) reading
function pptxZip(f: FileIn): Zip {
  if (isCFB(f.bytes)) throw new ToolError(legacyMessage(f.bytes, 'PowerPoint'))
  const z = unzip(f.bytes, 'PowerPoint')
  if (!presPart(z)) throw new ToolError(z['word/document.xml'] ? `${f.name} is a Word file, not a PowerPoint file` : z['xl/workbook.xml'] ? `${f.name} is an Excel file, not a PowerPoint file` : `${f.name} isn't a PowerPoint (.pptx) file`)
  return z
}
const presPart = (z: Zip) => { const t = rootRels(z).find((r) => relType(r, 'officeDocument'))?.target; return t && z[t] && /presentation/.test(dec(z[t].subarray(0, 600))) ? t : z['ppt/presentation.xml'] ? 'ppt/presentation.xml' : '' }
function slideList(z: Zip) {
  const pp = presPart(z), d = xml(z[pp]), rels = readRels(z, pp), byId = new Map(rels.map((r) => [r.id, r]))
  const ids = all(d, 'sldId').filter((e) => e.parentElement?.localName === 'sldIdLst')
  const sz = kid(d.documentElement, 'sldSz')
  return { pp, d, rels, cx: num(sz?.getAttribute('cx'), 9144000), cy: num(sz?.getAttribute('cy'), 5143500), slides: ids.map((el) => ({ el, rid: rid(el), part: byId.get(rid(el))?.target ?? '' })).filter((s) => s.part && z[s.part]) }
}

type PRun = { text: string; b?: boolean; i?: boolean; u?: boolean; sz: number; color: string }
type PPara = { runs: PRun[]; lvl: number; bullet: string; algn: string; marL: number; indent: number; size: number; spcBef: number }
type PShape =
  | { kind: 'sp'; x: number; y: number; w: number; h: number; fill?: string; alpha?: number; line?: string; lw?: number; d: string | null; paras: PPara[]; anchor: string; ins: number[]; title: boolean; fit: 'norm' | 'sp' | 'none'; ph: string; rot: number; fh: boolean; fv: boolean; img?: Img | null }
  | { kind: 'pic'; x: number; y: number; w: number; h: number; img: Img | null; rot: number; fh: boolean; fv: boolean }
  | { kind: 'tbl'; x: number; y: number; w: number; h: number; cols: number[]; rows: { h: number; cells: { paras: PPara[]; fill?: string }[] }[] }
type PSlide = { n: number; shapes: PShape[]; bg?: string; bgImg?: Img | null; notes: string; title: string; hidden: boolean; texts: { text: string; lvl: number; bullet: boolean }[][]; charts: number }

const EMU = 12700
function hex2rgb(h: string) { const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
function rgb2hex(r: number, g: number, b: number) { return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase() }
function lumAdjust(hex: string, mods: Element[]) {
  let [r, g, b] = hex2rgb(hex).map((v) => v / 255)
  for (const m of mods) {
    const v = num(m.getAttribute('val'), 100000) / 100000
    if (m.localName === 'lumMod' || m.localName === 'lumOff') {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0, l = (mx + mn) / 2
      if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6 }
      l = m.localName === 'lumMod' ? l * v : l + v; l = Math.max(0, Math.min(1, l))
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
      const f = (t: number) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p }
      ;[r, g, b] = s === 0 ? [l, l, l] : [f(h + 1 / 3), f(h), f(h - 1 / 3)]
    } else if (m.localName === 'shade') { r *= v; g *= v; b *= v } else if (m.localName === 'tint') { r += (1 - r) * (1 - v); g += (1 - g) * (1 - v); b += (1 - b) * (1 - v) }
  }
  return rgb2hex(r * 255, g * 255, b * 255)
}
const lum = (hex: string) => { const [r, g, b] = hex2rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 }

/** Reads every slide: shapes with positions, text with sizes, pictures, tables, notes. */
async function readSlides(z: Zip) {
  const info = slideList(z), cache = new Map<string, Document>(), imgCache = new Map<string, Promise<Img | null>>()
  const doc = (p: string) => { let d = cache.get(p); if (!d) { d = xml(z[p]); cache.set(p, d) } return d }
  const picOf = (part: string, id: string) => {
    const r = readRels(z, part).find((x) => x.id === id); if (!r || r.external || !z[r.target]) return Promise.resolve(null)
    let p = imgCache.get(r.target); if (!p) { p = toImg(z[r.target], r.target).catch(() => null); imgCache.set(r.target, p) } return p
  }
  const slides: PSlide[] = []
  for (const [n, s] of info.slides.entries()) {
    const sd = doc(s.part), srels = readRels(z, s.part)
    const layout = relTarget(srels, 'slideLayout'), master = layout ? relTarget(readRels(z, layout), 'slideMaster') : undefined
    const ld = layout && z[layout] ? doc(layout) : null, md = master && z[master] ? doc(master) : null
    // theme colours
    const theme = master ? relTarget(readRels(z, master), 'theme') : undefined, scheme: Record<string, string> = {}
    if (theme && z[theme]) for (const c of kids(all(doc(theme), 'clrScheme')[0])) { const v = kid(c, 'srgbClr')?.getAttribute('val') ?? kid(c, 'sysClr')?.getAttribute('lastClr'); if (v) scheme[c.localName] = v }
    const cmap: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }
    const cm = md ? kid(md.documentElement, 'clrMap') : undefined; if (cm) for (const a of Array.from(cm.attributes)) cmap[a.localName] = a.value
    const color = (el: Element | undefined, ph?: string): string | undefined => {
      if (!el) return undefined
      const c = kids(el).find((k) => /Clr$/.test(k.localName)); if (!c) return undefined
      let v: string | undefined
      if (c.localName === 'srgbClr') v = c.getAttribute('val') ?? undefined
      else if (c.localName === 'schemeClr') { let k = c.getAttribute('val') ?? ''; if (k === 'phClr') k = ph ?? 'tx1'; v = scheme[cmap[k] ?? k] }
      else if (c.localName === 'sysClr') v = c.getAttribute('lastClr') ?? undefined
      else if (c.localName === 'prstClr') v = ({ black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', gray: '808080' } as Record<string, string>)[c.getAttribute('val') ?? '']
      return v ? lumAdjust(v, kids(c)) : undefined
    }
    const fillOf = (spPr: Element | undefined, style?: Element) => {
      if (!spPr) return undefined
      if (kid(spPr, 'noFill')) return 'none'
      const sf = kid(spPr, 'solidFill'); if (sf) return color(sf)
      const gf = kid(spPr, 'gradFill'); if (gf) return color(all(gf, 'gs')[0])
      const pf = kid(spPr, 'pattFill'); if (pf) return color(kid(pf, 'fgClr'))
      const fr = style ? kid(style, 'fillRef') : undefined; if (fr && fr.getAttribute('idx') !== '0') return color(fr)
      return undefined
    }
    const lineOf = (spPr: Element | undefined, style?: Element) => {
      const ln = kid(spPr, 'ln'); if (ln && kid(ln, 'noFill')) return undefined
      const sf = kid(ln, 'solidFill'); if (sf) return color(sf)
      const lr = style ? kid(style, 'lnRef') : undefined; if (lr && lr.getAttribute('idx') !== '0' && !ln) return color(lr)
      return undefined
    }
    // placeholders on the layout and master
    const phOf = (sp: Element) => path(sp, 'nvSpPr', 'nvPr', 'ph') ?? path(sp, 'nvPicPr', 'nvPr', 'ph') ?? path(sp, 'nvGraphicFramePr', 'nvPr', 'ph')
    const findPh = (d: Document | null, ph: Element) => {
      if (!d) return undefined
      const cand = all(d, 'sp').filter((s) => phOf(s)), type = ph.getAttribute('type') ?? 'body', idx = ph.getAttribute('idx')
      const norm = (t: string) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' || t === 'obj' ? 'body' : t)
      return (idx != null ? cand.find((s) => phOf(s)!.getAttribute('idx') === idx) : undefined) ?? cand.find((s) => (phOf(s)!.getAttribute('type') ?? 'body') === type) ?? cand.find((s) => norm(phOf(s)!.getAttribute('type') ?? 'body') === norm(type))
    }
    const chain = (sp: Element) => { const ph = phOf(sp); if (!ph) return [sp]; const l = findPh(ld, ph), m = findPh(md, l ? phOf(l)! : ph); return [sp, l, m].filter(Boolean) as Element[] }
    const xfrmOf = (els: Element[]) => { for (const e of els) { const x = path(e, 'spPr', 'xfrm') ?? path(e, 'xfrm'); if (x && kid(x, 'off')) return x } return undefined }
    const txStyles = md ? kid(md.documentElement, 'txStyles') : undefined
    const pptxSlide: PSlide = { n: n + 1, shapes: [], notes: '', title: '', hidden: sd.documentElement.getAttribute('show') === '0', texts: [], charts: 0 }
    let chartCount = 0

    const readText = (txBody: Element | undefined, els: Element[], kind: 'title' | 'body' | 'other', fontColor?: string, scale = 1): PPara[] => {
      if (!txBody) return []
      const lst = (e: Element, lvl: number) => path(e, 'txBody', 'lstStyle', `lvl${lvl + 1}pPr`)
      const base = txStyles ? kid(kid(txStyles, kind === 'title' ? 'titleStyle' : kind === 'body' ? 'bodyStyle' : 'otherStyle'), 'lvl1pPr') : undefined
      const paras: PPara[] = []; let auto = 0
      for (const p of kids(txBody, 'p')) {
        const pPr = kid(p, 'pPr'), lvl = num(pPr?.getAttribute('lvl'))
        const levels = [pPr, kid(txBody, 'lstStyle') ? kid(kid(txBody, 'lstStyle'), `lvl${lvl + 1}pPr`) : undefined, ...els.slice(1).map((e) => lst(e, lvl)), txStyles ? kid(kid(txStyles, kind === 'title' ? 'titleStyle' : kind === 'body' ? 'bodyStyle' : 'otherStyle'), `lvl${lvl + 1}pPr`) : undefined, base].filter(Boolean) as Element[]
        const pick = (f: (e: Element) => string | null | undefined) => { for (const e of levels) { const v = f(e); if (v != null && v !== '') return v } return undefined }
        const defSz = num(pick((e) => kid(e, 'defRPr')?.getAttribute('sz')), kind === 'title' ? 4400 : kind === 'body' ? (lvl ? 2400 - lvl * 200 : 2800) : 1800) / 100
        const defB = pick((e) => kid(e, 'defRPr')?.getAttribute('b')) === '1', defI = pick((e) => kid(e, 'defRPr')?.getAttribute('i')) === '1'
        const defC = (() => { for (const e of levels) { const c = color(kid(kid(e, 'defRPr'), 'solidFill')); if (c) return c } return fontColor ?? color(undefined) ?? scheme[cmap.tx1 ?? 'dk1'] ?? '000000' })()
        const runs: PRun[] = []
        for (const r of kids(p)) {
          if (r.localName === 'br') { runs.push({ text: '\n', sz: defSz, color: defC }); continue }
          if (r.localName !== 'r' && r.localName !== 'fld') continue
          const rp = kid(r, 'rPr'), t = kid(r, 't')?.textContent ?? ''
          let txt = t; const cap = rp?.getAttribute('cap'); if (cap === 'all') txt = txt.toUpperCase()
          runs.push({ text: txt, sz: num(rp?.getAttribute('sz'), defSz * 100) / 100, b: rp?.getAttribute('b') ? rp.getAttribute('b') === '1' : defB, i: rp?.getAttribute('i') ? rp.getAttribute('i') === '1' : defI, u: !!rp?.getAttribute('u') && rp.getAttribute('u') !== 'none', color: color(kid(rp, 'solidFill')) ?? defC })
        }
        const has = (n: string) => { for (const e of levels) { if (kid(e, 'buNone')) return n === 'buNone'; if (kid(e, n)) return true; if (kid(e, 'buChar') || kid(e, 'buAutoNum') || kid(e, 'buBlip')) return false } return false }
        let bullet = ''
        if (runs.some((r) => r.text.trim())) {
          if (has('buAutoNum')) { auto++; const sch = pick((e) => kid(e, 'buAutoNum')?.getAttribute('type')) ?? 'arabicPeriod'; const sa = num(pick((e) => kid(e, 'buAutoNum')?.getAttribute('startAt')), 1); const k = auto + sa - 1; bullet = (/alpha/.test(sch) ? String.fromCharCode((/Uc/.test(sch) ? 64 : 96) + ((k - 1) % 26) + 1) : String(k)) + (/ParenR/.test(sch) ? ')' : /ParenBoth/.test(sch) ? ')' : '.') }
          else if (has('buChar')) { const ch = pick((e) => kid(e, 'buChar')?.getAttribute('char')) ?? '•'; bullet = /^[–\-»>o▪■•]$/.test(ch) ? ch : '•' }
          else if (has('buBlip')) bullet = '•'
        }
        const sizeScale = scale
        paras.push({ runs: runs.map((r) => ({ ...r, sz: r.sz * sizeScale })), lvl, bullet, algn: pick((e) => e.getAttribute('algn')) ?? 'l', marL: num(pick((e) => e.getAttribute('marL')), bullet ? 342900 * (lvl + 1) : lvl * 457200) / EMU, indent: num(pick((e) => e.getAttribute('indent')), bullet ? -342900 : 0) / EMU, size: defSz * sizeScale, spcBef: num(pick((e) => path(e, 'spcBef', 'spcPts')?.getAttribute('val')), 0) / 100 })
      }
      return paras
    }
    const shapesOf = async (tree: Element | undefined, part: string, tf: (x: number, y: number, w: number, h: number) => number[], onlyDecor: boolean, outp: PShape[]) => {
      for (const e of kids(tree)) {
        const ln = e.localName
        if (ln === 'grpSp') {
          const x = path(e, 'grpSpPr', 'xfrm'), off = kid(x, 'off'), ex = kid(x, 'ext'), co = kid(x, 'chOff'), ce = kid(x, 'chExt')
          if (!off || !ex || !co || !ce) { await shapesOf(e, part, tf, onlyDecor, outp); continue }
          const sx = num(ex.getAttribute('cx')) / (num(ce.getAttribute('cx'), 1) || 1), sy = num(ex.getAttribute('cy')) / (num(ce.getAttribute('cy'), 1) || 1)
          const ox = num(off.getAttribute('x')), oy = num(off.getAttribute('y')), cx = num(co.getAttribute('x')), cy = num(co.getAttribute('y'))
          await shapesOf(e, part, (a, b, c, d) => tf(ox + (a - cx) * sx, oy + (b - cy) * sy, c * sx, d * sy), onlyDecor, outp)
          continue
        }
        if (ln === 'AlternateContent') { const ch = kid(e, 'Choice') ?? kid(e, 'Fallback'); if (ch) await shapesOf(ch, part, tf, onlyDecor, outp); continue }
        const ph = phOf(e)
        if (onlyDecor && ph) continue
        const els = chain(e), xf = ln === 'graphicFrame' ? kid(e, 'xfrm') : xfrmOf(els)
        const off = kid(xf, 'off'), ex = kid(xf, 'ext')
        if (!off || !ex) continue
        const [x, y, w, h] = tf(num(off.getAttribute('x')), num(off.getAttribute('y')), num(ex.getAttribute('cx')), num(ex.getAttribute('cy'))).map((v) => v / EMU)
        const rot = num(xf?.getAttribute('rot')) / 60000, fh = xf?.getAttribute('flipH') === '1', fv = xf?.getAttribute('flipV') === '1'
        if (ln === 'pic') {
          const bf = kid(e, 'blipFill'), id = rid(kid(bf, 'blip'), 'embed'); let img = id ? await picOf(part, id) : null
          const sr = kid(bf, 'srcRect'); if (img && sr) img = await cropImg(img, ['l', 't', 'r', 'b'].map((a) => num(sr.getAttribute(a)) / 100000))
          outp.push({ kind: 'pic', x, y, w, h, img, rot, fh, fv })
        } else if (ln === 'sp' || ln === 'cxnSp') {
          const spPr = kid(e, 'spPr'), style = kid(e, 'style'), pg = path(spPr, 'prstGeom'), geom = pg?.getAttribute('prst') ?? (ln === 'cxnSp' ? 'line' : kid(spPr, 'custGeom') ? 'cust' : 'rect')
          const adj = all(pg, 'gd').map((g) => num((g.getAttribute('fmla') ?? '').replace(/^val\s+/, ''), NaN))
          const d = geomPath(geom, w, h, adj, kid(spPr, 'custGeom'))
          const fillEl = kid(spPr, 'solidFill'), alpha = fillEl ? num(all(fillEl, 'alpha')[0]?.getAttribute('val'), 100000) / 100000 : 1
          const lnEl = kid(spPr, 'ln'), lw = lnEl?.getAttribute('w') != null ? Math.max(0.25, num(lnEl.getAttribute('w')) / EMU) : 0.75
          const bfill = kid(spPr, 'blipFill'), bid = rid(kid(bfill, 'blip'), 'embed'), bimg = bid ? await picOf(part, bid) : undefined
          const t = ph?.getAttribute('type') ?? (ph ? 'body' : ''), kind = /title/i.test(t) ? 'title' : t === 'body' || t === 'subTitle' || t === 'obj' || (ph && !t) ? 'body' : 'other'
          const bodyPr = (els.map((x) => path(x, 'txBody', 'bodyPr')).find(Boolean)) as Element | undefined
          const allBody = els.map((x) => path(x, 'txBody', 'bodyPr')).filter(Boolean) as Element[]
          const ba = (a: string) => { for (const b of allBody) { const v = b.getAttribute(a); if (v != null) return v } return undefined }
          const bf = path(e, 'txBody', 'bodyPr')
          const fit = kid(bf, 'normAutofit') ? 'norm' : kid(bf, 'spAutoFit') ? 'sp' : 'none'
          const scale = num(kid(bf, 'normAutofit')?.getAttribute('fontScale'), 100000) / 100000
          const fontColor = style ? color(kid(style, 'fontRef')) : undefined
          const paras = readText(kid(e, 'txBody'), els, kind as 'title' | 'body' | 'other', fontColor, scale)
          let fill = fillOf(spPr, style); if (fill === 'none') fill = undefined
          if (!fill && ph) for (const x of els.slice(1)) { const f2 = fillOf(kid(x, 'spPr')); if (f2 && f2 !== 'none') { fill = f2; break } }
          void bodyPr
          outp.push({ kind: 'sp', x, y, w, h, fill, alpha: alpha < 1 ? alpha : undefined, line: lineOf(spPr, style), lw, d, rot, fh, fv, img: bimg, paras, anchor: ba('anchor') ?? (kind === 'title' && t !== 'title' ? 'ctr' : 't'), ins: ['lIns', 'tIns', 'rIns', 'bIns'].map((a, i) => num(ba(a), i % 2 ? 45720 : 91440) / EMU), title: kind === 'title', fit, ph: t })
        } else if (ln === 'graphicFrame') {
          const tbl = all(e, 'tbl')[0]; if (!tbl) { if (all(e, 'graphicData')[0]?.getAttribute('uri')?.match(/chart|diagram/)) chartCount++; continue }
          const cols = all(kid(tbl, 'tblGrid'), 'gridCol').map((g) => num(g.getAttribute('w')) / EMU)
          const rows = kids(tbl, 'tr').map((tr) => ({ h: num(tr.getAttribute('h')) / EMU, cells: kids(tr, 'tc').map((tc) => ({ paras: readText(kid(tc, 'txBody'), [tc], 'other'), fill: color(path(tc, 'tcPr', 'solidFill')) })) }))
          outp.push({ kind: 'tbl', x, y, w, h, cols, rows })
        }
      }
    }
    const id = (a: number, b: number, c: number, d: number) => [a, b, c, d]
    // background: slide, then layout, then master
    for (const [d, part] of [[sd, s.part], [ld, layout], [md, master]] as [Document | null, string | undefined][]) {
      const bg = d ? path(path(d.documentElement, 'cSld'), 'bg') : undefined; if (!bg || !part) continue
      const pr = kid(bg, 'bgPr'), ref = kid(bg, 'bgRef')
      if (pr) { const bl = path(pr, 'blipFill', 'blip'); if (bl) { pptxSlide.bgImg = await picOf(part, rid(bl, 'embed')); break } pptxSlide.bg = fillOf(pr); if (pptxSlide.bg === 'none') pptxSlide.bg = undefined; break }
      if (ref) { pptxSlide.bg = color(ref); break }
    }
    const showMaster = sd.documentElement.getAttribute('showMasterSp') !== '0'
    if (showMaster && md && ld?.documentElement.getAttribute('showMasterSp') !== '0') await shapesOf(path(md.documentElement, 'cSld', 'spTree'), master!, id, true, pptxSlide.shapes)
    if (showMaster && ld) await shapesOf(path(ld.documentElement, 'cSld', 'spTree'), layout!, id, true, pptxSlide.shapes)
    const own: PShape[] = []; chartCount = 0; await shapesOf(path(sd.documentElement, 'cSld', 'spTree'), s.part, id, false, own); pptxSlide.shapes.push(...own); pptxSlide.charts = chartCount
    // text in reading order, for handouts
    const ptext = (ps: PPara[]) => ps.map((p) => ({ text: p.runs.map((r) => r.text).join('').replace(/\s*\n\s*/g, ' ').trim(), lvl: p.lvl, bullet: !!p.bullet })).filter((t) => t.text)
    const titleSp = own.find((x) => x.kind === 'sp' && x.title && ptext(x.paras).length) as Extract<PShape, { kind: 'sp' }> | undefined
    pptxSlide.title = titleSp ? ptext(titleSp.paras).map((t) => t.text).join(' ') : ''
    pptxSlide.texts = own.filter((x) => x !== titleSp).sort((a, b) => (Math.abs(a.y - b.y) > 20 ? a.y - b.y : a.x - b.x)).map((x) => (x.kind === 'sp' ? ptext(x.paras) : x.kind === 'tbl' ? x.rows.map((r) => ({ text: r.cells.map((c) => ptext(c.paras).map((t) => t.text).join(' ')).join('  |  '), lvl: 0, bullet: false })) : [])).filter((t) => t.length)
    const notes = relTarget(srels, 'notesSlide')
    if (notes && z[notes]) { const nb = all(doc(notes), 'sp').find((sp) => phOf(sp)?.getAttribute('type') === 'body'); pptxSlide.notes = nb ? kids(kid(nb, 'txBody'), 'p').map((p) => all(p, 't').map((t) => t.textContent).join('')).join('\n').trim() : '' }
    slides.push(pptxSlide)
  }
  return { slides, w: info.cx / EMU, h: info.cy / EMU }
}

// ---------------------------------------------------------------- drawing a slide (same layout for PDF and PNG)
type Tf = { rot?: number; fh?: boolean; fv?: boolean }
type Op = ({ op: 'shape'; x: number; y: number; w: number; h: number; d: string; fill?: string; stroke?: string; lw?: number; alpha?: number } & Tf) | ({ op: 'img'; x: number; y: number; w: number; h: number; img: Img } & Tf) | { op: 'text'; x: number; y: number; s: string; size: number; b?: boolean; i?: boolean; u?: boolean; color: string }
const rectD = (w: number, h: number) => `M0 0 L${w} 0 L${w} ${h} L0 ${h} Z`
const RECTISH = /^(rect|snip1Rect|snip2SameRect|snip2DiagRect|snipRoundRect|round1Rect|round2SameRect|round2DiagRect|flowChartProcess|flowChartAlternateProcess|flowChartPredefinedProcess|flowChartInternalStorage|flowChartDocument|foldedCorner|bevel|frame|plaque|textBox|actionButtonBlank|halfFrame|corner)$/
/** Outline of a shape as an SVG path in its own box (0,0)-(w,h); null when we don't know the shape. */
function geomPath(g: string, w: number, h: number, adj: number[], cust?: Element): string | null {
  const ss = Math.min(w, h), a = (i: number, d: number) => (isNaN(adj[i] ?? NaN) ? d : adj[i]) / 100000
  const poly = (pts: number[][]) => 'M' + pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' L') + ' Z'
  if (g === 'cust' && cust) {
    let d = ''
    for (const p of all(cust, 'path')) {
      const pw = num(p.getAttribute('w')) || 0, ph = num(p.getAttribute('h')) || 0
      const sx = pw ? w / pw : 1 / EMU, sy = ph ? h / ph : 1 / EMU
      let cx = 0, cy = 0
      const pt = (e: Element) => { const q = kid(e, 'pt') ?? e; return [num(q.getAttribute('x')) * sx, num(q.getAttribute('y')) * sy] }
      for (const c of kids(p)) {
        const pts = kids(c, 'pt').map(pt)
        if (c.localName === 'moveTo') { [cx, cy] = pts[0]; d += `M${cx} ${cy} ` }
        else if (c.localName === 'lnTo') { [cx, cy] = pts[0]; d += `L${cx} ${cy} ` }
        else if (c.localName === 'cubicBezTo' && pts.length === 3) { d += `C${pts.flat().join(' ')} `; [cx, cy] = pts[2] }
        else if (c.localName === 'quadBezTo' && pts.length === 2) { d += `Q${pts.flat().join(' ')} `; [cx, cy] = pts[1] }
        else if (c.localName === 'close') d += 'Z '
        else if (c.localName === 'arcTo') {
          const wr = num(c.getAttribute('wR')) * sx, hr = num(c.getAttribute('hR')) * sy, st = (num(c.getAttribute('stAng')) / 60000) * Math.PI / 180, sw = (num(c.getAttribute('swAng')) / 60000) * Math.PI / 180
          const ox = cx - wr * Math.cos(st), oy = cy - hr * Math.sin(st), ex = ox + wr * Math.cos(st + sw), ey = oy + hr * Math.sin(st + sw)
          if (wr > 0 && hr > 0 && Math.abs(sw) > 1e-6) { if (Math.abs(sw) >= Math.PI * 2 - 1e-3) { const mx = ox + wr * Math.cos(st + Math.PI), my = oy + hr * Math.sin(st + Math.PI); d += `A${wr} ${hr} 0 0 1 ${mx} ${my} A${wr} ${hr} 0 0 1 ${cx} ${cy} ` } else d += `A${wr} ${hr} 0 ${Math.abs(sw) > Math.PI ? 1 : 0} ${sw > 0 ? 1 : 0} ${ex} ${ey} ` }
          cx = ex; cy = ey
        }
      }
    }
    return d.trim() || null
  }
  if (RECTISH.test(g)) return rectD(w, h)
  switch (g) {
    case 'roundRect': { const r = Math.min(ss * a(0, 16667), w / 2, h / 2); return `M${r} 0 L${w - r} 0 A${r} ${r} 0 0 1 ${w} ${r} L${w} ${h - r} A${r} ${r} 0 0 1 ${w - r} ${h} L${r} ${h} A${r} ${r} 0 0 1 0 ${h - r} L0 ${r} A${r} ${r} 0 0 1 ${r} 0 Z` }
    case 'ellipse': case 'flowChartConnector': case 'donut': return `M0 ${h / 2} A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2} A${w / 2} ${h / 2} 0 1 1 0 ${h / 2} Z`
    case 'triangle': case 'flowChartExtract': return poly([[w * a(0, 50000), 0], [w, h], [0, h]])
    case 'rtTriangle': return poly([[0, 0], [w, h], [0, h]])
    case 'parallelogram': case 'flowChartInputOutput': { const o = Math.min(ss * a(0, 25000), w); return poly([[o, 0], [w, 0], [w - o, h], [0, h]]) }
    case 'trapezoid': { const o = Math.min(ss * a(0, 25000), w / 2); return poly([[0, h], [o, 0], [w - o, 0], [w, h]]) }
    case 'diamond': case 'flowChartDecision': return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]])
    case 'hexagon': case 'flowChartPreparation': { const o = Math.min(ss * a(0, 25000), w / 2); return poly([[0, h / 2], [o, 0], [w - o, 0], [w, h / 2], [w - o, h], [o, h]]) }
    case 'octagon': { const o = Math.min(ss * a(0, 29289), w / 2, h / 2); return poly([[o, 0], [w - o, 0], [w, o], [w, h - o], [w - o, h], [o, h], [0, h - o], [0, o]]) }
    case 'pentagon': return poly([[w / 2, 0], [w, h * 0.38], [w * 0.81, h], [w * 0.19, h], [0, h * 0.38]])
    case 'homePlate': { const o = Math.min(ss * a(0, 50000), w); return poly([[0, 0], [w - o, 0], [w, h / 2], [w - o, h], [0, h]]) }
    case 'chevron': { const o = Math.min(ss * a(0, 50000), w / 2); return poly([[0, 0], [w - o, 0], [w, h / 2], [w - o, h], [0, h], [o, h / 2]]) }
    case 'rightArrow': case 'leftArrow': {
      const t = h * a(0, 50000), hd = Math.min(ss * a(1, 50000), w), y1 = (h - t) / 2, pts = [[0, y1], [w - hd, y1], [w - hd, 0], [w, h / 2], [w - hd, h], [w - hd, h - y1], [0, h - y1]]
      return poly(g === 'leftArrow' ? pts.map(([x, y]) => [w - x, y]) : pts)
    }
    case 'upArrow': case 'downArrow': {
      const t = w * a(0, 50000), hd = Math.min(ss * a(1, 50000), h), x1 = (w - t) / 2, pts = [[x1, h], [x1, hd], [0, hd], [w / 2, 0], [w, hd], [w - x1, hd], [w - x1, h]]
      return poly(g === 'downArrow' ? pts.map(([x, y]) => [x, h - y]) : pts)
    }
    case 'line': case 'straightConnector1': case 'bentConnector2': case 'bentConnector3': case 'bentConnector4': case 'curvedConnector2': case 'curvedConnector3': return `M0 0 L${w} ${h}`
  }
  return null
}
/** Crops a picture the way PowerPoint's srcRect does (fractions cut from each side). */
async function cropImg(img: Img, cut: number[]): Promise<Img> {
  if (cut.every((c) => Math.abs(c) < 0.001)) return img
  const bm = await bitmap(img.bytes, img.kind === 'png' ? 'image/png' : 'image/jpeg'); if (!bm) return img
  const sx = Math.max(0, cut[0]) * img.w, sy = Math.max(0, cut[1]) * img.h, sw = img.w * (1 - Math.max(0, cut[0]) - Math.max(0, cut[2])), sh = img.h * (1 - Math.max(0, cut[1]) - Math.max(0, cut[3]))
  if (sw < 2 || sh < 2) return img
  const { c, x } = makeCanvas(Math.round(sw), Math.round(sh)); x.drawImage(bm as CanvasImageSource, sx, sy, sw, sh, 0, 0, c.width, c.height)
  return { bytes: await canvasBytes(c, img.kind === 'png' ? 'image/png' : 'image/jpeg', 0.9), kind: img.kind, w: c.width, h: c.height }
}
type Measure = (s: string, size: number, b?: boolean, i?: boolean) => number
function layoutSlide(sl: PSlide, W: number, H: number, measure: Measure, prep: (s: string) => string): Op[] {
  const ops: Op[] = []
  const bg = sl.bg ?? 'FFFFFF'
  ops.push({ op: 'shape', x: 0, y: 0, w: W, h: H, d: rectD(W, H), fill: bg })
  if (sl.bgImg) ops.push({ op: 'img', x: 0, y: 0, w: W, h: H, img: sl.bgImg })
  const textBox = (paras: PPara[], x: number, y: number, w: number, h: number, ins: number[], anchor: string, fit: string, under: string) => {
    const iw = Math.max(8, w - ins[0] - ins[2])
    let lines: { segs: { s: string; w: number; r: PRun }[]; w: number; size: number; algn: string; x: number; bullet?: string; bx?: number; gap: number }[] = []
    let total = 0
    for (const f of [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.5, 0.42, 0.35]) {
      lines = []; total = 0
      for (const [pi, p] of paras.entries()) {
        const size0 = Math.max(4, (p.runs.find((r) => r.text.trim())?.sz ?? p.size) * f), indent = p.marL * Math.min(1, f + 0.2)
        let cur: (typeof lines)[number] = { segs: [], w: 0, size: size0, algn: p.algn, x: indent, bullet: p.bullet || undefined, bx: indent + p.indent, gap: pi ? p.spcBef * f + size0 * 0.25 : 0 }
        const width = iw - indent
        const push = () => { while (cur.segs.length && !cur.segs[cur.segs.length - 1].s.trim()) cur.w -= cur.segs.pop()!.w; lines.push(cur); cur = { segs: [], w: 0, size: size0, algn: p.algn, x: indent, gap: 0 } }
        for (const r of p.runs) {
          const sz = r.sz * f
          for (const tok of prep(r.text).match(/\n| +|[^ \n]+/g) ?? []) {
            if (tok === '\n') { push(); continue }
            const tw = measure(tok, sz, r.b, r.i)
            if (tok[0] === ' ' && !cur.segs.length) continue
            if (cur.w + tw > width && cur.segs.some((s) => s.s.trim()) && tok[0] !== ' ') push()
            if (tw > width && tok[0] !== ' ') { let ch = ''; for (const c of tok) { if (measure(ch + c, sz, r.b, r.i) > width - cur.w && ch) { cur.segs.push({ s: ch, w: measure(ch, sz, r.b, r.i), r: { ...r, sz } }); cur.w += measure(ch, sz, r.b, r.i); push(); ch = c } else ch += c } if (ch) { const cw = measure(ch, sz, r.b, r.i); cur.segs.push({ s: ch, w: cw, r: { ...r, sz } }); cur.w += cw } continue }
            cur.segs.push({ s: tok, w: tw, r: { ...r, sz } }); cur.w += tw; cur.size = Math.max(cur.size === size0 && cur.segs.length === 1 ? sz : cur.size, sz)
          }
        }
        push()
      }
      total = lines.reduce((a, l) => a + l.gap + l.size * 1.2, 0)
      const room = fit === 'sp' ? Infinity : fit === 'norm' ? h - ins[1] - ins[3] : H - y - ins[1]
      if (total <= room + 0.5) break
    }
    let cy = anchor === 'ctr' ? y + (h - total) / 2 : anchor === 'b' ? y + h - ins[3] - total : y + ins[1]
    if (anchor !== 't') cy = Math.max(Math.min(cy, H - total), 0)
    for (const l of lines) {
      cy += l.gap; const base = cy + l.size * 0.95
      let lx = x + ins[0] + l.x
      if (l.algn === 'ctr') lx = x + ins[0] + l.x + (iw - l.x - l.w) / 2; else if (l.algn === 'r') lx = x + w - ins[2] - l.w
      if (l.bullet && l.segs.length) { const r = l.segs[0].r; ops.push({ op: 'text', x: x + ins[0] + (l.bx ?? 0), y: base, s: prep(l.bullet), size: r.sz, color: readable(r.color, under) }) }
      for (const s of l.segs) { if (s.s.trim()) ops.push({ op: 'text', x: lx, y: base, s: s.s, size: s.r.sz, b: s.r.b, i: s.r.i, u: s.r.u, color: readable(s.r.color, under) }); lx += s.w }
      cy += l.size * 1.2
    }
  }
  for (const sh of sl.shapes) {
    if (sh.kind === 'pic') { if (sh.img) ops.push({ op: 'img', x: sh.x, y: sh.y, w: sh.w, h: sh.h, img: sh.img, rot: sh.rot, fh: sh.fh, fv: sh.fv }); continue }
    if (sh.kind === 'tbl') {
      const tw = sh.cols.reduce((a, b) => a + b, 0) || sh.w, sc = sh.cols.length ? 1 : 0, cols = sc ? sh.cols : Array(Math.max(1, sh.rows[0]?.cells.length ?? 1)).fill(sh.w / Math.max(1, sh.rows[0]?.cells.length ?? 1))
      let ry = sh.y
      for (const [ri, r] of sh.rows.entries()) {
        const need = Math.max(r.h, ...r.cells.map((c, ci) => c.paras.reduce((a, p) => a + (p.runs[0]?.sz ?? p.size) * 1.2 * Math.max(1, Math.ceil(measure(prep(p.runs.map((x) => x.text).join('').replace(/\n/g, ' ')), p.runs[0]?.sz ?? p.size) / Math.max(10, (cols[ci] ?? tw) - 14))), 0) + 8))
        let cx = sh.x
        r.cells.forEach((c, ci) => {
          const cw = cols[ci] ?? 0, fill = c.fill ?? (ri === 0 ? 'E9ECF1' : undefined)
          ops.push({ op: 'shape', x: cx, y: ry, w: cw, h: need, d: rectD(cw, need), fill, stroke: '9AA0A8' })
          textBox(c.paras, cx, ry, cw, need, [7.2, 3.6, 7.2, 3.6], 't', 'sp', fill ?? bg)
          cx += cw
        })
        ry += need
      }
      continue
    }
    const open = !!sh.d && !/Z\s*$/.test(sh.d) && !sh.d.includes('Z'), filled = !!sh.fill && !!sh.d && !open
    if (sh.img) ops.push({ op: 'img', x: sh.x, y: sh.y, w: sh.w, h: sh.h, img: sh.img, rot: sh.rot, fh: sh.fh, fv: sh.fv })
    if (sh.d && (filled || sh.line)) ops.push({ op: 'shape', x: sh.x, y: sh.y, w: sh.w, h: sh.h, d: sh.d, fill: filled ? sh.fill : undefined, alpha: sh.alpha, stroke: sh.line, lw: sh.lw, rot: sh.rot, fh: sh.fh, fv: sh.fv })
    if (sh.paras.some((p) => p.runs.some((r) => r.text.trim()))) textBox(sh.paras, sh.x, sh.y, sh.w, sh.h, sh.ins, sh.anchor, sh.fit, filled && (sh.alpha ?? 1) > 0.5 ? sh.fill! : sl.bgImg || sh.img ? '808080' : bg)
  }
  return ops
}
/** Keeps text readable when the real background (a theme picture, say) is not drawn. */
function readable(c: string, under: string) { const a = lum(c), b = lum(under); return Math.abs(a - b) < 0.28 ? (b > 0.5 ? '222222' : 'FFFFFF') : c }

async function slidesToPdf(z: Zip) {
  const { slides, w, h } = await readSlides(z)
  const P = await L.pdf(), doc = await P.PDFDocument.create(), S = P.StandardFonts
  const fonts = { r: await doc.embedFont(S.Helvetica), b: await doc.embedFont(S.HelveticaBold), i: await doc.embedFont(S.HelveticaOblique), bi: await doc.embedFont(S.HelveticaBoldOblique) }
  const fk = Fonts.make(doc, P, fonts), miss = fk.miss; await fk.need(textOf(slides))
  const styleOf = (b?: boolean, i?: boolean): Style => (b ? (i ? 'bi' : 'b') : i ? 'i' : 'r')
  const prep = (s: string) => fk.clean(s)
  const embedded = new Map<Img, PDFImage | null>()
  const col = (hx: string) => { const [r, g, b] = hex2rgb(hx); return P.rgb(r / 255, g / 255, b / 255) }
  let shown = 0
  for (const sl of slides) {
    if (sl.hidden) continue
    shown++
    const page = doc.addPage([w, h]), ops = layoutSlide(sl, w, h, (s, size, b, i) => fk.measure(s, styleOf(b, i), size), prep)
    // box transform: rotation and flips about the centre, in PDF (y-up) space
    const box = (o: { x: number; y: number; w: number; h: number } & Tf, pre: number[]) => {
      const t = (-(o.rot ?? 0) * Math.PI) / 180, fx = o.fh ? -1 : 1, fy = o.fv ? -1 : 1, cos = Math.cos(t), sin = Math.sin(t)
      const m = [cos * fx, sin * fx, -sin * fy, cos * fy, o.x + o.w / 2, h - (o.y + o.h / 2)]
      return [m[0] * pre[0] + m[2] * pre[1], m[1] * pre[0] + m[3] * pre[1], m[0] * pre[2] + m[2] * pre[3], m[1] * pre[2] + m[3] * pre[3], m[0] * pre[4] + m[2] * pre[5] + m[4], m[1] * pre[4] + m[3] * pre[5] + m[5]]
    }
    const withM = (m: number[], draw: () => void) => { page.pushOperators(P.pushGraphicsState(), P.concatTransformationMatrix(m[0], m[1], m[2], m[3], m[4], m[5])); draw(); page.pushOperators(P.popGraphicsState()) }
    for (const o of ops) {
      if (o.op === 'shape') {
        withM(box(o, [1, 0, 0, 1, -o.w / 2, o.h / 2]), () => page.drawSvgPath(o.d, { x: 0, y: 0, color: o.fill ? col(o.fill) : undefined, opacity: o.alpha, borderColor: o.stroke ? col(o.stroke) : undefined, borderWidth: o.stroke ? o.lw ?? 0.75 : 0 }))
      } else if (o.op === 'img') {
        if (!embedded.has(o.img)) { let e: PDFImage | null = null; try { e = o.img.kind === 'png' ? await doc.embedPng(o.img.bytes) : await doc.embedJpg(o.img.bytes) } catch { e = null } embedded.set(o.img, e) }
        const e = embedded.get(o.img)
        if (e) { const name = page.node.newXObject('Image', e.ref); withM(box(o, [o.w, 0, 0, o.h, -o.w / 2, -o.h / 2]), () => page.pushOperators(P.drawObject(name))) }
      } else {
        const lay = fk.layout(o.s, styleOf(o.b, o.i), o.size)
        for (const pc of lay.pieces) fk.draw(page, pc.font, pc.text, { x: o.x + pc.dx, y: h - o.y, size: o.size, color: col(o.color), xSkew: o.i && pc.extra && pc.dir !== 2 ? 11 : undefined })
        if (o.u) { const tw = lay.width; page.drawLine({ start: { x: o.x, y: h - o.y - o.size * 0.12 }, end: { x: o.x + tw, y: h - o.y - o.size * 0.12 }, thickness: o.size * 0.05, color: col(o.color) }) }
      }
    }
  }
  if (!shown) throw new ToolError('This presentation has no slides to show')
  doc.setCreator('StackIt'); doc.setProducer('StackIt')
  return { bytes: await doc.save(), shown, hidden: slides.length - shown, miss: miss.n, charts: slides.filter((s) => !s.hidden).reduce((a, s) => a + s.charts, 0) }
}

async function slideImages(z: Zip, widthPx = 1920, only?: Set<number>) {
  const { slides, w, h } = await readSlides(z)
  const sc = widthPx / w, { c, x } = makeCanvas(widthPx, Math.round(h * sc))
  const bms = new Map<Img, ImageBitmap | HTMLImageElement | null>()
  const fnt = (size: number, b?: boolean, i?: boolean) => `${i ? 'italic ' : ''}${b ? 'bold ' : ''}${size}px Helvetica, Arial, "Noto Sans", sans-serif`
  const measure: Measure = (s, size, b, i) => { x.font = fnt(size, b, i); return x.measureText(s).width }
  const outp: { n: number; png: Uint8Array; slide: PSlide }[] = []
  for (const sl of slides) {
    if (only && !only.has(sl.n)) continue
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(sc, 0, 0, sc, 0, 0)
    for (const o of layoutSlide(sl, w, h, measure, (s) => s.replace(/\t/g, '    '))) {
      if (o.op !== 'text') {
        let bm: ImageBitmap | HTMLImageElement | null = null
        if (o.op === 'img') { if (!bms.has(o.img)) bms.set(o.img, await bitmap(o.img.bytes, o.img.kind === 'png' ? 'image/png' : 'image/jpeg')); bm = bms.get(o.img) ?? null; if (!bm) continue }
        x.save(); x.translate(o.x + o.w / 2, o.y + o.h / 2); x.rotate(((o.rot ?? 0) * Math.PI) / 180); x.scale(o.fh ? -1 : 1, o.fv ? -1 : 1); x.translate(-o.w / 2, -o.h / 2)
        if (o.op === 'img') x.drawImage(bm as CanvasImageSource, 0, 0, o.w, o.h)
        else {
          const p = new Path2D(o.d)
          if (o.fill) { x.globalAlpha = o.alpha ?? 1; x.fillStyle = '#' + o.fill; x.fill(p); x.globalAlpha = 1 }
          if (o.stroke) { x.strokeStyle = '#' + o.stroke; x.lineWidth = o.lw ?? 0.75; x.stroke(p) }
        }
        x.restore()
      } else {
        x.font = fnt(o.size, o.b, o.i); x.fillStyle = '#' + o.color; x.textBaseline = 'alphabetic'; x.fillText(o.s, o.x, o.y)
        if (o.u) { const tw = x.measureText(o.s).width; x.fillRect(o.x, o.y + o.size * 0.1, tw, Math.max(0.6, o.size * 0.05)) }
      }
    }
    outp.push({ n: sl.n, png: await canvasBytes(c, 'image/png'), slide: sl })
  }
  return { images: outp, slides }
}

// ---------------------------------------------------------------- PowerPoint packages: keep some slides, merge decks
const SECTIONS = '{521415D9-36F7-43E2-AB2F-B90AF26B5E84}'
function extractSlides(z: Zip, spec: string) {
  const info = slideList(z), n = info.slides.length
  if (!n) throw new ToolError('This presentation has no slides')
  let idx: number[]
  try { idx = pages(spec, n) } catch (e) { throw new ToolError(String((e as Error).message).replace(/Pages?/g, (m) => (m === 'Pages' ? 'Slides' : 'Slide')).replace(/page/g, 'slide')) }
  idx = [...new Set(idx)]
  const keep = idx.map((i) => info.slides[i]), keepSet = new Set(keep.map((s) => s.rid))
  const lst = info.slides[0].el.parentElement!
  for (const s of info.slides) s.el.remove()
  for (const s of keep) lst.appendChild(s.el)
  const rels = info.rels.filter((r) => !relType(r, 'slide') || keepSet.has(r.id))
  for (const cs of all(info.d, 'sld')) if (cs.parentElement?.localName === 'sldLst' && !keepSet.has(rid(cs))) cs.remove()
  const ordered = idx.every((v, i) => !i || v > idx[i - 1]), keptIds = new Set(keep.map((s) => s.el.getAttribute('id')))
  for (const e of all(info.d, 'ext')) if (e.getAttribute('uri') === SECTIONS) {
    if (!ordered) { e.remove(); continue }
    for (const sid of all(e, 'sldId')) if (!keptIds.has(sid.getAttribute('id'))) sid.remove()
  }
  z[info.pp] = xmlOut(info.d); writeRels(z, info.pp, rels); sweep(z)
  return { kept: keep.length, of: n }
}

function mergeDecks(files: FileIn[]) {
  const dst = pptxZip(files[0]), dT = new Types(dst), info = slideList(dst), d = info.d, root = d.documentElement, taken = new Set<string>()
  const pRels = info.rels
  const P = (tag: string) => d.createElementNS(NS.p, 'p:' + tag)
  let sldList = kid(root, 'sldIdLst')
  if (!sldList) { sldList = P('sldIdLst'); root.insertBefore(sldList, kid(root, 'sldSz') ?? null) }
  let nextSld = Math.max(255, ...all(d, 'sldId').filter((e) => e.parentElement?.localName === 'sldIdLst').map((e) => num(e.getAttribute('id')))) + 1
  const masterIds = () => all(d, 'sldMasterId').map((e) => num(e.getAttribute('id')))
  let nextMaster = Math.max(2147483647, ...masterIds())
  for (const r of pRels.filter((r) => relType(r, 'slideMaster'))) if (dst[r.target]) for (const l of all(xml(dst[r.target]), 'sldLayoutId')) nextMaster = Math.max(nextMaster, num(l.getAttribute('id')))
  nextMaster++
  let notesMaster = relTarget(pRels, 'notesMaster')
  const sections = all(d, 'ext').find((e) => e.getAttribute('uri') === SECTIONS)
  const odd: string[] = []; let added = 0
  for (const f of files.slice(1)) {
    const z = pptxZip(f), sT = new Types(z), si = slideList(z)
    if (Math.abs(si.cx / si.cy - info.cx / info.cy) > 0.01) odd.push(f.name)
    const ctx: CopyCtx = {
      src: z, dst, srcT: sT, dstT: dT, map: new Map(), taken,
      special: (r) => {
        if (/comments|commentAuthors|authors/i.test(r.type)) return null
        if (relType(r, 'notesMaster')) {
          if (notesMaster) return notesMaster
          notesMaster = copyPart(ctx, r.target)
          const rid2 = nextRid(pRels); pRels.push({ id: rid2, type: REL + 'notesMaster', target: notesMaster, external: false })
          const lst = P('notesMasterIdLst'), nm = P('notesMasterId'); nm.setAttributeNS(NS.r, 'r:id', rid2); lst.appendChild(nm)
          root.insertBefore(lst, kid(root, 'handoutMasterIdLst') ?? sldList!)
          return notesMaster
        }
        return undefined
      },
    }
    const newIds: string[] = []
    for (const s of si.slides) {
      const np = copyPart(ctx, s.part), r2 = nextRid(pRels)
      pRels.push({ id: r2, type: REL + 'slide', target: np, external: false })
      const el = P('sldId'); el.setAttribute('id', String(nextSld)); el.setAttributeNS(NS.r, 'r:id', r2); sldList.appendChild(el); newIds.push(String(nextSld++)); added++
    }
    for (const [src, out2] of ctx.map) {
      if (sT.override(src) !== 'application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml') continue
      const r2 = nextRid(pRels); pRels.push({ id: r2, type: REL + 'slideMaster', target: out2, external: false })
      const md = xml(dst[out2]); for (const l of all(md, 'sldLayoutId')) l.setAttribute('id', String(nextMaster++)); dst[out2] = xmlOut(md)
      const ml = kid(root, 'sldMasterIdLst')!, el = P('sldMasterId'); el.setAttribute('id', String(nextMaster++)); el.setAttributeNS(NS.r, 'r:id', r2); ml.appendChild(el)
    }
    if (sections) {
      const P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main', lst = all(sections, 'sectionLst')[0]
      if (lst) {
        const sec = d.createElementNS(P14, 'p14:section'); sec.setAttribute('name', base(f.name))
        sec.setAttribute('id', '{' + crypto.randomUUID().toUpperCase() + '}')
        const ids = d.createElementNS(P14, 'p14:sldIdLst'); for (const i of newIds) { const e = d.createElementNS(P14, 'p14:sldId'); e.setAttribute('id', i); ids.appendChild(e) }
        sec.appendChild(ids); lst.appendChild(sec)
      }
    }
  }
  dst[info.pp] = xmlOut(d); writeRels(dst, info.pp, pRels); dT.save(dst)
  return { bytes: zip(dst, '[Content_Types].xml'), added, odd }
}

// ---------------------------------------------------------------- sheets
type X = Awaited<ReturnType<typeof L.xlsx>>
type WS = import('xlsx').WorkSheet
type WB = import('xlsx').WorkBook
function decodeText(b: Uint8Array) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, '') } catch { return new TextDecoder('windows-1252').decode(b) } }
function parseCsv(s: string): string[][] {
  const head = s.slice(0, 4000).split(/\r?\n/)[0] ?? ''
  let d = ',', best = -1
  for (const c of [',', ';', '\t', '|']) { let n = 0, q = false; for (const ch of head) { if (ch === '"') q = !q; else if (ch === c && !q) n++ } if (n > best) { best = n; d = c } }
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch; continue }
    if (ch === '"' && cell === '') q = true
    else if (ch === d) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  while (rows.length && rows[rows.length - 1].every((c) => c === '')) rows.pop()
  return rows
}
const csvOf = (f: FileIn) => parseCsv(decodeText(f.bytes))
function toCsv(rows: unknown[][]) {
  const s = rows.map((r) => r.map((v) => { const t = v == null ? '' : String(v); return /[",\r\n]/.test(t) || /^\s|\s$/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }).join(',')).join('\r\n') + '\r\n'
  return enc((/[^\x00-\x7f]/.test(s) ? '﻿' : '') + s)
}
const isNum = (s: string) => /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(s.trim()) && s.trim().length < 17
const infer = (s: string): string | number => (isNum(s) ? +s.trim() : s)
function sheetFromRows(Xl: X, rows: (string | number)[][]) {
  const ws = Xl.utils.aoa_to_sheet(rows)
  const nc = Math.max(0, ...rows.map((r) => r.length))
  ws['!cols'] = Array.from({ length: nc }, (_, c) => ({ wch: Math.min(60, Math.max(6, ...rows.slice(0, 2000).map((r) => String(r[c] ?? '').length + 1))) }))
  return ws
}
const sheetName = (s: string) => s.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet1'

async function readBook(f: FileIn): Promise<{ X: X; wb: WB; csv: boolean }> {
  const Xl = await L.xlsx(), e = ext(f.name)
  if (e === 'csv' || e === 'tsv' || e === 'txt') {
    const rows = csvOf(f); if (!rows.length) throw new ToolError('This CSV file is empty')
    const wb = Xl.utils.book_new(); Xl.utils.book_append_sheet(wb, sheetFromRows(Xl, rows.map((r) => r.map(infer))), sheetName(base(f.name))); return { X: Xl, wb, csv: true }
  }
  if (isZipB(f.bytes)) { const z = unzip(f.bytes, 'Excel'); if (!z['xl/workbook.xml'] && !z['xl/workbook.bin'] && !z['content.xml']) throw new ToolError(z['word/document.xml'] ? `${f.name} is a Word file, not a spreadsheet` : z['ppt/presentation.xml'] ? `${f.name} is a PowerPoint file, not a spreadsheet` : `${f.name} isn't a spreadsheet`) }
  else if (isCFB(f.bytes) && hasU16(f.bytes, 'EncryptedPackage')) throw new ToolError('This spreadsheet has a password. Remove it in Excel, then try again')
  try {
    const wb = Xl.read(f.bytes, { type: 'array', cellFormula: true, cellNF: true, cellDates: false, cellStyles: false })
    if (!wb.SheetNames.length) throw new ToolError('This spreadsheet has no sheets')
    return { X: Xl, wb, csv: false }
  } catch (err) {
    if (err instanceof ToolError) throw err
    const m = String((err as Error).message ?? err)
    throw new ToolError(/password|encrypt/i.test(m) ? 'This spreadsheet has a password. Remove it in Excel, then try again' : `${f.name} is damaged or isn't a spreadsheet Excel can open`)
  }
}
/** Rows of display text, hidden rows and columns left out, empty edges trimmed. */
function sheetText(Xl: X, ws: WS) {
  if (!ws['!ref']) return { rows: [] as string[][], num: [] as boolean[][] }
  const r = Xl.utils.decode_range(ws['!ref']), rows: string[][] = [], nums: boolean[][] = []
  const hr = ws['!rows'] ?? [], hc = ws['!cols'] ?? []
  const lastR = Math.min(r.e.r, r.s.r + 20000)
  for (let R = r.s.r; R <= lastR; R++) {
    if (hr[R]?.hidden) continue
    const row: string[] = [], nr: boolean[] = []
    for (let C = r.s.c; C <= Math.min(r.e.c, r.s.c + 200); C++) {
      if (hc[C]?.hidden) continue
      const cell = ws[Xl.utils.encode_cell({ r: R, c: C })]
      let t = ''
      if (cell && cell.v != null) { try { t = cell.w ?? Xl.utils.format_cell(cell) } catch { t = String(cell.v) } }
      row.push(t); nr.push(cell?.t === 'n')
    }
    rows.push(row); nums.push(nr)
  }
  while (rows.length && rows[rows.length - 1].every((c) => !c.trim())) { rows.pop(); nums.pop() }
  while (rows.length && rows[0].every((c) => !c.trim())) { rows.shift(); nums.shift() }
  let nc = Math.max(0, ...rows.map((r) => r.length)); while (nc > 0 && rows.every((r) => !(r[nc - 1] ?? '').trim())) nc--
  return { rows: rows.map((r) => r.slice(0, nc)), num: nums.map((r) => r.slice(0, nc)), cut: r.e.r > lastR }
}
function findSheet(wb: WB, want: string) {
  const w = String(want ?? '').trim(); if (!w) return wb.SheetNames[0]
  const hit = wb.SheetNames.find((n) => n.toLowerCase() === w.toLowerCase()) ?? (/^\d+$/.test(w) ? wb.SheetNames[+w - 1] : undefined)
  if (!hit) throw new ToolError(`There's no sheet called “${w}”. This file has: ${wb.SheetNames.join(', ')}`)
  return hit
}
/** Rebuilds a sheet keeping only some rows (in order). Values and number formats stay; formulas become values. */
function keepRows(Xl: X, ws: WS, keep: number[]) {
  const r = Xl.utils.decode_range(ws['!ref']!), nw: WS = {}
  keep.forEach((R, i) => { for (let C = r.s.c; C <= r.e.c; C++) { const a = Xl.utils.encode_cell({ r: R, c: C }), cell = ws[a]; if (cell) { const c2 = { ...cell }; delete c2.f; delete c2.F; nw[Xl.utils.encode_cell({ r: r.s.r + i, c: C })] = c2 } } })
  nw['!ref'] = Xl.utils.encode_range({ s: r.s, e: { r: r.s.r + Math.max(0, keep.length - 1), c: r.e.c } })
  if (ws['!cols']) nw['!cols'] = ws['!cols']
  if (ws['!rows']) nw['!rows'] = keep.map((R) => ws['!rows']![R] ?? {})
  return nw
}
const writeBook = (Xl: X, wb: WB, type: 'xlsx' | 'xls') => new Uint8Array(Xl.write(wb, { type: 'array', bookType: type === 'xls' ? 'biff8' : 'xlsx', compression: true }) as ArrayBuffer)
const bookOut = (f: FileIn) => (ext(f.name) === 'xls' ? 'xls' : 'xlsx') as 'xls' | 'xlsx'

/** One sheet to PDF pages: a grid with the first row repeated, landscape when wide, columns split when very wide. */
async function sheetsToPdf(f: FileIn, pageSize: string) {
  const { X: Xl, wb, csv } = await readBook(f)
  const fl = await Flow.make(pageSize); fl.doc.setTitle(base(f.name)); let made = 0, cut = false
  for (const name of wb.SheetNames) {
    let rows: string[][], nums: boolean[][]
    if (csv) { const raw = csvOf(f); const nc = Math.max(...raw.map((r) => r.length)); rows = raw.map((r) => Array.from({ length: nc }, (_, i) => r[i] ?? '')); nums = rows.map((r) => r.map((c) => isNum(c.replace(/,/g, '')))) }
    else { const t = sheetText(Xl, wb.Sheets[name]); rows = t.rows; nums = t.num; cut ||= !!t.cut }
    if (!rows.length || !rows[0].length) continue
    await fl.need(textOf(rows))
    const nc = rows[0].length
    const align = Array.from({ length: nc }, (_, c) => { const d = nums.slice(1).map((r) => r[c]), filled = rows.slice(1).filter((r) => (r[c] ?? '').trim()).length; return filled && d.filter(Boolean).length >= filled * 0.6 ? 'r' : 'l' }) as ('l' | 'r')[]
    const natural = (size: number, pad = size * 0.4) => Array.from({ length: nc }, (_, c) => Math.min(220, Math.max(18, ...rows.slice(0, 3000).map((r, ri) => Math.max(0, ...fl.clean(r[c] ?? '').split('\n').map((ln) => fl.width(ln, { text: '', b: ri === 0 }, size))) + 2 * pad + 1))))
    const [pw, ph] = fl.base, portraitW = pw - 2 * fl.m, landW = ph - 2 * fl.m
    let size = 9, nat = natural(size), sum = nat.reduce((a, b) => a + b, 0), land = sum > portraitW
    if (sum > landW) { size = 7.5; nat = natural(size); sum = nat.reduce((a, b) => a + b, 0) }
    const avail = land ? landW : portraitW
    // split columns into groups that fit across the page; the first column repeats as a label
    const groups: number[][] = []; let g: number[] = [], gw = 0
    for (let c = 0; c < nc; c++) {
      const w = Math.min(nat[c], avail * 0.5)
      if (g.length && gw + w > avail) { groups.push(g); g = c > 0 && nat[0] < avail * 0.3 ? [0] : []; gw = g.length ? nat[0] : 0 }
      g.push(c); gw += w
    }
    if (g.length) groups.push(g)
    for (const [gi, cols] of groups.entries()) {
      fl.newPage(land)
      const label = wb.SheetNames.length > 1 || groups.length > 1 ? `${wb.SheetNames.length > 1 ? name : base(f.name)}${groups.length > 1 ? ` (columns ${gi + 1} of ${groups.length})` : ''}` : ''
      if (label) fl.para([{ text: label, b: true }], { size: 12, after: 6, color: [0.15, 0.17, 0.25] })
      const body = rows.map((r) => cols.map((c) => [{ text: r[c] ?? '' }]))
      const widths = fl.colWidths(body, cols.length, size, size * 0.4, fl.W, false, 1)
      fl.table(body, { head: 1, size, align: cols.map((c) => align[c]), widths })
      made++
    }
  }
  if (!made) throw new ToolError('Every sheet in this file is empty')
  return { bytes: await fl.save(), pages: fl.doc.getPageCount(), miss: fl.miss.n, cut }
}

/** formulas → saved values, inside the .xlsx XML so formatting, widths and charts stay as they are */
function xlsxValues(z: Zip) {
  const wbPart = rootRels(z).find((r) => relType(r, 'officeDocument'))?.target ?? 'xl/workbook.xml', wrels = readRels(z, wbPart)
  let n = 0, missing = 0
  for (const r of wrels.filter((r) => relType(r, 'worksheet') && z[r.target])) {
    const s = dec(z[r.target]); if (!s.includes('<f')) continue
    const d = xml(s)
    for (const f of all(d, 'f').filter((e) => e.namespaceURI === NS.s)) {
      const c = f.parentElement!; f.remove(); n++
      const v = kid(c, 'v')
      if (!v) { missing++; continue }
      if (c.getAttribute('t') === 'str') { const is = d.createElementNS(NS.s, 'is'), t = d.createElementNS(NS.s, 't'); t.textContent = v.textContent; t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); is.appendChild(t); c.replaceChild(is, v); c.setAttribute('t', 'inlineStr') }
    }
    z[r.target] = xmlOut(d)
  }
  const cc = wrels.find((r) => relType(r, 'calcChain'))
  if (cc) { delete z[cc.target]; const t = new Types(z); t.drop(cc.target); t.save(z); writeRels(z, wbPart, wrels.filter((r) => r !== cc)) }
  return { n, missing }
}

// ---------------------------------------------------------------- JSON ↔ CSV
function flatten(v: unknown, pre: string, o: Record<string, unknown>) {
  if (v && typeof v === 'object' && !Array.isArray(v)) { const e = Object.entries(v as object); if (!e.length && pre) o[pre] = ''; for (const [k, x] of e) flatten(x, pre ? `${pre}.${k}` : k, o) }
  else if (Array.isArray(v)) { if (v.every((x) => x == null || typeof x !== 'object')) o[pre] = v.join('; '); else v.forEach((x, i) => flatten(x, `${pre}.${i}`, o)) }
  else o[pre || 'value'] = v ?? ''
  return o
}

// ---------------------------------------------------------------- old PowerPoint (.ppt, binary) → slides with text, pictures and notes
type PptRec = { type: number; inst: number; ver: number; off: number; len: number }
async function readPpt(b: Uint8Array) {
  const Xl = await L.xlsx()
  let cfb: any; try { cfb = Xl.CFB.read(b, { type: 'array' }) } catch { throw new ToolError('This .ppt file is damaged and can\'t be opened') }
  const get = (n: string): Uint8Array | null => { const e = Xl.CFB.find(cfb, n); return e?.content ? Uint8Array.from(e.content as ArrayLike<number>) : null }
  if (Xl.CFB.find(cfb, 'EncryptedPackage') || Xl.CFB.find(cfb, 'EncryptedSummary')) throw new ToolError('This presentation has a password. Remove it in PowerPoint, then try again')
  const doc = get('PowerPoint Document'), cu = get('Current User')
  if (!doc || !cu) throw new ToolError(Xl.CFB.find(cfb, 'WordDocument') ? 'This is a Word file, not a PowerPoint file' : Xl.CFB.find(cfb, 'Workbook') ? 'This is an Excel file, not a PowerPoint file' : "This isn't a PowerPoint .ppt file")
  const pics = get('Pictures'), v = new DataView(doc.buffer, doc.byteOffset, doc.byteLength)
  const rec = (off: number): PptRec | null => off >= 0 && off + 8 <= doc.length ? { ver: v.getUint16(off, true) & 0xf, inst: v.getUint16(off, true) >> 4, type: v.getUint16(off + 2, true), len: v.getUint32(off + 4, true), off } : null
  const kidsOf = (r: PptRec) => { const o: PptRec[] = []; let p = r.off + 8; const end = Math.min(doc.length, r.off + 8 + r.len); while (p + 8 <= end) { const c = rec(p)!; o.push(c); p += 8 + c.len } return o }
  const deep = (r: PptRec, out: PptRec[] = []) => { for (const c of kidsOf(r)) { out.push(c); if (c.ver === 0xf) deep(c, out) } return out }
  // persist directory, newest edit first
  const persist = new Map<number, number>()
  let edit = new DataView(cu.buffer, cu.byteOffset, cu.byteLength).getUint32(16, true), docRef = 0, guard = 0
  while (edit > 0 && edit < doc.length && guard++ < 200) {
    const ue = rec(edit); if (!ue || ue.type !== 0x0ff5) break
    if (!docRef) docRef = v.getUint32(edit + 8 + 16, true)
    const pd = rec(v.getUint32(edit + 8 + 12, true))
    if (pd && pd.type === 0x1772) { let p = pd.off + 8; const end = pd.off + 8 + pd.len; while (p + 4 <= end) { const h = v.getUint32(p, true), id = h & 0xfffff, n = h >>> 20; p += 4; for (let k = 0; k < n && p + 4 <= end; k++, p += 4) if (!persist.has(id + k)) persist.set(id + k, v.getUint32(p, true)) } }
    edit = v.getUint32(edit + 8 + 8, true)
  }
  const docRec = rec(persist.get(docRef) ?? -1)
  if (!docRec || docRec.type !== 0x03e8) throw new ToolError('This .ppt file is damaged and can\'t be opened')
  const dkids = kidsOf(docRec), da = dkids.find((r) => r.type === 0x03e9)
  const W = da ? v.getInt32(da.off + 8, true) / 576 : 10, H = da ? v.getInt32(da.off + 12, true) / 576 : 7.5
  // pictures store
  const blips: (Img | null | Promise<Img | null>)[] = []
  const bstore = dkids.filter((r) => r.type === 0x040b).flatMap((r) => deep(r)).find((r) => r.type === 0xf001)
  for (const fb of bstore ? kidsOf(bstore) : []) {
    if (fb.type !== 0xf007) { blips.push(null); continue }
    const fo = v.getUint32(fb.off + 8 + 28, true), cbName = doc[fb.off + 8 + 33]
    const read = (src: Uint8Array, at: number) => {
      const sv = new DataView(src.buffer, src.byteOffset, src.byteLength); if (at + 8 > src.length) return null
      const t = sv.getUint16(at + 2, true), inst = sv.getUint16(at, true) >> 4, len = sv.getUint32(at + 4, true)
      const two = { 0xf01d: 0x46b, 0xf02a: 0x6e3, 0xf01e: 0x6e1, 0xf01f: 0x7a9 }[t]
      if (two === undefined) return null
      const skip = 16 + (inst === two ? 16 : 0) + 1, data = src.subarray(at + 8 + skip, at + 8 + len)
      return toImg(data, t === 0xf01e ? 'x.png' : t === 0xf01f ? 'x.bmp' : 'x.jpg').catch(() => null)
    }
    blips.push(fb.len > 36 + cbName + 8 ? read(doc, fb.off + 8 + 36 + cbName) : pics ? read(pics, fo) : null)
  }
  // slides in order, with the outline text PowerPoint keeps for each
  const slwt = dkids.filter((r) => r.type === 0x0ff0)
  const textOf = (r: PptRec) => (r.type === 0x0fa0 ? new TextDecoder('utf-16le').decode(doc.subarray(r.off + 8, r.off + 8 + r.len)) : new TextDecoder('windows-1252').decode(doc.subarray(r.off + 8, r.off + 8 + r.len)))
  const list: { ref: number; id: number; texts: { type: number; text: string }[] }[] = []
  for (const l of slwt.filter((r) => r.inst === 0)) {
    let cur: (typeof list)[number] | null = null, ty = 4
    for (const c of kidsOf(l)) {
      if (c.type === 0x03f3) { cur = { ref: v.getUint32(c.off + 8, true), id: v.getUint32(c.off + 8 + 12, true), texts: [] }; list.push(cur) }
      else if (c.type === 0x0f9f) ty = v.getUint32(c.off + 8, true)
      else if ((c.type === 0x0fa0 || c.type === 0x0fa8) && cur) cur.texts.push({ type: ty, text: textOf(c) })
    }
  }
  // speaker notes, found through the notes list (each notes page names its slide)
  const notesBy = new Map<number, string>()
  for (const l of slwt.filter((r) => r.inst === 2)) for (const c of kidsOf(l)) if (c.type === 0x03f3) {
    const nc = rec(persist.get(v.getUint32(c.off + 8, true)) ?? -1); if (!nc || nc.type !== 0x03f0) continue
    const na = kidsOf(nc).find((r) => r.type === 0x03f1); if (!na) continue
    const parts = deep(nc), out2: string[] = []
    for (let k = 0; k < parts.length; k++) if (parts[k].type === 0x0f9f && v.getUint32(parts[k].off + 8, true) === 2) { const t = parts.slice(k + 1).find((r) => r.type === 0x0fa0 || r.type === 0x0fa8); if (t) out2.push(textOf(t)) }
    notesBy.set(v.getUint32(na.off + 8, true), out2.join('\n').replace(/\r/g, '\n').trim())
  }
  const slides: { title: string; boxes: { x: number; y: number; w: number; h: number; text: string; type: number }[]; pics: { x: number; y: number; w: number; h: number; img: Img }[]; notes: string }[] = []
  for (const s of list) {
    const sc = rec(persist.get(s.ref) ?? -1); if (!sc || sc.type !== 0x03ee) continue
    const items = deep(sc), sl = { title: '', boxes: [] as { x: number; y: number; w: number; h: number; text: string; type: number }[], pics: [] as { x: number; y: number; w: number; h: number; img: Img }[], notes: '' }
    for (const sp of items.filter((r) => r.type === 0xf004)) {
      const parts = deep(sp), an = parts.find((r) => r.type === 0xf010)
      if (!an) continue
      const q = an.len >= 16 ? [0, 4, 8, 12].map((k) => v.getInt32(an.off + 8 + k, true)) : [0, 2, 4, 6].map((k) => v.getInt16(an.off + 8 + k, true))
      const box = { x: q[1] / 576, y: q[0] / 576, w: (q[2] - q[1]) / 576, h: (q[3] - q[0]) / 576 }
      const tb = parts.find((r) => r.type === 0xf00d)
      if (tb) {
        const inner = deep(tb), th = inner.find((r) => r.type === 0x0f9f), tx = inner.find((r) => r.type === 0x0fa0 || r.type === 0x0fa8), ref = inner.find((r) => r.type === 0x0f9e)
        let text = tx ? textOf(tx) : '', type = th ? v.getUint32(th.off + 8, true) : 4
        if (!tx && ref) { const t = s.texts[v.getUint32(ref.off + 8, true)]; if (t) { text = t.text; type = t.type } }
        if (text.trim()) sl.boxes.push({ ...box, text: text.replace(/\x0b/g, '\n'), type })
      }
      const opt = parts.find((r) => r.type === 0xf00b)
      if (opt) {
        let p = opt.off + 8
        for (let k = 0; k < opt.inst; k++, p += 6) { const id = v.getUint16(p, true) & 0x3fff; if (id === 0x104) { const ix = v.getUint32(p + 2, true); const im = await blips[ix - 1]; if (im) sl.pics.push({ ...box, img: im }) } }
      }
    }
    if (!sl.boxes.length) for (const t of s.texts) sl.boxes.push({ x: 0.5, y: t.type === 0 || t.type === 6 ? 0.3 : 1.5, w: W - 1, h: t.type === 0 || t.type === 6 ? 1 : H - 2, text: t.text.replace(/\x0b/g, '\n'), type: t.type })
    if (!sl.boxes.some((b) => b.type === 0 || b.type === 6)) { const top = [...sl.boxes].sort((a, b2) => a.y - b2.y)[0]; if (top && top.y < H * 0.25 && top.text.trim().length < 120 && !top.text.trim().includes('\r')) top.type = 0 }
    sl.title = sl.boxes.find((b) => b.type === 0 || b.type === 6)?.text.replace(/\s+/g, ' ').trim() ?? ''
    const sa = kidsOf(sc).find((r) => r.type === 0x03ef), notesRef = sa ? v.getUint32(sa.off + 8 + 16, true) : 0
    const nc = notesRef ? rec(persist.get(notesRef) ?? -1) : null
    sl.notes = notesBy.get(s.id) ?? ''
    if (!sl.notes && nc && nc.type === 0x03f0) { const parts = deep(nc); for (let k = 0; k < parts.length; k++) if (parts[k].type === 0x0f9f && v.getUint32(parts[k].off + 8, true) === 2) { const t = parts.slice(k + 1).find((r) => r.type === 0x0fa0 || r.type === 0x0fa8); if (t) sl.notes += textOf(t).replace(/\r/g, '\n') } }
    sl.notes = sl.notes.trim()
    slides.push(sl)
  }
  return { slides, W, H }
}
async function pptToPptx(b: Uint8Array, title: string) {
  const { slides, W, H } = await readPpt(b)
  if (!slides.length) throw new ToolError('This presentation has no slides')
  const P = await L.pptx(); const p = new P(); p.defineLayout({ name: 'OLD', width: W, height: H }); p.layout = 'OLD'; p.title = title
  const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
  let pictures = 0
  for (const s of slides) {
    const sl = p.addSlide()
    for (const im of s.pics) { sl.addImage({ data: `image/${im.img.kind === 'jpg' ? 'jpeg' : 'png'};base64,${b64(im.img.bytes)}`, x: im.x, y: im.y, w: im.w, h: im.h }); pictures++ }
    for (const t of s.boxes) {
      const isTitle = t.type === 0 || t.type === 6, body = t.type === 1 || t.type === 7 || t.type === 8
      const paras = t.text.split('\r').map((x) => x.trim()).filter(Boolean)
      let size = isTitle ? 36 : body ? 24 : 20
      const fits = (sz: number) => paras.reduce((a, x) => a + Math.max(1, Math.ceil((x.length * sz * 0.5) / 72 / Math.max(0.5, t.w - (body ? 0.5 : 0.2)))), 0) * sz * 1.25 / 72 <= Math.max(0.4, t.h)
      while (size > 10 && !fits(size)) size -= 2
      sl.addText(paras.map((x) => ({ text: x, options: { bullet: body && paras.length > 1, breakLine: true } })), { x: t.x, y: t.y, w: t.w, h: t.h, fontSize: size, bold: isTitle, color: '222222', fontFace: 'Calibri', valign: isTitle ? 'middle' : 'top', align: t.type === 6 || t.type === 5 ? 'center' : 'left' })
    }
    if (s.notes) sl.addNotes(s.notes)
  }
  return { bytes: (await p.write({ outputType: 'uint8array' })) as Uint8Array, n: slides.length, pictures, notes: slides.filter((s) => s.notes).length }
}

// ---------------------------------------------------------------- the tools
const single = (files: FileIn[]) => files[0]
const pdfOut = (f: FileIn, b: Uint8Array) => out(`${base(f.name)}.pdf`, b)

export const tools: ToolDef[] = [
  // ---------- to PDF
  { id: 'word-pdf', accept: ['docx'], options: [pageOpt], run: async (files, o) => {
    const f = single(files), { blocks, lost } = await docxBlocks(f)
    if (!blocks.length) throw new ToolError('This Word document is empty')
    const r = await blocksToPdf(blocks, String(o.size), base(f.name))
    return { files: [pdfOut(f, r.bytes)], note: `${plural(r.pages, 'page')}.${lost + r.imgsLost ? ` ${plural(lost + r.imgsLost, 'picture')} in a format PDFs can't hold (like EMF) left out.` : ''}${missNote(r.miss)}` }
  } },
  { id: 'excel-pdf', accept: ['xlsx', 'xls', 'csv', 'ods'], options: [pageOpt], run: async (files, o) => {
    const f = single(files), r = await sheetsToPdf(f, String(o.size))
    return { files: [pdfOut(f, r.bytes)], note: `${plural(r.pages, 'page')}.${r.cut ? ' Very long sheets stop after 20,000 rows.' : ''}${missNote(r.miss)}` }
  } },
  { id: 'ppt-pdf', accept: ['pptx'], run: async (files) => {
    const f = single(files), r = await slidesToPdf(pptxZip(f))
    return { files: [pdfOut(f, r.bytes)], note: `${plural(r.shown, 'slide')}, one per page.${r.hidden ? ` ${plural(r.hidden, 'hidden slide')} left out.` : ''}${chartNote(r.charts)}${missNote(r.miss)}` }
  } },
  { id: 'txt-pdf', accept: ['txt', 'text', 'log', 'md'], options: [pageOpt], run: async (files, o) => {
    const f = single(files), t = decodeText(f.bytes).replace(/\r\n?/g, '\n')
    if (!t.trim()) throw new ToolError('This text file is empty')
    const code = (t.match(/^ {2,}\S|\t/gm) ?? []).length > t.split('\n').length * 0.3
    const blocks: Block[] = t.split(/\n{2,}/).map((p) => ({ t: 'p', runs: [{ text: p.replace(/\n+$/, ''), mono: code }], pre: true }))
    const fl = await Flow.make(String(o.size)); fl.doc.setTitle(base(f.name)); await fl.need(t); fl.newPage()
    for (const b of blocks) if (b.t === 'p') { if (b.runs[0].text.includes('\f')) fl.newPage(); fl.para(b.runs.map((r) => ({ ...r, text: r.text.replace(/\f/g, '') })), { pre: true, size: code ? 9 : 10.5, after: 8 }) }
    return { files: [pdfOut(f, await fl.save())], note: `${plural(fl.doc.getPageCount(), 'page')}.${missNote(fl.miss.n)}` }
  } },
  { id: 'html-pdf', accept: ['html', 'htm', 'xhtml'], options: [pageOpt], run: async (files, o) => {
    const f = single(files), d = parseHtml(decodeText(f.bytes))
    const { blocks, lost } = await htmlBlocks(d.body ?? d.documentElement, async (src) => { const b = dataUri(src); return b ? toImg(b) : null })
    if (!blocks.length) throw new ToolError('This web page has no text to put in a PDF')
    const r = await blocksToPdf(blocks, String(o.size), d.title || base(f.name))
    return { files: [pdfOut(f, r.bytes)], note: `${plural(r.pages, 'page')}.${lost ? ` ${plural(lost, 'picture')} stored outside the file left out (StackIt doesn't go online).` : ''}${missNote(r.miss)}` }
  } },
  { id: 'epub-pdf', accept: ['epub'], options: [pageOpt], run: async (files, o) => {
    const f = single(files), z = unzip(f.bytes, 'EPUB')
    const opfPath = z['META-INF/container.xml'] ? all(xml(z['META-INF/container.xml']), 'rootfile')[0]?.getAttribute('full-path') ?? '' : ''
    if (!opfPath || !z[opfPath]) { if (Object.keys(z).some((k) => k.startsWith('META-INF/encryption'))) throw new ToolError('This e-book is locked with DRM, so it can\'t be converted'); throw new ToolError("This isn't an EPUB e-book, or it is damaged") }
    if (z['META-INF/encryption.xml'] && /EncryptedData/.test(dec(z['META-INF/encryption.xml'])) && !/obfuscation|font/i.test(dec(z['META-INF/encryption.xml']))) throw new ToolError('This e-book is locked with DRM, so it can\'t be converted')
    const opf = xml(z[opfPath]), man = new Map(all(opf, 'item').map((i) => [i.getAttribute('id'), resolve(opfPath, i.getAttribute('href') ?? '')]))
    const spine = all(opf, 'itemref').filter((i) => i.getAttribute('linear') !== 'no').map((i) => man.get(i.getAttribute('idref'))).filter((p): p is string => !!p && !!z[p])
    const title = all(opf, 'title')[0]?.textContent?.trim() ?? base(f.name), author = all(opf, 'creator')[0]?.textContent?.trim()
    const blocks: Block[] = [{ t: 'h', level: 1, runs: plainRuns(title) }]
    if (author) blocks.push({ t: 'p', runs: [{ text: author, i: true }] })
    let lost = 0
    for (const p of spine) {
      let d = new DOMParser().parseFromString(dec(z[p]), 'application/xhtml+xml')
      if (d.getElementsByTagName('parsererror').length) d = parseHtml(dec(z[p]))
      const body = d.getElementsByTagName('body')[0] ?? d.documentElement
      const r = await htmlBlocks(body, async (src) => { const b = dataUri(src); if (b) return toImg(b); const t = resolve(p, src.split('#')[0]); return z[t] ? toImg(z[t], t) : null })
      lost += r.lost
      if (!r.blocks.length) continue
      blocks.push({ t: 'pb' }, ...r.blocks)
    }
    if (blocks.length < 3) throw new ToolError('This e-book has no chapters to convert')
    const r = await blocksToPdf(blocks, String(o.size), title)
    return { files: [pdfOut(f, r.bytes)], note: `${plural(r.pages, 'page')} from ${plural(spine.length, 'chapter file')}.${missNote(r.miss)}` }
  } },
  // ---------- Word
  { id: 'doc-docx', accept: ['doc', 'odt'], run: async (files) => {
    const f = single(files)
    let blocks: Block[]
    if (isCFB(f.bytes)) blocks = await docBlocks(f.bytes)
    else if (isZipB(f.bytes)) { const z = unzip(f.bytes, 'document'); if (z['word/document.xml']) throw new ToolError('This is already a .docx file'); blocks = (await odtBlocks(z)).blocks }
    else if (/^\{\\rtf/.test(dec(f.bytes.subarray(0, 10)))) throw new ToolError('This is an RTF file saved with a .doc name. Open it in Word or TextEdit and save it as .docx')
    else throw new ToolError("This isn't a Word .doc or OpenDocument .odt file")
    if (!blocks.some((b) => b.t !== 'p' || b.runs.length)) throw new ToolError('This document has no text')
    const bytes = await blocksToDocx(blocks, base(f.name))
    const heads = blocks.filter((b) => b.t === 'h').length, tables = blocks.filter((b) => b.t === 'table').length, imgs = blocks.filter((b) => b.t === 'img').length
    return { files: [out(`${base(f.name)}.docx`, bytes)], note: `${plural(blocks.filter((b) => b.t === 'p' && b.runs.length).length, 'paragraph')}, ${plural(heads, 'heading')}, ${plural(tables, 'table')}${imgs ? `, ${plural(imgs, 'picture')}` : ''} carried over.${isCFB(f.bytes) ? ' Pictures and fonts from old .doc files are not carried over.' : ''}` }
  } },
  { id: 'word-txt', accept: ['docx'], run: async (files) => {
    const f = single(files); docxZip(f)
    const mammoth = await L.mammoth(), r = await mammoth.extractRawText({ arrayBuffer: ab(f.bytes) })
    const t = String(r.value).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
    if (!t.trim()) throw new ToolError('This Word document has no text')
    return { files: [out(`${base(f.name)}.txt`, enc(t))], note: `${plural(t.split(/\s+/).filter(Boolean).length, 'word')} of plain text` }
  } },
  { id: 'html-docx', accept: ['html', 'htm', 'xhtml'], run: async (files) => {
    const f = single(files), d = parseHtml(decodeText(f.bytes))
    const { blocks, lost } = await htmlBlocks(d.body ?? d.documentElement, async (src) => { const b = dataUri(src); return b ? toImg(b) : null })
    if (!blocks.length) throw new ToolError('This web page has no text to put in a Word file')
    return { files: [out(`${base(f.name)}.docx`, await blocksToDocx(blocks, d.title || base(f.name)))], note: `Word file with ${plural(blocks.filter((b) => b.t === 'h').length, 'heading')} and ${plural(blocks.filter((b) => b.t === 'p').length, 'paragraph')}.${lost ? ` ${plural(lost, 'picture')} stored outside the file left out (StackIt doesn't go online).` : ''}` }
  } },
  { id: 'word-merge', accept: ['docx'], minFiles: 2, maxFiles: 10, run: async (files) => {
    const r = await mergeDocx(files)
    return { files: [out(`${base(files[0].name)} merged.docx`, r.bytes)], note: `${files.length} documents joined, each starting on a new page with its own page setup. Styles with the same name follow the first document.${r.dropped ? ' Comments were left out.' : ''}` }
  } },
  { id: 'word-images', accept: ['docx'], run: async (files) => {
    const f = single(files), z = docxZip(f)
    const order = [...dec(z['word/document.xml']).matchAll(/r:(?:embed|id|link)="([^"]+)"/g)].map((m) => m[1])
    const rels = readRels(z, 'word/document.xml'), seen = new Set<string>(), list: string[] = []
    for (const id of order) { const r = rels.find((x) => x.id === id); if (r && !r.external && r.target.startsWith('word/media/') && !seen.has(r.target)) { seen.add(r.target); list.push(r.target) } }
    for (const k of Object.keys(z).filter((k) => k.startsWith('word/media/') && !seen.has(k)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) list.push(k)
    if (!list.length) throw new ToolError('This document has no pictures')
    const outF = list.map((k, i) => { const e = ext(k) === 'jpeg' ? 'jpg' : ext(k); return out(`${base(f.name)} picture ${i + 1}.${e}`, z[k]) })
    const odd = outF.filter((x) => /\.(emf|wmf|tiff?)$/i.test(x.name)).length
    return { files: outF, note: `${plural(outF.length, 'picture')} saved at ${outF.length === 1 ? 'its' : 'their'} original quality.${odd ? ` ${odd} ${odd === 1 ? 'is a' : 'are'} Windows drawing file${odd === 1 ? '' : 's'} (EMF/WMF) that some apps can't open.` : ''}` }
  } },
  { id: 'word-compress', accept: ['docx'], options: [levelOpt], run: async (files, o) => compressTool(single(files), o, 'Word', 'word/media/', `${base(single(files).name)} compressed.docx`) },
  { id: 'word-ppt', accept: ['docx'], run: async (files) => {
    const f = single(files), { blocks } = await docxBlocks(f)
    const slides = blocksToSlides(blocks, base(f.name))
    if (!slides.length) throw new ToolError('This Word document has no text to put on slides')
    const heads = blocks.some((b) => b.t === 'h')
    return { files: [out(`${base(f.name)}.pptx`, await slidesToPptx(slides, base(f.name)))], note: `${plural(slides.length, 'slide')}${heads ? ', a new one at each main heading' : ', made from groups of paragraphs because the document has no headings'}.` }
  } },
  // ---------- slides
  { id: 'ppt-handout', accept: ['pptx'], options: [{ key: 'mode', label: 'Handout shows', kind: 'select', choices: [{ value: 'slides', label: 'Slides with notes' }, { value: 'notes', label: 'Notes only' }, { value: 'text', label: 'Slide text only' }], default: 'slides' }], run: async (files, o) => {
    const f = single(files), z = pptxZip(f), mode = String(o.mode)
    const { images, slides } = mode === 'slides' ? await slideImages(z, 1280) : { images: [], slides: (await readSlides(z)).slides }
    if (!slides.length) throw new ToolError('This presentation has no slides')
    const blocks: Block[] = [{ t: 'h', level: 1, runs: plainRuns(base(f.name)) }]
    let withNotes = 0
    for (const s of slides) {
      blocks.push({ t: 'h', level: 2, runs: plainRuns(`Slide ${s.n}${s.title ? `: ${s.title}` : ''}`) })
      if (mode === 'slides') { const im = images.find((i) => i.n === s.n); const info = im ? imgInfo(im.png) : null; if (info) blocks.push({ t: 'img', img: info, wPt: 400 }) }
      if (mode === 'text') { for (const grp of s.texts) for (const t of grp) blocks.push(t.bullet || t.lvl ? { t: 'p', runs: plainRuns(t.text), list: { ordered: false, level: t.lvl, n: 1, id: 0 } } : { t: 'p', runs: plainRuns(t.text) }); if (!s.texts.length) blocks.push({ t: 'p', runs: [{ text: 'No text on this slide.', i: true }] }) }
      else {
        if (s.notes) withNotes++
        if (mode === 'slides') blocks.push({ t: 'p', runs: [{ text: 'Notes', b: true }] })
        for (const line of (s.notes || '').split('\n').filter((x) => x.trim())) blocks.push({ t: 'p', runs: plainRuns(line) })
        if (!s.notes) blocks.push({ t: 'p', runs: [{ text: 'No notes for this slide.', i: true }] })
      }
      if (mode === 'slides' && s !== slides[slides.length - 1]) blocks.push({ t: 'pb' })
    }
    return { files: [out(`${base(f.name)} handout.docx`, await blocksToDocx(blocks, base(f.name)))], note: `Handout for ${plural(slides.length, 'slide')}${mode !== 'text' ? `, ${withNotes} with speaker notes` : ''}.` }
  } },
  { id: 'ppt-img', accept: ['pptx'], run: async (files) => {
    const f = single(files), { images } = await slideImages(pptxZip(f), 1920)
    if (!images.length) throw new ToolError('This presentation has no slides')
    return { files: images.map((i) => out(`${base(f.name)} slide ${i.n}.png`, i.png)), note: `${plural(images.length, 'slide picture')}, 1920 pixels wide.${chartNote(images.reduce((a, i) => a + i.slide.charts, 0))}` }
  } },
  { id: 'ppt-merge', accept: ['pptx'], minFiles: 2, maxFiles: 10, run: async (files) => {
    const r = mergeDecks(files)
    return { files: [out(`${base(files[0].name)} merged.pptx`, r.bytes)], note: `${files.length} presentations joined; each slide keeps its own design.${r.odd.length ? ` ${r.odd.join(', ')} ${r.odd.length === 1 ? 'has' : 'have'} a different slide shape, so those slides may need resizing.` : ''}` }
  } },
  { id: 'ppt-extract', accept: ['pptx'], options: [{ key: 'slides', label: 'Slides to keep', kind: 'pages', required: true, hint: 'For example 1, 3-5' }], run: async (files, o) => {
    const f = single(files), z = pptxZip(f), r = extractSlides(z, String(o.slides ?? ''))
    return { files: [out(`${base(f.name)} slides.pptx`, zip(z, '[Content_Types].xml'))], note: `Kept ${r.kept} of ${plural(r.of, 'slide')}` }
  } },
  { id: 'ppt-pptx', accept: ['ppt', 'pps', 'pot'], run: async (files) => {
    const f = single(files)
    if (!isCFB(f.bytes)) { if (isZipB(f.bytes) && unzip(f.bytes, 'PowerPoint')['ppt/presentation.xml']) throw new ToolError('This is already a .pptx file'); throw new ToolError("This isn't a PowerPoint .ppt file") }
    const r = await pptToPptx(f.bytes, base(f.name))
    return { files: [out(`${base(f.name)}.pptx`, r.bytes)], note: `${plural(r.n, 'slide')} rebuilt with their text${r.pictures ? `, ${plural(r.pictures, 'picture')}` : ''}${r.notes ? ' and speaker notes' : ''}. Colours, fonts, tables and charts from old .ppt files are not carried over.` }
  } },
  { id: 'ppt-compress', accept: ['pptx'], options: [levelOpt], run: async (files, o) => compressTool(single(files), o, 'PowerPoint', 'ppt/media/', `${base(single(files).name)} compressed.pptx`) },
  // ---------- sheets
  { id: 'xls-xlsx', accept: ['xls', 'xlsb', 'ods'], run: async (files) => {
    const f = single(files)
    if (isZipB(f.bytes) && unzip(f.bytes, 'Excel')['xl/workbook.xml']) throw new ToolError('This is already an .xlsx file')
    const { X: Xl, wb } = await readBook(f)
    return { files: [out(`${base(f.name)}.xlsx`, writeBook(Xl, wb, 'xlsx'))], note: `${plural(wb.SheetNames.length, 'sheet')} with values, formulas and number formats. Colours and fonts are not carried over.` }
  } },
  { id: 'excel-csv', accept: ['xlsx', 'xls', 'ods'], options: [{ key: 'sheet', label: 'Sheet name or number', kind: 'text', default: '', hint: 'Leave empty for the first sheet' }, { key: 'all', label: 'One CSV for every sheet', kind: 'toggle', default: false }], run: async (files, o) => {
    const f = single(files), { X: Xl, wb } = await readBook(f)
    const names = o.all ? wb.SheetNames : [findSheet(wb, String(o.sheet))]
    const outF = names.map((n) => out(names.length > 1 ? `${base(f.name)} - ${safeName(n)}.csv` : `${base(f.name)}.csv`, toCsvText(Xl.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false, strip: true }))))
    return { files: outF, note: names.length > 1 ? `${plural(outF.length, 'CSV file')}, one per sheet` : `Sheet “${names[0]}” as CSV${wb.SheetNames.length > 1 ? ` (the file has ${wb.SheetNames.length} sheets)` : ''}` }
  } },
  { id: 'csv-excel', accept: ['csv', 'tsv', 'txt'], run: async (files) => {
    const f = single(files), { X: Xl, wb } = await readBook({ ...f, name: base(f.name) + '.csv' })
    const n = Xl.utils.decode_range(wb.Sheets[wb.SheetNames[0]]['!ref'] ?? 'A1').e.r + 1
    return { files: [out(`${base(f.name)}.xlsx`, writeBook(Xl, wb, 'xlsx'))], note: `${plural(n, 'row')} in one sheet. Numbers became real numbers; codes with leading zeros stay as text.` }
  } },
  { id: 'csv-json', accept: ['csv', 'tsv'], run: async (files) => {
    const f = single(files), rows = csvOf(f); if (rows.length < 1) throw new ToolError('This CSV file is empty')
    const seen = new Map<string, number>()
    const keys = rows[0].map((h, i) => { let k = h.trim() || `column ${i + 1}`; const c = seen.get(k) ?? 0; seen.set(k, c + 1); if (c) k = `${k} ${c + 1}`; return k })
    const data = rows.slice(1).map((r) => Object.fromEntries(keys.map((k, i) => [k, infer(r[i] ?? '')])))
    return { files: [out(`${base(f.name)}.json`, enc(JSON.stringify(data, null, 2) + '\n'))], note: `${plural(data.length, 'record')} with ${plural(keys.length, 'field')}` }
  } },
  { id: 'json-csv', accept: ['json'], run: async (files) => {
    const f = single(files); let j: unknown
    try { j = JSON.parse(decodeText(f.bytes)) } catch (e) { throw new ToolError(`This isn't valid JSON: ${String((e as Error).message).replace(/^JSON\.parse: /, '')}`) }
    let arr: unknown[]
    if (Array.isArray(j)) arr = j
    else if (j && typeof j === 'object') { const inner = Object.values(j).find((v) => Array.isArray(v) && v.some((x) => x && typeof x === 'object')); arr = (inner as unknown[]) ?? [j] }
    else throw new ToolError('This JSON has no records to turn into rows')
    if (!arr.length) throw new ToolError('This JSON list is empty')
    const flat = arr.map((x) => flatten(x, '', {})), keys: string[] = []
    for (const r of flat) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k)
    return { files: [out(`${base(f.name)}.csv`, toCsv([keys, ...flat.map((r) => keys.map((k) => r[k] ?? ''))]))], note: `${plural(flat.length, 'row')} and ${plural(keys.length, 'column')}${keys.some((k) => k.includes('.')) ? '; nested fields became columns like address.city' : ''}` }
  } },
  { id: 'csv-combine', accept: ['csv', 'tsv'], minFiles: 2, maxFiles: 20, run: async (files) => {
    const tables = files.map((f) => csvOf(f)).filter((t) => t.length)
    if (!tables.length) throw new ToolError('These CSV files are empty')
    const heads = tables.map((t) => t[0].map((h) => h.trim())), cols: string[] = []
    for (const h of heads) for (const c of h) if (!cols.includes(c)) cols.push(c)
    const same = heads.every((h) => h.length === cols.length && h.every((c, i) => c === cols[i]))
    const rows = tables.flatMap((t, ti) => t.slice(1).map((r) => cols.map((c) => { const i = heads[ti].indexOf(c); return i < 0 ? '' : r[i] ?? '' })))
    return { files: [out(`${base(files[0].name)} combined.csv`, toCsv([cols, ...rows]))], note: `${plural(rows.length, 'row')} from ${files.length} files${same ? '' : `; the headers differed, so the result has every column (${cols.length})`}` }
  } },
  { id: 'sheet-split', accept: ['xlsx', 'xls', 'ods'], run: async (files) => {
    const f = single(files), { X: Xl, wb } = await readBook(f)
    if (wb.SheetNames.length < 2) throw new ToolError('This workbook has only one sheet, so there is nothing to split')
    let cross = 0
    const outF = wb.SheetNames.map((n) => {
      const ws = wb.Sheets[n]
      for (const k of Object.keys(ws)) { const c = ws[k]; if (k[0] !== '!' && c?.f && /!/.test(c.f)) { delete c.f; cross++ } }
      const nb = Xl.utils.book_new(); Xl.utils.book_append_sheet(nb, ws, sheetName(n))
      return out(`${base(f.name)} - ${safeName(n)}.xlsx`, writeBook(Xl, nb, 'xlsx'))
    })
    return { files: outF, note: `${plural(outF.length, 'workbook')}, one per sheet.${cross ? ` ${plural(cross, 'formula')} that used other sheets now ${cross === 1 ? 'holds its value' : 'hold their values'}.` : ''}` }
  } },
  { id: 'dedupe-rows', accept: ['xlsx', 'xls', 'csv', 'ods'], options: [{ key: 'column', label: 'Match on column', kind: 'text', default: '', hint: 'Leave empty to remove rows that match in every cell. Matching ignores capitals and extra spaces.' }], run: async (files, o) => {
    const f = single(files), col = String(o.column ?? '').trim(), norm = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
    const colIndex = (head: string[]) => { if (!col) return -1; const i = head.findIndex((h) => norm(h) === norm(col)); if (i >= 0) return i; if (/^[a-z]{1,2}$/i.test(col)) return col.toUpperCase().split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1; return -2 }
    const dedupe = (rows: unknown[][], head: number) => { const ci = colIndex((rows[head] ?? []).map(String)); if (ci === -2) return null; const seen = new Set<string>(), keep: number[] = []; rows.forEach((r, i) => { if (i <= head) { keep.push(i); return } const k = ci >= 0 ? norm(r[ci]) : r.map(norm).join('\u0001'); if (ci >= 0 && !k) { keep.push(i); return } if (seen.has(k)) return; seen.add(k); keep.push(i) }); return keep }
    if (ext(f.name) === 'csv') {
      const rows = csvOf(f); if (!rows.length) throw new ToolError('This CSV file is empty')
      const keep = dedupe(rows, 0); if (!keep) throw new ToolError(`There's no column called “${col}”. Columns: ${rows[0].join(', ')}`)
      return { files: [out(`${base(f.name)} no duplicates.csv`, toCsv(keep.map((i) => rows[i])))], note: rows.length - keep.length ? `Removed ${plural(rows.length - keep.length, 'duplicate row')}; ${plural(keep.length - 1, 'row')} left` : 'No duplicate rows found; the file is unchanged' }
    }
    const { X: Xl, wb } = await readBook(f); let removed = 0, matched = 0
    for (const n of wb.SheetNames) {
      const ws = wb.Sheets[n]; if (!ws['!ref']) continue
      const r = Xl.utils.decode_range(ws['!ref']), rows: unknown[][] = []
      for (let R = r.s.r; R <= r.e.r; R++) { const row: unknown[] = []; for (let C = r.s.c; C <= r.e.c; C++) row.push(ws[Xl.utils.encode_cell({ r: R, c: C })]?.v ?? ''); rows.push(row) }
      const head = rows.findIndex((x) => x.some((v) => String(v).trim())); if (head < 0) continue
      const keep = dedupe(rows, head); if (!keep) continue
      matched++
      if (keep.length < rows.length) { removed += rows.length - keep.length; wb.Sheets[n] = keepRows(Xl, ws, keep.map((i) => i + r.s.r)) }
    }
    if (col && !matched) throw new ToolError(`No sheet has a column called “${col}”`)
    return { files: [out(`${base(f.name)} no duplicates.${bookOut(f)}`, writeBook(Xl, wb, bookOut(f)))], note: removed ? `Removed ${plural(removed, 'duplicate row')}. Formulas in changed sheets now hold their values; colours are not kept.` : 'No duplicate rows found' }
  } },
  { id: 'clean-space', accept: ['xlsx', 'xls', 'csv', 'ods'], run: async (files) => {
    const f = single(files), tidyS = (s: string) => s.replace(/[\s  -​  　]+/g, ' ').trim()
    if (ext(f.name) === 'csv') {
      const rows = csvOf(f); if (!rows.length) throw new ToolError('This CSV file is empty')
      let cells = 0; const outR = rows.map((r) => r.map((c) => { const t = tidyS(c); if (t !== c) cells++; return t })).filter((r) => r.some((c) => c))
      return { files: [out(`${base(f.name)} cleaned.csv`, toCsv(outR))], note: `Tidied ${plural(cells, 'cell')} and removed ${plural(rows.length - outR.length, 'empty row')}` }
    }
    const { X: Xl, wb } = await readBook(f); let cells = 0, empty = 0
    for (const n of wb.SheetNames) {
      const ws = wb.Sheets[n]; if (!ws['!ref']) continue
      const r = Xl.utils.decode_range(ws['!ref']), keep: number[] = []
      for (let R = r.s.r; R <= r.e.r; R++) {
        let any = false
        for (let C = r.s.c; C <= r.e.c; C++) {
          const a = Xl.utils.encode_cell({ r: R, c: C }), c = ws[a]; if (!c) continue
          if (c.t === 's' && typeof c.v === 'string' && !c.f) { const t = tidyS(c.v); if (t !== c.v) { cells++; c.v = t; delete c.w; delete c.h; delete c.r } if (!t) { delete ws[a]; continue } }
          if (c.v != null && String(c.v) !== '' || c.f) any = true
        }
        if (any) keep.push(R)
      }
      const gone = r.e.r - r.s.r + 1 - keep.length
      if (gone > 0 && keep.length) { empty += gone; wb.Sheets[n] = keepRows(Xl, ws, keep) }
    }
    return { files: [out(`${base(f.name)} cleaned.${bookOut(f)}`, writeBook(Xl, wb, bookOut(f)))], note: `Tidied ${plural(cells, 'cell')} and removed ${plural(empty, 'empty row')}.${empty ? ' Formulas in changed sheets now hold their values.' : ''}` }
  } },
  { id: 'formulas-values', accept: ['xlsx', 'xls'], run: async (files) => {
    const f = single(files)
    if (isZipB(f.bytes)) {
      const z = unzip(f.bytes, 'Excel'); if (!z['xl/workbook.xml']) throw new ToolError(`${f.name} isn't an Excel workbook`)
      const r = xlsxValues(z)
      if (!r.n) return { files: [out(`${base(f.name)} values.xlsx`, f.bytes)], note: 'This workbook has no formulas; the file is unchanged' }
      return { files: [out(`${base(f.name)} values.xlsx`, zip(z, '[Content_Types].xml'))], note: `${plural(r.n, 'formula')} replaced by ${r.n === 1 ? 'its' : 'their'} saved value${r.n === 1 ? '' : 's'}; formatting kept.${r.missing ? ` ${plural(r.missing, 'cell')} had no saved value and ${r.missing === 1 ? 'is' : 'are'} now empty: open and save the file in Excel first to keep them.` : ''}` }
    }
    const { X: Xl, wb } = await readBook(f); let n = 0
    for (const s of wb.SheetNames) { const ws = wb.Sheets[s]; for (const k of Object.keys(ws)) if (k[0] !== '!' && ws[k]?.f) { delete ws[k].f; delete ws[k].F; n++ } }
    return { files: [out(`${base(f.name)} values.xls`, writeBook(Xl, wb, 'xls'))], note: n ? `${plural(n, 'formula')} replaced by their saved values` : 'This workbook has no formulas; the file is unchanged' }
  } },
]
function toCsvText(s: string) { return enc((/[^\x00-\x7f]/.test(s) ? '﻿' : '') + s.replace(/\n/g, '\r\n') + (s.endsWith('\n') ? '' : '\r\n')) }
