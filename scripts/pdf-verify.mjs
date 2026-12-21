// node scripts/pdf-verify.mjs — re-opens the outputs of scripts/cases-pdf.json (in dist-engine-out/) and checks they really did the job.
// Uses pdf-lib plus poppler (pdfinfo / pdftotext) as an independent reader, and LibreOffice for the cleaned Office files.
import { PDFDocument, PDFName, PDFDict } from '@cantoo/pdf-lib'
import { readFileSync, mkdtempSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { unzipSync, strFromU8 } from 'fflate'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import mammoth from 'mammoth'
import * as XLSX from 'xlsx'
const D = (process.argv[2] ?? 'dist-engine-out') + '/', P = (n) => D + n
let bad = 0
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'BAD '} ${msg}`); if (!cond) bad++ }
const load = async (n, o = {}) => PDFDocument.load(readFileSync(P(n)), { updateMetadata: false, ...o })
const info = (n, pw) => { try { return execFileSync('pdfinfo', [...(pw ? ['-upw', pw] : []), P(n)], { stdio: ['ignore', 'pipe', 'pipe'] }).toString() } catch (e) { return 'ERROR ' + e.stderr } }
const txt = (n, page, pw) => execFileSync('pdftotext', [...(pw ? ['-upw', pw] : []), ...(page ? ['-f', String(page), '-l', String(page)] : []), '-layout', P(n), '-'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString()
const count = async (n) => (await load(n)).getPageCount()
const rot = (d) => d.getPages().map((p) => p.getRotation().angle)
const sizes = (d) => d.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`)

ok(await count('merge--sample merged.pdf') === 7 && txt('merge--sample merged.pdf', 6).includes('Second file, page 1'), 'merge: 7 pages, page 6 is second.pdf page 1')
for (let i = 1; i <= 5; i++) ok(await count(`split--sample page ${i}.pdf`) === 1 && txt(`split--sample page ${i}.pdf`).includes(`page ${i}`), `split every page: file ${i} is 1 page with the right text`)
ok(await count('split--sample pages 1-2.pdf') === 2 && await count('split--sample pages 3-5.pdf') === 3, 'split ranges: 2 + 3 pages')
ok(await count('split--sample pages 1-2, 5.pdf') === 3 && txt('split--sample pages 1-2, 5.pdf', 3).includes('page 5'), 'split extract: pages 1, 2, 5 in one file')
ok((await load('split--sample pages 1-2.pdf')).getTitle() === 'Sample agreement', 'split keeps the title')
{ const n = 'remove-pages--sample pages removed.pdf'; ok(await count(n) === 3 && [1, 2, 3].map((p) => txt(n, p)).every((t, i) => t.includes(`page ${[1, 3, 5][i]}`)), 'remove-pages: 3 left (1, 3, 5)') }
{ const n = 'reorder--sample reordered.pdf'; ok(await count(n) === 5 && [3, 1, 2, 4, 5].every((want, i) => txt(n, i + 1).includes(`page ${want}`)), 'reorder: pages read 3, 1, 2, 4, 5'); ok(!info(n).startsWith('ERROR'), 'reorder: poppler opens it cleanly') }
ok(JSON.stringify(rot(await load('rotate--sample rotated.pdf'))) === '[90,0,90,0,0]', 'rotate: pages 1 and 3 at 90°')
ok(JSON.stringify(rot(await load('rotate--pdf-restricted rotated.pdf'))) === '[180,180,180,180,180]' && /Encrypted:\s+no/.test(info('rotate--pdf-restricted rotated.pdf')), 'rotate on an owner-restricted PDF: 180° and no longer restricted')
{
  const d = await load('crop--pdf-rotated cropped.pdf'), mm20 = 20 * 72 / 25.4, b = d.getPages().map((p) => p.getCropBox())
  const near = (a, x) => Math.abs(a - x) < 0.5
  ok(near(b[0].height, 842 - mm20) && near(b[0].y, 0), 'crop: unrotated page lost 20 mm at the top')
  ok(near(b[1].x, mm20) && near(b[1].height, 842), 'crop: 90° page lost 20 mm on its own left (= top as seen)')
  ok(near(b[3].width, 595 - mm20) && near(b[3].x, 0), 'crop: 270° page lost 20 mm on its own right (= top as seen)')
}
{ const n = 'insert-pages--sample with pages added.pdf'; ok(await count(n) === 7 && txt(n, 3).includes('Second file, page 1') && txt(n, 5).includes('page 3'), 'insert-pages: inserted after page 2') }
{ const n = 'page-numbers--pdf-rotated numbered.pdf'; ok([1, 2, 3, 4].every((p) => txt(n, p).includes(`Page ${p} of 4`)), 'page-numbers: "Page n of 4" on every rotated/landscape page') }
{ const n = 'page-numbers--sample numbered.pdf'; ok(txt(n, 1).includes('3') && txt(n, 5).includes('7'), 'page-numbers: start at 3 → 3..7') }
{ const raw = (n, p) => execFileSync('pdftotext', ['-raw', '-f', String(p), '-l', String(p), P(n), '-']).toString().replace(/\s+/g, ''); ok([1, 2, 3, 4].every((p) => raw('watermark--pdf-rotated watermarked.pdf', p).includes('CONFIDENTIAL')) && txt('watermark--sample watermarked.pdf', 1).includes('DRAFT'), 'watermark: text on every page, including rotated ones') }
{ const t = txt('header-footer--sample with header and footer.pdf', 4); ok(t.includes('Rental agreement') && t.includes('Private and confidential'), 'header-footer: both on page 4') }
{ const t = txt('sign--sample signed.pdf', 5); ok(t.includes('Asha Rao') && /Signed \d+ \w+ \d{4}/.test(t) && !txt('sign--sample signed.pdf', 4).includes('Asha Rao'), 'sign: name + date on the last page only') }
{
  const d = await load('fill--pdf-form filled.pdf'), f = d.getForm()
  ok(f.getTextField('Full name').getText() === 'Asha Rao' && f.getTextField('Email').getText() === 'asha@example.com' && f.getCheckBox('Agree').isChecked() && f.getDropdown('Country').getSelected()[0] === 'UK' && f.getRadioGroup('Plan').getSelected() === 'Pro', 'fill: all 5 values stored')
  ok(txt('fill--pdf-form filled.pdf').includes('Asha Rao'), 'fill: value visible to another reader (appearance drawn)')
}
{
  const n = 'flatten--pdf-form flattened.pdf', d = await load(n)
  ok(d.getForm().getFields().length === 0 && /Form:\s+none/.test(info(n)), 'flatten: no fields left (pdf-lib and poppler agree)')
  ok(txt(n).includes('Membership form'), 'flatten: page content kept')
}
{
  const n = 'metadata--pdf-xmp clean.pdf', d = await load(n), i = info(n)
  ok(!d.context.trailerInfo.Info && !d.catalog.get(PDFName.of('Metadata')), 'metadata pdf: no Info dictionary, no XMP stream')
  ok(!/Title:|Author:|Producer:|Creator:|Subject:|Keywords:|CreationDate:/.test(i) && /Metadata Stream:\s+no/.test(i), 'metadata pdf: poppler sees no title/author/producer/dates/XMP')
  ok(!readFileSync(P(n)).toString('latin1').includes('Sample Author'), 'metadata pdf: author string gone from the bytes')
}
const lo = mkdtempSync(join(tmpdir(), 'pdfv-'))
for (const e of ['docx', 'xlsx', 'pptx']) {
  const n = `metadata--pdf-meta clean.${e}`, z = unzipSync(readFileSync(P(n))), core = strFromU8(z['docProps/core.xml']), app = z['docProps/app.xml'] ? strFromU8(z['docProps/app.xml']) : ''
  ok(!/Asha|Ben Ito|Chen Li|Acme|Secret plan|Budget|Roadmap/.test(core + app) && !z['docProps/custom.xml'], `metadata ${e}: names, company, title gone from docProps`)
  const ct = strFromU8(z['[Content_Types].xml']), rels = strFromU8(z['_rels/.rels'])
  ok(!ct.includes('custom.xml') && !rels.includes('custom.xml'), `metadata ${e}: no dangling references`)
  try { execFileSync('soffice', [`-env:UserInstallation=file://${lo}/profile`, '--headless', '--convert-to', 'pdf', '--outdir', lo, P(n)], { stdio: 'ignore', timeout: 120000 }) } catch { /* checked below */ }
  ok(existsSync(join(lo, `metadata--pdf-meta clean.pdf`)) && execFileSync('pdftotext', [join(lo, `metadata--pdf-meta clean.pdf`), '-']).toString().length > 0, `metadata ${e}: LibreOffice opens and converts it`)
  execFileSync('rm', ['-f', join(lo, `metadata--pdf-meta clean.pdf`)])
}
ok((await mammoth.extractRawText({ buffer: readFileSync(P('metadata--pdf-meta clean.docx')) })).value.includes('Hello from the document'), 'metadata docx: mammoth reads the text')
ok(XLSX.read(readFileSync(P('metadata--pdf-meta clean.xlsx'))).Sheets.People.A2.v === 'Asha', 'metadata xlsx: SheetJS reads the cells')
{
  const n = 'protect--sample protected.pdf'
  let enc = false; try { await load(n) } catch (e) { enc = /encrypted/i.test(e.message) }
  ok(enc, 'protect: pdf-lib refuses to open it without a password')
  ok(info(n).startsWith('ERROR') && /Incorrect password/.test(info(n)), 'protect: poppler asks for a password')
  ok(/AES-256/.test(info(n, 'open sesame')) && txt(n, 1, 'open sesame').includes('Rental agreement, page 1'), 'protect: opens with the password, AES-256, text intact')
  ok((await load(n, { password: 'open sesame' })).getPageCount() === 5, 'protect: pdf-lib opens it with the password')
}
for (const n of ['unlock--pdf-locked unlocked.pdf', 'unlock--pdf-locked-aes128 unlocked.pdf', 'unlock--pdf-restricted unlocked.pdf']) {
  const d = await load(n), i = info(n)
  ok(!d.isEncrypted && /Encrypted:\s+no/.test(i) && /Pages:\s+5/.test(i) && txt(n, 2).includes('Rental agreement, page 2'), `unlock: ${n.split('--')[1]} opens with no password, 5 pages, text intact`)
}
ok(/Title:\s+Sample agreement/.test(info('unlock--pdf-locked unlocked.pdf')), 'unlock: title kept')
{
  const n = 'page-size--pdf-rotated US Letter.pdf', d = await load(n)
  ok(JSON.stringify(sizes(d)) === '["612x792","792x612","792x612","792x612"]' && rot(d).every((r) => r === 0), 'page-size: Letter, rotated pages turned into landscape sheets')
  ok([1, 2, 3, 4].every((p) => txt(n, p).includes(`Page ${p}, rotation`)), 'page-size: content kept on each page')
}
{ const d = await load('n-up--sample 2-up.pdf'); ok(d.getPageCount() === 3 && sizes(d).every((s) => s === '842x595'), 'n-up 2: 5 pages → 3 A4 landscape sheets') }
{ const n = 'n-up--pdf-rotated 4-up.pdf', d = await load(n); ok(d.getPageCount() === 1 && sizes(d)[0] === '595x842' && [1, 2, 3, 4].every((p) => txt(n).includes(`Page ${p}, rotation`)), 'n-up 4: 4 pages on 1 A4 portrait sheet') }
{
  const n = 'repair--pdf-damaged repaired.pdf'
  let strict = true; try { execFileSync('pdfinfo', [P(n)], { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); strict = !execFileSync('sh', ['-c', `pdfinfo "${P(n)}" 2>&1 >/dev/null`]).toString().trim() } catch { strict = false }
  ok(strict && await count(n) === 5 && txt(n, 5).includes('Rental agreement, page 5'), 'repair: clean file (no poppler warnings), 5 pages, text intact')
  const dmg = execFileSync('sh', ['-c', 'pdfinfo src/engine/fixtures/pdf-damaged.pdf 2>&1 >/dev/null; true']).toString().trim()
  ok(dmg.length > 0, `repair: the input really was damaged (poppler said: ${dmg.split('\n')[0].slice(0, 60)})`)
}
console.log(bad ? `${bad} check(s) failed` : 'all checks passed')
process.exit(bad ? 1 : 0)
