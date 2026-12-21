// Previews of any file a tool makes, for the result screen and Recents: pictures of the first pages for PDFs and
// Office files, the picture itself for images, the opening text for text files, and the contents of a ZIP.
// Everything is drawn on this device, like the tools themselves.
import type { FileIn } from './types'
import { ENGINE } from './index'
import { pdfThumbs } from './render'

export type Preview = {
  kind: 'pages' | 'image' | 'text' | 'list' | 'none'
  pages: Uint8Array[] // JPG pictures: the first pages, or the image itself
  count: number // pages in the whole file (or files in a ZIP); 0 when it has none
  text?: string // the opening of a text file
  items?: string[] // what a ZIP holds
  why?: string // when there is no picture, a short reason, e.g. "Locked with a password"
}
const ext = (n: string) => (n.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase()
const IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg', 'heic', 'heif', 'ico']
const TEXT = ['txt', 'text', 'log', 'md', 'csv', 'tsv', 'json', 'xml', 'srt', 'vtt']
const TO_PDF = ['word-pdf', 'excel-pdf', 'ppt-pdf', 'html-pdf', 'epub-pdf'] // Office and web files are previewed as the PDF they would make
const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', ico: 'image/x-icon' }

async function imageThumb(bytes: Uint8Array, type: string, width: number): Promise<Uint8Array> {
  const blob = new Blob([bytes as BlobPart], { type })
  let src: CanvasImageSource, w: number, h: number
  try { const b = await createImageBitmap(blob); src = b; w = b.width; h = b.height }
  catch { // SVG, and browsers that can't make a bitmap from this type
    const url = URL.createObjectURL(blob)
    try { const im = new Image(); im.src = url; await im.decode(); src = im; w = im.naturalWidth || width; h = im.naturalHeight || width } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
  }
  const k = Math.min(1, width / Math.max(w, 1)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k))
  const c = document.createElement('canvas'); c.width = cw; c.height = ch
  const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); ctx.drawImage(src, 0, 0, cw, ch)
  const out = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.82))
  c.width = 0; c.height = 0
  return new Uint8Array(await out.arrayBuffer())
}

/** A preview of one file: up to `max` page pictures, `width` pixels wide. Never throws: a file it can't draw gets kind 'none'. */
export async function previewOf(f: FileIn, max = 8, width = 720): Promise<Preview> {
  const e = ext(f.name), none = (why?: string): Preview => ({ kind: 'none', pages: [], count: 0, why })
  try {
    if (e === 'pdf') { const t = await pdfThumbs(f, max, width); return { kind: 'pages', ...t } }
    if (IMAGE.includes(e)) return { kind: 'image', pages: [await imageThumb(f.bytes, f.type || MIME[e] || 'image/jpeg', width)], count: 1 }
    if (TEXT.includes(e)) {
      const s = new TextDecoder().decode(f.bytes.subarray(0, 6000)).replace(/\r\n?/g, '\n')
      return { kind: 'text', pages: [], count: 0, text: s.length > 1500 ? s.slice(0, 1500).replace(/\s+\S*$/, '') + ' …' : s }
    }
    const maker = TO_PDF.map((id) => ENGINE[id]).find((t) => t?.accept.includes(e))
    if (maker) {
      const r = await maker.run([f], Object.fromEntries((maker.options ?? []).map((o) => [o.key, o.default ?? ''])))
      const pdf = r.files.find((x) => x.type === 'application/pdf'); if (!pdf) return none()
      return { kind: 'pages', ...(await pdfThumbs(pdf, max, width)) }
    }
    if (e === 'zip') {
      const { unzipSync } = await import('fflate')
      const names: string[] = []
      const want = (n: string) => IMAGE.includes(ext(n)) || ext(n) === 'pdf'
      let picked = 0
      const got = unzipSync(f.bytes, { filter: (x) => { if (!x.name.endsWith('/')) names.push(x.name); return want(x.name) && picked++ < max && x.originalSize < 50_000_000 } })
      const pages: Uint8Array[] = []
      for (const [n, b] of Object.entries(got)) {
        if (pages.length >= max) break
        try { if (ext(n) === 'pdf') pages.push(...(await pdfThumbs({ name: n, type: 'application/pdf', bytes: b }, 1, width)).pages); else pages.push(await imageThumb(b, MIME[ext(n)] || 'image/jpeg', width)) } catch { /* skip that one */ }
      }
      return { kind: pages.length ? 'pages' : 'list', pages, count: names.length, items: names.slice(0, 50) }
    }
    return none()
  } catch (x) {
    const m = x instanceof Error ? x.message : ''
    return none(/password/i.test(m) ? 'Locked with a password' : undefined)
  }
}
