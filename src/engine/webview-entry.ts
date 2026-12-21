// The engine for the app's hidden browser view (and an iframe on the web), started by webview-loader.js.
// pdf.js runs its worker code on this thread, because a separate worker file isn't available here; it is loaded
// the first time a PDF is read. Fonts for non-Latin text come from the app's own files, asked for by name.
import { ENGINE, runTool, previewOf } from './index'
import { setFontSource } from './fonts'
import { ToolError } from './types'
type G = { __stackitPdfWorker: () => Promise<unknown>; __stackitAsk?: (kind: string, name: string) => Promise<Uint8Array> }
;(globalThis as unknown as G).__stackitPdfWorker = () => import('pdfjs-dist/build/pdf.worker.min.mjs')
const ask = (globalThis as unknown as G).__stackitAsk
if (ask) setFontSource((file) => ask('font', file))
// Translate's language files: the app downloads them once from StackIt's site and keeps them in its own storage
if (ask) void import('./translate').then((t) => t.setModelSource({
  registry: async () => JSON.parse(new TextDecoder().decode(await ask('model', 'registry.json').catch((e: Error) => { throw new ToolError(e.message) }))),
  file: (name) => ask('model', name).catch((e: Error) => { throw new ToolError(e.message) }),
}))
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
const un = (s: string) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u }
type RNW = { ReactNativeWebView?: { postMessage: (m: string) => void } }
const reply = (m: object) => { const s = JSON.stringify(m), w = window as unknown as RNW; if (w.ReactNativeWebView) w.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*') }
async function handle(raw: unknown) {
  if (typeof raw !== 'string' || !raw.startsWith('{')) return
  const pre = JSON.parse(raw) as { ocrFiles?: { worker: string; core: string; lang: string }; id?: number }
  if (pre.ocrFiles) { // OCR's files, handed over by the app the first time OCR runs
    const url = (b: string, type: string) => URL.createObjectURL(new Blob([un(b) as BlobPart], { type }))
    ;(globalThis as unknown as { __stackitOcr: object }).__stackitOcr = { worker: url(pre.ocrFiles.worker, 'text/javascript'), core: url(pre.ocrFiles.core, 'text/javascript') + '#core.js' /* tesseract treats a path without .js as a folder */, lang: url(pre.ocrFiles.lang, 'application/gzip') }
    reply({ ocrReady: true }); return
  }
  const m = pre as { id: number; tool: string; opts: Record<string, string | number | boolean>; files: { name: string; type: string; b64: string }[] }
  if (m.id == null || !m.tool) return
  if (m.tool === '_preview') { // a preview of one file for the app: page pictures as files, the rest as JSON in text
    const [f] = m.files, p = await previewOf({ name: f.name, type: f.type, bytes: un(f.b64) }, Number(m.opts?.max) || 8, Number(m.opts?.width) || 720)
    reply({ id: m.id, ok: true, result: { note: p.kind, text: JSON.stringify({ count: p.count, text: p.text, items: p.items, why: p.why }), files: p.pages.map((b, i) => ({ name: `p${i + 1}.jpg`, type: 'image/jpeg', b64: b64(b) })) } })
    return
  }
  if (m.tool === '_prepare') { // Translate: get a language pair ready ahead of Run
    try { await (await import('./translate')).prepareTranslate(String(m.opts.from), String(m.opts.to)); reply({ id: m.id, ok: true, result: { files: [] } }) }
    catch (e) { reply({ id: m.id, ok: false, error: e instanceof Error ? e.message : String(e) }) }
    return
  }
  try {
    const r = await runTool(m.tool, m.files.map((f) => ({ name: f.name, type: f.type, bytes: un(f.b64) })), m.opts ?? {})
    reply({ id: m.id, ok: true, result: { note: r.note, text: r.text, files: r.files.map((f) => ({ name: f.name, type: f.type, b64: b64(f.bytes) })) } })
  } catch (e) { reply({ id: m.id, ok: false, error: e instanceof Error ? e.message : String(e) }) }
}
window.addEventListener('message', (e) => handle(e.data))
document.addEventListener('message', (e) => handle((e as MessageEvent).data)) // Android's WebView delivers here
;(window as unknown as { __catalog: unknown }).__catalog = Object.fromEntries(Object.values(ENGINE).map((t) => [t.id, { accept: t.accept, minFiles: t.minFiles, maxFiles: t.maxFiles, options: t.options }]))
reply({ ready: true })
