// Prints the on-screen text (and note) for media cases: node scripts/media-inspect.mjs scripts/cases-media.json [id-filter]
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const cases = JSON.parse(readFileSync(process.argv[2], 'utf8')).filter((c) => !process.argv[3] || c.id.includes(process.argv[3]))
const srv = await createServer({ configFile: 'vite.engine.config.ts', logLevel: 'error' }); await srv.listen()
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage()
p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text(), m.location()?.url))
await p.goto('http://localhost:5190/harness.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 })
for (const c of cases) {
  const files = c.files.map((n) => ({ name: n, type: '', b64: readFileSync('src/engine/fixtures/' + n).toString('base64') }))
  const r = await p.evaluate(([id, f, o]) => window.__run(id, f, o), [c.id, files, c.opts ?? {}])
  console.log(`\n### ${c.id} ${c.files.join(', ')} ${JSON.stringify(c.opts ?? {})}\n${r.ok ? `note: ${r.note}\n${r.text ?? ''}` : 'ERROR: ' + r.error}`)
}
await b.close(); await srv.close()
