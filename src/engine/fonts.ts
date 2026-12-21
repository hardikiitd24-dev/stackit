// Fonts for text the PDF writers draw. Latin text keeps the built-in PDF fonts (no extra bytes). Any other script
// (Greek, Cyrillic, Arabic, Hebrew, Indian scripts, Thai, Chinese, Japanese, Korean) uses Noto fonts that ship with
// StackIt, loaded only when a document needs them and embedded with just the letters it uses. Nothing goes online.
import type { PDFDocument, PDFFont, PDFPage, Color } from '@cantoo/pdf-lib'
type Lib = typeof import('@cantoo/pdf-lib')
import { unzlibSync } from 'fflate'

export type Style = 'r' | 'b' | 'i' | 'bi' | 'm' | 'mb'
type Entry = { id: string; group: string; r: string; b: string; ranges: [number, number][] }
type Face = { id: string; reg: PDFFont; bold: PDFFont; has: Set<number>; rtl: boolean }
type Glyph = { id: number; advanceWidth: number }
type Emb = { font: { unitsPerEm: number; layout(t: string, f?: unknown, script?: string, lang?: string, dir?: string): { glyphs: Glyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] } }; fontFeatures?: unknown
  subset: { includeGlyph(g: Glyph): number }; glyphs: Glyph[]; glyphIdMap: Map<number, number>; glyphCache: { invalidate(): void } }
type Shaped = { emb: Emb; glyphs: Glyph[]; pos: { dx: number; ox: number; oy: number; w: number }[]; adv: number }
/** dir: 0 neutral (spaces, punctuation), 1 left to right, 2 right to left, 3 digits */
export type Piece = { text: string; font: PDFFont; extra: boolean; dir: 0 | 1 | 2 | 3 }

// ---------------------------------------------------------------- where the font files come from
const urls = import.meta.glob('./fonts/files/*.woff', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>
let source: (file: string) => Promise<Uint8Array> = async (file) => {
  const u = urls[`./fonts/files/${file}`]; if (!u) throw new Error(`no font file ${file}`)
  return new Uint8Array(await (await fetch(await u())).arrayBuffer())
}
/** Lets a host (the phone app) hand font files over itself. */
export function setFontSource(fn: (file: string) => Promise<Uint8Array>) { source = fn }
let manifest: Promise<Entry[]> | null = null
const getManifest = () => (manifest ??= import('./fonts/manifest.json').then((m) => (m.default ?? m) as unknown as Entry[]).catch(() => []))
const files = new Map<string, Promise<Uint8Array | null>>()
const fontFile = (f: string) => { let p = files.get(f); if (!p) { p = source(f).then(woffToSfnt).catch(() => null); files.set(f, p) } return p }
let fontkit: Promise<unknown> | null = null
const getFontkit = () => (fontkit ??= import('@cantoo/fontkit').then((m) => (m as { default?: unknown }).default ?? m))

/** WOFF 1.0 to a plain TrueType/OpenType font: unzip each table and rebuild the table directory. */
export function woffToSfnt(w: Uint8Array): Uint8Array {
  const dv = new DataView(w.buffer, w.byteOffset, w.byteLength)
  if (dv.getUint32(0) !== 0x774f4646) return w // already a plain font
  const flavor = dv.getUint32(4), n = dv.getUint16(12), tables: { tag: number; sum: number; data: Uint8Array }[] = []
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, off = dv.getUint32(o + 4), comp = dv.getUint32(o + 8), orig = dv.getUint32(o + 12)
    const raw = w.subarray(off, off + comp)
    tables.push({ tag: dv.getUint32(o), sum: dv.getUint32(o + 16), data: comp < orig ? unzlibSync(raw) : raw })
  }
  tables.sort((a, b) => a.tag - b.tag)
  let es = 0; while (1 << (es + 1) <= n) es++
  const sr = (1 << es) * 16, head = 12 + 16 * n
  const out = new Uint8Array(tables.reduce((s, t) => s + ((t.data.length + 3) & ~3), head)), od = new DataView(out.buffer)
  od.setUint32(0, flavor); od.setUint16(4, n); od.setUint16(6, sr); od.setUint16(8, es); od.setUint16(10, n * 16 - sr)
  let pos = head
  tables.forEach((t, i) => { const o = 12 + i * 16; od.setUint32(o, t.tag); od.setUint32(o + 4, t.sum); od.setUint32(o + 8, pos); od.setUint32(o + 12, t.data.length); out.set(t.data, pos); pos += (t.data.length + 3) & ~3 })
  return out
}

// ---------------------------------------------------------------- characters
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/
const STRONG = /[\p{L}\p{M}]/u
const DIGIT = /\p{Nd}/u
const KANA = /[぀-ヿㇰ-ㇿ]/, HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/
/** Scripts written without spaces between words: break lines between words or characters. */
export const NO_SPACES = /[฀-๿຀-໿က-႟ក-៿぀-ヿ㐀-䶿一-鿿豈-﫿]/
const SUB: Record<string, string> = {
  '\t': '    ', '‐': '-', '‑': '-', '‒': '-', '―': '-', '−': '-', '⁃': '-', '→': '->', '←': '<-', '⇒': '=>',
  '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~', '₹': 'Rs', '₽': 'RUB', '₩': 'W', '✓': 'v', '✔': 'v', '✗': 'x', '✘': 'x',
  '●': '•', '○': 'o', '▪': '•', '■': '•', '◦': 'o', '‣': '•', '': '•', '': '•', '': '•', '': '>', '': 'v', '': '•', '∙': '•', '➢': '>', '➔': '>',
  ' ': '\n', ' ': '\n', '­': '', '​': '', '‌': '', '‍': '', '⁠': '', '﻿': '', '‎': '', '‏': '',
}
const JOINERS = new Set([0x200c, 0x200d]) // meaningful inside Arabic and Indian words, so kept when a font has them
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null
/** Splits a token of a no-space script into pieces a line may break between. */
export function breakable(tok: string): string[] {
  if (!NO_SPACES.test(tok)) return [tok]
  const segs = segmenter ? [...segmenter.segment(tok)].map((s) => s.segment) : [...tok], out: string[] = []
  // closing punctuation (，。」…) may not start a line, and opening punctuation (「（…) may not end one
  for (const g of segs) { if (out.length && /^[\p{Pe}\p{Pf}\p{Po}]+$/u.test(g)) out[out.length - 1] += g; else if (out.length && /[\p{Ps}\p{Pi}]$/u.test(out[out.length - 1])) out[out.length - 1] += g; else out.push(g) }
  return out
}
/** True when the first letter of `s` belongs to a right-to-left script. */
export function isRtl(s: string) { for (const ch of s) { if (RTL.test(ch)) return true; if (STRONG.test(ch)) return false } return false }

// ---------------------------------------------------------------- the font set for one PDF
export class Fonts {
  faces: Face[] = []; miss = { n: 0 }; private loaded = new Set<string>()
  private constructor(public doc: PDFDocument, public P: Lib, public std: Record<Style, PDFFont>, public cs: Set<number>) {}
  /** `std` holds the built-in fonts for each style; missing styles fall back to regular. `P` is the pdf-lib module. */
  static make(doc: PDFDocument, P: Lib, std: Partial<Record<Style, PDFFont>> & { r: PDFFont }) {
    const s = { r: std.r, b: std.b ?? std.r, i: std.i ?? std.r, bi: std.bi ?? std.b ?? std.r, m: std.m ?? std.r, mb: std.mb ?? std.m ?? std.b ?? std.r }
    return new Fonts(doc, P, s, new Set(std.r.getCharacterSet()))
  }
  private extra(font: PDFFont) { return this.faces.some((f) => f.reg === font || f.bold === font) }
  private runs = new Map<PDFFont, Map<string, Shaped>>()
  /** The shaped glyphs of `text`, with the positions the font asks for (marks, dots, kerning). */
  private shape(font: PDFFont, text: string): Shaped {
    let m = this.runs.get(font); if (!m) this.runs.set(font, (m = new Map()))
    let r = m.get(text)
    if (!r) {
      const emb = (font as unknown as { embedder: Emb }).embedder, k = 1 / emb.font.unitsPerEm
      // runs without letters (spaces, punctuation, digits) are put in order by visualOrder: the shaper must not reverse them
      const run = /[\p{L}\p{M}]/u.test(text) ? emb.font.layout(text, emb.fontFeatures) : emb.font.layout(text, emb.fontFeatures, undefined, undefined, 'ltr')
      r = { emb, glyphs: run.glyphs, pos: run.positions.map((p) => ({ dx: p.xAdvance * k, ox: p.xOffset * k, oy: p.yOffset * k, w: 0 })), adv: 0 }
      r.pos.forEach((p, i) => { p.w = r!.glyphs[i].advanceWidth * k; r!.adv += p.dx })
      if (m.size > 2000) m.clear(); m.set(text, r)
    }
    return r
  }
  /** Width of `text` in `font`, as it will be drawn. */
  width(font: PDFFont, text: string, size: number) { return this.extra(font) ? this.shape(font, text).adv * size : font.widthOfTextAtSize(text, size) }
  /** Draws one run. Noto text is drawn glyph by glyph where the font moves marks (Arabic dots, Indian vowel signs). */
  draw(page: PDFPage, font: PDFFont, text: string, o: { x: number; y: number; size: number; color?: Color; opacity?: number; rotate?: number; xSkew?: number }) {
    const P = this.P
    if (!this.extra(font)) { page.drawText(text, { x: o.x, y: o.y, size: o.size, font, color: o.color, opacity: o.opacity, rotate: o.rotate ? P.degrees(o.rotate) : undefined, xSkew: o.xSkew ? P.degrees(o.xSkew) : undefined }); return }
    const r = this.shape(font, text), { emb } = r, hex = (i: number) => {
      const g = r.glyphs[i], id = emb.subset.includeGlyph(g); emb.glyphs[id - 1] = g; emb.glyphIdMap.set(g.id, id)
      return id.toString(16).toUpperCase().padStart(4, '0')
    }
    page.setFont(font); const key = (page as unknown as { fontKey: string }).fontKey
    const gs = o.opacity !== undefined && o.opacity < 1 ? (page as unknown as { maybeEmbedGraphicsState(s: object): string | undefined }).maybeEmbedGraphicsState({ opacity: o.opacity }) : undefined
    const ops = [P.pushGraphicsState()]
    if (gs) ops.push(P.setGraphicsState(gs))
    ops.push(P.beginText(), P.setFillingColor(o.color ?? P.rgb(0, 0, 0)), P.setFontAndSize(key, o.size), P.rotateAndSkewTextDegreesAndTranslate(o.rotate ?? 0, o.xSkew ?? 0, 0, o.x, o.y))
    // glyphs that sit where their own width leaves the pen go out together; the rest are placed one by one
    // Td moves from where the last Td put the line start; a Tj then advances the pen by each glyph's width
    let pen = 0, line = [0, 0], cur = [NaN, NaN], buf = ''
    const flush = () => { if (buf) { ops.push(P.showText(P.PDFHexString.of(buf))); buf = '' } }
    r.pos.forEach((p, i) => {
      const gx = (pen + p.ox) * o.size, gy = p.oy * o.size
      if (!(buf && Math.abs(gx - cur[0]) < 1e-3 && Math.abs(gy - cur[1]) < 1e-3)) { flush(); ops.push(P.moveText(gx - line[0], gy - line[1])); line = [gx, gy]; cur = [gx, gy] }
      buf += hex(i); cur = [cur[0] + p.w * o.size, cur[1]]; pen += p.dx
    })
    flush(); emb.glyphCache.invalidate()
    ops.push(P.endText(), P.popGraphicsState()); page.pushOperators(...ops)
  }
  private drawable(c: number) { return this.cs.has(c) || this.faces.some((f) => f.has.has(c)) }
  /** Loads the fonts for every character in `text` that the built-in fonts can't draw. Call before laying out. */
  async need(text: string) {
    const want = new Set<number>()
    for (const ch of text) { const c = ch.codePointAt(0)!; if (c >= 32 && !this.drawable(c) && SUB[ch] !== '' && SUB[ch] !== '\n') want.add(c) }
    if (!want.size) return
    const all = await getManifest(); if (!all.length) return
    const cjk = KANA.test(text) ? ['jp', 'sc', 'tc', 'kr'] : HANGUL.test(text) ? ['kr', 'sc', 'tc', 'jp'] : ['sc', 'tc', 'jp', 'kr']
    const rank = (g: string) => { const i = cjk.indexOf(g); return i < 0 ? -1 : i }
    const order = [...all].sort((a, b) => rank(a.group) - rank(b.group))
    const pick: Entry[] = []
    for (const c of want) {
      const e = order.find((x) => x.ranges.some(([a, b]) => c >= a && c <= b))
      if (e && !this.loaded.has(e.id) && !pick.includes(e)) pick.push(e)
    }
    if (!pick.length) return
    const fk = await getFontkit(); this.doc.registerFontkit(fk as Parameters<PDFDocument['registerFontkit']>[0])
    await Promise.all(pick.map(async (e) => {
      this.loaded.add(e.id)
      const [r, b] = await Promise.all([fontFile(e.r), fontFile(e.b)]); if (!r) return
      try {
        const reg = await this.doc.embedFont(r, { subset: true }), bold = b ? await this.doc.embedFont(b, { subset: true }) : reg
        this.faces.push({ id: e.id, reg, bold, has: new Set(reg.getCharacterSet()), rtl: e.group === 'arabic' || e.group === 'hebrew' })
      } catch { /* a font that won't load leaves its letters as “?” */ }
    }))
    this.faces.sort((a, b) => order.findIndex((x) => x.id === a.id) - order.findIndex((x) => x.id === b.id))
  }
  /** Keeps every character some font can draw; swaps or marks the rest. */
  clean(s: string) {
    let o = ''
    for (const ch of s) {
      const c = ch.codePointAt(0)!
      if (this.cs.has(c) || (c >= 32 && SUB[ch] !== '' && SUB[ch] !== '\n' && this.faces.some((f) => f.has.has(c)))) { o += ch; continue }
      if (JOINERS.has(c) && this.faces.some((f) => f.has.has(c))) { o += ch; continue }
      const m = SUB[ch]; if (m !== undefined) { o += [...m].every((x) => this.drawable(x.codePointAt(0)!) || x === '\n') ? m : '?'; continue }
      if (ch === '\n') { o += '\n'; continue }
      if (c < 32) continue
      if (/\s/.test(ch)) { o += ' '; continue }
      const d = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '')
      if (d && d !== ch && [...d].every((x) => this.drawable(x.codePointAt(0)!))) { o += d; continue }
      this.miss.n++; o += '?'
    }
    return o
  }
  /** Splits cleaned text into runs that each use one font. */
  pieces(s: string, style: Style): Piece[] {
    const bold = style === 'b' || style === 'bi' || style === 'mb', out: Piece[] = []
    let cur = null as Piece | null, curFace = null as Face | null
    for (const ch of s) {
      const c = ch.codePointAt(0)!, neutral = !STRONG.test(ch) && !DIGIT.test(ch), digit = DIGIT.test(ch)
      // spaces and punctuation stay with the run they sit in, when its font has them
      if (cur && neutral && (curFace ? curFace.has.has(c) : this.cs.has(c))) { cur.text += ch; continue }
      let face: Face | null = null
      if (!this.cs.has(c)) face = (curFace?.has.has(c) ? curFace : this.faces.find((f) => f.has.has(c))) ?? null
      const font = face ? (bold ? face.bold : face.reg) : this.std[style]
      const dir: Piece['dir'] = digit ? 3 : neutral ? 0 : RTL.test(ch) ? 2 : 1
      // a run never mixes right-to-left and left-to-right letters, nor digits with right-to-left letters
      const clash = !!cur && dir !== 0 && cur.dir !== 0 && dir !== cur.dir && (dir === 2 || cur.dir === 2 || !!face?.rtl)
      if (cur && cur.font === font && !clash) { cur.text += ch; if (cur.dir === 0 || (cur.dir === 3 && dir === 1)) cur.dir = dir }
      else { cur = { text: ch, font, extra: !!face, dir }; out.push(cur); curFace = face }
    }
    // spaces and punctuation at the edges of a right-to-left run or a number belong to the text around it, not to the run
    return out.flatMap((p) => {
      if (p.dir !== 2 && p.dir !== 3) return [p]
      const m = p.text.match(/^([^\p{L}\p{M}\p{N}]*)([\s\S]*?)([^\p{L}\p{M}\p{N}]*)$/u)!
      return [m[1] && { ...p, text: m[1], dir: 0 as const }, { ...p, text: m[2] }, m[3] && { ...p, text: m[3], dir: 0 as const }].filter(Boolean) as Piece[]
    })
  }
  measure(s: string, style: Style, size: number) { return this.pieces(this.clean(s), style).reduce((w, p) => w + this.width(p.font, p.text, size), 0) }
  /** Pieces in the order they appear on the page, with each one's offset from the start. Text must be cleaned. */
  layout(s: string, style: Style, size: number, rtl = isRtl(s)) {
    let x = 0
    const ps = visualOrder(this.pieces(s, style), (p) => p.dir, rtl, (p) => ({ ...p, text: mirror(p.text) })).map((p) => { const w = this.width(p.font, p.text, size), r = { ...p, dx: x, w }; x += w; return r })
    return { pieces: ps, width: x }
  }
}

/** Puts runs in the order they are seen, for a line mixing right-to-left and left-to-right text (a simplified Unicode bidi). */
const MIRROR: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«', '‹': '›', '›': '‹' }
/** Punctuation read right to left: reversed, with brackets turned round. */
export const mirror = (s: string) => [...s].reverse().map((c) => MIRROR[c] ?? c).join('')
/** `flip` is applied to neutral runs (spaces, punctuation) that end up inside right-to-left text. */
export function visualOrder<T>(items: T[], dirOf: (t: T) => 0 | 1 | 2 | 3, baseRtl: boolean, flip?: (t: T) => T): T[] {
  const d = items.map(dirOf)
  if (!baseRtl && !d.includes(2)) return items
  const base = baseRtl ? 2 : 1
  // digits take the direction of the text before them; then neutrals between two equal sides take that side
  const strong: number[] = []; let prev = base
  d.forEach((x, i) => { if (x === 1 || x === 2) prev = x; strong[i] = x === 3 ? (prev === 2 ? 2 : 1) : x })
  const side = (i: number, step: number) => { for (let j = i + step; j >= 0 && j < d.length; j += step) if (d[j] !== 0) return d[j] === 3 ? (strong[j] === 2 ? 2 : 1) : d[j]; return base }
  const level = d.map((x, i) => {
    if (x === 2) return 1
    if (x === 3) return strong[i] === 2 ? 2 : baseRtl ? 2 : 0
    if (x === 1) return baseRtl ? 2 : 0
    const a = side(i, -1), b = side(i, 1)
    return a === b ? (a === 2 ? 1 : baseRtl ? 2 : 0) : baseRtl ? 1 : 0
  })
  const out = items.map((t, i) => ({ t: flip && d[i] === 0 && level[i] % 2 ? flip(t) : t, l: level[i] })), max = Math.max(0, ...level)
  for (let L = max; L >= 1; L--) {
    for (let i = 0; i < out.length;) {
      if (out[i].l < L) { i++; continue }
      let j = i; while (j < out.length && out[j].l >= L) j++
      out.splice(i, j - i, ...out.slice(i, j).reverse()); i = j
    }
  }
  return out.map((o) => o.t)
}

/** Every string inside a value (skipping file bytes), joined: the text a document will draw. */
export function textOf(v: unknown, acc: string[] = [], seen = new Set<object>()): string {
  if (typeof v === 'string') acc.push(v)
  else if (v && typeof v === 'object' && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer) && !seen.has(v)) {
    seen.add(v); for (const x of Array.isArray(v) ? v : Object.values(v)) textOf(x, acc, seen)
  }
  return acc.join('\n')
}
