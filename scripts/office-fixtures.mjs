// Office sample files for the office tools: node scripts/office-fixtures.mjs
// Writes src/engine/fixtures/office-*. Legacy .doc/.ppt/.odt are made with LibreOffice when it is installed.
import { writeFileSync, readFileSync, existsSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as docx from 'docx'
import * as XLSX from 'xlsx'
import PptxGenJS from 'pptxgenjs'
import { zipSync, strToU8 } from 'fflate'

const F = 'src/engine/fixtures/'
const photo = readFileSync(F + 'photo.jpg'), logo = readFileSync(F + 'logo.png')
const { Document, Packer, Paragraph, TextRun, HeadingLevel, ImageRun, Table, TableRow, TableCell, ExternalHyperlink, WidthType, AlignmentType, LevelFormat } = docx

// ---------- Word ----------
const lorem = 'Our team kept costs flat while sales grew in every region. The new warehouse opened two weeks early, and the delivery times dropped from five days to three. Customers noticed: repeat orders rose by a fifth, and support tickets fell for the third quarter in a row.'
const cell = (t, bold) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: t, bold })] })] })
const letter = new Document({
  creator: 'StackIt tests', title: 'Quarterly letter',
  numbering: { config: [{ reference: 'steps', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.START }] }] },
  sections: [{ children: [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Quarterly letter')] }),
    new Paragraph({ children: [new TextRun('Dear partners, this is the '), new TextRun({ text: 'third quarter', bold: true }), new TextRun(' report. Prices are in '), new TextRun({ text: 'euros (€)', italics: true }), new TextRun(' — café and naïve test, plus ₹ and 你好 that a plain font cannot draw.')] }),
    new Paragraph({ children: [new TextRun(lorem)] }),
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun('Highlights')] }),
    new Paragraph({ text: 'Sales up 18% on last year', bullet: { level: 0 } }),
    new Paragraph({ text: 'Two new stores in Pune and Leeds', bullet: { level: 0 } }),
    new Paragraph({ text: 'Leeds opened on a Sunday', bullet: { level: 1 } }),
    new Paragraph({ text: 'Delivery in three days', bullet: { level: 0 } }),
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun('Numbers by region')] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [
      new TableRow({ tableHeader: true, children: ['Region', 'Q2', 'Q3', 'Change'].map((t) => cell(t, true)) }),
      new TableRow({ children: ['North', '1,200', '1,450', '+21%'].map((t) => cell(t)) }),
      new TableRow({ children: ['South', '980', '1,010', '+3%'].map((t) => cell(t)) }),
      new TableRow({ children: ['West and the long name of the coastal region', '1,700', '2,050', '+21%'].map((t) => cell(t)) }),
    ] }),
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun('The new warehouse')] }),
    new Paragraph({ children: [new ImageRun({ type: 'png', data: logo, transformation: { width: 240, height: 320 } })] }),
    new Paragraph({ children: [new TextRun('Read more on '), new ExternalHyperlink({ link: 'https://example.com/report', children: [new TextRun({ text: 'our website', style: 'Hyperlink' })] }), new TextRun('.')] }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Next steps')] }),
    new Paragraph({ text: 'Hire two drivers', numbering: { reference: 'steps', level: 0 } }),
    new Paragraph({ text: 'Open the Leeds pickup point', numbering: { reference: 'steps', level: 0 } }),
    new Paragraph({ text: 'Review prices in March', numbering: { reference: 'steps', level: 0 } }),
    ...Array.from({ length: 8 }, (_, i) => new Paragraph({ children: [new TextRun(`${i + 1}. ${lorem}`)] })),
  ] }],
})
writeFileSync(F + 'office-letter.docx', await Packer.toBuffer(letter))

const second = new Document({ creator: 'StackIt tests', sections: [{ children: [
  new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Site visit notes')] }),
  new Paragraph({ children: [new TextRun({ text: 'Visited on 4 March. ', bold: true }), new TextRun('The roof needs work before winter.')] }),
  new Paragraph({ text: 'Fix the gutter', bullet: { level: 0 } }),
  new Paragraph({ text: 'Paint the north wall', bullet: { level: 0 } }),
  new Paragraph({ children: [new ImageRun({ type: 'jpg', data: photo, transformation: { width: 300, height: 400 } })] }),
  new Paragraph({ children: [new TextRun('End of notes.')] }),
] }] })
writeFileSync(F + 'office-second.docx', await Packer.toBuffer(second))

const plain = new Document({ sections: [{ children: [new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('No pictures here')] }), new Paragraph('Just text.')] }] })
writeFileSync(F + 'office-plain.docx', await Packer.toBuffer(plain))

// ---------- Excel ----------
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const sales = [['Store', 'City', ...months, 'Total']]
const cities = ['Delhi', 'Pune', 'Leeds', 'Lisbon', 'Austin']
for (let i = 0; i < 60; i++) sales.push([`Store ${i % 50 + 1}`, cities[i % 5], ...months.map((_, m) => 100 + ((i * 37 + m * 11) % 90))])
const ws1 = XLSX.utils.aoa_to_sheet(sales)
for (let r = 1; r <= 60; r++) { const row = sales[r]; const sum = row.slice(2).reduce((a, b) => a + b, 0); ws1[XLSX.utils.encode_cell({ r, c: 14 })] = { t: 'n', f: `SUM(C${r + 1}:N${r + 1})`, v: sum } }
ws1['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 60, c: 14 } })
const people = [['Name', 'City', 'Email'], ['  Asha   Rao ', ' Delhi', 'asha@example.com'], ['Ben  Ode', 'London  ', 'ben@example.com'], [], ['  Asha   Rao ', ' Delhi', 'asha@example.com'], ['Chen Li', 'Shanghai', 'chen@example.com'], ['', '', ''], ['Dara  Kim', 'Seoul', 'dara@example.com']]
const ws2 = XLSX.utils.aoa_to_sheet(people)
const ws3 = XLSX.utils.aoa_to_sheet([['Item', 'Price', 'Qty', 'Cost'], ['Paper', 4.5, 10], ['Ink', 22, 3], ['Total', '', '']])
ws3.D2 = { t: 'n', f: 'B2*C2', v: 45 }; ws3.D3 = { t: 'n', f: 'B3*C3', v: 66 }; ws3.D4 = { t: 'n', f: 'SUM(D2:D3)', v: 111 }; ws3.E1 = { t: 's', v: 'From sales' }; ws3.E2 = { t: 'n', f: 'Sales!O2', v: sales[1].slice(2).reduce((a, b) => a + b, 0) }
ws3['!ref'] = 'A1:E4'
const wb = XLSX.utils.book_new()
XLSX.utils.book_append_sheet(wb, ws1, 'Sales'); XLSX.utils.book_append_sheet(wb, ws2, 'People'); XLSX.utils.book_append_sheet(wb, ws3, 'Costs')
writeFileSync(F + 'office-book.xlsx', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
writeFileSync(F + 'office-book.xls', XLSX.write(wb, { type: 'buffer', bookType: 'biff8' }))
writeFileSync(F + 'office-people2.csv', 'name,email,city\nDara,dara@example.com,Seoul\nEli,eli@example.com,Oslo\n')
writeFileSync(F + 'office-nested.json', JSON.stringify([{ id: 1, name: 'Asha', address: { city: 'Delhi', pin: '110001' }, tags: ['new', 'vip'] }, { id: 2, name: 'Ben', address: { city: 'London' }, phone: '+44 20 0000' }], null, 1))

// ---------- PowerPoint ----------
async function deck(file, slides) {
  const p = new PptxGenJS(); p.layout = 'LAYOUT_16x9'; p.title = 'Test deck'
  for (const s of slides) {
    const sl = p.addSlide()
    if (s.title) sl.addText(s.title, { x: 0.5, y: 0.3, w: 9, h: 0.9, fontSize: 32, bold: true, color: '1F2A44' })
    if (s.bullets) sl.addText(s.bullets.map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), { x: 0.6, y: 1.4, w: s.img ? 4.6 : 8.8, h: 3.6, fontSize: 20, color: '333333', valign: 'top' })
    if (s.text) sl.addText(s.text, { x: 0.6, y: 4.6, w: 8.8, h: 0.6, fontSize: 14, italic: true, color: '666666' })
    if (s.img) sl.addImage({ data: 'image/jpeg;base64,' + s.img.toString('base64'), x: 5.6, y: 1.3, w: 3, h: 4 })
    if (s.table) sl.addTable(s.table.map((r) => r.map((t) => ({ text: t }))), { x: 0.6, y: 1.5, w: 8.8, fontSize: 16, border: { type: 'solid', pt: 1, color: '999999' } })
    if (s.fill) { sl.background = { color: s.fill } }
    if (s.notes) sl.addNotes(s.notes)
  }
  writeFileSync(F + file, await p.write({ outputType: 'nodebuffer' }))
}
await deck('office-deck.pptx', [
  { title: 'Spring plan 2027', text: 'Prepared for the board, March 2027', notes: 'Welcome everyone and thank the team.' },
  { title: 'What we learned', bullets: ['Customers want faster delivery', 'Prices are fine as they are', 'The app needs a simpler checkout'], notes: 'Spend most time on the checkout point.' },
  { title: 'The new warehouse', bullets: ['Opened two weeks early', 'Room for 40,000 parcels'], img: photo, notes: 'Show the photo and pause for questions.' },
  { title: 'Numbers by region', table: [['Region', 'Q2', 'Q3'], ['North', '1,200', '1,450'], ['South', '980', '1,010']], notes: 'North is the surprise.' },
])
await deck('office-deck2.pptx', [
  { title: 'Appendix: hiring', bullets: ['Two drivers', 'One designer'], notes: 'Only if asked.' },
  { title: 'Thank you', text: 'Questions welcome', fill: 'EEF3FF' },
])

// ---------- EPUB ----------
const enc = strToU8
const chap = (t, body) => `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${t}</title></head><body><h1>${t}</h1>${body}</body></html>`
writeFileSync(F + 'office-book.epub', zipSync({
  mimetype: [enc('application/epub+zip'), { level: 0 }],
  'META-INF/container.xml': enc('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
  'OEBPS/content.opf': enc('<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">test-book</dc:identifier><dc:title>The Small Harbour</dc:title><dc:creator>A. Writer</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="img" href="images/photo.jpg" media-type="image/jpeg"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>'),
  'OEBPS/text/ch1.xhtml': enc(chap('Chapter one: Arrival', '<p>The boat came in at <em>dawn</em>. Nobody was on the pier except the old harbour master, who waved.</p><p>' + 'The town was small and quiet. '.repeat(30) + '</p><img src="../images/photo.jpg" alt="The pier"/>')),
  'OEBPS/text/ch2.xhtml': enc(chap('Chapter two: The market', '<p>On Saturday the market filled the square.</p><ul><li>Fish</li><li>Bread</li><li>Lemons</li></ul><p>She bought <strong>three</strong> lemons.</p>')),
  'OEBPS/images/photo.jpg': photo,
}))

// ---------- Legacy formats, through LibreOffice when installed ----------
const soffice = ['/opt/homebrew/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'].find(existsSync)
if (soffice) {
  const tmp = mkdtempSync(join(tmpdir(), 'office-fx-'))
  const conv = (src, to, dest) => {
    execFileSync(soffice, ['--headless', '--convert-to', to, '--outdir', tmp, F + src], { stdio: 'ignore' })
    copyFileSync(join(tmp, src.replace(/\.[^.]+$/, '.' + to.split(':')[0])), F + dest)
  }
  conv('office-letter.docx', 'doc', 'office-legacy.doc')
  conv('office-letter.docx', 'odt', 'office-letter.odt')
  conv('office-deck.pptx', 'ppt', 'office-legacy.ppt')
  conv('office-book.xlsx', 'xls', 'office-book.xls') // a real Excel 97 file, formulas included
  conv('office-legacy.ppt', 'pptx', 'office-lo.pptx') // placeholders, layouts and a theme, the way most apps write .pptx
  rmSync(tmp, { recursive: true, force: true })
} else console.log('LibreOffice not found: skipped .doc, .odt and .ppt samples')
writeFileSync(F + 'office-fake.docx', 'this is not really a word file')
writeFileSync(F + 'office-empty.csv', '')
writeFileSync(F + 'office-rich.html', `<!doctype html><html><head><meta charset="utf-8"><title>Rich page</title><style>p{color:red}</style><script>alert(1)</script></head><body>
<h1>Field report</h1><p>Written by <a href="https://example.com/team">the team</a> on <em>12 May</em>. Prices: 4 € and 5 £.</p>
<h2>Checklist</h2><ol><li>Pack the tent<ul><li>Poles</li><li>Pegs</li></ul></li><li>Buy <strong>water</strong></li></ol>
<blockquote>Leave no trace.</blockquote><pre>  ls -la
  cd camp</pre>
<table><thead><tr><th>Day</th><th>Distance</th><th>Notes</th></tr></thead><tbody><tr><td>Mon</td><td>12 km</td><td>Rain in the afternoon, slow going on the ridge</td></tr><tr><td>Tue</td><td>18 km</td><td>Sunny</td></tr></tbody></table>
<p><img src="data:image/jpeg;base64,${photo.toString('base64')}" width="240" alt="Camp"></p>
<p><img src="https://example.com/remote.png" alt="Remote picture"></p><hr><p>End of report.</p></body></html>`)
console.log('office fixtures written')
