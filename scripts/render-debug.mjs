// Run one tool and list every network request it makes: node scripts/render-debug.mjs <tool> <fixture> [optsJSON]
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const [tool, fx, opts = '{}'] = process.argv.slice(2)
const srv = await createServer({ configFile: 'vite.engine.config.ts', logLevel: 'error', server: { port: 5197, strictPort: true } }); await srv.listen()
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage(); let ready = false
p.on('request', (r) => { if (ready) console.log('REQ', r.url().replace(/^http:\/\/localhost:5197/, '').slice(0, 140)) })
p.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 200)))
await p.goto('http://localhost:5197/harness.html'); await p.waitForFunction(() => document.title === 'ready'); ready = true
const files = [{ name: fx, type: '', b64: readFileSync('src/engine/fixtures/' + fx).toString('base64') }]
const t0 = Date.now(), r = await p.evaluate(([t, f, o]) => window.__run(t, f, o), [tool, files, JSON.parse(opts)])
console.log(r.ok, Date.now() - t0, 'ms', r.note ?? r.error, '\n', (r.text ?? '').slice(0, 300))
await b.close(); await srv.close()
