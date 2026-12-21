// Every working tool, by id. Each family lives in its own file.
import type { FileIn, ToolDef } from './types'
import { ToolError } from './types'
import { tools as pdf } from './pdf'
import { tools as render } from './render'
import { tools as office } from './office'
import { tools as media } from './media'
import { tools as markup } from './markup'
import { tools as translate } from './translate'
export * from './types'
export const ENGINE: Record<string, ToolDef> = Object.fromEntries([...pdf, ...render, ...office, ...media, ...markup, ...translate].map((t) => [t.id, t]))
// "Extract text from a photo" is OCR on a picture, saved as text
if (ENGINE.ocr && !ENGINE['img-text']) ENGINE['img-text'] = { ...ENGINE.ocr, id: 'img-text', accept: ['jpg', 'jpeg', 'png', 'webp'], options: [{ key: 'output', label: 'Save as', kind: 'select', default: 'txt', choices: [{ value: 'txt', label: 'Text (.txt)' }, { value: 'pdf', label: 'Searchable PDF' }] }] }
export const works = (id: string) => id in ENGINE
export type { Preview } from './preview'
/** A preview of any file (see preview.ts), loaded only when first needed. */
export const prepareTranslate = async (...a: Parameters<typeof import('./translate').prepareTranslate>) => (await import('./translate')).prepareTranslate(...a)
export const previewOf = async (...a: Parameters<typeof import('./preview').previewOf>) => (await import('./preview')).previewOf(...a)
export async function runTool(id: string, files: FileIn[], opts: Record<string, string | number | boolean> = {}) {
  const t = ENGINE[id]; if (!t) throw new ToolError('This tool is not ready yet')
  const lo = t.minFiles ?? 1, hi = t.maxFiles ?? 1
  if (files.length < lo) throw new ToolError(lo === 1 ? 'Choose a file first' : `Choose at least ${lo} files`)
  if (files.length > hi) throw new ToolError(hi === 1 ? 'This tool takes one file at a time' : `Choose up to ${hi} files`)
  const o: Record<string, string | number | boolean> = {}; for (const op of t.options ?? []) o[op.key] = opts[op.key] ?? op.default ?? ''
  return t.run(files, o)
}
