// Sample files for testing the tools. Office samples are made by the family that needs them.
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib'
import { writeFileSync, copyFileSync } from 'node:fs'
const F = 'src/engine/fixtures/'
const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica)
for (let i = 1; i <= 5; i++) { const p = doc.addPage([595, 842]); p.drawText(`Rental agreement, page ${i}`, { x: 60, y: 770, size: 22, font })
  for (let l = 0; l < 26; l++) p.drawText(`Line ${l + 1}: the tenant pays rent of 1,200 on the first day of each month.`, { x: 60, y: 720 - l * 24, size: 11, font, color: rgb(0.1, 0.1, 0.1) }) }
doc.setTitle('Sample agreement'); doc.setAuthor('Sample Author')
writeFileSync(F + 'sample.pdf', await doc.save())
const d2 = await PDFDocument.create(), f2 = await d2.embedFont(StandardFonts.Helvetica)
for (let i = 1; i <= 2; i++) d2.addPage([595, 842]).drawText(`Second file, page ${i}`, { x: 60, y: 770, size: 22, font: f2 })
writeFileSync(F + 'second.pdf', await d2.save())
copyFileSync('/private/tmp/claude-501/s/411671936426/detset/09.jpg', F + 'photo.jpg')
writeFileSync(F + 'notes.txt', 'Meeting notes\n\nThe budget for March is 4,200.\nthe budget for March is 4,200.\nWe agreed to hire two designers in April.\nThe office move happens on 12 May.\n\n\nNext review: June.\n')
writeFileSync(F + 'people.csv', 'name,city,age\nAsha, Delhi ,31\nBen,London,28\nAsha, Delhi ,31\nChen,Shanghai,40\n')
writeFileSync(F + 'people.json', JSON.stringify([{ name: 'Asha', city: 'Delhi', age: 31 }, { name: 'Ben', city: 'London', age: 28 }]))
writeFileSync(F + 'page.html', '<!doctype html><html><head><title>Trip plan</title></head><body><h1>Trip plan</h1><p>We fly to Lisbon on <b>3 June</b>.</p><ul><li>Hotel booked</li><li>Car not booked</li></ul></body></html>')
writeFileSync(F + 'readme.md', '# Project\n\nA **short** note with a [link](https://example.com).\n\n- one\n- two\n')
console.log('fixtures written')
