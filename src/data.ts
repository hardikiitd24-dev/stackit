// The tool catalog, the file kinds, and the suggestion engine.
// Base weights are SAMPLE numbers for this draft, not measured usage.

export type Kind = 'pdf' | 'word' | 'ppt' | 'excel' | 'csv' | 'json' | 'image' | 'heic' | 'text' | 'html' | 'epub' | 'zip'

export const KINDS: Record<Kind, { label: string; plural: string; color: string; tag: string; ext: string[] }> = {
  pdf: { label: 'PDF', plural: 'PDFs', color: '#e5322d', tag: 'PDF', ext: ['pdf'] },
  word: { label: 'Word file', plural: 'Word files', color: '#2b5cd6', tag: 'DOC', ext: ['docx', 'doc', 'odt', 'rtf', 'pages'] },
  ppt: { label: 'PowerPoint', plural: 'presentations', color: '#d2501f', tag: 'PPT', ext: ['pptx', 'ppt', 'odp', 'key'] },
  excel: { label: 'spreadsheet', plural: 'spreadsheets', color: '#1d7a46', tag: 'XLS', ext: ['xlsx', 'xls', 'ods', 'numbers'] },
  csv: { label: 'CSV file', plural: 'CSV files', color: '#1d7a46', tag: 'CSV', ext: ['csv', 'tsv'] },
  json: { label: 'JSON file', plural: 'JSON files', color: '#55565c', tag: 'JSON', ext: ['json'] },
  image: { label: 'image', plural: 'images', color: '#7a5af0', tag: 'IMG', ext: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'svg'] },
  heic: { label: 'iPhone photo', plural: 'iPhone photos', color: '#7a5af0', tag: 'HEIC', ext: ['heic', 'heif'] },
  text: { label: 'text file', plural: 'text files', color: '#55565c', tag: 'TXT', ext: ['txt', 'md', 'markdown'] },
  html: { label: 'web page', plural: 'web pages', color: '#55565c', tag: 'HTML', ext: ['html', 'htm', 'mhtml'] },
  epub: { label: 'eBook', plural: 'eBooks', color: '#a2652a', tag: 'EPUB', ext: ['epub', 'mobi'] },
  zip: { label: 'ZIP archive', plural: 'ZIP archives', color: '#8a7a52', tag: 'ZIP', ext: ['zip', '7z', 'rar'] },
}

export type Family = 'pdf' | 'office' | 'images' | 'read'
export const FAMILIES: { id: Family; name: string }[] = [
  { id: 'pdf', name: 'PDF' },
  { id: 'office', name: 'Office files' },
  { id: 'images', name: 'Images' },
  { id: 'read', name: 'Summarise and translate' },
]

export type Cat =
  | 'to-pdf' | 'from-pdf' | 'organize' | 'optimize' | 'edit' | 'scan' | 'sign' | 'secure' | 'fix'
  | 'word' | 'slides' | 'sheets' | 'text'
  | 'image' | 'limit' | 'photo' | 'package'
  | 'read'

export const CATS: { id: Cat; family: Family; name: string; blurb: string }[] = [
  { id: 'to-pdf', family: 'pdf', name: 'Convert to PDF', blurb: 'Turn anything into a PDF that looks the same everywhere.' },
  { id: 'from-pdf', family: 'pdf', name: 'Convert from PDF', blurb: 'Get editable files, images and text back out of a PDF.' },
  { id: 'organize', family: 'pdf', name: 'Organize pages', blurb: 'Combine, split, reorder, rotate and crop pages.' },
  { id: 'optimize', family: 'pdf', name: 'Make files smaller', blurb: 'Get under upload limits, one file or many.' },
  { id: 'edit', family: 'pdf', name: 'Edit and mark up', blurb: 'Add text, highlights, numbers, watermarks and headers.' },
  { id: 'scan', family: 'pdf', name: 'Scan and extract', blurb: 'Scans to searchable PDFs; images and tables back out.' },
  { id: 'sign', family: 'pdf', name: 'Fill and sign', blurb: 'Fill forms, sign, add fields, flatten when done.' },
  { id: 'secure', family: 'pdf', name: 'Prepare to share', blurb: 'Passwords, redaction, metadata, version compare.' },
  { id: 'fix', family: 'pdf', name: 'Fix and print', blurb: 'Repair, resize to A4 or Letter, print several per sheet, archive.' },
  { id: 'word', family: 'office', name: 'Word and documents', blurb: 'Convert, merge, compare and clean documents.' },
  { id: 'slides', family: 'office', name: 'PowerPoint and slides', blurb: 'Handouts, notes, images and smaller decks.' },
  { id: 'sheets', family: 'office', name: 'Excel and CSV', blurb: 'Convert, combine, split and clean tables.' },
  { id: 'text', family: 'office', name: 'Plain text', blurb: 'Count, compare, clean and convert text.' },
  { id: 'image', family: 'images', name: 'Convert an image', blurb: 'Between HEIC, JPG, PNG, WebP and SVG.' },
  { id: 'limit', family: 'images', name: 'Meet an upload limit', blurb: 'Exact size in KB, exact pixels, exact ratio.' },
  { id: 'photo', family: 'images', name: 'Prepare a photo or scan', blurb: 'Straighten, crop, cut out, strip location, read text.' },
  { id: 'package', family: 'images', name: 'Package files', blurb: 'One PDF from photos, ZIP in and out, rename in bulk.' },
  { id: 'read', family: 'read', name: 'Read and understand', blurb: 'Summaries, questions, translation.' },
]

export type Tool = { id: string; name: string; cat: Cat; from: Kind[]; out: string; desc: string }

const PDF: Kind[] = ['pdf']
/** The tool's own web address, such as "compress-pdf" for stackit-docs.pages.dev/compress-pdf. */
export const slugOf = (t: { name: string }) => t.name.toLowerCase().replace(/pdf\/a\b/g, 'pdfa').replace(/&/g, ' ').replace(/\b(or|and|a|an|the|your)\b/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
export const TOOLS: Tool[] = [
  // ---------- PDF: convert to PDF
  { id: 'word-pdf', name: 'Word to PDF', cat: 'to-pdf', from: ['word'], out: 'PDF', desc: 'Send a CV, letter or report that opens the same on every device.' },
  { id: 'excel-pdf', name: 'Excel to PDF', cat: 'to-pdf', from: ['excel', 'csv'], out: 'PDF', desc: 'Fit wide sheets onto printable pages.' },
  { id: 'ppt-pdf', name: 'PowerPoint to PDF', cat: 'to-pdf', from: ['ppt'], out: 'PDF', desc: 'Share slides without fonts or animations breaking.' },
  { id: 'heic-pdf', name: 'HEIC to PDF', cat: 'to-pdf', from: ['heic'], out: 'PDF', desc: 'Turn iPhone photos into one PDF for forms and email.' },
  { id: 'img-pdf', name: 'JPG or PNG to PDF', cat: 'to-pdf', from: ['image'], out: 'PDF', desc: 'Put photos of ID cards, receipts or notes into a PDF.' },
  { id: 'txt-pdf', name: 'Text to PDF', cat: 'to-pdf', from: ['text'], out: 'PDF', desc: 'Give a plain note a clean page layout.' },
  { id: 'html-pdf', name: 'Web page or HTML to PDF', cat: 'to-pdf', from: ['html'], out: 'PDF', desc: 'Save an article, ticket or receipt page for later.' },
  { id: 'epub-pdf', name: 'eBook to PDF', cat: 'to-pdf', from: ['epub'], out: 'PDF', desc: 'Read or print a book on any device.' },
  // ---------- PDF: convert from PDF
  { id: 'pdf-word', name: 'PDF to editable Word', cat: 'from-pdf', from: PDF, out: 'DOCX', desc: 'Edit a contract, form or report you received as a PDF.' },
  { id: 'pdf-excel', name: 'PDF to Excel', cat: 'from-pdf', from: PDF, out: 'XLSX', desc: 'Pull tables from statements and invoices into rows.' },
  { id: 'pdf-ppt', name: 'PDF to PowerPoint', cat: 'from-pdf', from: PDF, out: 'PPTX', desc: 'Turn a PDF deck back into slides you can change.' },
  { id: 'pdf-jpg', name: 'PDF to JPG or PNG', cat: 'from-pdf', from: PDF, out: 'JPG/PNG', desc: 'Save each page as an image to post or upload.' },
  { id: 'pdf-txt', name: 'PDF to plain text', cat: 'from-pdf', from: PDF, out: 'TXT', desc: 'Copy all the words out, without layout.' },
  // ---------- PDF: organize pages
  { id: 'merge', name: 'Merge PDFs', cat: 'organize', from: PDF, out: 'PDF', desc: 'Combine several files into one, in the order you choose.' },
  { id: 'split', name: 'Split or extract pages', cat: 'organize', from: PDF, out: 'PDFs', desc: 'Split into parts, or pull out just the pages you pick.' },
  { id: 'remove-pages', name: 'Delete pages', cat: 'organize', from: PDF, out: 'PDF', desc: 'Drop blank or unwanted pages.' },
  { id: 'reorder', name: 'Reorder pages', cat: 'organize', from: PDF, out: 'PDF', desc: 'Drag pages into the right order.' },
  { id: 'rotate', name: 'Rotate pages', cat: 'organize', from: PDF, out: 'PDF', desc: 'Fix sideways or upside-down scans.' },
  { id: 'crop', name: 'Crop pages', cat: 'organize', from: PDF, out: 'PDF', desc: 'Trim margins and scanner edges.' },
  { id: 'insert-pages', name: 'Insert or replace pages', cat: 'organize', from: PDF, out: 'PDF', desc: 'Swap in a corrected page without redoing the file.' },
  // ---------- PDF: make files smaller
  { id: 'compress', name: 'Compress PDF', cat: 'optimize', from: PDF, out: 'PDF', desc: 'Make a PDF smaller, or shrink it under a size limit like 2 MB.' },
  // ---------- PDF: edit and mark up
  { id: 'edit', name: 'Add text or images', cat: 'edit', from: PDF, out: 'PDF', desc: 'Type on the page, place a logo or photo, fix a typo.' },
  { id: 'annotate', name: 'Highlight and annotate', cat: 'edit', from: PDF, out: 'PDF', desc: 'Mark up a draft with highlights and comments.' },
  { id: 'page-numbers', name: 'Add page numbers', cat: 'edit', from: PDF, out: 'PDF', desc: 'Number pages for print or submission.' },
  { id: 'watermark', name: 'Add a watermark', cat: 'edit', from: PDF, out: 'PDF', desc: 'Stamp DRAFT, COPY or your name across pages.' },
  { id: 'header-footer', name: 'Add headers or footers', cat: 'edit', from: PDF, out: 'PDF', desc: 'Repeat a title, date or reference on every page.' },
  // ---------- PDF: scan and extract
  { id: 'ocr', name: 'Make a scan searchable (OCR)', cat: 'scan', from: PDF, out: 'PDF', desc: 'Read the text in scanned pages so you can search and copy it.' },
  { id: 'extract-images', name: 'Extract images from PDF', cat: 'scan', from: PDF, out: 'JPG/PNG', desc: 'Save every picture inside a PDF at full quality.' },
  { id: 'pdf-table', name: 'Extract tables to Excel or CSV', cat: 'scan', from: PDF, out: 'XLSX/CSV', desc: 'Get the numbers out of a statement or report.' },
  // ---------- PDF: fill and sign
  { id: 'fill', name: 'Fill a form', cat: 'sign', from: PDF, out: 'PDF', desc: 'Type into boxes, tick options, add the date.' },
  { id: 'sign', name: 'Add a signature', cat: 'sign', from: ['pdf', 'word'], out: 'PDF', desc: 'Draw, type or upload your signature.' },
  { id: 'form-fields', name: 'Create fillable fields', cat: 'sign', from: ['pdf', 'word'], out: 'PDF', desc: 'Turn a plain form into one others can type into.' },
  { id: 'flatten', name: 'Flatten a completed form', cat: 'sign', from: PDF, out: 'PDF', desc: 'Lock answers and signatures into the page.' },
  // ---------- PDF: prepare to share
  { id: 'protect', name: 'Password-protect a PDF', cat: 'secure', from: ['pdf', 'word', 'excel'], out: 'PDF', desc: 'Only people with the password can open it.' },
  { id: 'unlock', name: 'Remove a password', cat: 'secure', from: PDF, out: 'PDF', desc: 'Open your own locked file for good, with its password.' },
  { id: 'redact', name: 'Permanently redact', cat: 'secure', from: PDF, out: 'PDF', desc: 'Remove account numbers and addresses for good, not just cover them.' },
  { id: 'metadata', name: 'Remove metadata and hidden data', cat: 'secure', from: ['pdf', 'word', 'ppt', 'excel'], out: 'Same', desc: 'Strip author, comments, tracked changes and edit history.' },
  { id: 'compare', name: 'Compare two versions', cat: 'secure', from: ['pdf', 'word', 'text'], out: 'Report', desc: 'See what changed between two PDFs, Word files or texts.' },
  // ---------- PDF: fix and print
  { id: 'repair', name: 'Repair a damaged PDF', cat: 'fix', from: PDF, out: 'PDF', desc: 'Recover a file that will not open.' },
  { id: 'page-size', name: 'Change page size to A4 or Letter', cat: 'fix', from: PDF, out: 'PDF', desc: 'Print cleanly in any country.' },
  { id: 'n-up', name: 'Multiple pages on one sheet', cat: 'fix', from: PDF, out: 'PDF', desc: 'Two or four pages per sheet to save paper.' },
  { id: 'pdf-pdfa', name: 'Convert to PDF/A', cat: 'fix', from: PDF, out: 'PDF/A', desc: 'The archive format courts and offices ask for.' },
  { id: 'grayscale', name: 'Black and white', cat: 'fix', from: PDF, out: 'PDF', desc: 'Save ink and shrink size for printing.' },

  // ---------- Office: Word and documents
  { id: 'doc-docx', name: 'DOC or ODT to DOCX', cat: 'word', from: ['word'], out: 'DOCX', desc: 'Update old Word and OpenOffice files so they open everywhere.' },
  { id: 'word-txt', name: 'DOCX to TXT', cat: 'word', from: ['word'], out: 'TXT', desc: 'Strip formatting before pasting into a form.' },
  { id: 'html-docx', name: 'HTML to DOCX', cat: 'word', from: ['html'], out: 'DOCX', desc: 'Turn a web page into an editable document.' },
  { id: 'word-merge', name: 'Merge Word files', cat: 'word', from: ['word'], out: 'DOCX', desc: 'Chapters or sections into one document.' },
  { id: 'word-images', name: 'Extract images from Word', cat: 'word', from: ['word'], out: 'JPG/PNG', desc: 'Save every picture in a document.' },
  { id: 'word-compress', name: 'Compress a Word document', cat: 'word', from: ['word'], out: 'DOCX', desc: 'Shrink heavy images so it fits an email.' },
  { id: 'word-ppt', name: 'Word to PowerPoint', cat: 'word', from: ['word'], out: 'PPTX', desc: 'Turn headings into slides and paragraphs into notes.' },
  // ---------- Office: PowerPoint and slides
  { id: 'ppt-pptx', name: 'PPT to PPTX', cat: 'slides', from: ['ppt'], out: 'PPTX', desc: 'Update old decks to the current format.' },
  { id: 'ppt-handout', name: 'PowerPoint to Word', cat: 'slides', from: ['ppt'], out: 'DOCX', desc: 'Slides with notes, notes only, or just the slide text, as an editable Word file.' },
  { id: 'ppt-img', name: 'Export slides as images', cat: 'slides', from: ['ppt'], out: 'PNG', desc: 'One picture per slide, for posts and messages.' },
  { id: 'ppt-merge', name: 'Merge decks', cat: 'slides', from: ['ppt'], out: 'PPTX', desc: 'Combine presentations into one.' },
  { id: 'ppt-extract', name: 'Extract selected slides', cat: 'slides', from: ['ppt'], out: 'PPTX', desc: 'Keep only the slides you need.' },
  { id: 'ppt-compress', name: 'Compress a deck', cat: 'slides', from: ['ppt'], out: 'PPTX', desc: 'Shrink images and video so it sends.' },
  // ---------- Office: Excel and CSV
  { id: 'xls-xlsx', name: 'XLS to XLSX', cat: 'sheets', from: ['excel'], out: 'XLSX', desc: 'Update old workbooks to the current format.' },
  { id: 'excel-csv', name: 'Excel to CSV', cat: 'sheets', from: ['excel'], out: 'CSV', desc: 'A plain table any app or portal accepts.' },
  { id: 'csv-excel', name: 'CSV to Excel', cat: 'sheets', from: ['csv'], out: 'XLSX', desc: 'Open an export with columns and dates set right.' },
  { id: 'csv-json', name: 'CSV to JSON', cat: 'sheets', from: ['csv'], out: 'JSON', desc: 'Rows become objects for apps and code.' },
  { id: 'json-csv', name: 'JSON to CSV', cat: 'sheets', from: ['json'], out: 'CSV', desc: 'Objects become rows you can open in Excel.' },
  { id: 'csv-combine', name: 'Combine CSV files', cat: 'sheets', from: ['csv'], out: 'CSV', desc: 'Stack monthly exports into one table.' },
  { id: 'sheet-split', name: 'Split a workbook by sheet', cat: 'sheets', from: ['excel'], out: 'XLSX', desc: 'One file per sheet.' },
  { id: 'dedupe-rows', name: 'Remove duplicate rows', cat: 'sheets', from: ['excel', 'csv'], out: 'Same', desc: 'Keep each row once.' },
  { id: 'clean-space', name: 'Clean whitespace', cat: 'sheets', from: ['excel', 'csv'], out: 'Same', desc: 'Trim stray spaces that break lookups.' },
  { id: 'formulas-values', name: 'Convert formulas to values', cat: 'sheets', from: ['excel'], out: 'XLSX', desc: 'Freeze results before sharing.' },
  // ---------- Office: plain text
  { id: 'word-count', name: 'Count words and characters', cat: 'text', from: ['text', 'word'], out: 'Count', desc: 'For essays, bios and forms with a limit.' },
  { id: 'change-case', name: 'Change case', cat: 'text', from: ['text'], out: 'TXT', desc: 'UPPER, lower, Title or Sentence case.' },
  { id: 'dedupe-lines', name: 'Remove duplicate lines', cat: 'text', from: ['text'], out: 'TXT', desc: 'Clean a list in one step.' },
  { id: 'line-breaks', name: 'Clean line breaks', cat: 'text', from: ['text'], out: 'TXT', desc: 'Fix text copied out of a PDF.' },
  { id: 'md-html', name: 'Markdown to HTML', cat: 'text', from: ['text'], out: 'HTML', desc: 'Notes with headings and links, ready for the web.' },

  // ---------- Images: convert
  { id: 'heic-jpg', name: 'HEIC to JPG', cat: 'image', from: ['heic'], out: 'JPG', desc: 'Open iPhone photos on any computer or website.' },
  { id: 'img-convert', name: 'Convert JPG, PNG, WebP or SVG', cat: 'image', from: ['image'], out: 'JPG/PNG', desc: 'Change a picture to the format a site or app accepts.' },
  // ---------- Images: meet an upload limit
  { id: 'img-compress', name: 'Compress to a target size', cat: 'limit', from: ['image', 'heic'], out: 'Same', desc: 'Under 200 KB, 1 MB, whatever the form says.' },
  { id: 'img-resize', name: 'Resize to exact pixels', cat: 'limit', from: ['image', 'heic'], out: 'Same', desc: 'Resize one photo or many at once to the size a form asks for.' },
  { id: 'img-crop', name: 'Crop to an aspect ratio', cat: 'limit', from: ['image', 'heic'], out: 'Same', desc: 'Square, 4:3, 16:9 or a custom ratio.' },
  // ---------- Images: prepare a photo or scan
  { id: 'img-rotate', name: 'Rotate or straighten', cat: 'photo', from: ['image', 'heic'], out: 'Same', desc: 'Level a tilted photo or scan.' },
  { id: 'remove-bg', name: 'Remove the background', cat: 'photo', from: ['image', 'heic'], out: 'PNG', desc: 'A clean cut-out for a profile or product photo.' },
  { id: 'img-gps', name: 'Strip location data', cat: 'photo', from: ['image', 'heic'], out: 'Same', desc: 'Remove where a photo was taken before you share it.' },
  { id: 'img-text', name: 'Extract text from a photo', cat: 'photo', from: ['image', 'heic'], out: 'TXT', desc: 'Copy the words from a photo or screenshot.' },
  // ---------- Images: package files
  { id: 'zip-create', name: 'Create a ZIP', cat: 'package', from: ['pdf', 'word', 'ppt', 'excel', 'csv', 'json', 'image', 'heic', 'text', 'html', 'epub'], out: 'ZIP', desc: 'Many files as one attachment.' },
  { id: 'zip-extract', name: 'Extract a ZIP', cat: 'package', from: ['zip'], out: 'Files', desc: 'Open an archive and pick the files you need.' },
  { id: 'batch-rename', name: 'Batch-rename files', cat: 'package', from: ['pdf', 'image', 'heic', 'word', 'zip'], out: 'Same', desc: 'Name a set of files the way a portal asks.' },

  // ---------- Read and understand
  { id: 'summarize', name: 'Summarize', cat: 'read', from: ['pdf', 'word', 'ppt', 'text', 'html'], out: 'Notes', desc: 'The key points of a long file in a minute.' },
  { id: 'chat', name: 'Ask the document', cat: 'read', from: ['pdf', 'word'], out: 'Answers', desc: 'Ask questions and get answers with page references.' },
  { id: 'translate', name: 'Translate', cat: 'read', from: ['pdf', 'word', 'ppt', 'text'], out: 'Same', desc: 'Keep the layout, change the language.' },
]

export const TOOL = Object.fromEntries(TOOLS.map((t) => [t.id, t])) as Record<string, Tool>

// SAMPLE: what people most often pick for each kind. Draft numbers, not real data.
export const BASE: Record<Kind, Record<string, number>> = {
  // weights follow Smallpdf's published usage share: compress 34%, sign 19%, PDF to Word 16%
  pdf: { compress: 34, sign: 19, 'pdf-word': 16, merge: 12, 'pdf-jpg': 8, split: 7, 'compress-target': 7, edit: 6, fill: 5, summarize: 5, 'pdf-excel': 4, ocr: 3, protect: 3, redact: 2 },
  word: { 'word-pdf': 58, 'word-ppt': 9, translate: 8, sign: 6, summarize: 6, 'word-compare': 4, 'word-txt': 3, 'word-count': 3, protect: 2 },
  ppt: { 'ppt-pdf': 52, 'ppt-handout': 12, 'ppt-img': 10, 'ppt-notes': 7, 'ppt-text': 6, 'ppt-compress': 5, summarize: 5, translate: 3 },
  excel: { 'excel-pdf': 48, 'excel-csv': 30, 'dedupe-rows': 6, protect: 6 },
  csv: { 'csv-excel': 58, 'excel-pdf': 20, 'csv-json': 10, 'csv-combine': 6 },
  json: { 'json-csv': 72, 'zip-create': 4 },
  image: { 'img-pdf': 36, 'img-compress': 18, 'img-resize': 12, 'scan-pdf': 10, 'img-text': 8, 'remove-bg': 6, 'img-convert': 5, 'img-crop': 5 },
  heic: { 'heic-pdf': 58, 'heic-jpg': 52, 'img-pdf': 10, 'img-resize': 8, 'img-gps': 5, 'remove-bg': 4 },
  text: { 'txt-pdf': 40, 'word-count': 22, 'md-html': 12, translate: 8, summarize: 8 },
  html: { 'html-pdf': 64, 'html-docx': 14, summarize: 14 },
  epub: { 'epub-pdf': 80 },
  zip: { 'zip-extract': 82, 'batch-rename': 8 },
}

export type Probe = {
  name: string
  size: number
  kind: Kind | null
  pages?: number
  scanned?: boolean
  locked?: boolean
}

export type Pick = { tool: Tool; score: number; why: string }

/** What we can tell from the bytes, without uploading anything. */
export async function probe(file: File): Promise<Probe> {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  const kind = (Object.keys(KINDS) as Kind[]).find((k) => KINDS[k].ext.includes(ext)) ?? null
  const p: Probe = { name: file.name, size: file.size, kind }
  if (kind === 'pdf') {
    // Read up to 6 MB as Latin-1 text and look for a few PDF markers. Rough, but local and quick.
    const buf = await file.slice(0, 6 * 1024 * 1024).arrayBuffer()
    const s = new TextDecoder('latin1').decode(buf)
    const pages = s.match(/\/Type\s*\/Page(?!s)/g)?.length
    if (pages) p.pages = pages
    p.locked = /\/Encrypt\b/.test(s)
    p.scanned = !p.locked && !/\/Font\b/.test(s) && /\/Image\b/.test(s)
  }
  return p
}

export function prettySize(b: number) {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

/** Rank tools for a set of dropped files: sample popularity + file clues + your own picks. */
export function suggest(files: Probe[], history: Record<string, number>): Pick[] {
  const kind = files[0]?.kind
  if (!kind) return []
  const same = files.filter((f) => f.kind === kind)
  const f = files[0]
  const base = BASE[kind]
  const out: Pick[] = []
  for (const t of TOOLS) {
    if (!t.from.includes(kind)) continue
    let score = base[t.id] ?? 1
    let why = base[t.id] && base[t.id] >= 20 ? `Most picked for ${KINDS[kind].plural}` : base[t.id] ? `Often picked for ${KINDS[kind].plural}` : `Works with ${KINDS[kind].plural}`
    const mine = history[`${kind}:${t.id}`] ?? 0
    if (kind === 'pdf' && f.size > 5 * 1024 * 1024 && t.id === 'compress') { score += 40; why = `Your file is ${prettySize(f.size)}` }
    if (kind === 'pdf' && f.scanned && t.id === 'ocr') { score += 45; why = 'Looks scanned: no text layer found' }
    if (kind === 'pdf' && f.locked && t.id === 'unlock') { score += 60; why = 'This PDF is password protected' }
    if (same.length > 1 && (t.id === 'merge' || t.id === 'img-pdf' || t.id === 'heic-pdf')) { score += 55; why = `You dropped ${same.length} ${KINDS[kind].plural}` }
    if ((kind === 'image' || kind === 'heic') && f.size > 2 * 1024 * 1024 && t.id === 'img-compress') { score += 30; why = `Your photo is ${prettySize(f.size)}, too big for many forms` }
    if (kind === 'heic' && t.id === 'heic-jpg') why = 'iPhone photos often will not open on forms or Windows'
    if (kind === 'pdf' && (f.pages ?? 0) >= 20 && t.id === 'split') { score += 22; why = `${f.pages} pages: pull out just the ones you need` }
    if (mine > 0) { score += 14 * Math.min(mine, 4); why = `You picked this ${mine === 1 ? 'once' : `${mine} times`} before` }
    out.push({ tool: t, score, why })
  }
  return out.sort((a, b) => b.score - a.score)
}

const KEY = 'docdrop.history.v1'
export function loadHistory(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} }
}
export function saveHistory(h: Record<string, number>) {
  try { localStorage.setItem(KEY, JSON.stringify(h)) } catch { /* storage off: ranking still works, it just forgets */ }
}

// Ready-made sample files, so the page opens mid-use and anyone can try each kind.
export const SAMPLES: { label: string; files: Probe[] }[] = [
  { label: 'Word file', files: [{ name: 'Internship offer letter.docx', size: 84_000, kind: 'word' }] },
  { label: 'Big PDF', files: [{ name: 'Semester notes.pdf', size: 18_400_000, kind: 'pdf', pages: 62 }] },
  { label: 'Scanned PDF', files: [{ name: 'Lease agreement scan.pdf', size: 3_100_000, kind: 'pdf', pages: 6, scanned: true }] },
  { label: '3 PDFs', files: [{ name: 'Passport scan.pdf', size: 420_000, kind: 'pdf', pages: 1 }, { name: 'Proof of address.pdf', size: 380_000, kind: 'pdf', pages: 1 }, { name: 'Transcript.pdf', size: 910_000, kind: 'pdf', pages: 2 }] },
  { label: 'Slides', files: [{ name: 'Project review.pptx', size: 6_200_000, kind: 'ppt' }] },
  { label: 'iPhone photo', files: [{ name: 'IMG_4821.HEIC', size: 2_300_000, kind: 'heic' }] },
  { label: 'Spreadsheet', files: [{ name: 'Monthly budget.xlsx', size: 46_000, kind: 'excel' }] },
]
