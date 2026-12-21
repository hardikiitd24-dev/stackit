// Recent results, kept in this browser only (IndexedDB) so you can download them again later. Never sent anywhere.
// Each one keeps the file itself plus small preview pictures of its first pages. The newest 40 are kept.
import { useSyncExternalStore } from 'react'
import type { Preview } from '../engine'

export type Recent = { id: string; name: string; type: string; size: number; at: number; tool: string; file: Blob
  kind: Preview['kind']; pages: Blob[]; count: number; text?: string; items?: string[]; why?: string }
const KEEP = 40, MAX_BYTES = 400 * 1048576
let list: Recent[] = [], loaded = false
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
let dbP: Promise<IDBDatabase> | null = null
const db = () => (dbP ??= new Promise((ok, no) => {
  const r = indexedDB.open('stackit', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('recents', { keyPath: 'id' })
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
}))
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db()
  return new Promise((ok, no) => { const t = d.transaction('recents', mode), q = fn(t.objectStore('recents')); t.oncomplete = () => ok(q ? q.result : undefined); t.onerror = () => no(t.error) })
}
export async function loadRecents() {
  if (loaded) return; loaded = true
  try { list = ((await tx<Recent[]>('readonly', (s) => s.getAll() as IDBRequest<Recent[]>)) ?? []).sort((a, b) => b.at - a.at); emit() } catch { /* private mode: kept for this visit only */ }
}
export async function addRecent(f: { name: string; type: string; bytes: Uint8Array }, p: Preview, tool: string): Promise<Recent> {
  const r: Recent = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: f.name, type: f.type, size: f.bytes.length, at: Date.now(), tool,
    file: new Blob([f.bytes as BlobPart], { type: f.type }), kind: p.kind, pages: p.pages.map((b) => new Blob([b as BlobPart], { type: 'image/jpeg' })), count: p.count, text: p.text, items: p.items, why: p.why }
  list = [r, ...list]
  let total = 0; const drop = list.filter((x, i) => { total += x.size; return i >= KEEP || total > MAX_BYTES }) // oldest go first
  list = list.filter((x) => !drop.includes(x)); emit()
  try { await tx('readwrite', (s) => { s.put(r); drop.forEach((x) => s.delete(x.id)) }) } catch { /* kept for this visit only */ }
  return r
}
export async function removeRecent(id: string) { list = list.filter((x) => x.id !== id); emit(); try { await tx('readwrite', (s) => s.delete(id)) } catch { /* gone anyway */ } }
export async function clearRecents() { list = []; emit(); try { await tx('readwrite', (s) => s.clear()) } catch { /* gone anyway */ } }
export const useRecents = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => list)
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000)
}
