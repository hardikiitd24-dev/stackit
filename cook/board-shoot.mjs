import { chromium } from '../node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
const out = 'cook/stills/board/'; fs.mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: 'chrome' })
const errs = []
const page = async (vp) => { const p = await b.newPage({ viewport: vp }); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 160))); await p.goto('http://localhost:5181/board.html'); await p.waitForTimeout(2200); await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' }); return p }
const d = await page({ width: 1440, height: 900 })
for (let y = 0; y < 4000; y += 500) { await d.evaluate((v) => scrollTo(0, v), y); await d.waitForTimeout(150) }
await d.evaluate(() => scrollTo(0, 0)); await d.waitForTimeout(500)
await d.screenshot({ path: out + 'full.png', fullPage: true })
await d.screenshot({ path: out + 'hero.png' })
await d.locator('input[type=file]').setInputFiles('/private/tmp/claude-501/s/411671936426/test.pdf'); await d.waitForTimeout(2200)
await d.evaluate(() => scrollTo(0, 0)); await d.waitForTimeout(400)
await d.screenshot({ path: out + 'result.png' })
const m = await page({ width: 390, height: 844 })
for (let y = 0; y < 6000; y += 500) { await m.evaluate((v) => scrollTo(0, v), y); await m.waitForTimeout(120) }
await m.evaluate(() => scrollTo(0, 0)); await m.waitForTimeout(400)
await m.screenshot({ path: out + 'phone.png' }); await m.screenshot({ path: out + 'phone-full.png', fullPage: true })
await b.close(); console.log('errors:', errs.length ? errs : 'none')
