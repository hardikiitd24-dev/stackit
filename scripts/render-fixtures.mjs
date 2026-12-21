// Fixtures for the render family (src/engine/render.ts). node scripts/render-fixtures.mjs
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib'
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx'
import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
const F = 'src/engine/fixtures/'

// 1. A two-page report: title, paragraphs, bold subheadings, a table, and the word "confidential" for redaction.
{
  const doc = await PDFDocument.create()
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  let p = doc.addPage([595, 842]), y = 780
  const line = (s, size = 11, font = reg, x = 60) => { p.drawText(s, { x, y, size, font, color: rgb(0.1, 0.1, 0.1) }); y -= size * 1.45 }
  line('Quarterly report', 24, bold); y -= 10
  line('This report covers sales for the first three quarters of the year. Numbers are in thousands')
  line('and include every region where the company sells. The figures are confidential until the')
  line('board meeting in October.')
  y -= 12
  line('Sales by region', 16, bold); y -= 4
  const cols = [60, 220, 320, 420], rows = [['Region', 'Q1', 'Q2', 'Q3'], ['North', '1,200', '1,350', '1,410'], ['South', '980', '1,020', '1,105'], ['East', '1,540', '1,610', '1,700'], ['West', '760', '820', '905'], ['Total', '4,480', '4,800', '5,120']]
  for (const [ri, r] of rows.entries()) { r.forEach((c, ci) => p.drawText(c, { x: cols[ci], y, size: 11, font: ri === 0 ? bold : reg })); y -= 20 }
  y -= 12
  line('What changed', 16, bold); y -= 4
  line('East grew fastest because of the new shop in the city centre. West is still the smallest')
  line('region but grew every quarter.')
  p = doc.addPage([595, 842]); y = 780
  line('Next steps', 16, bold); y -= 4
  line('Hire two more people for the South team before the end of the year. Keep this page')
  line('confidential. Review prices in the West in January.')
  y -= 12
  line('Contacts', 16, bold); y -= 4
  line('Asha Rao, sales lead. Ben Ortiz, finance. Both are CONFIDENTIAL contacts.')
  doc.setTitle('Quarterly report')
  writeFileSync(F + 'render-report.pdf', await doc.save())
}

// 2. A PDF with pictures: a photo page, a logo page and a text-only page.
{
  const doc = await PDFDocument.create(), reg = await doc.embedFont(StandardFonts.Helvetica)
  const jpg = await doc.embedJpg(readFileSync(F + 'photo.jpg')), png = await doc.embedPng(readFileSync(F + 'logo.png'))
  let p = doc.addPage([595, 842]); p.drawText('Holiday photo', { x: 60, y: 780, size: 20, font: reg })
  const s1 = Math.min(475 / jpg.width, 600 / jpg.height); p.drawImage(jpg, { x: 60, y: 760 - jpg.height * s1, width: jpg.width * s1, height: jpg.height * s1 })
  p = doc.addPage([595, 842]); p.drawText('Logo', { x: 60, y: 780, size: 20, font: reg })
  const s2 = Math.min(475 / png.width, 600 / png.height); p.drawImage(png, { x: 60, y: 760 - png.height * s2, width: png.width * s2, height: png.height * s2 })
  p = doc.addPage([595, 842]); for (let l = 0; l < 20; l++) p.drawText(`Text page line ${l + 1}. No pictures here.`, { x: 60, y: 780 - l * 22, size: 12, font: reg })
  writeFileSync(F + 'render-images.pdf', await doc.save())
}

// 3. An edited copy of sample.pdf for compare: two lines changed, one removed, one added.
{
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= 5; i++) {
    const p = doc.addPage([595, 842]); p.drawText(`Rental agreement, page ${i}`, { x: 60, y: 770, size: 22, font })
    const lines = []
    for (let l = 0; l < 26; l++) lines.push(`Line ${l + 1}: the tenant pays rent of 1,200 on the first day of each month.`)
    if (i === 2) { lines[4] = 'Line 5: the tenant pays rent of 1,350 on the first day of each month.'; lines.splice(10, 1) }
    if (i === 4) { lines[0] = 'Line 1: the tenant pays rent of 1,200 on the fifth day of each month.'; lines.push('Line 27: pets are allowed with written permission.') }
    lines.forEach((s, l) => p.drawText(s, { x: 60, y: 720 - l * 24, size: 11, font, color: rgb(0.1, 0.1, 0.1) }))
  }
  writeFileSync(F + 'render-sample-edited.pdf', await doc.save())
}

// 4. Word and text versions of the meeting notes for compare.
{
  const d = new Document({ sections: [{ children: [
    new Paragraph({ text: 'Meeting notes', heading: HeadingLevel.HEADING_1 }),
    new Paragraph({ children: [new TextRun('The budget for March is 4,800.')] }),
    new Paragraph('We agreed to hire two designers in April.'),
    new Paragraph('The office move happens on 19 May.'),
    new Paragraph('Lunch is on the company every Friday.'),
    new Paragraph('Next review: June.'),
  ] }] })
  writeFileSync(F + 'render-notes.docx', await Packer.toBuffer(d))
}

// 5. A scanned-looking PDF (pages are only pictures) — made by the engine's own grayscale tool; copy it in if it exists.
if (existsSync('dist-engine-out/grayscale--sample grey.pdf')) copyFileSync('dist-engine-out/grayscale--sample grey.pdf', F + 'render-scan.pdf')
// 6. A photo of a text page for OCR on pictures (a page rendered by pdf-jpg).
if (existsSync('dist-engine-out/pdf-jpg--sample page 1.jpg')) copyFileSync('dist-engine-out/pdf-jpg--sample page 1.jpg', F + 'render-text-photo.jpg')
console.log('render fixtures written')
