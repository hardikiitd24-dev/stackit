// Runs a tool on the files you dropped, right in this browser, shows a preview of each result, keeps it in Recents
// (this browser only) and hands it back to download.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Check, Download, RotateCcw } from 'lucide-react'
import type { Opt, Result, ToolDef } from '../engine/types'
import { addRecent, download, type Recent } from './recents'
import { Preview } from './Preview'
import { Placer } from './Placer'

type Engine = typeof import('../engine')
let enginePromise: Promise<Engine> | null = null
export const loadEngine = () => (enginePromise ??= import('../engine')) // the tools load only when first needed

const sz = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`)

export function Runner({ tool, files, label, next }: { tool: string; files: File[]; label: string; next?: (results: File[]) => ReactNode }) {
  const [def, setDef] = useState<ToolDef | null | undefined>(undefined)
  const [vals, setVals] = useState<Record<string, string | number | boolean>>({})
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [res, setRes] = useState<Result | null>(null), [err, setErr] = useState('')
  const [kept, setKept] = useState<Recent[]>([]) // each result with its preview, as saved in Recents
  useEffect(() => { let live = true; setState('idle'); setRes(null); loadEngine().then((e) => { if (live) { const d = e.ENGINE[tool] ?? null; setDef(d); setVals(Object.fromEntries((d?.options ?? []).map((o) => [o.key, o.default ?? '']))) } }); return () => { live = false } }, [tool])
  const fit = useMemo(() => {
    const ext = (f: File) => (f.name.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase()
    const ok = def ? files.filter((f) => def.accept.includes(ext(f))) : []
    return def?.options?.some((o) => o.kind === 'marks') ? [...ok].sort((a, b) => +(ext(b) === 'pdf') - +(ext(a) === 'pdf')) : ok // the PDF first, then pictures to place
  }, [def, files])
  // Translate: get the languages ready as soon as they're picked, so Run starts at once
  const [prep, setPrep] = useState('')
  useEffect(() => {
    if (tool !== 'translate' || !vals.from || !vals.to || vals.from === vals.to) { setPrep(''); return }
    let on = true; setPrep('Getting the languages ready…')
    loadEngine().then((e) => e.prepareTranslate(String(vals.from), String(vals.to), (d) => on && setPrep(d < 1 ? `Getting the languages ready… ${Math.round(d * 100)}%` : '')))
      .then(() => on && setPrep('Ready. Works offline from now on.'), (x: Error) => on && setPrep(x.message))
    return () => { on = false }
  }, [tool, vals.from, vals.to])
  if (def === undefined) return <p className="run__msg">Loading the tool…</p>
  if (def === null) return <p className="run__msg">{label} isn’t ready yet. Your file is read here, but this tool doesn’t convert anything yet.</p>
  const need = def.minFiles ?? 1
  const go = async () => {
    setState('busy'); setErr('')
    try {
      const e = await loadEngine()
      const ins = await Promise.all(fit.slice(0, def.maxFiles ?? 1).map(async (f) => ({ name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) })))
      const r = await e.runTool(tool, ins, vals); setRes(r); setKept([]); setState('done')
      const got: Recent[] = []
      for (const f of r.files.slice(0, 30)) { got.push(await addRecent(f, await e.previewOf(f), tool)); setKept([...got]) } // previews appear one by one
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); setState('error') }
  }
  if (fit.length < need) return <p className="run__msg">{need > 1 ? `${label} needs at least ${need} files of type ${def.accept.join(', ')}. Choose more files.` : `${label} works with ${def.accept.join(', ').toUpperCase()} files.`}</p>
  return (
    <div className="run">
      {state !== 'done' && !!def.options?.length && (
        <div className="run__opts">{def.options.map((o) => o.kind === 'marks'
          ? <Placer key={o.key} pdf={fit.find((f) => /\.pdf$/i.test(f.name)) ?? fit[0]} pictures={fit.filter((f) => !/\.pdf$/i.test(f.name))} kinds={o.marks ?? ['text']} value={String(vals[o.key] ?? '')} set={(v) => setVals((s) => ({ ...s, [o.key]: v }))} />
          : <Field key={o.key} o={o} v={vals[o.key]} set={(v) => setVals((s) => ({ ...s, [o.key]: v }))} />)}
          {prep && <p className="run__msg pl__full">{prep}</p>}</div>
      )}
      {state !== 'done' && (
        <button className="btn" onClick={go} disabled={state === 'busy'}>{state === 'busy' ? 'Working…' : <>Run {label} <ArrowRight size={17} /></>}</button>
      )}
      {state === 'busy' && <span className="bar"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: 0.9 }} transition={{ duration: 6, ease: [0.1, 0.6, 0.3, 1] }} /></span>}
      {state === 'error' && <p className="run__err">{err}</p>}
      {state === 'done' && res && (
        <motion.div className="run__done" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
          <p className="run__note"><Check size={16} /> {res.note ?? 'Done'}</p>
          {res.text && <pre className="run__text">{res.text}</pre>}
          {res.files.length > 0 && <ul className="run__files">{res.files.map((f, i) => (
            <li key={f.name + i}>
              {kept[i] ? <Preview r={kept[i]} /> : i < 30 && <div className="pv pv--wait">Making a preview…</div>}
              <div className="run__row"><span>{f.name}</span><small>{sz(f.bytes.length)}{kept[i] ? ' · in Recents' : ''}</small>
                <button className="btn sm" onClick={() => download(f.name, new Blob([f.bytes as BlobPart], { type: f.type }))}><Download size={15} /> Download</button></div>
            </li>
          ))}</ul>}
          <button className="link" onClick={() => { setState('idle'); setRes(null) }}><RotateCcw size={14} /> Run again with other settings</button>
          {next && res.files.length > 0 && <div className="run__next">{next(res.files.slice(0, 20).map((f) => new File([f.bytes as BlobPart], f.name, { type: f.type })))}</div>}
        </motion.div>
      )}
    </div>
  )
}

function Field({ o, v, set }: { o: Opt; v: string | number | boolean | undefined; set: (v: string | number | boolean) => void }) {
  const id = `opt-${o.key}`
  if (o.kind === 'toggle') return <label className="run__toggle"><input type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked)} /> {o.label}</label>
  return (
    <label className="run__field" htmlFor={id}>
      <span>{o.label}{o.hint && <small> {o.hint}</small>}</span>
      {o.kind === 'select' ? <select id={id} value={String(v ?? '')} onChange={(e) => set(e.target.value)}>{o.choices?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        : o.kind === 'textarea' ? <textarea id={id} rows={4} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />
        : <input id={id} type={o.kind === 'number' ? 'number' : o.kind === 'password' ? 'password' : 'text'} min={o.min} max={o.max} value={String(v ?? '')} placeholder={o.kind === 'pages' ? 'e.g. 1-3, 5' : undefined}
            onChange={(e) => set(o.kind === 'number' ? (e.target.value === '' ? '' : +e.target.value) : e.target.value)} />}
    </label>
  )
}
