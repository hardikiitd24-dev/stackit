// A result's preview: its first pages as pictures, the opening of a text file, what a ZIP holds, or a file badge.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, ExternalLink, X } from 'lucide-react'
import { download } from './recents'
import { loadEngine } from './Runner'
import type { Recent } from './recents'

const ext = (n: string) => (n.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase()
export const label = (n: string) => { const e = ext(n); return (e === 'jpeg' ? 'jpg' : e || 'file').toUpperCase().slice(0, 4) }
export const pagesLine = (r: Recent) => (r.count && r.kind !== 'image' ? (ext(r.name) === 'zip' ? `${r.count} file${r.count === 1 ? '' : 's'}` : `${r.count} page${r.count === 1 ? '' : 's'}`) : '')
function useUrls(blobs: Blob[]) {
  const urls = useMemo(() => blobs.map((b) => URL.createObjectURL(b)), [blobs])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
  return urls
}
export function Badge({ name, big }: { name: string; big?: boolean }) { return <span className={`badge badge--${ext(name) || 'file'}${big ? ' badge--big' : ''}`}>{label(name)}</span> }
export function Thumb({ r }: { r: Recent }) {
  const [u] = useUrls(r.pages.slice(0, 1))
  return <span className="thumb">{u ? <img src={u} alt="" /> : <Badge name={r.name} />}</span>
}
export function Preview({ r }: { r: Recent }) {
  const urls = useUrls(r.pages), [open, setOpen] = useState<number | null>(null)
  const more = r.count > urls.length && urls.length > 0 ? r.count - urls.length : 0
  const viewer = open != null && <Viewer r={r} start={open} close={() => setOpen(null)} />
  if (urls.length) return (
    <div className="pv" role="group" aria-label={`Preview of ${r.name}`}>
      {urls.map((u, i) => <button key={u} className="pv__open" onClick={() => setOpen(i)} aria-label={`Open ${r.kind === 'image' ? r.name : `page ${i + 1}`} full size`}><img src={u} alt="" className="pv__page" /></button>)}
      {more > 0 && <button className="pv__more" onClick={() => setOpen(urls.length)}>+{more} more page{more === 1 ? '' : 's'}</button>}
      {viewer}
    </div>
  )
  if (r.text) return <><button className="pv__open pv__open--text" onClick={() => setOpen(0)} aria-label="Open the whole text"><pre className="pv__text">{r.text}</pre></button>{viewer}</>
  if (r.items?.length) return <ul className="pv__list">{r.items.slice(0, 12).map((n) => <li key={n}>{n}</li>)}{r.items.length > 12 && <li>and {r.count - 12} more</li>}</ul>
  return <div className="pv__none"><Badge name={r.name} big />{r.why && <small>{r.why}</small>}</div>
}

/** Full-size view of a result: every page (the stored ones at once, the rest drawn while you look), or the whole text. */
function Viewer({ r, start, close }: { r: Recent; start: number; close: () => void }) {
  const stored = useUrls(r.pages), [all, setAll] = useState<Blob[] | null>(null), [text, setText] = useState<string | null>(null)
  const pages = useUrls(all ?? []), shown = all ? pages : stored, box = useRef<HTMLDivElement>(null)
  const pdf = ext(r.name) === 'pdf' || r.type === 'application/pdf'
  useEffect(() => {
    let on = true
    if (r.text != null) r.file.text().then((t) => on && setText(t))
    else if (r.kind === 'pages' && r.count > r.pages.length) // the rest of the pages, sharper, drawn in the background
      loadEngine().then(async (e) => { const p = await e.previewOf({ name: r.name, type: r.type, bytes: new Uint8Array(await r.file.arrayBuffer()) }, 300, 1200); if (on) setAll(p.pages.map((b) => new Blob([b as BlobPart], { type: 'image/jpeg' }))) })
    return () => { on = false }
  }, [r])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close(); window.addEventListener('keydown', k)
    const was = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = was }
  }, [close])
  useEffect(() => { box.current?.querySelectorAll('img')[start]?.scrollIntoView({ block: 'start' }) }, [start, shown.length])
  const inTab = () => { const u = URL.createObjectURL(r.file); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000) }
  return createPortal(
    <div className="vw" role="dialog" aria-modal="true" aria-label={r.name} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="vw__bar">
        <span className="vw__name">{r.name}</span>
        <small>{r.text != null ? '' : r.kind === 'image' ? '' : all || r.count <= r.pages.length ? pagesLine(r) : `${pagesLine(r)} · drawing the rest…`}</small>
        {pdf && <button className="btn sm ghost" onClick={inTab}><ExternalLink size={15} /> Open in a new tab</button>}
        <button className="btn sm" onClick={() => download(r.name, r.file)}><Download size={15} /> Download</button>
        <button className="vw__x" onClick={close} aria-label="Close"><X size={20} /></button>
      </div>
      <div className="vw__body" ref={box} onClick={(e) => e.target === e.currentTarget && close()}>
        {r.text != null ? <pre className="vw__text">{text ?? r.text}</pre>
          : shown.map((u, i) => <img key={u} src={u} alt={r.kind === 'image' ? r.name : `Page ${i + 1}`} className="vw__page" />)}
      </div>
    </div>, document.body)
}
