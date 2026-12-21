// Makes public/og.png, the picture shown when a StackIt link is shared: the real home page at 1200x630.
// Run after building the site, with its preview running on port 5183.   node scripts/og-image.mjs
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
await p.goto('http://localhost:5183/', { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800)
await p.screenshot({ path: 'public/og.png' }); await b.close(); console.log('public/og.png written')
