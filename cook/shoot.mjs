// Cook harness: one fixed camera per shot. Usage: node cook/shoot.mjs r01
import { chromium } from '../node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
const round = process.argv[2] || 'r01'
const out = `cook/stills/${round}/`; fs.mkdirSync(out, { recursive: true })
const URL = 'http://localhost:5181/'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] })
const errors = []
async function page(vp) {
  const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 })
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
  await p.goto(URL); await p.waitForTimeout(3500)
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
  return p
}
const at = async (p, sel, dy = 0) => { await p.evaluate(([s, d]) => { const e = document.querySelector(s); scrollTo(0, e.getBoundingClientRect().top + scrollY + d) }, [sel, dy]); await p.waitForTimeout(1400) }
const d = await page({ width: 1440, height: 900 })
await d.screenshot({ path: out + 'S01.png' })
if (process.argv[3] === 'poster') { await d.locator('.v-open__gl').screenshot({ path: 'public/intake-poster.png' }) }
await d.getByRole('button', { name: 'try a sample' }).click(); await d.waitForTimeout(2600)
await at(d, '#try', -10); await d.screenshot({ path: out + 'S02.png' })
await at(d, '#portal', -10)
const fix = d.locator('.v-fix'); if (await fix.isEnabled()) { await fix.click(); await d.waitForTimeout(1800) }
await d.screenshot({ path: out + 'S03.png' })
await at(d, '#tools', -10); await d.screenshot({ path: out + 'S04.png' })
await at(d, '.v-close', -10); await d.screenshot({ path: out + 'S05.png' })
const m = await page({ width: 390, height: 844 })
await m.screenshot({ path: out + 'S06.png' })
await b.close()
fs.writeFileSync(out + 'errors.txt', errors.join('\n') || 'none')
console.log('stills', round, 'errors:', errors.length ? errors.slice(0, 5) : 'none')
