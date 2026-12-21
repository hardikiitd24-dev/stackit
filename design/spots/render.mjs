import { chromium } from '/Users/hardikagrawal/Documents/Claude/DocDrop/node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
const names = fs.readdirSync('.').filter((n) => n.startsWith('spot-') && n.endsWith('.svg')).sort()
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
await p.setContent(`<body style="margin:0;background:#f3f5f9;display:grid;grid-template-columns:repeat(4,360px);width:1440px;gap:0">${names.map((n) => `<div style="background:#f3f5f9;border:1px solid #e2e5ec">${fs.readFileSync(n, 'utf8').replace('<svg ', '<svg width="360" height="270" ')}<div style="font:12px sans-serif;padding:4px">${n}</div></div>`).join('')}</body>`)
await p.screenshot({ path: 'sheet.png', fullPage: true }); await b.close(); console.log('sheet', names.length)
