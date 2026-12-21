import { chromium } from '../node_modules/playwright-core/index.mjs'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] })
for (const [vp, tag] of [[{ width: 1440, height: 900 }, 'd'], [{ width: 390, height: 844 }, 'm']]) {
  const p = await b.newPage({ viewport: vp }); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.goto('http://localhost:5181/'); await p.waitForTimeout(2500)
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
  await p.getByRole('button', { name: 'try a sample' }).click(); await p.waitForTimeout(2200)
  await p.evaluate(() => scrollTo(0, document.querySelector('#portal').offsetTop - 10)); await p.waitForTimeout(600)
  await p.screenshot({ path: `cook/stills/portal-${tag}-before.png` })
  await p.locator('.v-fix').click(); await p.waitForTimeout(1400)
  await p.screenshot({ path: `cook/stills/portal-${tag}-after.png` })
  console.log(tag, errs.length ? errs : 'no errors'); await p.close()
}
await b.close()
