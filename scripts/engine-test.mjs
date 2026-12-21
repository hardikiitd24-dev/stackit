// node scripts/engine-test.mjs <cases.json>   cases: [{ id, files: [fixture names], opts, expect: { files?: n, ext?: 'pdf', textIncludes?: '...' } }]
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, extname } from 'node:path'
const FIX = 'src/engine/fixtures', OUT = 'dist-engine-out'
const cases = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const srv = await createServer({ configFile: 'vite.engine.config.ts', logLevel: 'error' }); await srv.listen()
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage(); const logs = []
p.on('console', (m) => m.type() === 'error' && logs.push(m.text())); p.on('pageerror', (e) => logs.push(e.message))
await p.goto('http://localhost:5190/harness.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 })
mkdirSync(OUT, { recursive: true }); let pass = 0
for (const c of cases) {
  const files = c.files.map((n) => ({ name: n, type: '', b64: readFileSync(join(FIX, n)).toString('base64') }))
  const t0 = Date.now(), r = await p.evaluate(([id, f, o]) => window.__run(id, f, o), [c.id, files, c.opts ?? {}]), ms = Date.now() - t0
  let ok = r.ok, why = r.ok ? '' : r.error
  if (ok && c.expect?.files != null && r.files.length !== c.expect.files) { ok = false; why = `expected ${c.expect.files} files, got ${r.files.length}` }
  if (ok && c.expect?.ext && !r.files.every((f) => extname(f.name).slice(1) === c.expect.ext)) { ok = false; why = `expected .${c.expect.ext}, got ${r.files.map((f) => f.name)}` }
  if (ok && c.expect?.textIncludes && !(r.text ?? '').includes(c.expect.textIncludes)) { ok = false; why = `text missing “${c.expect.textIncludes}”` }
  if (ok && c.expect?.fails) { ok = false; why = 'expected an error' }
  if (!r.ok && c.expect?.fails && (!c.expect.errorIncludes || r.error.includes(c.expect.errorIncludes))) { ok = true; why = '' }
  if (r.ok) for (const f of r.files) writeFileSync(join(OUT, `${c.id}--${f.name}`), Buffer.from(f.b64, 'base64'))
  if (ok) pass++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${c.id.padEnd(16)} ${String(ms).padStart(5)} ms  ${r.ok ? `${r.files.length} file(s) ${r.note ?? ''}` : ''} ${why}`)
}
console.log(`${pass}/${cases.length} passed`, logs.length ? `\nconsole errors: ${logs.slice(0, 5).join(' | ')}` : '')
await b.close(); await srv.close(); process.exit(pass === cases.length ? 0 : 1)
