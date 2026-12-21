import { chromium } from '../node_modules/playwright-core/index.mjs'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
await p.goto('http://localhost:5181/'); await p.waitForTimeout(3000)
await p.evaluate(() => { window.scrollTo = () => {}; Element.prototype.scrollIntoView = () => {} }) // keep the camera still
for (const t of [60, 120, 180]) {
  await p.getByRole('button', { name: 'Try a sample file' }).click(); await p.waitForTimeout(t)
  await p.locator('.v-open__gl').screenshot({ path: `cook/render/drop-${t}.png` }); await p.waitForTimeout(2500)
}
await b.close(); console.log('ok')
