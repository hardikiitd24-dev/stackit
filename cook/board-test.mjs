import { chromium } from '../node_modules/playwright-core/index.mjs'
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 140)))
await p.goto('http://localhost:5181/board.html'); await p.waitForTimeout(2000)
const out = {}
// 1. search: type, arrow, enter opens a picker for that tool's types
await p.keyboard.press('/'); await p.keyboard.type('split'); await p.waitForTimeout(250)
out.results = await p.locator('.finder__pop li strong').allInnerTexts()
let [ch] = await Promise.all([p.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), p.keyboard.press('Enter')])
out.enterOpensPicker = !!ch
if (ch) out.accept = (await ch.element().evaluate((e) => e.accept)).slice(0, 30)
// 2. a tool card with no file: picker for its types; choose a real PDF
const fs = await import('node:fs'); const pdf = '/private/tmp/claude-501/s/411671936426/test.pdf'
;[ch] = await Promise.all([p.waitForEvent('filechooser', { timeout: 4000 }), p.getByRole('button', { name: /^Compress PDF:/ }).click()])
await ch.setFiles(pdf); await p.waitForTimeout(2500)
out.top = await p.locator('.pick--top strong').first().innerText()
out.heading = await p.locator('.result__meta h2').innerText()
await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.screenshot({ path: 'cook/stills/board/result.png' })
// 3. with the PDF open, a PDF tool jumps straight to it
await p.getByRole('button', { name: /^Protect PDF:/ }).click(); await p.waitForTimeout(900)
out.topAfterProtect = await p.locator('.pick--top strong').first().innerText()
// 4. Start runs and finishes
await p.locator('.pick--top .btn').click(); await p.waitForTimeout(1700); out.done = await p.locator('.pick--top .btn').innerText()
// 5. the drop box and the format buttons open pickers
await p.getByRole('button', { name: 'Remove this file' }).click(); await p.waitForTimeout(500); await p.evaluate(() => scrollTo(0, 0))
;[ch] = await Promise.all([p.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), p.locator('.dz').click({ position: { x: 40, y: 40 } })])
out.dropBoxOpensPicker = !!ch
;[ch] = await Promise.all([p.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), p.getByRole('button', { name: 'Choose a PDF file' }).click()])
out.pdfButtonAccept = ch ? await ch.element().evaluate((e) => e.accept) : null
;[ch] = await Promise.all([p.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), p.getByRole('button', { name: 'Choose an iPhone photo file' }).click()])
out.heicButtonAccept = ch ? await ch.element().evaluate((e) => e.accept) : null
// 6. drop a file anywhere
const dt = await p.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' })); return d })
await p.dispatchEvent('body', 'dragenter', { dataTransfer: dt }); await p.waitForTimeout(150); out.veil = await p.locator('.dropveil').count()
await p.dispatchEvent('body', 'drop', { dataTransfer: dt }); await p.waitForTimeout(1200); out.afterDrop = await p.locator('.result__name').innerText()
// 7. a HEIC photo: the reason line explains the top pick
await p.getByRole('button', { name: 'Remove this file' }).click(); await p.waitForTimeout(400)
const dt2 = await p.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(3200000)], 'IMG_2041.HEIC', { type: 'image/heic' })); return d })
await p.dispatchEvent('body', 'drop', { dataTransfer: dt2 }); await p.waitForTimeout(1500)
out.heicTop = await p.locator('.pick--top strong').first().innerText(); out.heicWhy = await p.locator('.pick__why').innerText().catch(() => null)
const m = await b.newPage({ viewport: { width: 390, height: 844 } }); await m.goto('http://localhost:5181/board.html'); await m.waitForTimeout(2000)
await m.screenshot({ path: 'cook/stills/board/phone.png' })
out.phoneOverflow = await m.evaluate(() => document.documentElement.scrollWidth > innerWidth)
console.log(JSON.stringify({ ...out, errs }, null, 1)); await b.close()
