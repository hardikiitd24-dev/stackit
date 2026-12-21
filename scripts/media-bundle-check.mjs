import { build } from 'vite'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const OUT = process.env.OUT ?? 'dist-media-bundle-check'
await build({ configFile: false, logLevel: 'warn', build: {
  outDir: OUT, emptyOutDir: true, assetsInlineLimit: 100 * 1024 * 1024, minify: true, target: 'es2020',
  lib: { entry: 'src/engine/webview-entry.ts', formats: ['iife'], name: 'StackItEngine', fileName: () => 'engine.js' },
  rollupOptions: { output: { inlineDynamicImports: true } } } })
const js = readFileSync(OUT + '/engine.js', 'utf8')
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage(); const errs = []
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.setContent('<!doctype html><meta charset="utf-8"><body>'); await p.addScriptTag({ content: js })
const ids = await p.evaluate(() => Object.keys(window.__catalog))
const F = 'src/engine/fixtures/'
const run = (tool, files, opts = {}) => p.evaluate(([tool, files, opts]) => new Promise((res) => {
  const id = Math.random(); window.addEventListener('message', (e) => { try { const m = JSON.parse(e.data); if (m.id === id && 'ok' in m) res(m.ok ? { ok: true, note: m.result.note, text: (m.result.text || '').slice(0, 120), n: m.result.files.length } : m) } catch {} })
  window.postMessage(JSON.stringify({ id, tool, opts, files }), '*')
}), [tool, files.map((n) => ({ name: n, type: '', b64: readFileSync(F + n).toString('base64') })), opts])
console.log('bundle', (js.length / 1048576).toFixed(1), 'MB; media ids present:', ['heic-jpg','img-compress','summarize','chat','zip-extract','remove-bg'].every((i) => ids.includes(i)))
console.log(await run('heic-jpg', ['media-photo.heic']))
console.log(await run('word-count', ['sample.pdf']))
console.log(await run('chat', ['sample.pdf'], { question: 'How much rent?' }))
console.log(await run('img-compress', ['photo.jpg'], { kb: 100 }))
console.log(await run('zip-extract', ['media-bundle.zip']))
console.log('errors:', errs)
await b.close()
