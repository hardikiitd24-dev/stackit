import { chromium } from '../../node_modules/playwright-core/index.mjs'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] })
const p = await b.newPage({ viewport: { width: 1120, height: 560 }, deviceScaleFactor: 1 })
p.on('pageerror', (e) => console.log('err', e.message))
await p.goto('http://localhost:5181/cook/render/tiles.html'); await p.waitForFunction(() => window.done, null, { timeout: 20000 }); await p.waitForTimeout(400)
const data = await p.evaluate(() => document.getElementById('c').toDataURL('image/png'))
const fs = await import('node:fs'); fs.writeFileSync('cook/render/tiles.png', Buffer.from(data.split(',')[1], 'base64'))
await b.close(); console.log('rendered')
