import { probe, type Probe } from '../data'
import { drawDocument } from '../three/paper'
import { samplePage, toJpeg } from './doc'

// Read a dropped file in the browser, without uploading it: what probe() finds,
// plus real page thumbnails (PDFs and photos), the page size, whether a PDF has
// a text layer, and image dimensions. Everything degrades to probe() alone.

export type Reading = Probe & {
  thumbs: string[] // data URLs, first pages or the photo itself
  pageSize?: 'A4' | 'Letter' | 'Other'
  hasText?: boolean
  width?: number
  height?: number
}

let pdfjs: typeof import('pdfjs-dist') | null = null
async function pdf() {
  if (pdfjs) return pdfjs
  const lib = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  lib.GlobalWorkerOptions.workerSrc = worker
  pdfjs = lib
  return lib
}

export async function read(file: File): Promise<Reading> {
  const p = await probe(file)
  const r: Reading = { ...p, thumbs: [] }
  try {
    if (p.kind === 'pdf' && !p.locked) {
      const lib = await pdf()
      const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise
      r.pages = doc.numPages
      const first = await doc.getPage(1)
      const vp = first.getViewport({ scale: 1 })
      const mm = (pt: number) => (pt / 72) * 25.4
      const [w, h] = [mm(Math.min(vp.width, vp.height)), mm(Math.max(vp.width, vp.height))]
      r.pageSize = Math.abs(w - 210) < 4 && Math.abs(h - 297) < 4 ? 'A4' : Math.abs(w - 215.9) < 4 && Math.abs(h - 279.4) < 4 ? 'Letter' : 'Other'
      const text = await first.getTextContent()
      r.hasText = text.items.length > 3
      r.scanned = !r.hasText
      for (let i = 1; i <= Math.min(4, doc.numPages); i++) {
        const page = i === 1 ? first : await doc.getPage(i)
        const v = page.getViewport({ scale: 360 / page.getViewport({ scale: 1 }).width })
        const c = document.createElement('canvas')
        c.width = Math.round(v.width); c.height = Math.round(v.height)
        await page.render({ canvasContext: c.getContext('2d')!, viewport: v }).promise
        r.thumbs.push(c.toDataURL('image/jpeg', 0.82))
      }
      doc.destroy()
    } else if (p.kind === 'image') {
      const bmp = await createImageBitmap(file)
      r.width = bmp.width; r.height = bmp.height
      const s = Math.min(1, 480 / Math.max(bmp.width, bmp.height))
      const c = document.createElement('canvas')
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s)
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
      r.thumbs.push(c.toDataURL('image/jpeg', 0.85))
    }
  } catch {
    /* unreadable or blocked: the probe alone still ranks tools */
  }
  if (!r.thumbs.length) r.thumbs = [printed(p.name, p.kind, 1)]
  return r
}

/** Sample files: printed-looking pages drawn on canvas, labelled as samples in the UI. */
export function sampleReading(p: Probe, i = 0): Reading {
  const n = Math.min(4, p.pages ?? 1)
  return {
    ...p,
    thumbs: Array.from({ length: n }, (_, k) => toJpeg(samplePage(p.name, p.kind, { scan: !!p.scanned, page: k }), k ? 240 : 900)),
    pageSize: p.kind === 'pdf' || p.kind === 'word' ? (p.name.includes('Lease') ? 'Letter' : 'A4') : undefined,
    hasText: p.kind === 'pdf' ? !p.scanned : undefined,
  }
}

function printed(name: string, kind: string | null, seed: number) {
  const c = drawDocument(name, kind, seed)
  const s = document.createElement('canvas')
  s.width = 360; s.height = Math.round((360 * c.height) / c.width)
  s.getContext('2d')!.drawImage(c, 0, 0, s.width, s.height)
  return s.toDataURL('image/jpeg', 0.85)
}
