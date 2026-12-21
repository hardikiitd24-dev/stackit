// node scripts/pdf-fixtures.mjs — extra fixtures for the PDF tools (all prefixed pdf-)
import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib'
import { readFileSync, writeFileSync } from 'node:fs'
import { Document, Packer, Paragraph } from 'docx'
import * as XLSX from 'xlsx'
import PptxGenJS from 'pptxgenjs'
const F = 'src/engine/fixtures/'
const sample = readFileSync(F + 'sample.pdf')

// Locked with a password ("open sesame"), AES-256 and AES-128
for (const [name, algorithm] of [['pdf-locked.pdf', 'AES-256'], ['pdf-locked-aes128.pdf', 'AES-128']]) {
  const d = await PDFDocument.load(sample); d.encrypt({ userPassword: 'open sesame', ownerPassword: 'owner pass', algorithm })
  writeFileSync(F + name, await d.save())
}
// Opens without a password but has an owner password (editing limits)
{ const d = await PDFDocument.load(sample); d.encrypt({ userPassword: '', ownerPassword: 'owner pass', permissions: { modifying: false, printing: false } }); writeFileSync(F + 'pdf-restricted.pdf', await d.save()) }

// A form with text, checkbox, dropdown and radio fields
{
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica), p = d.addPage([595, 842]), form = d.getForm()
  p.drawText('Membership form', { x: 50, y: 780, size: 20, font })
  const lbl = (t, y) => p.drawText(t, { x: 50, y: y + 6, size: 11, font })
  lbl('Full name', 720); form.createTextField('Full name').addToPage(p, { x: 160, y: 715, width: 300, height: 22 })
  lbl('Email', 680); form.createTextField('Email').addToPage(p, { x: 160, y: 675, width: 300, height: 22 })
  lbl('Agree', 640); form.createCheckBox('Agree').addToPage(p, { x: 160, y: 638, width: 16, height: 16 })
  lbl('Country', 600); const dd = form.createDropdown('Country'); dd.addOptions(['India', 'UK', 'USA']); dd.addToPage(p, { x: 160, y: 595, width: 150, height: 22 })
  lbl('Plan', 560); const rg = form.createRadioGroup('Plan'); rg.addOptionToPage('Basic', p, { x: 160, y: 558, width: 14, height: 14 }); rg.addOptionToPage('Pro', p, { x: 220, y: 558, width: 14, height: 14 })
  d.setTitle('Membership form')
  writeFileSync(F + 'pdf-form.pdf', await d.save())
}

// Mixed rotations and a landscape Letter page, to check text lands upright
{
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica)
  const sizes = [[595, 842, 0], [595, 842, 90], [792, 612, 0], [595, 842, 270]]
  sizes.forEach(([w, h, r], i) => { const p = d.addPage([w, h]); p.drawText(`Page ${i + 1}, rotation ${r}`, { x: 60, y: h - 80, size: 20, font }); p.drawRectangle({ x: 20, y: 20, width: w - 40, height: h - 40, borderColor: rgb(0.2, 0.4, 0.8), borderWidth: 2 }); p.setRotation(degrees(r)) })
  writeFileSync(F + 'pdf-rotated.pdf', await d.save())
}

// XMP metadata plus the usual info fields
{
  const d = await PDFDocument.load(sample)
  d.setSubject('Lease'); d.setKeywords(['rent', 'private']); d.setCreator('Word processor 1.0')
  const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>Sample Author</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`
  const s = d.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' }); d.catalog.set(d.context.obj('Metadata'), d.context.register(s))
  writeFileSync(F + 'pdf-xmp.pdf', await d.save())
}

// Damaged: written without object streams, then the cross-reference table and trailer are cut off and garbage appended
{
  const d = await PDFDocument.load(sample), b = Buffer.from(await d.save({ useObjectStreams: false }))
  // also break the page list: the Kids entry is misspelt and the Count is wrong, so readers find no pages
  const body = Buffer.from(b.subarray(0, b.lastIndexOf('xref')).toString('latin1').replace(/\/Kids \[[^\]]*\]\n\/Count 5/, (m) => m.replace('/Kids', '/Kidz').replace('/Count 5', '/Count 0')), 'latin1')
  writeFileSync(F + 'pdf-damaged.pdf', Buffer.concat([body, Buffer.from('xref\n0 9\ngarbage garbage\n%%EO')]))
}
// Beyond repair: a PDF header followed by noise
writeFileSync(F + 'pdf-broken.pdf', Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 7919) % 251))]))

// Office files with personal details
{
  const doc = new Document({ creator: 'Asha Rao', lastModifiedBy: 'Asha Rao', title: 'Secret plan', description: 'Internal', keywords: 'private', sections: [{ children: [new Paragraph('Hello from the document.')] }] })
  writeFileSync(F + 'pdf-meta.docx', await Packer.toBuffer(doc))
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['name', 'age'], ['Asha', 31]]), 'People')
  wb.Props = { Title: 'Budget', Author: 'Asha Rao', LastAuthor: 'Ben Ito', Company: 'Acme Ltd', Manager: 'Chen Li', CreatedDate: new Date('2024-01-02') }
  writeFileSync(F + 'pdf-meta.xlsx', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
  const pp = new PptxGenJS(); pp.author = 'Asha Rao'; pp.company = 'Acme Ltd'; pp.title = 'Roadmap'; pp.subject = 'Plans'; pp.addSlide().addText('Roadmap', { x: 1, y: 1, w: 6, h: 1 })
  writeFileSync(F + 'pdf-meta.pptx', await pp.write({ outputType: 'nodebuffer' }))
}
console.log('pdf fixtures written')
