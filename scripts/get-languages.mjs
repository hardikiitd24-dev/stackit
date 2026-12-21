// Collects Translate's language files into public/models/ so StackIt serves them from its own site
// (the website and the app download a language from there once, then keep it).
// Source: Mozilla's published Firefox translation models (CC-BY-SA 4.0), from Firefox's own settings server.
// Run before publishing:   node scripts/get-languages.mjs            (every language StackIt lists)
//                          node scripts/get-languages.mjs es fr de   (just these, to and from English)
// Only models made for the translator StackIt ships (major version 1) are taken; each file's hash is checked.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

const SERVER = 'https://firefox.settings.services.mozilla.com/v1'
const OUT = 'public/models'
const LISTED = ['es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'cs', 'sk', 'sl', 'hr', 'ro', 'hu', 'bg', 'el', 'ru', 'uk', 'tr', 'fi', 'sv', 'da', 'nb', 'et', 'lv', 'lt', 'ca', 'fa', 'hi', 'bn', 'vi', 'id', 'ms']
const want = new Set(process.argv.slice(2).length ? process.argv.slice(2) : LISTED)

const root = await (await fetch(`${SERVER}/`)).json(), files = root.capabilities?.attachments?.base_url
if (!files) throw new Error('The model server did not say where its files are')
const { data } = await (await fetch(`${SERVER}/buckets/main/collections/translations-models/records`)).json()
const major = (v) => Number(String(v ?? '0').split('.')[0])
// newest major-1 record of each file type for each pair
const pick = new Map()
for (const r of data) {
  const from = r.fromLang, to = r.toLang
  if (!(from === 'en' ? want.has(to) : to === 'en' && want.has(from))) continue
  if (major(r.version) !== 1) continue
  const k = `${from}${to}|${r.fileType}`, had = pick.get(k)
  if (!had || String(r.version).localeCompare(String(had.version), undefined, { numeric: true }) > 0) pick.set(k, r)
}
mkdirSync(OUT, { recursive: true })
const registry = existsSync(`${OUT}/registry.json`) ? JSON.parse(readFileSync(`${OUT}/registry.json`, 'utf8')) : {}
let got = 0, bytes = 0
for (const r of pick.values()) {
  const pair = `${r.fromLang}${r.toLang}`, name = r.name.replace(/\.gz$/, ''), dest = `${OUT}/${name}`
  let body
  if (existsSync(dest)) body = readFileSync(dest)
  else {
    const res = await fetch(files + r.attachment.location); if (!res.ok) throw new Error(`${r.name}: ${res.status}`)
    const raw = Buffer.from(await res.arrayBuffer())
    if (r.attachment.hash && createHash('sha256').update(raw).digest('hex') !== r.attachment.hash) throw new Error(`${r.name}: the download did not match its hash`)
    body = r.name.endsWith('.gz') ? gunzipSync(raw) : raw
    writeFileSync(dest, body); got++
  }
  bytes += body.length
  ;(registry[pair] ??= {})[r.fileType] = { name, size: body.length, expectedSha256Hash: createHash('sha256').update(body).digest('hex') }
}
writeFileSync(`${OUT}/registry.json`, JSON.stringify(registry, null, 1))
const pairs = Object.keys(registry).sort()
console.log(`${pairs.length} language directions (${pairs.join(' ')}); downloaded ${got} files; ${(bytes / 1048576).toFixed(0)} MB in ${OUT}`)
const missing = [...want].filter((l) => !registry[`en${l}`] && !registry[`${l}en`])
if (missing.length) console.log(`no model yet for: ${missing.join(' ')} (Translate says so plainly when these are picked)`)
