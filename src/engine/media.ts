// Images, archives and text tools. Everything runs on this device: canvas for pictures, fflate for zips, plain code for text.
import { ToolError, type FileIn, type FileOut, type Opt, type ToolDef } from './types'
import { base, bytes as enc, ext, out, size } from './util'

/* ───────────────────────── shared bits ───────────────────────── */

const IMG = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif', 'bmp', 'avif']
const HEIC = ['heic', 'heif']
const ANY = ['pdf', 'docx', 'doc', 'odt', 'rtf', 'pages', 'pptx', 'ppt', 'odp', 'key', 'xlsx', 'xls', 'ods', 'numbers', 'csv', 'tsv', 'json', 'xml',
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'svg', 'heic', 'heif', 'avif', 'txt', 'md', 'markdown', 'html', 'htm', 'epub', 'mobi',
  'zip', '7z', 'rar', 'gz', 'mp3', 'm4a', 'wav', 'mp4', 'mov', 'webm', 'psd', 'ai', 'eps', 'dwg']
const TEXTS = ['txt', 'md', 'markdown', 'csv', 'tsv']
const DOCS = ['txt', 'md', 'markdown', 'html', 'htm', 'docx', 'pptx', 'pdf']
const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`
const num = (v: unknown, d: number) => { const n = Number(v); return Number.isFinite(n) && String(v).trim() !== '' ? n : d }

/** Two outputs must never share a name: "a.jpg", "a (2).jpg" */
function uniq(files: FileOut[]): FileOut[] {
  const seen = new Set<string>()
  return files.map((f) => {
    let name = f.name, i = 2
    while (seen.has(name.toLowerCase())) name = `${base(f.name)} (${i++})${ext(f.name) ? '.' + ext(f.name) : ''}`
    seen.add(name.toLowerCase()); return name === f.name ? f : { ...f, name }
  })
}
const many = (fs: FileIn[]) => (fs.length === 1 ? base(fs[0].name) : `${base(fs[0].name)} and ${fs.length - 1} more`)

/* ───────────────────────── images: decode, draw, encode ───────────────────────── */

type Cv = OffscreenCanvas | HTMLCanvasElement
type C2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
type Pic = { src: CanvasImageSource; w: number; h: number; scaled: boolean; done: () => void }

// iPhones and iPads refuse canvases above ~16.7 million pixels; desktops manage far more.
const appleMobile = () => typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
const maxArea = () => (appleMobile() ? 16_000_000 : 100_000_000)
const MAX_SIDE = 16000
function fitDevice(w: number, h: number) {
  const k = Math.min(1, Math.sqrt(maxArea() / (w * h)), MAX_SIDE / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), scaled: k < 1 }
}

let offOk: boolean | undefined // OffscreenCanvas with 2D drawing: Chrome, Android, Safari 16.4+; older iPhones use a page canvas
function canvas(w: number, h: number): Cv {
  if (offOk === undefined) try { offOk = typeof OffscreenCanvas !== 'undefined' && !!new OffscreenCanvas(1, 1).getContext('2d') } catch { offOk = false }
  if (offOk) return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c
}
function ctx2d(c: Cv, opts?: CanvasRenderingContext2DSettings): C2D {
  const x = c.getContext('2d', opts) as C2D | null
  if (!x) throw new ToolError('This device ran out of memory for a picture this big. Try a smaller one.')
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; return x
}
const free = (c: Cv) => { c.width = 0; c.height = 0 } // lets phones reclaim the memory at once

const magic = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? 'webp' : '')
const isHeic = (b: Uint8Array) => { const t = String.fromCharCode(...b.subarray(4, 12)); return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(t) }

async function encode(c: Cv, kind: 'jpg' | 'png' | 'webp', q = 0.92): Promise<Uint8Array> {
  const type = kind === 'jpg' ? 'image/jpeg' : `image/${kind}`
  const blob = 'convertToBlob' in c ? await c.convertToBlob({ type, quality: q })
    : await new Promise<Blob | null>((res) => (c as HTMLCanvasElement).toBlob(res, type, q))
  if (!blob) throw new ToolError('This device ran out of memory while saving the picture. Try a smaller one.')
  return new Uint8Array(await blob.arrayBuffer())
}
let webpOk: boolean | undefined // Safari (and so the iPhone app) can read WebP but cannot write it
async function canWebp() { if (webpOk === undefined) { const c = canvas(2, 2); ctx2d(c).fillRect(0, 0, 1, 1); webpOk = magic(await encode(c, 'webp', 0.8)) === 'webp' } return webpOk }

async function decodeHeic(f: FileIn): Promise<Blob> {
  const { default: heic2any } = await import('heic2any')
  try { const r = await heic2any({ blob: new Blob([f.bytes as BlobPart], { type: 'image/heic' }), toType: 'image/png' }); return Array.isArray(r) ? r[0] : r }
  catch { throw new ToolError(`${f.name} could not be opened. It may not be a photo, or it uses a HEIC variant this decoder doesn't know.`) }
}

/** Decode with whatever this browser offers: ImageBitmap (upright), else an <img> (older Safari). */
async function decodeBlob(blob: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; done: () => void } | null> {
  for (const opts of [{ imageOrientation: 'from-image' } as ImageBitmapOptions, undefined]) {
    try { const b = await createImageBitmap(blob, opts); return { src: b, w: b.width, h: b.height, done: () => b.close() } } catch { /* next way */ }
  }
  if (typeof Image === 'undefined') return null
  const url = URL.createObjectURL(blob), img = new Image(); img.src = url
  try { await img.decode(); if (!img.naturalWidth) throw new Error(); return { src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) } }
  catch { URL.revokeObjectURL(url); return null }
}
/** Decode any supported picture, upright (EXIF orientation applied), scaled down only if the device can't hold it. */
async function load(f: FileIn): Promise<Pic> {
  const e = ext(f.name)
  if (e === 'svg') return loadSvg(f, 0)
  const heic = HEIC.includes(e) || isHeic(f.bytes)
  // Safari (so the iPhone app) reads HEIC itself; elsewhere the bundled decoder does it
  let d = await decodeBlob(new Blob([f.bytes as BlobPart], { type: heic ? 'image/heic' : `image/${e === 'jpg' ? 'jpeg' : e}` }))
  if (!d && heic) d = await decodeBlob(await decodeHeic(f))
  if (!d) throw new ToolError(`${f.name} is not a picture this tool can open.`)
  const fit = fitDevice(d.w, d.h)
  if (!fit.scaled) return { ...d, scaled: false }
  const big = { ...d, scaled: false }, c = draw(big, fit.w, fit.h); big.done()
  return { src: c, w: fit.w, h: fit.h, scaled: true, done: () => free(c) }
}

/** SVG drawn crisp at the width asked for (0 = its own size). */
async function loadSvg(f: FileIn, width: number): Promise<Pic> {
  let src = new TextDecoder().decode(f.bytes)
  const tag = src.match(/<svg\b[^>]*>/i)?.[0]
  if (!tag) throw new ToolError(`${f.name} is not an SVG picture.`)
  const attr = (n: string) => tag.match(new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1]
  const vb = attr('viewBox')?.split(/[\s,]+/).map(Number)
  const px = (v?: string) => (v && /^[\d.]+(px)?$/.test(v.trim()) ? parseFloat(v) : NaN)
  let w0 = px(attr('width')), h0 = px(attr('height'))
  if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0) { if (!(w0 > 0) && !(h0 > 0)) { w0 = vb[2]; h0 = vb[3] } else if (!(h0 > 0)) h0 = (w0 * vb[3]) / vb[2]; else if (!(w0 > 0)) w0 = (h0 * vb[2]) / vb[3] }
  if (!(w0 > 0) || !(h0 > 0)) { w0 = 300; h0 = 150 }
  const W = width > 0 ? width : w0
  const fit = fitDevice(W, Math.round((W * h0) / w0))
  let t = tag.replace(/\s(width|height)\s*=\s*["'][^"']*["']/gi, '').replace(/^<svg/i, `<svg width="${fit.w}" height="${fit.h}"`)
  if (!vb) t = t.replace(/^<svg/i, `<svg viewBox="0 0 ${w0} ${h0}" preserveAspectRatio="none"`)
  src = src.replace(tag, t)
  const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }))
  const img = new Image(); img.src = url
  try { await img.decode() } catch { URL.revokeObjectURL(url); throw new ToolError(`${f.name} could not be drawn. The SVG may be broken.`) }
  return { src: img, w: fit.w, h: fit.h, scaled: false, done: () => URL.revokeObjectURL(url) }
}

/** Draw a region of a picture into a new canvas of w×h, halving step by step for big reductions so it stays sharp. */
function draw(p: Pic, w: number, h: number, crop: [number, number, number, number] = [0, 0, p.w, p.h], bg?: string): Cv {
  let [sx, sy, sw, sh] = crop, src: CanvasImageSource = p.src, tmp: Cv | null = null
  while (sw / 2 >= w * 1.05 && sh / 2 >= h * 1.05) {
    const nw = Math.round(sw / 2), nh = Math.round(sh / 2), c = canvas(nw, nh)
    ctx2d(c).drawImage(src, sx, sy, sw, sh, 0, 0, nw, nh)
    if (tmp) free(tmp); tmp = c; src = c; sx = 0; sy = 0; sw = nw; sh = nh
  }
  const c = canvas(w, h), x = ctx2d(c)
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h) }
  x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h)
  if (tmp) free(tmp)
  return c
}

/** Does the picture use transparency? Checked on a small copy so it stays quick on phones. */
function hasAlpha(p: Pic) {
  const k = Math.min(1, 512 / Math.max(p.w, p.h)), w = Math.max(1, Math.round(p.w * k)), h = Math.max(1, Math.round(p.h * k))
  const c = canvas(w, h), x = ctx2d(c, { willReadFrequently: true }); x.drawImage(p.src, 0, 0, w, h)
  const d = x.getImageData(0, 0, w, h).data; free(c)
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true
  return false
}

/** The format a picture keeps after editing: JPG stays JPG, PNG stays PNG, WebP stays WebP where the device can write it. */
async function keepFormat(f: FileIn, p: Pic): Promise<'jpg' | 'png' | 'webp'> {
  const e = ext(f.name)
  if (e === 'png' || e === 'gif' || e === 'bmp' || e === 'svg') return 'png'
  if (e === 'webp') return (await canWebp()) ? 'webp' : hasAlpha(p) ? 'png' : 'jpg'
  return 'jpg'
}
const extFor = (f: FileIn, kind: string) => (kind === 'jpg' && ext(f.name) === 'jpeg' ? 'jpeg' : kind)
const scaledNote = (n: number) => (n ? ` ${n === 1 ? 'The picture was' : `${n} pictures were`} scaled down to fit this device's memory.` : '')

/** Run one picture-in, picture-out step over every file. */
async function eachImage(files: FileIn[], fn: (f: FileIn, p: Pic) => Promise<FileOut>) {
  const outs: FileOut[] = []; let scaled = 0
  for (const f of files) { const p = await load(f); try { outs.push(await fn(f, p)); if (p.scaled) scaled++ } finally { p.done() } }
  return { outs: uniq(outs), scaled }
}

/* ───────────────────────── JPEG / PNG / WebP metadata ───────────────────────── */

type Found = { gps: boolean; other: Set<string>; orientation: number }

/** Read the parts of an EXIF block we report on: location, camera, date, orientation. */
function readExif(t: Uint8Array, found: Found) {
  try {
    const le = t[0] === 0x49, dv = new DataView(t.buffer, t.byteOffset, t.byteLength)
    const u16 = (o: number) => dv.getUint16(o, le), u32 = (o: number) => dv.getUint32(o, le)
    const ifd = (o: number, fn: (tag: number, e: number) => void) => { const n = u16(o); for (let i = 0; i < n; i++) fn(u16(o + 2 + i * 12), o + 2 + i * 12) }
    ifd(u32(4), (tag, e) => {
      if (tag === 0x8825) { let has = false; try { ifd(u32(e + 8), () => { has = true }) } catch { has = true } if (has) found.gps = true }
      else if (tag === 0x0112) found.orientation = u16(e + 8)
      else if (tag === 0x010f || tag === 0x0110) found.other.add('camera make and model')
      else if (tag === 0x0132 || tag === 0x8769) found.other.add('date and camera settings')
      else found.other.add('other EXIF details')
    })
  } catch { found.other.add('EXIF details') }
}
const latin = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s }
const xmpGps = (b: Uint8Array) => /GPS(Latitude|Longitude)|<photoshop:City|Iptc4xmpCore:Location/.test(latin(b))

/** A 1-entry EXIF block that only says which way up the photo is, so phone photos don't turn sideways. */
function orientationExif(o: number) {
  const s = new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0])
  return s
}

function stripJpeg(b: Uint8Array): { bytes: Uint8Array; found: Found; cut: boolean } {
  const found: Found = { gps: false, other: new Set(), orientation: 1 }
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new ToolError('This JPG file is damaged.')
  const keep: Uint8Array[] = [b.subarray(0, 2)]; let i = 2, app0End = -1, cut = false
  const id = (s: number, n: number) => latin(b.subarray(s + 4, Math.min(s + 4 + n, b.length)))
  while (i < b.length - 1) {
    if (b[i] !== 0xff) throw new ToolError('This JPG file is damaged.')
    const m = b[i + 1]
    if (m === 0xff) { i++; continue }
    if (m === 0xd9) { keep.push(b.subarray(i, i + 2)); cut = i + 2 < b.length - 16; break }
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { keep.push(b.subarray(i, i + 2)); i += 2; continue }
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3])
    if (end > b.length) throw new ToolError('This JPG file is damaged.')
    const seg = b.subarray(i, end)
    let drop = false
    if (m === 0xe1) { drop = true; if (id(i, 6) === 'Exif\0\0') readExif(seg.subarray(10), found); else { if (xmpGps(seg)) found.gps = true; found.other.add('XMP details') } }
    else if (m === 0xe2) { drop = id(i, 12) !== 'ICC_PROFILE\0'; if (drop) found.other.add('extra picture data') }
    else if (m === 0xed) { drop = true; if (xmpGps(seg)) found.gps = true; found.other.add('IPTC captions and keywords') }
    else if (m === 0xfe) { drop = true; found.other.add('comments') }
    else if (m === 0xe0) drop = !/^JF(IF|XX)\0/.test(id(i, 5))
    else if (m >= 0xe3 && m <= 0xef && m !== 0xee) { drop = true; found.other.add('maker notes') }
    if (!drop) { keep.push(seg); if (m === 0xe0 && app0End < 0) app0End = keep.length }
    i = end
    if (m === 0xda) { // compressed picture data follows; copy it untouched up to the next real marker
      let j = i
      while (j < b.length - 1 && !(b[j] === 0xff && b[j + 1] !== 0 && !(b[j + 1] >= 0xd0 && b[j + 1] <= 0xd7))) j++
      keep.push(b.subarray(i, j)); i = j
    }
  }
  if (found.orientation > 1 && found.orientation <= 8) keep.splice(app0End > 0 ? app0End : 1, 0, orientationExif(found.orientation))
  const n = keep.reduce((a, p) => a + p.length, 0), o = new Uint8Array(n); let k = 0
  for (const p of keep) { o.set(p, k); k += p.length }
  return { bytes: o, found, cut }
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCv', 'cLLi', 'bKGD', 'pHYs', 'sPLT', 'hIST', 'acTL', 'fcTL', 'fdAT'])
function stripPng(b: Uint8Array) {
  const found: Found = { gps: false, other: new Set(), orientation: 1 }
  if (b[0] !== 0x89 || b[1] !== 0x50) throw new ToolError('This PNG file is damaged.')
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), keep: Uint8Array[] = [b.subarray(0, 8)]; let i = 8
  while (i + 8 <= b.length) {
    const len = dv.getUint32(i), type = latin(b.subarray(i + 4, i + 8)), end = i + 12 + len
    if (end > b.length) throw new ToolError('This PNG file is damaged.')
    if (PNG_KEEP.has(type)) keep.push(b.subarray(i, end))
    else {
      const data = b.subarray(i + 8, i + 8 + len)
      if (type === 'eXIf') readExif(data, found); else if (/^[tiz]TXt$/.test(type)) { if (xmpGps(data)) found.gps = true; found.other.add(type === 'iTXt' && latin(data.subarray(0, 17)) === 'XML:com.adobe.xmp' ? 'XMP details' : 'text notes') }
      else if (type === 'tIME') found.other.add('date')
      else found.other.add('other hidden data')
    }
    i = end; if (type === 'IEND') break
  }
  const n = keep.reduce((a, p) => a + p.length, 0), o = new Uint8Array(n); let k = 0
  for (const p of keep) { o.set(p, k); k += p.length }
  return { bytes: o, found, cut: false }
}

function stripWebp(b: Uint8Array) {
  const found: Found = { gps: false, other: new Set(), orientation: 1 }
  if (latin(b.subarray(0, 4)) !== 'RIFF' || latin(b.subarray(8, 12)) !== 'WEBP') throw new ToolError('This WebP file is damaged.')
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), keep: Uint8Array[] = []; let i = 12
  while (i + 8 <= b.length) {
    const type = latin(b.subarray(i, i + 4)), len = dv.getUint32(i + 4, true), end = Math.min(b.length, i + 8 + len + (len & 1))
    const data = b.subarray(i + 8, i + 8 + len)
    if (type === 'EXIF') readExif(latin(data.subarray(0, 6)) === 'Exif\0\0' ? data.subarray(6) : data, found)
    else if (type === 'XMP ') { if (xmpGps(data)) found.gps = true; found.other.add('XMP details') }
    else if (type === 'VP8X') { const c = b.slice(i, end); c[8] &= ~0x0c; keep.push(c) } // clear the "has EXIF / XMP" flags
    else keep.push(b.subarray(i, end))
    i = end
  }
  const n = keep.reduce((a, p) => a + p.length, 12), o = new Uint8Array(n); o.set(b.subarray(0, 12)); new DataView(o.buffer).setUint32(4, n - 8, true)
  let k = 12; for (const p of keep) { o.set(p, k); k += p.length }
  return { bytes: o, found, cut: false }
}

/* ───────────────────────── remove a plain background ───────────────────────── */

function cutOut(d: Uint8ClampedArray, w: number, h: number): { alpha: Float32Array; ref: number[]; share: number } {
  const N = w * h
  // 1. soften camera noise before comparing colours
  const s = new Float32Array(N * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, bl = 0, c = 0
    for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue
      for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const k = (yy * w + xx) * 4; r += d[k]; g += d[k + 1]; bl += d[k + 2]; c++ } }
    const o = (y * w + x) * 3; s[o] = r / c; s[o + 1] = g / c; s[o + 2] = bl / c
  }
  // 2. the background colour = the most common colour around the edges
  const border: number[] = []
  for (let x = 0; x < w; x++) for (const y of [0, 1, h - 2, h - 1]) border.push(y * w + x)
  for (let y = 2; y < h - 2; y++) for (const x of [0, 1, w - 2, w - 1]) border.push(y * w + x)
  const bins = new Map<number, number[]>()
  for (const p of border) { const key = ((s[p * 3] >> 4) << 8) | ((s[p * 3 + 1] >> 4) << 4) | (s[p * 3 + 2] >> 4); (bins.get(key) ?? bins.set(key, []).get(key)!).push(p) }
  let best = 0, bestN = -1
  for (const [k, v] of bins) { let n = 0; for (const [k2, v2] of bins) { const dr = Math.abs((k >> 8) - (k2 >> 8)), dg = Math.abs(((k >> 4) & 15) - ((k2 >> 4) & 15)), db = Math.abs((k & 15) - (k2 & 15)); if (dr <= 1 && dg <= 1 && db <= 1) n += v2.length } if (n > bestN) { bestN = n; best = k } void v }
  const ref = [0, 0, 0]; let rc = 0
  for (const [k2, v2] of bins) { const dr = Math.abs((best >> 8) - (k2 >> 8)), dg = Math.abs(((best >> 4) & 15) - ((k2 >> 4) & 15)), db = Math.abs((best & 15) - (k2 & 15)); if (dr <= 1 && dg <= 1 && db <= 1) for (const p of v2) { ref[0] += s[p * 3]; ref[1] += s[p * 3 + 1]; ref[2] += s[p * 3 + 2]; rc++ } }
  ref[0] /= rc; ref[1] /= rc; ref[2] /= rc
  const dist = (p: number) => Math.hypot(s[p * 3] - ref[0], s[p * 3 + 1] - ref[1], s[p * 3 + 2] - ref[2])
  const near = (a: number, b: number) => Math.hypot(s[a * 3] - s[b * 3], s[a * 3 + 1] - s[b * 3 + 1], s[a * 3 + 2] - s[b * 3 + 2])
  // 3. thresholds from how even the edge colour is
  const bd = border.map(dist).sort((a, b) => a - b), q = (f: number) => bd[Math.min(bd.length - 1, Math.floor(bd.length * f))]
  const tG = Math.min(70, Math.max(28, q(0.5) * 3 + 22))
  const steps: number[] = []; for (let i = 0; i + 1 < border.length; i += 3) steps.push(near(border[i], border[i + 1]))
  steps.sort((a, b) => a - b)
  const tL = Math.min(24, Math.max(6, steps[Math.floor(steps.length * 0.5)] * 3 + 4))
  if (bd.filter((v) => v < 30).length < bd.length * 0.5) throw new ToolError('The background isn’t plain enough to remove here. This tool works on a plain wall or table behind the subject.')
  // 4. flood the background in from the edges, following gentle shading but stopping at the subject
  const bgm = new Uint8Array(N), queue = new Int32Array(N); let qh = 0, qt = 0
  for (const p of border) if (!bgm[p] && dist(p) < tG) { bgm[p] = 1; queue[qt++] = p }
  while (qh < qt) {
    const p = queue[qh++], x = p % w, y = (p - x) / w
    for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
      if (n < 0 || bgm[n]) continue
      if (near(p, n) < tL && dist(n) < tG * 1.6) { bgm[n] = 1; queue[qt++] = n }
    }
  }
  // 4b. pockets of wall colour enclosed by the subject (a handle, the gap under an arm) go too, if big enough to be real
  const seen = new Uint8Array(N), comp: number[] = [], minPocket = Math.max(30, N * 0.002)
  for (let p0 = 0; p0 < N; p0++) {
    if (bgm[p0] || seen[p0] || dist(p0) >= tG * 0.6) continue
    comp.length = 0; seen[p0] = 1; comp.push(p0)
    for (let k = 0; k < comp.length; k++) { const p = comp[k], x = p % w, y = (p - x) / w
      for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (n >= 0 && !seen[n] && !bgm[n] && dist(n) < tG * 0.6 && near(p, n) < tL) { seen[n] = 1; comp.push(n) } }
    if (comp.length >= minPocket) for (const p of comp) bgm[p] = 1
  }
  // 5. tidy specks: a pixel takes the majority of its 3×3 neighbourhood
  const tidy = new Uint8Array(N)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = 0, t = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) { c += bgm[yy * w + xx]; t++ } }
    tidy[y * w + x] = c * 2 > t ? 1 : 0
  }
  let share = 0; for (let i = 0; i < N; i++) share += tidy[i]; share /= N
  // 6. feather the edge: a small blur of the mask, done twice
  let a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = 1 - tidy[i]
  const r = Math.max(1, Math.round(Math.max(w, h) / 900))
  const blur1 = (src: Float32Array, len: number, stride: number, lines: number, step: number) => { // box blur along one axis, edges clamped
    const dst = new Float32Array(N)
    for (let l = 0; l < lines; l++) {
      const o = l * step, at = (k: number) => src[o + Math.min(len - 1, Math.max(0, k)) * stride]
      let acc = 0; for (let k = -r; k <= r; k++) acc += at(k)
      for (let k = 0; k < len; k++) { dst[o + k * stride] = acc / (2 * r + 1); acc += at(k + r + 1) - at(k - r) }
    }
    return dst
  }
  for (let pass = 0; pass < 2; pass++) a = blur1(blur1(a, w, 1, h, w), h, w, w, 1)
  return { alpha: a, ref, share }
}

/* ───────────────────────── reading text out of documents ───────────────────────── */

type Part = { label: string; text: string } // one page / slide / whole file
function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2))
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2))
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, '') } catch { return new TextDecoder('windows-1252').decode(b) }
}
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©' }
const unent = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => { if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m; try { return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) } catch { return m } })
function htmlText(s: string) {
  return unent(s.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|tr|section|article|header|footer|blockquote|pre|table|ul|ol|title)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')).replace(/[ \t\f\v ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
async function unzipSome(f: FileIn, want: (name: string) => boolean) {
  const { unzipSync } = await import('fflate')
  try { return unzipSync(f.bytes, { filter: (x) => want(x.name) && x.originalSize < 200_000_000 }) }
  catch { throw new ToolError(`${f.name} could not be opened. It may be damaged or protected with a password.`) }
}
async function pdfParts(f: FileIn): Promise<Part[]> {
  // same pdf.js copy as the render family; in the app the worker code runs on this thread (see render.ts pdfWorkerHere)
  const P = Promise as unknown as { withResolvers?: () => unknown } // pdf.js 4 needs this; iOS before 17.4 lacks it
  if (!P.withResolvers) P.withResolvers = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
  const here = await (await import('./render')).pdfWorkerHere()
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc && !here) pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  let doc
  try { doc = await pdfjs.getDocument({ data: f.bytes.slice(), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false }).promise }
  catch (e) { throw new ToolError((e as Error)?.name === 'PasswordException' ? `${f.name} is locked with a password. Unlock it first.` : `${f.name} could not be opened. It may be damaged.`) }
  const parts: Part[] = []
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), tc = await page.getTextContent()
      let s = '', lastY: number | null = null, lineH = 12
      for (const it of tc.items) {
        if (!('str' in it)) continue
        const y = it.transform[5], hgt = Math.abs(it.transform[3]) || it.height || lineH
        if (lastY !== null && Math.abs(lastY - y) > hgt * 0.5 && !s.endsWith('\n')) s += '\n'
        if (lastY !== null && Math.abs(lastY - y) > Math.max(hgt, lineH) * 1.7) s += '\n'
        s += it.str; if (it.hasEOL) s += '\n'
        if (it.str.trim()) { lastY = y; lineH = hgt }
      }
      parts.push({ label: `page ${n}`, text: s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() })
      page.cleanup()
    }
  } finally { await doc.destroy() }
  return parts
}
/** Plain text of a document, in pages (PDF), slides (PowerPoint) or one part. */
async function readDoc(f: FileIn): Promise<Part[]> {
  const e = ext(f.name)
  let parts: Part[]
  if (e === 'pdf') parts = await pdfParts(f)
  else if (e === 'docx') {
    const z = await unzipSome(f, (n) => n === 'word/document.xml')
    const xml = z['word/document.xml']; if (!xml) throw new ToolError(`${f.name} is not a Word file this tool can read.`)
    const body = new TextDecoder().decode(xml)
    const paras = body.split(/<\/w:p>/).map((p) => unent(p.replace(/<w:tab\/>/g, '\t').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n').replace(/<w:delText[\s\S]*?<\/w:delText>/g, '').replace(/<(?!\/?w:t[ >])[^>]+>/g, '').replace(/<\/?w:t[^>]*>/g, '')))
    parts = [{ label: '', text: paras.map((p) => p.trim()).filter(Boolean).join('\n\n') }]
  } else if (e === 'pptx') {
    const z = await unzipSome(f, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    const names = Object.keys(z).sort((a, b) => +a.match(/\d+/)![0] - +b.match(/\d+/)![0])
    if (!names.length) throw new ToolError(`${f.name} has no slides this tool can read.`)
    parts = names.map((n, i) => ({ label: `slide ${i + 1}`, text: new TextDecoder().decode(z[n]).split(/<\/a:p>/)
      .map((p) => unent([...p.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => m[1]).join(''))).map((p) => p.trim()).filter(Boolean)
      .map((p) => (/[.!?:;]$/.test(p) ? p : p + '.')).join('\n\n') }))
  } else if (e === 'html' || e === 'htm') parts = [{ label: '', text: htmlText(decodeText(f.bytes)) }]
  else parts = [{ label: '', text: decodeText(f.bytes).replace(/\r\n?/g, '\n') }]
  if (!parts.some((p) => p.text.trim())) throw new ToolError(e === 'pdf' ? `${f.name} has no text to read. It looks like a scan — run Extract text from a photo or OCR first.` : `${f.name} has no text in it.`)
  return parts
}

/* ───────────────────────── words, sentences, ranking ───────────────────────── */

const seg = (g: 'word' | 'sentence') => (typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: g }) : null)
function countWords(s: string) {
  const sg = seg('word'); if (sg) { let n = 0; for (const x of sg.segment(s)) if (x.isWordLike) n++; return n }
  return (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu) ?? []).length
}
/** Sentences of a paragraph (line breaks inside a paragraph are just spaces). */
function sentences(p: string): string[] {
  const t = p.replace(/-\n(?=\p{Ll})/gu, '').replace(/\s+/g, ' ').trim(); if (!t) return []
  const sg = seg('sentence')
  const raw = sg ? [...sg.segment(t)].map((x) => x.segment.trim()) : t.replace(/([.!?…。！？]["'”’)\]]?)\s+(?=[\p{Lu}\p{N}"“'‘(])/gu, '$1\u0001').split('\u0001').map((x) => x.trim())
  // re-join splits after common abbreviations ("Dr. Okafor", "e.g. this")
  const outp: string[] = []
  for (const x of raw.filter(Boolean)) { if (outp.length && /\b(Mr|Mrs|Ms|Dr|Prof|St|vs|etc|e\.g|i\.e|No|Fig|approx)\.$/i.test(outp[outp.length - 1])) outp[outp.length - 1] += ' ' + x; else outp.push(x) }
  return outp
}
const paragraphs = (s: string) => s.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)
const STOP = new Set(('a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves ' +
  'tell me please about there their there\'s what\'s whats does say says said may might must shall much many one two get got make made say like well also us let')
  .split(' '))
function stem(w: string) {
  if (w.length <= 3 || !/^[a-z]+$/.test(w)) return w
  return w.replace(/(ational|tional)$/, 'tion').replace(/(iveness|fulness|ousness)$/, (m) => m.slice(0, -4)).replace(/ies$/, 'y').replace(/(sses)$/, 'ss').replace(/([^s])s$/, '$1')
    .replace(/(ing|ed|ly|ment|ness)$/, (m, _p, off: number) => (off >= 3 ? '' : m)).replace(/e$/, '')
}
const terms = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+(?:[.,][\p{N}]+)*/gu) ?? []).filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem)

type Sent = { text: string; part: string; para: number; idx: number; t: string[] }
function allSentences(parts: Part[]): Sent[] {
  const outp: Sent[] = []; let para = 0
  for (const p of parts) for (const g of paragraphs(p.text)) { for (const s of sentences(g)) outp.push({ text: s, part: p.label, para, idx: outp.length, t: terms(s) }); para++ }
  return outp
}

/** TextRank over TF-IDF sentence vectors: sentences that share the most weight with the rest of the document rank highest. */
function rankSentences(ss: Sent[]) {
  const df = new Map<string, number>(); for (const s of ss) for (const w of new Set(s.t)) df.set(w, (df.get(w) ?? 0) + 1)
  const N = ss.length
  const vec = ss.map((s) => { const tf = new Map<string, number>(); for (const w of s.t) tf.set(w, (tf.get(w) ?? 0) + 1); let norm = 0
    for (const [w, c] of tf) { const v = (1 + Math.log(c)) * Math.log(1 + N / (df.get(w) ?? 1)) * (/^[\d.,]+$/.test(w) ? 0.25 : 1); tf.set(w, v); norm += v * v } return { tf, norm: Math.sqrt(norm) || 1 } })
  const cos = (a: number, b: number) => { const A = vec[a], B = vec[b]; let d = 0; const [s, l] = A.tf.size < B.tf.size ? [A, B] : [B, A]; for (const [w, v] of s.tf) { const u = l.tf.get(w); if (u) d += v * u } return d / (A.norm * B.norm) }
  const W: number[][] = ss.map(() => new Array(N).fill(0)), out = new Array(N).fill(0)
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { const c = cos(i, j); W[i][j] = W[j][i] = c; out[i] += c; out[j] += c }
  let r = new Array(N).fill(1 / N)
  for (let it = 0; it < 40; it++) { const nr = new Array(N).fill(0.15 / N); for (let j = 0; j < N; j++) if (out[j] > 0) for (let i = 0; i < N; i++) if (W[i][j]) nr[i] += (0.85 * r[j] * W[i][j]) / out[j]; r = nr }
  return { score: r, cos }
}

/** BM25 over short passages (a paragraph, or 3 sentences of a long one). */
function passages(parts: Part[]) {
  const ps: { text: string; part: string; t: string[] }[] = []
  for (const p of parts) {
    const gs: string[] = []
    for (const g of paragraphs(p.text)) { const prev = gs[gs.length - 1]; if (prev !== undefined && countWords(prev) <= 8 && !/[.!?]["”’)]?$/.test(prev.replace(/\.$/, '')) ) gs[gs.length - 1] = prev.replace(/[.:]?$/, ':') + ' ' + g; else gs.push(g) }
    for (const g of gs) {
    const ss = sentences(g); if (!ss.length) continue
    if (ss.length <= 4 && countWords(g) <= 140) { ps.push({ text: ss.join(' '), part: p.label, t: terms(g) }); continue }
    for (let i = 0; i < ss.length; i += 2) { const w = ss.slice(i, i + 3); ps.push({ text: w.join(' '), part: p.label, t: terms(w.join(' ')) }); if (i + 3 >= ss.length) break }
  } }
  return ps
}

/* ───────────────────────── Markdown → HTML ───────────────────────── */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const safeUrl = (u: string) => { const x = unent(u).trim(); return !/^[a-z][\w+.-]*:/i.test(x) || /^(https?|mailto|tel):/i.test(x) ? x : '' }
function inline(s: string): string {
  const keep: string[] = [], hold = (h: string) => `\u0000${keep.push(h) - 1}\u0000`
  s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, _t, c: string) => hold(`<code>${esc(c.trim())}</code>`))
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_, c: string) => hold(esc(c)))
  s = s.replace(/<(https?:\/\/[^\s>]+)>/g, (_, u: string) => hold(`<a href="${esc(u)}">${esc(u)}</a>`))
  s = esc(s)
  s = s.replace(/!\[([^\]]*)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;([^&]*)&quot;)?\s*\)/g, (_, a: string, u: string, t?: string) => { const url = safeUrl(u); return url ? hold(`<img src="${esc(url)}" alt="${a}"${t ? ` title="${t}"` : ''}>`) : a })
  s = s.replace(/\[([^\]]+)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;([^&]*)&quot;)?\s*\)/g, (_, a: string, u: string, t?: string) => { const url = safeUrl(u); return url ? `<a href="${esc(url)}"${t ? ` title="${t}"` : ''}>${a}</a>` : a })
  s = s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '<strong>$2</strong>').replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\*)/g, '$1<em>$2</em>').replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<em>$2</em>').replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
  s = s.replace(/ {2,}\n|\\\n/g, '<br>\n')
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => keep[+i])
}
function mdBlocks(lines: string[]): string {
  const html: string[] = []; let i = 0
  const isList = (l: string) => /^ {0,3}([-*+]|\d{1,9}[.)])\s+/.test(l)
  const indentOf = (l: string) => l.match(/^ */)![0].length
  while (i < lines.length) {
    const l = lines[i]
    if (!l.trim()) { i++; continue }
    let m: RegExpMatchArray | null
    if ((m = l.match(/^ {0,3}(`{3,}|~{3,})\s*([\w-]*)/))) { // fenced code
      const fence = m[1], body: string[] = []; i++
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++])
      i++; html.push(`<pre><code${m[2] ? ` class="language-${esc(m[2])}"` : ''}>${esc(body.join('\n'))}</code></pre>`); continue
    }
    if ((m = l.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) { const n = m[1].length; html.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue }
    if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { html.push('<hr>'); i++; continue }
    if (/^ {4}/.test(l) && !isList(l)) { const body: string[] = []; while (i < lines.length && (/^ {4}/.test(lines[i]) || !lines[i].trim())) body.push(lines[i++].slice(4)); html.push(`<pre><code>${esc(body.join('\n').replace(/\n+$/, ''))}</code></pre>`); continue }
    if (/^ {0,3}>/.test(l)) { const body: string[] = []; while (i < lines.length && lines[i].trim() && (/^ {0,3}>/.test(lines[i]) || !isList(lines[i]))) body.push(lines[i++].replace(/^ {0,3}> ?/, '')); html.push(`<blockquote>\n${mdBlocks(body)}\n</blockquote>`); continue }
    if (l.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) { // table
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, '').replace(/\\\|/g, '\u0002').split('|').map((c) => c.replace(/\u0002/g, '|').trim())
      const al = cells(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : ''))
      const td = (tag: string, c: string, k: number) => `<${tag}${al[k] ? ` style="text-align:${al[k]}"` : ''}>${inline(c)}</${tag}>`
      const head = cells(l).map((c, k) => td('th', c, k)).join(''); i += 2; const rows: string[] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(`<tr>${cells(lines[i++]).map((c, k) => td('td', c, k)).join('')}</tr>`)
      html.push(`<table>\n<thead><tr>${head}</tr></thead>\n<tbody>\n${rows.join('\n')}\n</tbody>\n</table>`); continue
    }
    if (isList(l)) {
      const ordered = /^ {0,3}\d/.test(l), base0 = indentOf(l), items: string[][] = []
      const start = ordered ? parseInt(l.trim()) : 1
      while (i < lines.length) {
        const x = lines[i]
        if (x.trim() && indentOf(x) <= base0 + 1 && isList(x) && /^ {0,3}\d/.test(x) === ordered) { items.push([x.replace(/^ *([-*+]|\d{1,9}[.)])\s+/, '')]); i++; continue }
        if (!x.trim()) { if (i + 1 < lines.length && (indentOf(lines[i + 1]) > base0 + 1 || (isList(lines[i + 1]) && indentOf(lines[i + 1]) <= base0 + 1 && /^ {0,3}\d/.test(lines[i + 1]) === ordered))) { items[items.length - 1].push(''); i++; continue } break }
        if (indentOf(x) > base0 + 1) { items[items.length - 1].push(x.replace(new RegExp(`^ {0,${base0 + 4}}`), '')); i++; continue }
        if (!isList(x) && !/^ {0,3}(#|>|```|~~~)/.test(x)) { items[items.length - 1].push(x.trim()); i++; continue }
        break
      }
      const li = items.map((it) => { const inner = mdBlocks(it); const loose = it.includes(''); return `<li>${loose ? inner : inner.replace(/^<p>([\s\S]*?)<\/p>/, '$1')}</li>` })
      html.push(ordered ? `<ol${start !== 1 ? ` start="${start}"` : ''}>\n${li.join('\n')}\n</ol>` : `<ul>\n${li.join('\n')}\n</ul>`); continue
    }
    const body: string[] = []
    while (i < lines.length && lines[i].trim() && !/^ {0,3}(#{1,6}\s|>|```|~~~)/.test(lines[i]) && !/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(lines[i]) && !(body.length && isList(lines[i]))) {
      if (body.length && /^ {0,3}(=+|-+)\s*$/.test(lines[i])) break
      body.push(lines[i++])
    }
    if (i < lines.length && body.length && /^ {0,3}(=+|-+)\s*$/.test(lines[i])) { const n = lines[i].trim()[0] === '=' ? 1 : 2; html.push(`<h${n}>${inline(body.join(' ').trim())}</h${n}>`); i++; continue }
    if (!body.length) { body.push(lines[i++]) }
    html.push(`<p>${inline(body.map((x) => x.replace(/^\s+/, '')).join('\n'))}</p>`)
  }
  return html.join('\n')
}
const PAGE_CSS = `:root{color-scheme:light dark;--fg:#1d1d1f;--bg:#fff;--muted:#6b6b70;--line:#e3e3e6;--code:#f4f4f6;--link:#1a5fd0}
@media (prefers-color-scheme:dark){:root{--fg:#ececef;--bg:#151517;--muted:#a0a0a8;--line:#2e2e33;--code:#212125;--link:#7fb0ff}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:46rem;margin:0 auto;padding:3rem 1.25rem 5rem}h1,h2,h3,h4{line-height:1.25;margin:2em 0 .6em}h1{font-size:2.1em;margin-top:0}h2{font-size:1.55em;border-bottom:1px solid var(--line);padding-bottom:.3em}
p,ul,ol,pre,table,blockquote{margin:0 0 1.1em}a{color:var(--link)}img{max-width:100%;height:auto}code{font:.9em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code);padding:.1em .35em;border-radius:4px}
pre{background:var(--code);padding:1em;border-radius:8px;overflow:auto}pre code{background:none;padding:0}blockquote{margin-left:0;padding-left:1em;border-left:3px solid var(--line);color:var(--muted)}
table{border-collapse:collapse;width:100%;display:block;overflow:auto}th,td{border:1px solid var(--line);padding:.45em .75em;text-align:left}th{background:var(--code)}hr{border:0;border-top:1px solid var(--line);margin:2em 0}li+li{margin-top:.25em}`

/* ───────────────────────── text helpers ───────────────────────── */

const SMALL = new Set('a an the and but or nor for so yet as at by in of on per to via vs with from into onto than'.split(' '))
function titleCase(s: string) {
  const shouty = (s.match(/\p{Lu}/gu)?.length ?? 0) > (s.match(/\p{Ll}/gu)?.length ?? 0)
  return s.split('\n').map((line) => { let first = true
    return line.replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, (w, off: number) => {
      const before = line.slice(0, off), startOfPhrase = first || /[:.!?—–]\s*$/.test(before); first = false
      if (!shouty && w.length > 1 && w === w.toUpperCase() && /\p{Lu}/u.test(w)) return w // keep acronyms like NASA
      if (!shouty && /\p{Ll}\p{Lu}/u.test(w)) return w // keep iPhone, McDonald
      const lw = w.toLocaleLowerCase()
      if (/^(am|pm)$/.test(lw) && /\d\s?$/.test(before)) return w // 8 am stays 8 am
      if (!startOfPhrase && SMALL.has(lw)) return lw
      return lw.charAt(0).toLocaleUpperCase() + lw.slice(1)
    }) }).join('\n')
}
function sentenceCase(s: string) {
  const shouty = (s.match(/\p{Lu}/gu)?.length ?? 0) > (s.match(/\p{Ll}/gu)?.length ?? 0)
  return s.split('\n').map((line) => {
    const ws = line.match(/\p{L}+/gu) ?? [], caps = ws.filter((w) => /^\p{Lu}/u.test(w)).length
    const flatten = shouty || (ws.length >= 3 && caps / ws.length > 0.6) // ALL CAPS or Title Case lines: nothing to keep
    let start = true
    return line.replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*|[.!?…]+/gu, (w) => {
      if (/^[.!?…]+$/.test(w)) { start = true; return w }
      const first = start; start = false
      const lw = w.toLocaleLowerCase()
      if (first) return lw.charAt(0).toLocaleUpperCase() + lw.slice(1)
      if (lw === 'i' || /^i['’]/.test(lw)) return 'I' + lw.slice(1)
      if (!flatten && /\p{Lu}/u.test(w)) return w // names, places, acronyms
      return lw
    })
  }).join('\n')
}
/** Keep the file's own kind for text output (csv stays csv), everything else becomes .txt; keep Windows line endings if it had them. */
function textOut(f: FileIn, suffix: string, s: string, crlf: boolean) {
  const e = TEXTS.includes(ext(f.name)) ? ext(f.name) : 'txt'
  return out(`${base(f.name)} ${suffix}.${e}`, enc(crlf ? s.replace(/\n/g, '\r\n') : s))
}
const hasCrlf = (b: Uint8Array) => { const s = new TextDecoder().decode(b.subarray(0, 4096)); return (s.match(/\r\n/g)?.length ?? 0) > (s.match(/\n/g)?.length ?? 0) / 2 }

/* ───────────────────────── zip reading ───────────────────────── */

const ZIP_CAP = 500 * 1024 * 1024, ZIP_MAX = 5000
type Entry = { name: string; method: number; flags: number; csize: number; usize: number; local: number }
function zipEntries(b: Uint8Array): Entry[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break }
  if (e < 0) throw new ToolError('This is not a ZIP file, or it is damaged.')
  const count = dv.getUint16(e + 10, true), cdOff = dv.getUint32(e + 16, true)
  if (count === 0xffff || cdOff === 0xffffffff) throw new ToolError('This ZIP is too big to open on this device (over 500 MB or 5,000 files).')
  if (count > ZIP_MAX) throw new ToolError(`This ZIP holds ${count.toLocaleString('en')} files. The limit here is 5,000.`)
  const outp: Entry[] = []; let p = cdOff
  const names = new TextDecoder('utf-8'), cp437 = new TextDecoder('ibm866')
  for (let k = 0; k < count; k++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) throw new ToolError('This ZIP file is damaged.')
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true)
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true)
    const raw = b.subarray(p + 46, p + 46 + nl)
    outp.push({ name: flags & 0x800 ? names.decode(raw) : /[\x80-\xff]/.test(latin(raw)) ? (() => { try { return new TextDecoder('utf-8', { fatal: true }).decode(raw) } catch { return cp437.decode(raw) } })() : latin(raw), method, flags, csize, usize, local })
    p += 46 + nl + xl + cl
  }
  return outp
}

/* ───────────────────────── option lists ───────────────────────── */

const FORMAT: Opt = { key: 'format', label: 'Save as', kind: 'select', default: 'jpg', choices: [{ value: 'jpg', label: 'JPG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }] }
const PAGE: Opt = { key: 'page', label: 'Page size', kind: 'select', default: 'image', choices: [{ value: 'image', label: 'Same as each picture' }, { value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }] }

async function imagesToPdf(files: FileIn[], o: Record<string, string | number | boolean>) {
  const { PDFDocument } = await import('@cantoo/pdf-lib')
  const doc = await PDFDocument.create(); let scaled = 0
  for (const f of files) {
    const e = ext(f.name)
    let img
    // JPGs go in untouched (no quality loss) unless they need turning upright or use CMYK colour
    if ((e === 'jpg' || e === 'jpeg') && magic(f.bytes) === 'jpg') {
      const info = stripJpeg(f.bytes); const sof = jpegComponents(f.bytes)
      if (info.found.orientation <= 1 && (sof === 3 || sof === 1)) { try { img = await doc.embedJpg(f.bytes) } catch { img = undefined } }
    } else if (e === 'png' && magic(f.bytes) === 'png') { try { img = await doc.embedPng(f.bytes) } catch { img = undefined } }
    if (!img) {
      const p = await load(f)
      try { if (p.scaled) scaled++; const alpha = hasAlpha(p), c = draw(p, p.w, p.h, undefined, alpha ? undefined : '#fff')
        img = alpha ? await doc.embedPng(await encode(c, 'png')) : await doc.embedJpg(await encode(c, 'jpg', 0.92)); free(c) } finally { p.done() }
    }
    const { width: iw, height: ih } = img
    if (o.page === 'a4' || o.page === 'letter') {
      let [W, H] = o.page === 'a4' ? [595.28, 841.89] : [612, 792]; if (iw > ih) [W, H] = [H, W]
      const m = 28, k = Math.min((W - 2 * m) / iw, (H - 2 * m) / ih), w = iw * k, h = ih * k
      doc.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h })
    } else {
      const k = Math.min(0.75, 14400 / Math.max(iw, ih)) // 96 dpi, within the PDF size limit
      doc.addPage([iw * k, ih * k]).drawImage(img, { x: 0, y: 0, width: iw * k, height: ih * k })
    }
  }
  const pdf = await doc.save()
  return { files: [out(`${many(files)}.pdf`, pdf)], note: `${plural(files.length, 'picture')} → one ${files.length}-page PDF, ${size(pdf.length)}.${scaledNote(scaled)}` }
}
function jpegComponents(b: Uint8Array) {
  let i = 2
  while (i + 9 < b.length && b[i] === 0xff) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return b[i + 9]; i += 2 + ((b[i + 2] << 8) | b[i + 3]) }
  return 0
}

/* ───────────────────────── the tools ───────────────────────── */

export const tools: ToolDef[] = [
  {
    id: 'heic-jpg', accept: HEIC, maxFiles: 20,
    run: async (files) => {
      const { outs, scaled } = await eachImage(files, async (f, p) => { const c = draw(p, p.w, p.h, undefined, '#fff'); const b = await encode(c, 'jpg', 0.92); free(c); return out(`${base(f.name)}.jpg`, b) })
      return { files: outs, note: `${plural(files.length, 'photo')} saved as JPG, ${size(outs.reduce((a, f) => a + f.bytes.length, 0))}.${scaledNote(scaled)}` }
    },
  },
  {
    id: 'img-convert', accept: [...IMG, 'svg'], maxFiles: 20,
    options: [FORMAT, { key: 'width', label: 'Width for SVG pictures (px)', kind: 'number', default: 1024, min: 16, max: 8000, hint: 'Only used for SVG files' }],
    run: async (files, o) => {
      let kind = String(o.format || 'jpg') as 'jpg' | 'png' | 'webp', fell = false
      if (kind === 'webp' && !(await canWebp())) { kind = 'png'; fell = true }
      const outs: FileOut[] = []; let scaled = 0
      for (const f of files) {
        const p = ext(f.name) === 'svg' ? await loadSvg(f, Math.max(16, Math.min(8000, num(o.width, 1024)))) : await load(f)
        try { if (p.scaled) scaled++; const c = draw(p, p.w, p.h, undefined, kind === 'jpg' ? '#fff' : undefined); outs.push(out(`${base(f.name)}.${kind}`, await encode(c, kind, kind === 'png' ? undefined : 0.92))); free(c) } finally { p.done() }
      }
      return { files: uniq(outs), note: `${plural(files.length, 'picture')} saved as ${kind.toUpperCase()}.${fell ? ' This device can’t write WebP, so PNG was used.' : ''}${scaledNote(scaled)}` }
    },
  },
  {
    id: 'img-compress', accept: IMG, maxFiles: 20,
    options: [{ key: 'kb', label: 'Target size (KB)', kind: 'number', default: 200, min: 10, max: 20000, hint: 'Each picture ends up at or under this size' }],
    run: async (files, o) => {
      const target = Math.max(10, num(o.kb, 200)) * 1024
      let before = 0, after = 0, kept = 0, shrunk = 0, missed = 0
      const { outs } = await eachImage(files, async (f, p) => {
        before += f.bytes.length
        if (f.bytes.length <= target) { kept++; after += f.bytes.length; return out(f.name, f.bytes) }
        const e = ext(f.name), webp = await canWebp()
        // JPG for photos; WebP keeps transparency (and stays WebP) where the device can write it
        const fmt: 'jpg' | 'webp' = webp && (e === 'webp' || (e === 'png' && hasAlpha(p))) ? 'webp' : 'jpg'
        let w = p.w, h = p.h, best: Uint8Array | null = null
        for (let round = 0; round < 8 && !best; round++) {
          const c = draw(p, w, h, undefined, fmt === 'jpg' ? '#fff' : undefined)
          let lo = 0.3, hi = 0.95, got: Uint8Array | null = null
          const top = await encode(c, fmt, hi)
          if (top.length <= target) got = top
          else for (let k = 0; k < 7; k++) { const q = (lo + hi) / 2, b = await encode(c, fmt, q); if (b.length <= target) { got = b; lo = q } else hi = q }
          if (!got) { const b = await encode(c, fmt, 0.3); if (b.length <= target) got = b; else { const k = Math.max(0.5, Math.min(0.9, Math.sqrt(target / b.length) * 0.95)); w = Math.max(16, Math.round(w * k)); h = Math.max(16, Math.round(h * k)) } }
          free(c); best = got
          if (w <= 16 || h <= 16) break
        }
        if (!best) { missed++; after += f.bytes.length; return out(f.name, f.bytes) }
        if (w < p.w) shrunk++
        after += best.length
        return out(`${base(f.name)} ${Math.round(best.length / 1024)}KB.${extFor(f, fmt)}`, best)
      })
      let note = `${size(before)} → ${size(after)}`
      if (files.length > 1) note = `${plural(files.length, 'picture')}: ${note}`
      if (kept === files.length) note = `Already ${files.length > 1 ? 'all ' : ''}under ${size(target)}, so ${files.length > 1 ? 'they were' : 'it was'} kept as is.`
      else { if (kept) note += `; ${kept} already small enough, kept as is`; if (shrunk) note += `; ${shrunk === 1 && files.length === 1 ? 'the picture was' : `${shrunk} pictures were`} also made smaller in pixels to fit`; note += '.' }
      if (missed) note += ` ${plural(missed, 'picture')} couldn't get under ${size(target)} and ${missed === 1 ? 'was' : 'were'} kept as is.`
      return { files: outs, note }
    },
  },
  {
    id: 'img-resize', accept: IMG, maxFiles: 20,
    options: [
      { key: 'preset', label: 'Quick size', kind: 'select', default: '', choices: [{ value: '', label: 'Use width and height below' }, ...[640, 1080, 1280, 1920, 2560, 3840].map((n) => ({ value: String(n), label: `Longest side ${n} px` }))] },
      { key: 'width', label: 'Width (px)', kind: 'number', min: 1, max: 16000 },
      { key: 'height', label: 'Height (px)', kind: 'number', min: 1, max: 16000 },
      { key: 'keep', label: 'Keep proportions', kind: 'toggle', default: true },
    ],
    run: async (files, o) => {
      const preset = num(o.preset, 0), W = num(o.width, 0), H = num(o.height, 0), keep = o.keep !== false && o.keep !== 'false'
      if (!preset && W <= 0 && H <= 0) throw new ToolError('Enter a width or a height, or pick a quick size.')
      const { outs, scaled } = await eachImage(files, async (f, p) => {
        let w: number, h: number
        if (preset) { const k = preset / Math.max(p.w, p.h); w = p.w * k; h = p.h * k }
        else if (W > 0 && H > 0) { if (keep) { const k = Math.min(W / p.w, H / p.h); w = p.w * k; h = p.h * k } else { w = W; h = H } }
        else if (W > 0) { w = W; h = keep ? (p.h * W) / p.w : p.h } else { h = H; w = keep ? (p.w * H) / p.h : p.w }
        const fit = fitDevice(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
        const kind = await keepFormat(f, p), c = draw(p, fit.w, fit.h, undefined, kind === 'jpg' ? '#fff' : undefined)
        const b = await encode(c, kind, 0.92); free(c)
        return out(`${base(f.name)} ${fit.w}x${fit.h}.${extFor(f, kind)}`, b)
      })
      const sizes = [...new Set(outs.map((f) => f.name.match(/ (\d+x\d+)\.\w+$/)?.[1]))]
      return { files: outs, note: `${plural(files.length, 'picture')} resized to ${sizes.length === 1 && sizes[0] ? sizes[0].replace('x', ' × ') + ' px' : 'fit'}.${scaledNote(scaled)}` }
    },
  },
  {
    id: 'img-crop', accept: IMG, maxFiles: 20,
    options: [{ key: 'ratio', label: 'Shape', kind: 'select', default: '1:1', choices: [
      { value: '1:1', label: 'Square 1:1' }, { value: '4:5', label: 'Portrait 4:5' }, { value: '3:4', label: 'Portrait 3:4' }, { value: '9:16', label: 'Tall 9:16' },
      { value: '4:3', label: 'Landscape 4:3' }, { value: '16:9', label: 'Wide 16:9' }, { value: 'passport', label: 'Passport photo 35 × 45 mm' }] }],
    run: async (files, o) => {
      const r = String(o.ratio || '1:1'), passport = r === 'passport'
      const [a, b] = passport ? [35, 45] : r.split(':').map(Number)
      if (!(a > 0 && b > 0)) throw new ToolError('Pick a shape to crop to.')
      const { outs, scaled } = await eachImage(files, async (f, p) => {
        let cw = p.w, ch = Math.round((p.w * b) / a)
        if (ch > p.h) { ch = p.h; cw = Math.round((p.h * a) / b) }
        const sx = Math.round((p.w - cw) / 2), sy = Math.round((p.h - ch) / 2)
        // a passport photo is printed: 35 × 45 mm at 300 dpi = 413 × 531 px
        const tw = passport ? Math.min(cw, 413) : cw, th = passport ? Math.round((tw * 45) / 35) : ch
        const kind = passport ? 'jpg' : await keepFormat(f, p), c = draw(p, tw, th, [sx, sy, cw, ch], kind === 'jpg' ? '#fff' : undefined)
        let bytes = await encode(c, kind, 0.92); free(c)
        if (passport && bytes[2] === 0xff && bytes[3] === 0xe0 && latin(bytes.subarray(6, 11)) === 'JFIF\0') { bytes = bytes.slice(); bytes[13] = 1; bytes[14] = 300 >> 8; bytes[15] = 300 & 255; bytes[16] = 300 >> 8; bytes[17] = 300 & 255 }
        return out(`${base(f.name)} ${passport ? 'passport' : r.replace(':', 'x')}.${extFor(f, kind)}`, bytes)
      })
      return { files: outs, note: passport ? `Cropped from the centre to 35 × 45 mm (413 × 531 px at 300 dpi). Check the face is centred before printing.${scaledNote(scaled)}` : `${plural(files.length, 'picture')} cropped from the centre to ${r}.${scaledNote(scaled)}` }
    },
  },
  {
    id: 'img-rotate', accept: IMG, maxFiles: 20,
    options: [{ key: 'turn', label: 'Turn', kind: 'select', default: 'right', choices: [
      { value: 'right', label: '90° right' }, { value: 'left', label: '90° left' }, { value: '180', label: '180°' }, { value: 'flip', label: 'Flip left to right' }, { value: 'flipv', label: 'Flip upside down' }] }],
    run: async (files, o) => {
      const t = String(o.turn || 'right'), side = t === 'right' || t === 'left'
      const { outs, scaled } = await eachImage(files, async (f, p) => {
        const kind = await keepFormat(f, p), W = side ? p.h : p.w, H = side ? p.w : p.h
        const c = canvas(W, H), x = ctx2d(c)
        if (kind === 'jpg') { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H) }
        if (t === 'right') { x.translate(W, 0); x.rotate(Math.PI / 2) } else if (t === 'left') { x.translate(0, H); x.rotate(-Math.PI / 2) }
        else if (t === '180') { x.translate(W, H); x.rotate(Math.PI) } else if (t === 'flip') { x.translate(W, 0); x.scale(-1, 1) } else { x.translate(0, H); x.scale(1, -1) }
        x.drawImage(p.src, 0, 0, p.w, p.h)
        const b = await encode(c, kind, 0.95); free(c)
        return out(`${base(f.name)} ${side || t === '180' ? 'rotated' : 'flipped'}.${extFor(f, kind)}`, b)
      })
      const what = { right: 'turned 90° right', left: 'turned 90° left', 180: 'turned upside down', flip: 'flipped left to right', flipv: 'flipped upside down' }[t] ?? 'turned'
      return { files: outs, note: `${plural(files.length, 'picture')} ${what}.${scaledNote(scaled)}` }
    },
  },
  {
    id: 'img-gps', accept: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'], maxFiles: 20,
    run: async (files) => {
      const outs: FileOut[] = []; let gps = 0, other = 0, heic = 0, cut = 0
      for (const f of files) {
        const e = ext(f.name), m = magic(f.bytes)
        if (HEIC.includes(e) || isHeic(f.bytes)) { // re-saving drops every hidden detail
          const p = await load(f); try { const c = draw(p, p.w, p.h, undefined, '#fff'); outs.push(out(`${base(f.name)}.jpg`, await encode(c, 'jpg', 0.92))); free(c) } finally { p.done() }
          heic++; continue
        }
        if (!m) throw new ToolError(`${f.name} is not a JPG, PNG or WebP picture.`)
        const r = m === 'jpg' ? stripJpeg(f.bytes) : m === 'png' ? stripPng(f.bytes) : stripWebp(f.bytes)
        if (r.found.gps) gps++; if (r.found.other.size) other++; if (r.cut) cut++
        outs.push(out(f.name, r.bytes))
      }
      const n = files.length - heic
      let note = n === 0 ? '' : gps ? `Removed location data from ${n === 1 ? 'the photo' : gps === n ? `all ${n} photos` : `${gps} of ${n} photos`}, plus camera and date details.` : other ? 'No location data found. Removed other hidden details (camera, date, notes).' : 'No location data found, and no other hidden details to remove.'
      if (n && (gps || other)) note += ' The picture itself was not re-saved, so quality is unchanged.'
      if (cut) note += ' Extra embedded images (depth or HDR maps) were dropped too.'
      if (heic) note = `${note} ${plural(heic, 'HEIC photo')} saved as JPG with no location or other hidden details.`.trim()
      return { files: uniq(outs), note }
    },
  },
  {
    id: 'remove-bg', accept: IMG, maxFiles: 10,
    options: [{ key: 'fill', label: 'Background', kind: 'select', default: 'none', choices: [{ value: 'none', label: 'Transparent (PNG)' }, { value: 'white', label: 'White (JPG)' }] }],
    run: async (files, o) => {
      const white = o.fill === 'white', shares: number[] = []
      const { outs, scaled } = await eachImage(files, async (f, p) => {
        // find the background on a smaller copy, then apply the soft mask to the full picture
        const k = Math.min(1, Math.sqrt(1_500_000 / (p.w * p.h))), sw = Math.max(8, Math.round(p.w * k)), sh = Math.max(8, Math.round(p.h * k))
        const sc = draw(p, sw, sh), sd = ctx2d(sc, { willReadFrequently: true }).getImageData(0, 0, sw, sh).data; free(sc)
        const { alpha, ref, share } = cutOut(sd, sw, sh)
        if (share < 0.03) throw new ToolError(`No plain background found around the edges of ${f.name}.`)
        if (share > 0.97) throw new ToolError(`${f.name} looks like a plain picture with no clear subject to keep.`)
        shares.push(share)
        const c = draw(p, p.w, p.h), x = ctx2d(c, { willReadFrequently: true }), img = x.getImageData(0, 0, p.w, p.h), d = img.data
        const fx = sw / p.w, fy = sh / p.h
        for (let y = 0; y < p.h; y++) {
          const yy = Math.min(sh - 1, Math.max(0, (y + 0.5) * fy - 0.5)), y0 = Math.floor(yy), y1 = Math.min(sh - 1, y0 + 1), ty = yy - y0
          for (let xq = 0; xq < p.w; xq++) {
            const xx = Math.min(sw - 1, Math.max(0, (xq + 0.5) * fx - 0.5)), x0 = Math.floor(xx), x1 = Math.min(sw - 1, x0 + 1), tx = xx - x0
            const a = (alpha[y0 * sw + x0] * (1 - tx) + alpha[y0 * sw + x1] * tx) * (1 - ty) + (alpha[y1 * sw + x0] * (1 - tx) + alpha[y1 * sw + x1] * tx) * ty
            const i = (y * p.w + xq) * 4
            if (a > 0.02 && a < 0.98) for (let ch = 0; ch < 3; ch++) d[i + ch] = (d[i + ch] - (1 - a) * ref[ch]) / a // take the wall colour out of the soft edge
            if (white) { for (let ch = 0; ch < 3; ch++) d[i + ch] = d[i + ch] * a + 255 * (1 - a); d[i + 3] = 255 } else d[i + 3] = Math.round(d[i + 3] * Math.min(1, Math.max(0, a)))
          }
        }
        x.putImageData(img, 0, 0)
        const b = await encode(c, white ? 'jpg' : 'png', 0.92); free(c)
        return out(`${base(f.name)} no background.${white ? 'jpg' : 'png'}`, b)
      })
      const pct = Math.round((shares.reduce((a, s) => a + s, 0) / shares.length) * 100)
      return { files: outs, note: `Plain-background remover: took out ${pct}% of the picture as background. Best for products or ID photos against a plain wall; shadows stay.${scaledNote(scaled)}` }
    },
  },
  { id: 'img-pdf', accept: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif'], maxFiles: 50, options: [PAGE], run: imagesToPdf },
  { id: 'heic-pdf', accept: HEIC, maxFiles: 50, options: [PAGE], run: imagesToPdf },
  {
    id: 'zip-create', accept: ANY, maxFiles: 100,
    run: async (files) => {
      const { zipSync } = await import('fflate')
      const names = uniq(files.map((f) => out(f.name.replace(/[\\/:*?"<>|]/g, '_'), f.bytes)))
      const stored = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif', 'avif', 'zip', '7z', 'rar', 'gz', 'mp3', 'm4a', 'mp4', 'mov', 'webm', 'docx', 'xlsx', 'pptx', 'epub', 'odt', 'ods', 'odp'])
      const z = zipSync(Object.fromEntries(names.map((f) => [f.name, [f.bytes, { level: stored.has(ext(f.name)) ? 0 : 6 }]])) as Parameters<typeof zipSync>[0])
      const total = files.reduce((a, f) => a + f.bytes.length, 0)
      return { files: [out(`${many(files)}.zip`, z)], note: `${plural(files.length, 'file')} in one ZIP: ${size(total)} → ${size(z.length)}.` }
    },
  },
  {
    id: 'zip-extract', accept: ['zip'],
    run: async ([f]) => {
      const { Inflate } = await import('fflate')
      const list = zipEntries(f.bytes).filter((e) => !e.name.endsWith('/') && !/(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i.test(e.name))
      if (!list.length) throw new ToolError('This ZIP has no files in it.')
      if (list.some((e) => e.flags & 1)) throw new ToolError('This ZIP is locked with a password. Opening locked ZIPs isn’t supported here.')
      const declared = list.reduce((a, e) => a + e.usize, 0)
      if (declared > ZIP_CAP || list.some((e) => e.usize === 0xffffffff)) throw new ToolError(`This ZIP unpacks to ${size(declared)}. The limit here is 500 MB.`)
      const dv = new DataView(f.bytes.buffer, f.bytes.byteOffset, f.bytes.byteLength), outs: FileOut[] = []; let total = 0
      for (const e of list) {
        if (e.local + 30 > f.bytes.length || dv.getUint32(e.local, true) !== 0x04034b50) throw new ToolError('This ZIP file is damaged.')
        const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true), data = f.bytes.subarray(start, start + e.csize)
        let bytes: Uint8Array
        if (e.method === 0) bytes = data.slice()
        else if (e.method === 8) {
          const chunks: Uint8Array[] = []; let got = 0
          const inf = new Inflate((c) => { got += c.length; total += c.length; if (total > ZIP_CAP) throw new ToolError('This ZIP unpacks to more than 500 MB, the limit here.'); chunks.push(c) })
          try { for (let i = 0; i < data.length; i += 16384) inf.push(data.subarray(i, i + 16384), i + 16384 >= data.length); if (!data.length) inf.push(new Uint8Array(0), true) }
          catch (x) { if (x instanceof ToolError) throw x; throw new ToolError(`${e.name} inside the ZIP is damaged.`) }
          bytes = new Uint8Array(got); let k = 0; for (const c of chunks) { bytes.set(c, k); k += c.length }
        } else throw new ToolError(`${e.name} uses a kind of compression this tool can’t open (only standard ZIPs work).`)
        if (e.method === 0) { total += bytes.length; if (total > ZIP_CAP) throw new ToolError('This ZIP unpacks to more than 500 MB, the limit here.') }
        const leaf = e.name.split('/').pop()!.replace(/[\\:*?"<>|]/g, '_') || 'file'
        outs.push(out(leaf, bytes))
      }
      const folders = new Set(list.map((e) => e.name.split('/').slice(0, -1).join('/')).filter(Boolean))
      return { files: uniq(outs), note: `${plural(outs.length, 'file')} taken out, ${size(total)}${folders.size ? `; files from ${plural(folders.size, 'folder')} are listed together` : ''}.` }
    },
  },
  {
    id: 'batch-rename', accept: ANY, maxFiles: 200,
    options: [
      { key: 'pattern', label: 'New name', kind: 'text', default: 'File {n}', hint: '{n} = 1, 2, 3 · {name} = the old name · {date} = today' },
      { key: 'start', label: 'Start at', kind: 'number', default: 1, min: 0 },
      { key: 'pad', label: 'Numbers', kind: 'select', default: '1', choices: [{ value: '1', label: '1, 2, 3' }, { value: '2', label: '01, 02, 03' }, { value: '3', label: '001, 002, 003' }] },
    ],
    run: async (files, o) => {
      let pattern = String(o.pattern ?? '').trim()
      if (!pattern) throw new ToolError('Write the new name, like “Invoice {n}”.')
      if (files.length > 1 && !/\{n\}/i.test(pattern) && !/\{name\}/i.test(pattern)) pattern += ' {n}'
      const start = Math.max(0, Math.floor(num(o.start, 1))), pad = Math.max(1, Math.min(6, num(o.pad, 1)))
      const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const outs = files.map((f, i) => {
        const nm = pattern.replace(/\{n\}/gi, String(start + i).padStart(pad, '0')).replace(/\{name\}/gi, base(f.name)).replace(/\{date\}/gi, today)
          .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '')
        if (!nm) throw new ToolError('That name leaves nothing once unsafe characters are removed. Try another.')
        return { name: ext(f.name) ? `${nm}.${ext(f.name)}` : nm, type: f.type || out(f.name, f.bytes).type, bytes: f.bytes }
      })
      const u = uniq(outs)
      return { files: u, note: `${plural(files.length, 'file')} renamed: ${u[0].name}${u.length > 1 ? ` … ${u[u.length - 1].name}` : ''}.` }
    },
  },
  {
    id: 'word-count', accept: DOCS,
    run: async ([f]) => {
      const parts = await readDoc(f), all = parts.map((p) => p.text).join('\n\n')
      const words = countWords(all), chars = [...all.replace(/\n/g, '')].length, noSpace = [...all.replace(/\s/g, '')].length
      const paras = paragraphs(all), sents = paras.reduce((a, p) => a + sentences(p).filter((s) => /[\p{L}\p{N}]/u.test(s)).length, 0)
      const mins = (wpm: number) => { const m = words / wpm; return m < 1 ? 'under a minute' : `about ${Math.round(m)} min` }
      const lines = [`Words: ${words.toLocaleString('en')}`, `Characters: ${chars.toLocaleString('en')} (${noSpace.toLocaleString('en')} without spaces)`,
        `Sentences: ${sents.toLocaleString('en')}`, `Paragraphs: ${paras.length.toLocaleString('en')}`]
      if (ext(f.name) === 'pdf') lines.push(`Pages: ${parts.length}`); if (ext(f.name) === 'pptx') lines.push(`Slides: ${parts.length}`)
      lines.push(`Reading time: ${mins(238)}`, `Speaking time: ${mins(140)}`)
      return { files: [], text: lines.join('\n'), note: `${plural(words, 'word')} in ${f.name}.` }
    },
  },
  {
    id: 'change-case', accept: [...TEXTS, 'docx', 'pdf', 'html', 'htm'],
    options: [{ key: 'case', label: 'Change to', kind: 'select', default: 'upper', choices: [{ value: 'upper', label: 'UPPER CASE' }, { value: 'lower', label: 'lower case' }, { value: 'sentence', label: 'Sentence case' }, { value: 'title', label: 'Title Case' }] }],
    run: async ([f], o) => {
      const s = (await readDoc(f)).map((p) => p.text).join('\n\n'), c = String(o.case || 'upper')
      const r = c === 'lower' ? s.toLocaleLowerCase() : c === 'sentence' ? sentenceCase(s) : c === 'title' ? titleCase(s) : s.toLocaleUpperCase()
      const label = { upper: 'UPPER', lower: 'lower', sentence: 'Sentence case', title: 'Title Case' }[c] ?? c
      return { files: [textOut(f, label, r, hasCrlf(f.bytes))], note: `Changed to ${label}${r === s ? ' (it already was)' : ''}.` }
    },
  },
  {
    id: 'dedupe-lines', accept: TEXTS,
    options: [{ key: 'ignoreCase', label: 'Ignore upper and lower case', kind: 'toggle', default: false }, { key: 'trim', label: 'Ignore spaces at the start and end', kind: 'toggle', default: true }],
    run: async ([f], o) => {
      const ic = o.ignoreCase === true || o.ignoreCase === 'true', tr = o.trim !== false && o.trim !== 'false'
      const lines = decodeText(f.bytes).replace(/\r\n?/g, '\n').split('\n'), seen = new Set<string>(), keep: string[] = []; let gone = 0
      const trailing = lines.length > 1 && lines[lines.length - 1] === '' ? lines.pop() : undefined
      for (const l of lines) {
        if (!l.trim()) { keep.push(l); continue }
        let k = tr ? l.trim().replace(/\s+/g, ' ') : l; if (ic) k = k.toLocaleLowerCase()
        if (seen.has(k)) { gone++; continue } seen.add(k); keep.push(tr ? l.trim() : l)
      }
      if (trailing !== undefined) keep.push('')
      return { files: [textOut(f, 'no duplicates', keep.join('\n'), hasCrlf(f.bytes))], note: gone ? `Removed ${plural(gone, 'repeated line')}; ${plural(seen.size, 'unique line')} kept.` : 'No repeated lines found.' }
    },
  },
  {
    id: 'line-breaks', accept: TEXTS,
    run: async ([f]) => {
      const s = decodeText(f.bytes).replace(/\r\n?/g, '\n')
      const listy = /^\s*([-*•–·]|\d{1,3}[.)]|[a-z][.)])\s+/i
      let joined = 0
      const paras = s.split(/\n\s*\n/).map((block) => {
        const lines = block.split('\n').map((l) => l.replace(/[ \t]+$/, '')).filter((l) => l.trim())
        const outp: string[] = []
        for (const l of lines) {
          const prev = outp[outp.length - 1]
          if (prev !== undefined && !listy.test(l) && !/[:]$/.test(prev) && !(listy.test(prev) && /^\s/.test(l) === false && /^\p{Lu}/u.test(l.trim()))) {
            joined++
            outp[outp.length - 1] = /\p{L}-$/u.test(prev) && /^\p{Ll}/u.test(l.trim()) ? prev.slice(0, -1) + l.trim() : prev.replace(/\s+$/, '') + ' ' + l.trim()
          } else outp.push(listy.test(l) ? l.trim() : l.trim())
        }
        return outp.join('\n')
      }).filter(Boolean)
      const r = paras.join('\n\n') + '\n'
      return { files: [textOut(f, 'clean', r, hasCrlf(f.bytes))], note: joined ? `Joined ${plural(joined, 'broken line')} into ${plural(paras.length, 'paragraph')}; extra blank lines removed.` : `No broken lines found; ${plural(paras.length, 'paragraph')} kept, extra blank lines removed.` }
    },
  },
  {
    id: 'md-html', accept: ['md', 'markdown', 'txt'],
    run: async ([f]) => {
      const md = decodeText(f.bytes).replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
      const body = mdBlocks(md.split('\n'))
      const title = md.match(/^ {0,3}#\s+(.+?)\s*#*$/m)?.[1]?.replace(/[*_`[\]]/g, '') ?? base(f.name)
      const html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<style>\n${PAGE_CSS}\n</style>\n</head>\n<body>\n<main>\n${body}\n</main>\n</body>\n</html>\n`
      return { files: [out(`${base(f.name)}.html`, enc(html))], note: `Made a web page from ${f.name}, ${size(html.length)}.` }
    },
  },
  {
    id: 'summarize', accept: DOCS,
    options: [{ key: 'length', label: 'Length', kind: 'select', default: 'medium', choices: [{ value: 'short', label: 'Short (3 points)' }, { value: 'medium', label: 'Medium (6 points)' }, { value: 'long', label: 'Long (10 points)' }] }],
    run: async ([f], o) => {
      const parts = await readDoc(f)
      let ss = allSentences(parts).filter((s) => s.t.length >= 3 && countWords(s.text) >= 6 && /[.!?…。！？"”’)]$/.test(s.text))
      if (ss.length > 1500) ss = ss.filter((_, i) => i % Math.ceil(ss.length / 1500) === 0) // keep big books quick on phones
      if (ss.length < 2) throw new ToolError(`${f.name} is too short to summarize — it has fewer than two full sentences.`)
      const want = { short: 3, medium: 6, long: 10 }[String(o.length)] ?? 6
      const n = Math.min(want, Math.max(2, Math.ceil(ss.length * 0.4)))
      const { score, cos } = rankSentences(ss)
      const lead = (i: number) => 1 + 0.25 * Math.max(0, 1 - i / Math.max(4, ss.length * 0.1)) // a slight nudge to the opening, where points are usually stated
      const full = (i: number) => 1 - Math.exp(-ss[i].t.length / 6) // very short sentences say little on their own
      const order = ss.map((_, i) => i).sort((a, b) => score[b] * lead(b) * full(b) - score[a] * lead(a) * full(a))
      const pick: number[] = []
      for (const i of order) { if (pick.length >= n) break; if (pick.every((j) => cos(i, j) < 0.5)) pick.push(i) }
      pick.sort((a, b) => a - b)
      const multi = new Set(parts.map((p) => p.label)).size > 1
      const bullets = pick.map((i) => `• ${ss[i].text}${multi && ss[i].part ? ` (${ss[i].part})` : ''}`)
      const text = bullets.join('\n\n')
      return { files: [out(`${base(f.name)} summary.txt`, enc(`Key sentences from ${f.name}\n\n${text}\n`))], text, note: `Key sentences picked from your document (${pick.length} of ${ss.length}).` }
    },
  },
  {
    id: 'chat', accept: DOCS,
    options: [{ key: 'question', label: 'Your question', kind: 'text', required: true, hint: 'For example: When is the rent due?' }],
    run: async ([f], o) => {
      const qs = String(o.question ?? '').trim()
      if (!qs) throw new ToolError('Type a question about the document.')
      const q = [...new Set(terms(qs))]
      if (!q.length) throw new ToolError('Ask with a few specific words, like “When is the rent due?”')
      const parts = await readDoc(f), ps = passages(parts)
      if (!ps.length) throw new ToolError(`${f.name} has no text to search.`)
      const N = ps.length, avg = ps.reduce((a, p) => a + p.t.length, 0) / N, df = new Map<string, number>()
      for (const p of ps) for (const w of new Set(p.t)) df.set(w, (df.get(w) ?? 0) + 1)
      const idf = (w: string) => Math.log(1 + (N - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5))
      const qWeight = q.reduce((a, w) => a + idf(w), 0)
      const scored = ps.map((p, i) => {
        const tf = new Map<string, number>(); for (const w of p.t) tf.set(w, (tf.get(w) ?? 0) + 1)
        let s = 0, hit = 0
        for (const w of q) { const c = tf.get(w) ?? 0; if (!c) continue; hit += idf(w); s += (idf(w) * c * 2.2) / (c + 1.2 * (0.25 + 0.75 * p.t.length / avg)) }
        return { i, s, cover: hit / qWeight }
      }).filter((x) => x.s > 0 && x.cover >= (q.length >= 3 ? 0.3 : 0.25)).sort((a, b) => b.s - a.s)
      if (!scored.length) return { files: [], text: `Nothing in ${f.name} seems to answer “${qs}”. Try other words, or words the document itself would use.`, note: 'Answers are passages found in your document.' }
      const best = scored[0].s, chosen: typeof scored = []
      const words = (i: number) => new Set(ps[i].t.filter((w) => !/^[\d.,]+$/.test(w)))
      const same = (i: number, j: number) => { const A = words(i), B = words(j); let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(1, Math.min(A.size, B.size)) > 0.8 }
      for (const x of scored) { if (chosen.length >= 3 || x.s < best * 0.6) break; if (chosen.every((c) => (Math.abs(c.i - x.i) > 1 || ps[c.i].part !== ps[x.i].part) && !same(c.i, x.i))) chosen.push(x) }
      const where = (p: { part: string }) => (p.part ? ` (${p.part})` : '')
      const text = chosen.map((c, k) => `${k === 0 ? 'Best match' : 'Also relevant'}${where(ps[c.i])}:\n“${ps[c.i].text}”`).join('\n\n')
      return { files: [], text, note: 'Answers are passages found in your document.' }
    },
  },
]
