// The app's way into the tool engine. The engine is the same code the website runs; here it lives in an invisible
// built-in browser view (see engine/Host.tsx). Files go in and come back as base64 text. Nothing leaves the phone.
import { CATALOG, type ToolMeta } from '../engine/catalog'
import { Platform } from 'react-native'
import { Asset } from 'expo-asset'
import { File as FsFile, Directory, Paths } from 'expo-file-system'
import Constants from 'expo-constants'
import { fromBase64, toBase64 } from './pixels'
import { CHUNKS } from '../engine/chunks'
import { FONT_FILES } from '../engine/font-files'
import { LANG_FILES } from '../engine/lang-files'
export type Out = { name: string; type: string; bytes: Uint8Array }
export type EngineResult = { note?: string; text?: string; files: Out[] }
type Send = (msg: string) => void
let send: Send | null = null, ready: Promise<void>, markReady!: () => void, markFailed!: (e: Error) => void
const reset = () => { ready = new Promise((r, no) => { markReady = r; markFailed = no }); ready.catch(() => {}) }; reset()
const waiting = new Map<number, { ok: (r: EngineResult) => void; fail: (e: Error) => void }>()
let seq = 0
export const engineTool = (id: string): ToolMeta | undefined => CATALOG[id]
export const engineWorks = (id: string) => id in CATALOG
export function attach(s: Send | null) { send = s; if (!s) reset() }
export function onEngineMessage(raw: string) {
  const m = JSON.parse(raw) as { ocrReady?: boolean; ready?: boolean; bootError?: string; need?: 'chunk' | 'font' | 'model'; name?: string; req?: number; id?: number; ok?: boolean; error?: string; result?: { note?: string; text?: string; files: { name: string; type: string; b64: string }[] } }
  if (m.ready) { markReady(); return }
  if (m.bootError) { markFailed(new Error('The tools could not start. Restart the app.')); return }
  if (m.need && m.name && m.req != null) { give(m.need, m.name, m.req); return }
  if (m.ocrReady) { ocrDone?.(); return }
  const w = m.id != null ? waiting.get(m.id) : undefined; if (!w) return
  waiting.delete(m.id!)
  if (m.ok && m.result) w.ok({ note: m.result.note, text: m.result.text, files: m.result.files.map((f) => ({ name: f.name, type: f.type, bytes: fromBase64(f.b64) })) })
  else w.fail(new Error(m.error || 'Something went wrong'))
}
// OCR's files (about 7 MB) ship with the app and are handed to the engine the first time OCR runs
let ocrSent: Promise<void> | null = null, ocrDone: (() => void) | null = null
// eslint-disable-next-line @typescript-eslint/no-require-imports -- asset files are required this way in Expo
const OCR_FILES = { worker: require('../../assets/ocr/worker.bin'), core: require('../../assets/ocr/core.bin'), lang: require('../../assets/ocr/eng.bin') }
// The engine asks for its own pieces and for fonts by name, the first time a tool needs them
function give(kind: 'chunk' | 'font' | 'model', name: string, req: number) {
  const reply = (body: object) => send?.(JSON.stringify({ give: req, ...body })) // "give" first: the engine looks for that prefix
  if (kind === 'model') { modelFile(name).then((b) => reply({ b64: toBase64(b) }), (e: Error) => reply({ error: e.message })); return }
  const mod = (kind === 'chunk' ? CHUNKS : FONT_FILES)[name]
  if (mod == null) { reply({ error: `Missing ${name}` }); return }
  b64Of(mod).then((b64) => reply({ b64 }), () => reply({ error: `Couldn't read ${name}` }))
}
// Translate's language files: downloaded once from StackIt's own site, then kept on the phone for good
const devSite = () => { const h = Platform.OS === 'web' ? globalThis.location?.hostname : Constants.expoConfig?.hostUri?.split(':')[0]; return __DEV__ && h ? `http://${h}:5181` : '' } // while developing: this computer's dev website
const SITE = (String((Constants.expoConfig?.extra as { siteUrl?: string } | undefined)?.siteUrl ?? '') || devSite()).replace(/\/$/, '')
const LANGS = new Directory(Paths.document, 'languages')
const fetching = new Map<string, Promise<Uint8Array>>()
function modelFile(name: string): Promise<Uint8Array> {
  if (!/^[\w.-]+$/.test(name)) return Promise.reject(new Error('Unknown language file'))
  if (!fetching.has(name)) fetching.set(name, (async () => {
    const built = LANG_FILES[name]
    if (built != null && name !== 'registry.json') return assetBytes(built) // built into the app: no download
    if (name === 'registry.json') { // the site's full list when online; otherwise the last one kept, or the built-in one
      try { return Platform.OS === 'web' ? await webModel(name) : await siteFile(name) } catch { /* offline */ }
      const kept = Platform.OS === 'web' ? null : new FsFile(LANGS, name)
      return kept?.exists ? kept.bytes() : assetBytes(LANG_FILES['registry.json'])
    }
    if (Platform.OS === 'web') return webModel(name)
    const kept = new FsFile(LANGS, name)
    return kept.exists ? kept.bytes() : siteFile(name)
  })().finally(() => fetching.delete(name)))
  return fetching.get(name)!
}
async function siteFile(name: string) { // download from StackIt's site and keep it on the phone
  if (!SITE) throw new Error('This language isn\'t built into this version of the app')
  if (!LANGS.exists) LANGS.create({ intermediates: true })
  const r = await fetch(`${SITE}/models/${name}`).catch(() => null)
  if (!r?.ok) throw new Error('Translate needs an internet connection the first time, to get this language. Connect and try again')
  const b = new Uint8Array(await r.arrayBuffer()), kept = new FsFile(LANGS, name); if (kept.exists) kept.delete(); kept.create(); kept.write(b); return b
}
async function webModel(name: string) { // the app's web build: the browser keeps the files instead
  if (!SITE) throw new Error('Translate is not set up in this build yet')
  const url = `${SITE}/models/${name}`, box = await caches.open('stackit-languages').catch(() => null), hit = name === 'registry.json' ? null : await box?.match(url)
  if (hit) return new Uint8Array(await hit.arrayBuffer())
  const r = await fetch(url).catch(() => null)
  if (!r?.ok) throw new Error('Translate needs an internet connection the first time, to get the language. Connect and try again')
  const b = new Uint8Array(await r.arrayBuffer()); await box?.put(url, new Response(b)).catch(() => undefined); return b
}
async function assetBytes(mod: number) {
  const a = Asset.fromModule(mod); await a.downloadAsync(); const uri = a.localUri ?? a.uri
  return Platform.OS === 'web' ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : await new FsFile(uri).bytes()
}
const b64Of = async (mod: number) => toBase64(await assetBytes(mod))
function sendOcr() {
  return (ocrSent ??= (async () => {
    const [worker, core, lang] = await Promise.all([b64Of(OCR_FILES.worker), b64Of(OCR_FILES.core), b64Of(OCR_FILES.lang)])
    await new Promise<void>((ok) => { ocrDone = ok; send!(JSON.stringify({ ocrFiles: { worker, core, lang } })) })
  })().catch((e) => { ocrSent = null; throw e }))
}
export async function runEngine(tool: string, files: { name: string; type: string; bytes: Uint8Array }[], opts: Record<string, string | number | boolean>): Promise<EngineResult> {
  await Promise.race([ready, new Promise((_, no) => setTimeout(() => no(new Error('The tools are still starting. Try again in a moment.')), 20000))])
  if (!send) throw new Error('The tools are not running. Restart the app.')
  if (tool === 'ocr' || tool === 'img-text') await sendOcr()
  const id = ++seq
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail })
    send!(JSON.stringify({ id, tool, opts, files: files.map((f) => ({ name: f.name, type: f.type, b64: toBase64(f.bytes) })) }))
  })
}

export type Preview = { kind: 'pages' | 'image' | 'text' | 'list' | 'none'; pages: Uint8Array[]; count: number; text?: string; items?: string[]; why?: string }
/** Page pictures (or text, or a ZIP's contents) for any file, drawn by the engine on this phone. Never throws. */
export async function previewFile(f: { name: string; type: string; bytes: Uint8Array }, max = 8): Promise<Preview> {
  try {
    const r = await runEngine('_preview', [f], { max, width: 720 })
    const j = JSON.parse(r.text || '{}') as Omit<Preview, 'kind' | 'pages'>
    return { kind: (r.note as Preview['kind']) || 'none', pages: r.files.map((x) => x.bytes), count: j.count ?? r.files.length, text: j.text, items: j.items, why: j.why }
  } catch { return { kind: 'none', pages: [], count: 0 } }
}
