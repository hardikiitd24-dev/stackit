// Sample files in many scripts, for the PDF writers' fonts: node scripts/intl-fixtures.mjs → src/engine/fixtures/intl-*
import { writeFileSync } from 'node:fs'
import * as docx from 'docx'
import * as XLSX from 'xlsx'
import PptxGenJS from 'pptxgenjs'
const F = 'src/engine/fixtures/'
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType } = docx
const L = [
  ['Arabic', 'مرحبا بكم في التقرير السنوي لعام 2026، وقد ارتفعت المبيعات بنسبة 18٪ في كل المناطق.'],
  ['Hebrew', 'שלום וברוכים הבאים לדוח השנתי. המכירות עלו ב־18 אחוז.'],
  ['Hindi', 'नमस्ते, यह वर्ष 2026 की वार्षिक रिपोर्ट है। बिक्री में क्षेत्रीय वृद्धि हुई।'],
  ['Tamil', 'வணக்கம், இது ஆண்டு அறிக்கை.'], ['Bengali', 'নমস্কার, এটি বার্ষিক প্রতিবেদন।'],
  ['Thai', 'สวัสดีครับ นี่คือรายงานประจำปี ยอดขายเพิ่มขึ้นในทุกภูมิภาค'],
  ['Chinese', '您好，这是二〇二六年的年度报告。各地区的销售额均有增长。'],
  ['Japanese', 'こんにちは、これは年次報告書です。売上はすべての地域で伸びました。'],
  ['Korean', '안녕하세요, 연례 보고서입니다. 모든 지역에서 매출이 늘었습니다.'],
  ['Russian', 'Здравствуйте, это годовой отчёт. Продажи выросли во всех регионах.'],
  ['Greek', 'Γεια σας, αυτή είναι η ετήσια έκθεση.'], ['Vietnamese', 'Xin chào, đây là báo cáo thường niên.'],
  ['Polish', 'Dzień dobry, oto raport roczny: łódź, żółć, ćma.'],
]
const longZh = '各地区的销售额均有增长，新仓库提前两周开业，交货时间从五天缩短到三天。'.repeat(6)
const longAr = 'افتتح المستودع الجديد قبل أسبوعين من موعده، وانخفضت مدة التسليم من خمسة أيام إلى ثلاثة. '.repeat(4)
const longTh = 'คลังสินค้าแห่งใหม่เปิดเร็วกว่ากำหนดสองสัปดาห์และเวลาจัดส่งลดลงจากห้าวันเหลือสามวัน'.repeat(4)
const cell = (t, bold) => new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [new TextRun({ text: t, bold })] })] })
const doc = new Document({ creator: 'StackIt tests', title: 'Hello in many languages', sections: [{ children: [
  new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Hello in many languages · 多语言 · متعدد اللغات')] }),
  ...L.map(([k, v]) => new Paragraph({ children: [new TextRun({ text: `${k}: `, bold: true }), new TextRun(v)] })),
  new Paragraph({ children: [new TextRun({ text: 'Bold: ', bold: true }), new TextRun({ text: 'Жирный · 粗体 · عريض · मोटा', bold: true }), new TextRun(' and italic: '), new TextRun({ text: 'Курсив · 斜体 · तिरछा', italics: true })] }),
  new Paragraph({ children: [new TextRun('Prices: ₹1,200 · ₩9,000 · ₽450 · € 30 · → ✓')] }),
  new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun('长段落 Long paragraphs')] }),
  new Paragraph({ children: [new TextRun(longZh)] }), new Paragraph({ children: [new TextRun(longAr)] }), new Paragraph({ children: [new TextRun(longTh)] }),
  new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: [cell('City', true), cell('Name', true)] }),
    ...[['القاهرة', 'محمد'], ['東京', '山田太郎'], ['서울', '김민준'], ['मुंबई', 'अनन्या'], ['Москва', 'Иван']].map(([a, b]) => new TableRow({ children: [cell(a), cell(b)] }))] }),
] }] })
writeFileSync(F + 'intl-letter.docx', await Packer.toBuffer(doc))
const wb = XLSX.utils.book_new()
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Language', 'Greeting', 'Sales'], ...L.map(([k, v], i) => [k, v.split(/[،,。、]/)[0], 1000 + i * 37])]), 'Greetings')
writeFileSync(F + 'intl-book.xlsx', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
const pp = new PptxGenJS(); pp.layout = 'LAYOUT_WIDE'
for (const [t, b] of [['年次報告書 2026', '売上はすべての地域で伸びました'], ['التقرير السنوي', 'ارتفعت المبيعات بنسبة 18٪'], ['वार्षिक रिपोर्ट', 'बिक्री में वृद्धि हुई'], ['연례 보고서', '모든 지역에서 매출이 늘었습니다']]) {
  const s = pp.addSlide(); s.addText(t, { x: 0.6, y: 0.5, w: 12, h: 1.2, fontSize: 40, bold: true }); s.addText(b, { x: 0.6, y: 2, w: 12, h: 1, fontSize: 24 })
}
writeFileSync(F + 'intl-deck.pptx', Buffer.from(await pp.write({ outputType: 'arraybuffer' })))
writeFileSync(F + 'intl-notes.txt', L.map(([k, v]) => `${k}\n${v}`).join('\n\n') + '\n')
console.log('intl fixtures written')
