import { ToolError, type FileOut } from './types'
export const MIME: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', heic: 'image/heic',
  txt: 'text/plain', md: 'text/markdown', html: 'text/html', csv: 'text/csv', json: 'application/json', zip: 'application/zip', epub: 'application/epub+zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
export const ext = (name: string) => (name.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase()
export const base = (name: string) => name.replace(/\.[^.]+$/, '')
export const out = (name: string, bytes: Uint8Array): FileOut => ({ name, type: MIME[ext(name)] ?? 'application/octet-stream', bytes })
export const size = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`)
export const text = (b: Uint8Array) => new TextDecoder().decode(b)
export const bytes = (s: string) => new TextEncoder().encode(s)
/** "1-3, 5, 8-" → zero-based page indexes (in the order written), checked against the page count */
export function pages(spec: string, count: number): number[] {
  const outp: number[] = []
  for (const part of String(spec ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d*)\s*-\s*(\d*)$/)
    if (m) { const a = m[1] ? +m[1] : 1, b = m[2] ? +m[2] : count; if (a < 1 || b > count || a > b) throw new ToolError(`Pages ${part} are not in this ${count}-page file`); for (let i = a; i <= b; i++) outp.push(i - 1) }
    else if (/^\d+$/.test(part)) { const n = +part; if (n < 1 || n > count) throw new ToolError(`Page ${n} is not in this ${count}-page file`); outp.push(n - 1) }
    else throw new ToolError(`“${part}” is not a page number. Write pages like 1-3, 5`)
  }
  if (!outp.length) throw new ToolError('Write the pages, like 1-3, 5')
  return outp
}
