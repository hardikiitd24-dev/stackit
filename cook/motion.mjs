import { chromium } from '../node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto('http://localhost:5181/'); await p.waitForTimeout(3000)
const out = 'cook/stills/motion/'; fs.mkdirSync(out, { recursive: true })
// 1. frame strip of a drop: glass + reading
await p.getByRole('button', { name: 'try a sample' }).click()
for (const t of [0, 150, 350, 600, 900]) { await p.waitForTimeout(t ? t - (t === 150 ? 0 : [0,150,350,600,900][[0,150,350,600,900].indexOf(t)-1]) : 0); await p.screenshot({ path: `${out}drop-${t}.png` }) }
await p.waitForTimeout(1600)
const scrolled = await p.evaluate(() => Math.round(document.querySelector('#try').getBoundingClientRect().top))
// 2. quick switch between samples: one reading stays
await p.evaluate(() => scrollTo(0, document.querySelector('#try').offsetTop))
const chips = p.locator('.v-x'); await chips.click(); await p.waitForTimeout(200)
const sampleBtns = p.locator('.v-samples .v-chip')
await sampleBtns.nth(0).click(); await p.waitForTimeout(90); await sampleBtns.count() // reading replaces list; use x then another
const mountedDuring = await p.locator('.v-read').count()
await p.locator('.v-x').click(); await p.waitForTimeout(60); await p.locator('.v-samples .v-chip').nth(4).click(); await p.waitForTimeout(60)
await p.locator('.v-x').click(); await p.waitForTimeout(60); await p.locator('.v-samples .v-chip').nth(5).click(); await p.waitForTimeout(500)
const mountedAfter = await p.locator('.v-read').count()
const name = await p.locator('.v-file__name strong').innerText()
// 3. fix-all interrupted by editing the rules
await p.evaluate(() => scrollTo(0, document.querySelector('#portal').offsetTop))
await p.getByRole('button', { name: 'Visa photo' }).click(); await p.waitForTimeout(100)
const fix = p.locator('.v-fix'); const before = await fix.innerText()
await fix.click(); await p.waitForTimeout(350)
await p.getByRole('button', { name: 'University portal' }).click(); await p.waitForTimeout(1400)
const okAfterEdit = await p.locator('.v-flow__row:is([data-st=ok],[data-st=fixed])').count(), rulesAfterEdit = await p.locator('.v-flow__row').count()
const expectOk = await p.evaluate(() => 0)
// 4. scroll is not stolen when the user scrolls
await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400)
await p.getByRole('button', { name: 'try a sample' }).click(); await p.waitForTimeout(200); await p.mouse.wheel(0, 120); await p.waitForTimeout(1500)
const yAfterWheel = await p.evaluate(() => Math.round(scrollY))
console.log(JSON.stringify({ autoScrollLandedAt: scrolled, mountedDuring, mountedAfter, finalFile: name, fixButtonBefore: before, rulesAfterEdit, okAfterEdit, yAfterWheel, errs }))
await b.close()
