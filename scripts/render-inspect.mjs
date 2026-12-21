// Inspect render outputs: node scripts/render-inspect.mjs
import mammoth from 'mammoth'
import * as XLSX from 'xlsx'
import { readFileSync } from 'node:fs'
const O = 'dist-engine-out/'
for (const f of ['pdf-word--render-report.docx', 'pdf-word--sample.docx']) {
  const r = await mammoth.convertToHtml({ buffer: readFileSync(O + f) }); console.log('==', f, '\n', r.value.slice(0, 1500))
}
for (const f of ['pdf-excel--render-report.xlsx', 'pdf-table--render-report tables.xlsx', 'pdf-excel--sample.xlsx']) {
  const wb = XLSX.read(readFileSync(O + f)); console.log('==', f, wb.SheetNames)
  for (const n of wb.SheetNames.slice(0, 2)) console.log(n, JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1 }).slice(0, 14)))
}
console.log('== csv\n' + readFileSync(O + 'pdf-table--render-report table.csv', 'utf8'))
console.log('== txt\n' + readFileSync(O + 'pdf-txt--sample.txt', 'utf8').slice(0, 300))
