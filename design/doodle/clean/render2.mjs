import { chromium } from '/Users/hardikagrawal/Documents/Claude/DocDrop/node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
const [src, out] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 480, height: 360 }, deviceScaleFactor: 2 })
await p.setContent(`<html><body style="margin:0;background:#fff">${fs.readFileSync(src, 'utf8')}</body></html>`)
await p.locator('svg').first().screenshot({ path: out })
await b.close(); console.log('ok', out)
