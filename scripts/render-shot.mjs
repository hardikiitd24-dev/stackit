// Screenshot an HTML output: node scripts/render-shot.mjs <file.html> <out.png>
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1000, height: 700 } })
await p.goto('file://' + resolve(process.argv[2])); await p.screenshot({ path: process.argv[3], fullPage: true }); await b.close()
