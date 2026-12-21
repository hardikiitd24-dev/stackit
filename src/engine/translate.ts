// Translate documents on the device with Bergamot, the offline translator Firefox uses (MPL-2.0).
// Each language's model (about 15-20 MB a direction) is downloaded once from StackIt's own site and kept on the
// device; the document itself never leaves it. Languages without a direct model go through English.
//
// Keeping people from waiting:
//  - prepareTranslate() starts the download the moment a language is picked, before Run is pressed
//  - models are kept (Cache Storage on the web, app storage in the app), so a language downloads once, ever
//  - the translator runs in background workers, several at once, so the page never freezes
import { unzipSync, zipSync, strFromU8, strToU8, type Zippable } from 'fflate'
import { StandardFonts, rgb } from '@cantoo/pdf-lib'
import * as PL from '@cantoo/pdf-lib'
import { ToolError, type FileIn, type ToolDef } from './types'
import { out } from './util'
import { Fonts } from './fonts'
import { at, named, open, save, view } from './pdf'

/** Languages offered. Pairs that have no model yet give a clear message instead of a result. */
export const LANGUAGES: [string, string][] = [
  ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'],
  ['nl', 'Dutch'], ['pl', 'Polish'], ['cs', 'Czech'], ['sk', 'Slovak'], ['sl', 'Slovenian'], ['hr', 'Croatian'],
  ['ro', 'Romanian'], ['hu', 'Hungarian'], ['bg', 'Bulgarian'], ['el', 'Greek'], ['ru', 'Russian'], ['uk', 'Ukrainian'],
  ['tr', 'Turkish'], ['fi', 'Finnish'], ['sv', 'Swedish'], ['da', 'Danish'], ['nb', 'Norwegian'], ['et', 'Estonian'],
  ['lv', 'Latvian'], ['lt', 'Lithuanian'], ['ca', 'Catalan'], ['fa', 'Persian'], ['hi', 'Hindi'],
  ['bn', 'Bengali'], ['vi', 'Vietnamese'], ['id', 'Indonesian'], ['ms', 'Malay'],
]
/** Languages with a model only into English (none from English yet): offered as From only. */
const FROM_ONLY = new Set(['nb', 'vi'])
const nameOf = (c: string) => LANGUAGES.find(([k]) => k === c)?.[1] ?? c

// ---------- where models come from ----------
type ModelFile = { name: string; size: number; expectedSha256Hash?: string }
type Registry = Record<string, Record<string, ModelFile>> // "enes": { model, lex, vocab | srcvocab + trgvocab }
type Source = { registry: () => Promise<Registry>; file: (name: string, progress?: (got: number) => void) => Promise<Uint8Array> }
const g = globalThis as { __stackitModels?: string }
const base = () => g.__stackitModels ?? new URL('models/', (globalThis as { document?: Document }).document?.baseURI ?? (globalThis as { location?: Location }).location?.href ?? 'https://stackit.local/').href
/** The website's source: StackIt's own /models/ folder, kept in Cache Storage after the first download. */
const webSource: Source = {
  registry: async () => {
    const r = await fetch(base() + 'registry.json', { credentials: 'omit', cache: 'no-cache' }).catch(() => null)
    if (!r) throw new ToolError('Translate needs an internet connection the first time, to get the language. Connect and try again')
    const list = r.ok && /json/.test(r.headers.get('content-type') ?? '') ? await r.json().catch(() => null) : null
    if (!list || !Object.keys(list).length) throw new ToolError('The language files aren\'t on this site yet, so Translate can\'t run here. Every other tool works')
    return list
  },
  file: async (name, progress) => {
    const url = base() + name, cache = typeof caches !== 'undefined' ? await caches.open('stackit-languages').catch(() => null) : null
    const hit = await cache?.match(url); if (hit) return new Uint8Array(await hit.arrayBuffer())
    const r = await fetch(url, { credentials: 'omit' }).catch(() => null)
    if (!r?.ok || !r.body) throw new ToolError('The language could not be downloaded. Check the connection and try again')
    const parts: Uint8Array[] = [], rd = r.body.getReader(); let got = 0
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress?.(got) }
    const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length }
    await cache?.put(url, new Response(all)).catch(() => undefined)
    return all
  },
}
let source: Source = webSource
/** The app hands model files over itself (it downloads and keeps them in its own storage). */
export function setModelSource(s: Source) { source = s }

// ---------- the translator ----------
type Bergamot = typeof import('@browsermt/bergamot-translator/translator.js')
let translator: Promise<{ t: InstanceType<Bergamot['BatchTranslator']>; models: Map<string, Promise<unknown>> }> | null = null
let registry: Promise<Registry> | null = null
const getRegistry = () => (registry ??= source.registry().catch((e) => { registry = null; throw e }))

async function workerUrl() {
  const [glue, worker, wasm] = await Promise.all([
    import('@browsermt/bergamot-translator/worker/bergamot-translator-worker.js?raw').then((m) => m.default as string),
    import('@browsermt/bergamot-translator/worker/translator-worker.js?raw').then((m) => m.default as string),
    import('@browsermt/bergamot-translator/worker/bergamot-translator-worker.wasm?url').then(async (m) => {
      const url = m.default as string // in the app this arrives through the asset bridge, like the fonts
      const ask = (globalThis as { __stackitAsk?: (k: string, n: string) => Promise<Uint8Array> }).__stackitAsk
      return ask ? ask('chunk', 'bergamot.wasm') : new Uint8Array(await (await fetch(url)).arrayBuffer())
    }),
  ])
  const wasmUrl = URL.createObjectURL(new Blob([wasm as BlobPart], { type: 'application/wasm' }))
  const body = worker.replace(/self\.fetch\(new URL\('\.\/bergamot-translator-worker\.wasm', self\.location\)\)/, `fetch(${JSON.stringify(wasmUrl)})`)
  if (body === worker) throw new Error('translator worker changed shape')
  const prelude = `self.importScripts = function () { (0, eval)(${JSON.stringify(glue)}) };\n`
  return URL.createObjectURL(new Blob([prelude, body], { type: 'text/javascript' }))
}
async function start() {
  const { BatchTranslator, TranslatorBacking } = await import('@browsermt/bergamot-translator/translator.js')
  const url = await workerUrl()
  class Backing extends TranslatorBacking {
    // models from StackIt's own source; no outside registry
    async loadModelRegistery() {
      const r = await getRegistry()
      return Object.entries(r).map(([key, files]) => ({ from: key.slice(0, 2), to: key.slice(2, 4), files }))
    }
    async fetch(name: string) { return (await source.file(name)).buffer as ArrayBuffer }
    async loadWorker() {
      const W = globalThis.Worker // the library builds its worker from a file next to it; give it ours instead
      ;(globalThis as { Worker: unknown }).Worker = function () { return new W(url) }
      try { return await super.loadWorker() } finally { (globalThis as { Worker: unknown }).Worker = W }
    }
  }
  const cores = (globalThis.navigator?.hardwareConcurrency ?? 2)
  const opts = { workers: Math.max(1, Math.min(4, cores - 1)), batchSize: 16, cacheSize: 1 << 14, downloadTimeout: 0, pivotLanguage: 'en' }
  // the library can wake a worker after another one already took the work: nothing to do then
  class Batch extends BatchTranslator { async consumeBatch(batch: unknown, w: unknown) { if (batch) return (BatchTranslator.prototype as unknown as { consumeBatch: (b: unknown, w: unknown) => Promise<void> }).consumeBatch.call(this, batch, w) } }
  return { t: new Batch(opts, new Backing(opts)), models: new Map<string, Promise<unknown>>() }
}
const getTranslator = () => (translator ??= start().catch((e) => { translator = null; throw e }))

/** Which model files a pair needs (direct, or through English), with their total size. */
async function filesFor(from: string, to: string) {
  const r = await getRegistry(), direct = r[from + to]
  const steps = direct ? [from + to] : from !== 'en' && to !== 'en' && r[from + 'en'] && r['en' + to] ? [from + 'en', 'en' + to] : null
  if (!steps) throw new ToolError(`Translating ${nameOf(from)} to ${nameOf(to)} isn't available yet`)
  const files = steps.flatMap((k) => Object.values(r[k]).filter((f): f is ModelFile => !!f?.name))
  return { files, bytes: files.reduce((n, f) => n + (f.size || 0), 0) }
}
/**
 * Get a language pair ready ahead of time: call it as soon as both languages are chosen.
 * Downloads (once) and keeps the files; reports progress from 0 to 1. Safe to call again: it never downloads twice.
 */
const preparing = new Map<string, Promise<void>>()
export function prepareTranslate(from: string, to: string, progress?: (done: number) => void) {
  const key = from + to
  if (!preparing.has(key)) preparing.set(key, (async () => {
    const { files, bytes } = await filesFor(from, to), got = new Map<string, number>()
    await Promise.all(files.map((f) => source.file(f.name, (n) => { got.set(f.name, n); progress?.(Math.min(1, [...got.values()].reduce((a, b) => a + b, 0) / Math.max(1, bytes))) })))
    progress?.(1)
    // start the translator and load the language into it now, so Run starts translating at once
    await translateAll(['Hello.'], from, to) // also finds a broken language before Run is pressed
  })().catch((e) => { preparing.delete(key); throw e }))
  return preparing.get(key)!
}

/** If the translator breaks (a bad language file), throw it away so the next request starts a fresh one. */
async function fresh() { const old = translator; translator = null; preparing.clear(); try { (await old)?.t.delete() } catch { /* already gone */ } }
async function translateAll(texts: string[], from: string, to: string, html = false) {
  try { return await translateAll0(texts, from, to, html) }
  catch (e) {
    if (e instanceof ToolError) throw e
    // the translator keeps every language it has loaded; after several it runs out of room. Start afresh and try once more
    await fresh()
    try { return await translateAll0(texts, from, to, html) } catch (e2) { if (e2 instanceof ToolError) throw e2; await fresh() }
    throw new ToolError(`StackIt couldn't load the ${nameOf(from)}–${nameOf(to)} language. Try another pair`)
  }
}
async function translateAll0(texts: string[], from: string, to: string, html = false) {
  const { t } = await getTranslator(), done = new Map<string, Promise<string>>()
  return Promise.all(texts.map((s) => {
    if (!s.trim() || !/\p{L}/u.test(s)) return Promise.resolve(s)
    if (!done.has(s)) done.set(s, t.translate({ from, to, text: s, html }).then((r: { target: { text: string } }) => r.target.text))
    return done.get(s)!
  }))
}

// ---------- documents ----------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&')
/** Word and PowerPoint: each paragraph is translated whole (so the sentence reads right), then put back in its first run. */
async function translateXml(xml: string, para: RegExp, run: RegExp, from: string, to: string) {
  const paras = xml.match(para) ?? [], texts = paras.map((p) => [...p.matchAll(run)].map((m) => unesc(m[2])).join(''))
  const tr = await translateAll(texts, from, to)
  let i = 0
  return xml.replace(para, (p) => {
    const t = tr[i], src = texts[i++]; if (t === src) return p
    let first = true
    return p.replace(run, (_m, open: string, _txt: string, close: string) => {
      const o = open.includes('xml:space') || !open.startsWith('<w:t') ? open : open.replace('<w:t', '<w:t xml:space="preserve"')
      const v = first ? esc(t) : ''; first = false; return o + v + close
    })
  })
}
async function officeDoc(f: FileIn, kind: 'docx' | 'pptx', from: string, to: string) {
  let z: Record<string, Uint8Array>
  try { z = unzipSync(f.bytes) } catch { throw new ToolError('This file is damaged and can\'t be opened') }
  const word = kind === 'docx'
  const parts = Object.keys(z).filter((k) => word ? /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(k) : /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/.test(k))
  if (!parts.length) throw new ToolError(`This isn't a ${word ? 'Word' : 'PowerPoint'} file StackIt can read`)
  const para = word ? /<w:p[ >][\s\S]*?<\/w:p>/g : /<a:p>[\s\S]*?<\/a:p>/g, run = word ? /(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g : /(<a:t>)([^<]*)(<\/a:t>)/g
  for (const k of parts) z[k] = strToU8(await translateXml(strFromU8(z[k]), para, run, from, to))
  if (word && z['word/settings.xml']) z['word/settings.xml'] = strToU8(strFromU8(z['word/settings.xml']).replace(/<w:themeFontLang [^>]*\/>/, `<w:themeFontLang w:val="${to}"/>`))
  return zipSync(z as Zippable, { level: 6 })
}
/** PDF: the original words are covered with white and the translation is written in the same place, fitted to the space. */
async function pdfDoc(f: FileIn, from: string, to: string) {
  const { pageSegs } = await import('./render'), pages = await pageSegs(f)
  if (!pages.some((p) => p.segs.length)) throw new ToolError('This PDF has no text in it, only scanned pictures. Use Make a PDF searchable first, then translate that')
  // join lines into paragraphs: same left edge, same size, close below
  type Para = { page: number; x: number; x1: number; top: number; bottom: number; size: number; bold: boolean; text: string }
  const paras: Para[] = []
  pages.forEach((pg, pi) => {
    let cur: Para | null = null
    for (const s of pg.segs) {
      const top = s.y - s.size * 0.95, bottom = s.y + s.size * 0.3
      if (cur && cur.page === pi && Math.abs(s.x - cur.x) < s.size * 1.5 && Math.abs(s.size - cur.size) < 0.6 && top - cur.bottom < s.size * 0.9 && top > cur.top) {
        cur.text = /-$/.test(cur.text) ? cur.text.slice(0, -1) + s.text : `${cur.text} ${s.text}`; cur.bottom = bottom; cur.x1 = Math.max(cur.x1, s.x1)
      } else { cur = { page: pi, x: s.x, x1: s.x1, top, bottom, size: s.size, bold: s.bold, text: s.text }; paras.push(cur) }
    }
  })
  const tr = await translateAll(paras.map((p) => p.text), from, to)
  const doc = await open(f)
  const fk = Fonts.make(doc, PL, { r: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold) })
  await fk.need(tr.join('\n'))
  paras.forEach((p, i) => {
    if (tr[i] === p.text) return
    const page = doc.getPage(p.page), v = view(page), w = Math.max(p.x1 - p.x, 40), h = p.bottom - p.top, text = fk.clean(tr[i])
    // cover the original
    const a = at(v, p.x - 1, v.H - p.bottom - 1), b = at(v, p.x + w + 1, v.H - p.top + 1)
    page.drawRectangle({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), color: rgb(1, 1, 1) })
    // fit: wrap to the width, shrink until it fits the height (never below 60%)
    const style = p.bold ? 'b' : 'r'
    let size = p.size, lines: string[] = []
    for (; size >= p.size * 0.6; size -= p.size * 0.05) { lines = wrap(fk, text, style, size, w); if (lines.length * size * 1.2 <= h + size * 0.4) break }
    lines.forEach((ln, k) => {
      const rtl = /[֐-ࣿ]/.test(ln), lw = fk.measure(ln, style, size), X = rtl ? p.x + w - lw : p.x
      const Y = v.H - p.top - size * 0.95 - k * size * 1.2
      for (const pc of fk.layout(ln, style, size).pieces) { const q = at(v, X + pc.dx, Y); fk.draw(page, pc.font, pc.text, { x: q.x, y: q.y, size, color: rgb(0, 0, 0), rotate: v.r }) }
    })
  })
  doc.setLanguage?.(to)
  return save(doc)
}
function wrap(fk: Fonts, s: string, style: 'r' | 'b', size: number, w: number) {
  const words = /[぀-ヿ㐀-鿿가-힯฀-๿]/.test(s) ? [...s] : s.split(/(?<=\s)/), lines: string[] = []
  let cur = ''
  for (const wd of words) { const next = cur + wd; if (cur && fk.measure(next.trimEnd(), style, size) > w) { lines.push(cur.trimEnd()); cur = wd.trimStart() } else cur = next }
  if (cur.trim()) lines.push(cur.trimEnd())
  return lines
}

const translateTool: ToolDef = {
  id: 'translate', accept: ['pdf', 'docx', 'pptx', 'txt', 'md'],
  options: [
    { key: 'from', label: 'From', kind: 'select', default: 'en', choices: LANGUAGES.map(([value, label]) => ({ value, label })) },
    { key: 'to', label: 'To', kind: 'select', default: 'es', choices: LANGUAGES.filter(([v]) => !FROM_ONLY.has(v)).map(([value, label]) => ({ value, label })) },
  ],
  run: async ([f], o) => {
    const from = String(o.from || 'en'), to = String(o.to || 'es'), e = (f.name.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase()
    if (from === to) throw new ToolError('Pick two different languages')
    await prepareTranslate(from, to)
    const tag = nameOf(to), as = (x: string) => `${f.name.replace(/\.[^.]+$/, '')} ${tag}.${x}`
    if (e === 'pdf') return { files: [out(named(f, tag), await pdfDoc(f, from, to))], note: `Translated to ${tag} on this device` }
    if (e === 'docx' || e === 'pptx') return { files: [out(as(e), await officeDoc(f, e, from, to))], note: `Translated to ${tag} on this device` }
    const text = new TextDecoder().decode(f.bytes), paras = text.split(/(\n\s*\n)/)
    const tr = await translateAll(paras, from, to)
    return { files: [out(as(e), new TextEncoder().encode(tr.join('')))], note: `Translated to ${tag} on this device` }
  },
}
export const tools: ToolDef[] = [translateTool]
/** For the test bench: the translator's worker, ready to start. */
export const _workerUrl = workerUrl
