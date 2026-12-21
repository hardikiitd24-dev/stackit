// Saved documents, kept on this phone only (the app's own Documents folder). Never synced anywhere.
// Each document keeps its page images, plus a PDF when it was saved as one. Tool results of any type (Word, Excel,
// ZIP, text…) are kept too: the file itself, plus preview pictures of its first pages.
import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import { Directory, File, Paths } from 'expo-file-system'
export type Doc = { id: string; name: string; format: string; pages: number; size: number; at: number; pdf: string; images: string[]; thumb: string; folder?: string; fav?: boolean
  file?: string; type?: string // a tool result that isn't a PDF or JPG: the file itself and its type
  tool?: string // the tool that made it
  partial?: boolean // images show only the first pages, so the pages can't be edited one by one
  text?: string; items?: string[] } // what a text file starts with, or what a ZIP holds
/** A scan or picture document, whose pages are its images. Other results are files with a preview. */
export const editable = (d: Doc) => (d.format === 'pdf' || d.format === 'jpg') && !d.file && !d.partial && d.images.length > 0
export type Recent = Doc
let list: Doc[] = []
// folders are paths like 'Cards/Receipts'; none exist until the person makes them
let folders: string[] = []
let fsnap = { folders, docs: list }
const subs = new Set<() => void>()
const emit = () => { fsnap = { folders, docs: list }; subs.forEach((f) => f()) }
const native = Platform.OS !== 'web'
const root = () => { const d = new Directory(Paths.document, 'scans'); if (!d.exists) d.create(); return d }
const index = () => new File(root(), 'index.json')
const persist = () => { if (!native) return; try { const f = index(); if (!f.exists) f.create(); f.write(JSON.stringify({ docs: list, folders })) } catch { /* kept in memory for now */ } }
const webUri = (b: Uint8Array, type: string) => URL.createObjectURL(new Blob([b as BlobPart], { type }))
export function loadRecents() {
  if (!native || list.length) return
  try { const f = index(); if (f.exists) { const raw = JSON.parse(f.textSync()) as Partial<Doc>[] | { docs: Partial<Doc>[]; folders: string[] }
    const docs = Array.isArray(raw) ? raw : raw.docs; if (!Array.isArray(raw) && raw.folders) folders = raw.folders
    list = docs.map((d) => ({ format: 'pdf', images: d.thumb ? [d.thumb] : [], ...d }) as Doc); emit() } } catch { /* a fresh start */ }
}
const clean = (name: string) => name.trim().replace(/[\\/:*?"<>|]/g, '').replace(/\.(pdf|jpe?g)$/i, '').slice(0, 80) || 'Scan'
const EXT = /\.[a-z0-9]{1,5}$/i
export async function addDoc(o: { name: string; format: 'pdf' | 'jpg'; pdf?: Uint8Array; images: Uint8Array[]; thumb: Uint8Array; folder?: string }): Promise<Doc> {
  const id = String(Date.now()) + Math.random().toString(36).slice(2, 5), name = clean(o.name)
  let pdf = '', images: string[] = [], thumb = ''
  if (native) {
    const d = new Directory(root(), id); d.create()
    if (o.pdf) { const f = new File(d, name + '.pdf'); f.create(); f.write(o.pdf); pdf = f.uri }
    images = o.images.map((b, i) => { const f = new File(d, `${name}${o.images.length > 1 ? ` ${i + 1}` : ''}.jpg`); f.create(); f.write(b); return f.uri })
    if (o.thumb.length) { const t = new File(d, 'thumb.jpg'); t.create(); t.write(o.thumb); thumb = t.uri }
  } else { if (o.pdf) pdf = webUri(o.pdf, 'application/pdf'); images = o.images.map((b) => webUri(b, 'image/jpeg')); thumb = o.thumb.length ? webUri(o.thumb, 'image/jpeg') : '' }
  const size = (o.pdf?.length ?? 0) + (o.format === 'jpg' ? o.images.reduce((s, b) => s + b.length, 0) : 0)
  const doc: Doc = { id, name, format: o.format, pages: o.images.length, size, at: Date.now(), pdf, images, thumb, folder: o.folder || undefined }
  list = [doc, ...list]; emit(); persist()
  return doc
}
/** Keep a tool's result in Recents: PDFs and JPGs as documents with page pictures, anything else as the file itself. */
export async function addResult(o: { name: string; type: string; bytes: Uint8Array }, pv: { pages: Uint8Array[]; count: number; text?: string; items?: string[] }, tool: string): Promise<Doc> {
  const ext = (o.name.match(EXT)?.[0] ?? '').slice(1).toLowerCase()
  if (ext === 'pdf') {
    const d = await addDoc({ name: o.name, format: 'pdf', pdf: o.bytes, images: pv.pages, thumb: pv.pages[0] ?? new Uint8Array() })
    return patch(d.id, { tool, pages: pv.count || pv.pages.length, partial: pv.count > pv.pages.length || !pv.pages.length })
  }
  if (ext === 'jpg' || ext === 'jpeg') { const d = await addDoc({ name: o.name, format: 'jpg', images: [o.bytes], thumb: pv.pages[0] ?? o.bytes }); return patch(d.id, { tool }) }
  const id = String(Date.now()) + Math.random().toString(36).slice(2, 5), name = o.name.trim().replace(/[\\/:*?"<>|]/g, '').replace(EXT, '').slice(0, 80) || 'File'
  let file = '', images: string[] = [], thumb = ''
  if (native) {
    const d = new Directory(root(), id); d.create()
    const f = new File(d, `${name}.${ext || 'bin'}`); f.create(); f.write(o.bytes); file = f.uri
    images = pv.pages.map((b, i) => { const p = new File(d, `preview ${i + 1}.jpg`); p.create(); p.write(b); return p.uri })
  } else { file = webUri(o.bytes, o.type); images = pv.pages.map((b) => webUri(b, 'image/jpeg')) }
  thumb = images[0] ?? ''
  const doc: Doc = { id, name, format: ext || 'file', pages: pv.count, size: o.bytes.length, at: Date.now(), pdf: '', images, thumb, file, type: o.type, tool, partial: true, text: pv.text, items: pv.items }
  list = [doc, ...list]; emit(); persist()
  return doc
}
/** Give a PDF result all its pages (it was saved with pictures of the first few only), so each page can be edited. */
export async function fillPages(id: string, pages: Uint8Array[]) {
  const d = list.find((x) => x.id === id); if (!d) return
  let images: string[]
  if (native) { const dir = new Directory(root(), id); if (!dir.exists) dir.create(); const v = Date.now(); images = pages.map((b, i) => { const f = new File(dir, `page ${i + 1} ${v}.jpg`); f.create(); f.write(b); return f.uri }) }
  else images = pages.map((b) => webUri(b, 'image/jpeg'))
  patch(id, { images, pages: pages.length, partial: false, thumb: d.thumb || images[0] })
}
function patch(id: string, p: Partial<Doc>) { list = list.map((d) => (d.id === id ? { ...d, ...p } : d)); emit(); persist(); return list.find((d) => d.id === id)! }
export function renameDoc(id: string, name: string) { const n = clean(name); list = list.map((r) => (r.id === id ? { ...r, name: n } : r)); emit(); persist() }
export function removeDoc(id: string) {
  const r = list.find((x) => x.id === id); list = list.filter((x) => x.id !== id); emit(); persist()
  if (native && r) { try { new Directory(root(), r.id).delete() } catch { try { if (r.pdf) new File(r.pdf).delete(); if (r.file) new File(r.file).delete(); if (r.thumb) new File(r.thumb).delete() } catch { /* already gone */ } } }
}
const UTI: Record<string, string> = { pdf: 'com.adobe.pdf', jpg: 'public.jpeg', png: 'public.png', docx: 'org.openxmlformats.wordprocessingml.document', xlsx: 'org.openxmlformats.spreadsheetml.sheet', pptx: 'org.openxmlformats.presentationml.presentation', zip: 'public.zip-archive', txt: 'public.plain-text', csv: 'public.comma-separated-values-text', json: 'public.json', html: 'public.html' }
/** The file to share or save for a document: its PDF, its own file, or its first picture. */
export function fileOf(d: Doc, page = 0) {
  if (d.file) return { uri: d.file, name: `${d.name}.${d.format}`, mime: d.type || 'application/octet-stream', uti: UTI[d.format] }
  if (d.format === 'pdf' && d.pdf) return { uri: d.pdf, name: `${d.name}.pdf`, mime: 'application/pdf', uti: UTI.pdf }
  return { uri: d.images[page] ?? d.images[0], name: `${d.name}${d.images.length > 1 ? ` ${page + 1}` : ''}.jpg`, mime: 'image/jpeg', uti: UTI.jpg }
}
export const getDoc = (id: string) => list.find((d) => d.id === id)
export const useDocs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => list)
// older names, still used in a few places
export const useRecents = useDocs, removeRecent = removeDoc, renameRecent = renameDoc

/** Replace a document's pages after editing (new page images, rebuilt PDF when it is one). */
export async function updateDoc(id: string, images: Uint8Array[], pdf: Uint8Array | undefined, thumb: Uint8Array) {
  const old = list.find((d) => d.id === id); if (!old) return
  const v = Date.now() // new file names, so nothing shows a cached old page
  let imgs: string[] = [], pdfUri = old.pdf, thumbUri = old.thumb
  if (native) {
    const d = new Directory(root(), id); if (!d.exists) d.create()
    try { for (const u of old.images) new File(u).delete(); if (old.pdf) new File(old.pdf).delete(); new File(old.thumb).delete() } catch { /* already gone */ }
    imgs = images.map((b, i) => { const f = new File(d, `${old.name}${images.length > 1 ? ` ${i + 1}` : ''} ${v}.jpg`); f.create(); f.write(b); return f.uri })
    if (pdf) { const f = new File(d, `${old.name} ${v}.pdf`); f.create(); f.write(pdf); pdfUri = f.uri }
    const t = new File(d, `thumb ${v}.jpg`); t.create(); t.write(thumb); thumbUri = t.uri
  } else { imgs = images.map((b) => webUri(b, 'image/jpeg')); if (pdf) pdfUri = webUri(pdf, 'application/pdf'); thumbUri = webUri(thumb, 'image/jpeg') }
  const size = (pdf?.length ?? 0) + (old.format === 'jpg' ? images.reduce((s, b) => s + b.length, 0) : 0)
  list = list.map((d) => (d.id === id ? { ...d, images: imgs, pdf: pdfUri, thumb: thumbUri, pages: images.length, size, at: Date.now() } : d)); emit(); persist()
}

/* ---------------------------------------------------------------- folders */
export const useLibrary = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => fsnap)
export const folderName = (path: string) => path.split('/').pop() ?? path
export const childFolders = (all: string[], parent: string) => all.filter((f) => (parent ? f.startsWith(parent + '/') && !f.slice(parent.length + 1).includes('/') : !f.includes('/')))
export function addFolder(parent: string, name: string): string | null {
  const n = name.trim().replace(/\//g, '-').slice(0, 40); if (!n) return null
  const path = parent ? `${parent}/${n}` : n; if (folders.includes(path)) return path
  folders = [...folders, path].sort((a, b) => a.localeCompare(b)); emit(); persist(); return path
}
export function toggleFav(id: string) { list = list.map((d) => (d.id === id ? { ...d, fav: !d.fav } : d)); emit(); persist() }
export function moveDoc(id: string, folder: string) { list = list.map((d) => (d.id === id ? { ...d, folder: folder || undefined } : d)); emit(); persist() }
export function renameFolder(path: string, name: string) {
  const n = name.trim().replace(/\//g, '-').slice(0, 40); if (!n) return
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', next = parent ? `${parent}/${n}` : n
  const swap = (f: string) => (f === path ? next : f.startsWith(path + '/') ? next + f.slice(path.length) : f)
  folders = folders.map(swap); list = list.map((d) => (d.folder ? { ...d, folder: swap(d.folder) } : d)); emit(); persist()
}
export function deleteFolder(path: string) { // its documents move up to the parent; nothing is deleted with it
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  folders = folders.filter((f) => f !== path && !f.startsWith(path + '/'))
  list = list.map((d) => (d.folder && (d.folder === path || d.folder.startsWith(path + '/')) ? { ...d, folder: parent || undefined } : d)); emit(); persist()
}
