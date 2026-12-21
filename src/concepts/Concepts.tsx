import { ArrowRight, Check as Tick, FileText, Lock, Search, Sparkles, Upload } from 'lucide-react'
import { Badge, Bar, BrandMark, Button, Chip, Collapse, Count, Kbd, Meter, Spinner, Stage, States, Window, type Act } from '../kit'
import './concepts.css'

// Six dark, premium takes on one product: drop a file, get what it needs.
// Each is a Stageshow demo with one story and a payoff that holds.

const LIME = '#c6f36b' // the single lit colour, used once per frame
const TAG: Record<string, string> = { pdf: 'PDF', doc: 'DOC', ppt: 'PPT', xls: 'XLS', img: 'JPG', heic: 'HEIC' }

/** DocDrop's mark: a tray with a sheet dropping into it. One mark, everywhere. */
export function Logo({ size = 18 }: { size?: number }) {
  return (
    <span className="cx-logo" aria-label="DocDrop">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
        <rect x="7" y="2.5" width="10" height="11" rx="2" fill="currentColor" opacity=".9" />
        <path d="M3.5 13.5v4a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M3.5 13.5h5l1.2 2h4.6l1.2-2h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      DocDrop
    </span>
  )
}

function Doc({ kind = 'pdf', title, lines = 6, className, style, scan }: { kind?: string; title?: string; lines?: number; className?: string; style?: React.CSSProperties; scan?: boolean }) {
  return (
    <div className={`cdoc${className ? ` ${className}` : ''}`} style={style}>
      <span className={`ctag ctag--${kind}`}>{TAG[kind]}</span>
      {title && <b className="cdoc__t">{title}</b>}
      {Array.from({ length: lines }, (_, i) => <i key={i} style={{ width: `${[92, 84, 96, 70, 88, 60, 90, 76][i % 8]}%` }} />)}
      {scan && <span className="cdoc__scan" />}
    </div>
  )
}

/* =========================================================================
   1. GLASS INTAKE
   ========================================================================= */
type A = { drop: 0 | 1 | 2; facts: number; cards: number; run: 0 | 1 | 2 }
const A0: A = { drop: 0, facts: 0, cards: 0, run: 0 }
const FACTS = ['PDF', '18.4 MB', '62 pages', 'Text layer found']
async function scriptA(a: Act<A>) {
  await a.wait(700)
  a.mark('drop')
  await a.set({ drop: 1 })
  await a.wait(1300)
  a.mark('read')
  await a.set({ drop: 2 })
  for (let i = 1; i <= FACTS.length; i++) { await a.set({ facts: i }); await a.wait(140) }
  a.mark('suggest')
  for (let i = 1; i <= 3; i++) { await a.set({ cards: i }); await a.wait(160) }
  await a.wait(900)
  a.mark('run')
  await a.click('a-go')
  await a.set({ run: 1 })
  await a.wait(1500)
  await a.set({ run: 2 })
  await a.wait(2400)
  await a.set({ cards: 0, facts: 0 })
  await a.wait(400)
  await a.set({ drop: 0 })
  await a.wait(500)
  await a.snap({ run: 0 })
}
export function GlassIntake() {
  return (
    <Stage<A> width={900} height={540} theme="dark" accent={LIME} initial={A0} poster={{ drop: 2, facts: 4, cards: 3, run: 2 }} script={scriptA} cursor={{ at: { at: 'a-go', x: 0.5, y: 2.5 } }} className="cx cx-a">
      {(s) => (
        <Window url="docdrop.app" className="cx-win" style={{ left: 40, top: 40, width: 900 }}>
          <div className="cx-body cx-a__body">
            <div className="cx-top"><Logo /></div>
            <div className="cx-a__bay" data-on={s.drop > 0 || undefined}>
              <span className="cx-a__hint" data-hide={s.drop > 0 || undefined}><Upload size={16} /> Drop a file</span>
              <Doc kind="pdf" title="Semester notes" lines={8} className="cx-a__doc" style={{ opacity: s.drop ? 1 : 0, transform: s.drop ? 'none' : 'translate(-120px,-90px) rotate(-14deg) scale(.9)' }} scan={s.drop === 1} />
              <div className="cx-a__facts">
                {FACTS.map((f, i) => <span key={f} className="cx-chip" data-on={s.facts > i || undefined}>{f}</span>)}
              </div>
            </div>
            <div className="cx-a__cards">
              <div className="cx-eyebrowless">For this file</div>
              {[
                { t: 'Compress to 2 MB', r: 'Over most upload limits', out: true },
                { t: 'Split by chapter', r: '62 pages, 4 headings found' },
                { t: 'Summarize', r: 'About 12 minutes to read' },
              ].map((c, i) => (
                <Collapse key={c.t} open={s.cards > i}>
                  <div className="cx-card" data-top={i === 0 || undefined}>
                    <div className="cx-card__head">
                      <b>{i === 0 && s.run === 2 ? 'Semester notes.pdf' : c.t}</b>
                      {i === 0 && <Button variant="primary" size="small" data-target="a-go" icon={<States value={(['idle', 'busy', 'done'] as const)[s.run]} states={{ idle: <ArrowRight size={13} />, busy: <Spinner size={12} />, done: <Tick size={13} /> }} />}>{s.run === 1 ? 'Working' : s.run === 2 ? 'Download' : 'Run'}</Button>}
                      {i > 0 && <ArrowRight size={15} className="cx-dim" />}
                    </div>
                    <span className="cx-card__why">{c.r}</span>
                    {c.out && (
                      <div className="cx-out">
                        <span className="cx-out__n"><Count value={s.run === 2 ? 1.9 : 18.4} format={(n) => `${n.toFixed(1)} MB`} /></span>
                        <Meter value={s.run === 2 ? 0.1 : 0.94} tone={s.run === 2 ? 'success' : 'warning'} className="cx-out__m" />
                        <span className="cx-out__l">limit 2 MB</span>
                      </div>
                    )}
                  </div>
                </Collapse>
              ))}
            </div>
          </div>
        </Window>
      )}
    </Stage>
  )
}

/* =========================================================================
   2. COMMAND BAR
   ========================================================================= */
type B = { file: boolean; q: string; ranked: boolean; sel: number; run: 0 | 1 | 2 }
const B0: B = { file: false, q: '', ranked: false, sel: 0, run: 0 }
async function scriptB(a: Act<B>) {
  await a.wait(700)
  a.mark('attach')
  await a.set({ file: true })
  await a.wait(500)
  a.mark('type')
  await a.type('q', 'under 2 mb for the portal', { interval: 55 })
  await a.set({ ranked: true })
  await a.wait(1100)
  a.mark('run')
  await a.key('enter')
  await a.set({ run: 1 })
  await a.wait(1400)
  await a.set({ run: 2 })
  await a.wait(2400)
  await a.set({ ranked: false, run: 0 })
  await a.wait(300)
  await a.snap({ q: '', file: false })
}
const RESULTS = [
  { t: 'Compress to a target size', s: 'Fits 2 MB, keeps text sharp', k: 'pdf' },
  { t: 'Split into two files', s: 'Two parts under 2 MB each', k: 'pdf' },
  { t: 'Black and white', s: 'Smaller, prints cleaner', k: 'pdf' },
  { t: 'Remove images', s: 'Text only, about 0.6 MB', k: 'pdf' },
]
export function CommandBar() {
  return (
    <Stage<B> width={900} height={540} theme="dark" accent={LIME} initial={B0} poster={{ file: true, q: 'under 2 mb for the portal', ranked: true, sel: 0, run: 2 }} script={scriptB} className="cx cx-b">
      {(s) => (
        <div className="cx-b__desk">
          <div className="cx-b__palette">
            <div className="cx-b__input">
              <Search size={17} className="cx-dim" />
              <Chip show={s.file} gap={10}><span className="cx-b__file"><span className="ctag ctag--pdf">PDF</span>Semester notes.pdf <em>18.4 MB</em></span></Chip>
              <span className="cx-b__q">{s.q}<i className="cx-caret" /></span>
              <span className="cx-b__ph" data-hide={!!s.q || undefined}>Drop a file, then say what you need</span>
            </div>
            <div className="cx-b__sources">
              <span>Add from</span>
              <span className="cx-b__src"><BrandMark brand="google-drive" size={16} tile={false} /> Drive</span>
              <span className="cx-b__src"><BrandMark brand="dropbox" size={16} tile={false} /> Dropbox</span>
              <span className="cx-b__src"><BrandMark brand="gmail" size={16} tile={false} /> Gmail</span>
              <span className="cx-b__brand"><Logo size={15} /></span>
            </div>
            <div className="cx-b__main">
              <div className="cx-b__list">
                <div className="cx-b__sec">{s.ranked ? 'Best for this file' : 'Recent'}</div>
                {RESULTS.map((r, i) => (
                  <div key={r.t} className="cx-b__row" data-sel={s.ranked && i === s.sel || undefined} style={{ opacity: s.ranked || i > 1 ? 1 : 0.35 }}>
                    <span className="ctag ctag--pdf">PDF</span>
                    <span className="cx-b__rt">{s.ranked ? r.t : <Bar w={[120, 150, 100, 130][i]} h={7} tone={2} />}<small>{s.ranked ? r.s : ''}</small></span>
                    {s.ranked && i === s.sel && <Kbd keys={['↵']} />}
                  </div>
                ))}
              </div>
              <div className="cx-b__preview">
                <Doc kind="pdf" title="Semester notes" lines={9} className="cx-b__doc" />
                <div className="cx-b__size">
                  <span><Count value={s.run === 2 ? 1.8 : 18.4} format={(n) => `${n.toFixed(1)} MB`} /></span>
                  <Meter value={s.run === 2 ? 0.09 : 0.92} tone={s.run === 2 ? 'success' : 'warning'} />
                  <States value={s.run === 2 ? 'ok' : s.run === 1 ? 'busy' : 'idle'} align="start" states={{ idle: <small>Portal limit 2 MB</small>, busy: <small className="cx-row"><Spinner size={12} /> Compressing</small>, ok: <small className="cx-ok"><Tick size={12} /> Fits the portal</small> }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </Stage>
  )
}

/* =========================================================================
   3. OUTCOMES, NOT TOOLS
   ========================================================================= */
type C = { pick: boolean; steps: number }
const C0: C = { pick: false, steps: 0 }
async function scriptC(a: Act<C>) {
  await a.wait(1000)
  a.mark('pick')
  await a.click('c-sign')
  await a.set({ pick: true })
  await a.wait(350)
  a.mark('pipeline')
  for (let i = 1; i <= 4; i++) { await a.set({ steps: i }); await a.wait(520) }
  await a.wait(2200)
  await a.set({ steps: 0 })
  await a.wait(300)
  await a.set({ pick: false })
  await a.wait(500)
}
const OUTS = [
  { id: 'c-search', t: 'Make it searchable', s: 'Find and copy any word', k: 'Scanned, 6 pages' },
  { id: 'c-sign', t: 'Sign and send back', s: 'Signed PDF, ready to email', k: 'Asked for a signature' },
  { id: 'c-shrink', t: 'Shrink for email', s: '3.1 MB to about 0.8 MB', k: 'Over 2 MB' },
]
const STEPS = ['Read the scan', 'Add your signature', 'Lock the form', 'Lease agreement.pdf · 1.2 MB']
export function Outcomes() {
  return (
    <Stage<C> width={900} height={540} theme="dark" accent={LIME} initial={C0} poster={{ pick: true, steps: 4 }} script={scriptC} cursor={{ at: { at: 'c-shrink', x: 0.5, y: 0.6 } }} className="cx cx-c">
      {(s) => (
        <Window url="docdrop.app" className="cx-win" style={{ left: 40, top: 40, width: 900 }}>
          <div className="cx-body cx-c__body">
            <div className="cx-top"><Logo /></div>
            <div className="cx-c__file"><Doc kind="pdf" lines={3} className="cx-c__mini" /><div><b>Lease agreement scan.pdf</b><span>What do you want to end up with?</span></div></div>
            <div className="cx-c__work">
            <div className="cx-c__outs">
              {OUTS.map((o) => (
                <div key={o.id} className="cx-c__out" data-target={o.id} data-dim={(s.pick && o.id !== 'c-sign') || undefined} data-on={(s.pick && o.id === 'c-sign') || undefined}>
                  <span className="cx-c__k">{o.k}</span>
                  <b>{o.t}</b>
                  <span>{o.s}</span>
                </div>
              ))}
            </div>
            <div className="cx-c__pipe">
              {STEPS.map((t, i) => (
                <div key={t} className="cx-c__step" data-on={s.steps > i || undefined} data-last={i === STEPS.length - 1 || undefined}>
                  <span className="cx-c__dot"><States value={s.steps > i + 1 || (i === STEPS.length - 1 && s.steps > i) ? 'done' : s.steps === i + 1 ? 'busy' : 'wait'} states={{ wait: <span>{i + 1}</span>, busy: <Spinner size={12} />, done: <Tick size={12} /> }} /></span>
                  <span>{t}</span>
                </div>
              ))}
            </div>
            </div>
          </div>
        </Window>
      )}
    </Stage>
  )
}

/* =========================================================================
   4. PORTAL MATCH
   ========================================================================= */
type D = { q: string; rules: boolean; fixed: number }
const D0: D = { q: '', rules: false, fixed: 0 }
async function scriptD(a: Act<D>) {
  await a.wait(700)
  a.mark('type')
  await a.type('q', 'Uni portal: PDF only, max 2 MB, A4', { interval: 45 })
  await a.set({ rules: true })
  await a.wait(700)
  a.mark('fix')
  for (let i = 1; i <= 3; i++) { await a.set({ fixed: i }); await a.wait(700) }
  await a.wait(2300)
  await a.set({ fixed: 0, rules: false })
  await a.wait(300)
  await a.snap({ q: '' })
}
const RULES = [
  { r: 'PDF only', bad: 'It is a Word file', fix: 'Converted to PDF' },
  { r: 'A4 pages', bad: 'Letter size', fix: 'Resized to A4' },
  { r: 'Max 2 MB', bad: '4.2 MB', fix: '4.2 MB → 1.6 MB' },
]
export function PortalMatch() {
  return (
    <Stage<D> width={900} height={540} theme="dark" accent={LIME} initial={D0} poster={{ q: 'Uni portal: PDF only, max 2 MB, A4', rules: true, fixed: 3 }} script={scriptD} className="cx cx-d">
      {(s) => (
        <Window url="docdrop.app" className="cx-win" style={{ left: 40, top: 40, width: 900 }}>
          <div className="cx-body cx-d__body">
            <div className="cx-top"><Logo /></div>
            <div className="cx-d__left">
              <span className="cx-label">Where is it going?</span>
              <div className="cx-d__input"><span className="cx-d__ph" data-hide={!!s.q || undefined}>Paste the upload rules</span>{s.q}<i className="cx-caret" /></div>
              <div className="cx-d__file"><Doc kind={s.fixed ? 'pdf' : 'doc'} lines={4} className="cx-d__mini" /><div><b>{s.fixed ? 'Transcript.pdf' : 'Transcript.docx'}</b><span>{s.fixed === 3 ? '1.6 MB · A4' : '4.2 MB · Letter'}</span></div></div>
            </div>
            <div className="cx-d__right">
              {RULES.map((r, i) => (
                <Collapse key={r.r} open={s.rules}>
                  <div className="cx-d__rule" data-ok={s.fixed > i || undefined}>
                    <span className="cx-d__mark"><States value={s.fixed > i ? 'ok' : 'bad'} states={{ bad: <span>!</span>, ok: <Tick size={13} /> }} /></span>
                    <b>{r.r}</b>
                    <States value={s.fixed > i ? 'fix' : 'bad'} align="start" states={{ bad: <span className="cx-d__bad">{r.bad}</span>, fix: <span className="cx-d__fix">{r.fix}</span> }} />
                  </div>
                </Collapse>
              ))}
              <Collapse open={s.rules}>
                <div className="cx-d__go" data-ready={s.fixed === 3 || undefined}>{s.fixed === 3 ? 'Ready to upload' : `${3 - s.fixed} to fix`}</div>
              </Collapse>
            </div>
          </div>
        </Window>
      )}
    </Stage>
  )
}

/* =========================================================================
   5. RECIPE CANVAS
   ========================================================================= */
type E = { nodes: number; run: number }
const E0: E = { nodes: 0, run: 0 }
async function scriptE(a: Act<E>) {
  await a.wait(800)
  a.mark('build')
  for (let i = 1; i <= 3; i++) { await a.click(`e-add${i}`); await a.set({ nodes: i }); await a.wait(450) }
  await a.wait(400)
  a.mark('run')
  await a.click('e-run')
  for (let i = 1; i <= 4; i++) { await a.set({ run: i }); await a.wait(480) }
  await a.wait(2000)
  await a.set({ run: 0, nodes: 0 })
  await a.wait(600)
}
const NODES = [
  { t: 'Merge', s: '3 PDFs → 1', mb: 1.7 },
  { t: 'Compress', s: 'Balanced', mb: 0.9 },
  { t: 'Protect', s: 'Password', mb: 0.9 },
]
export function RecipeCanvas() {
  return (
    <Stage<E> width={900} height={540} theme="dark" accent={LIME} initial={E0} poster={{ nodes: 3, run: 4 }} script={scriptE} className="cx cx-e">
      {(s) => (
        <Window url="docdrop.app/recipe" className="cx-win" style={{ left: 40, top: 40, width: 900 }}>
          <div className="cx-body cx-e__body">
            <div className="cx-top"><Logo /></div>
            <svg className="cx-e__wires" viewBox="0 0 820 380" aria-hidden>
              {[0, 1, 2].map((i) => {
                // node boxes in body coords: source at x 20..170, node i at 232 + i*175 .. +150; centre line y = 156; svg sits at (26, 46)
                const x1 = (i === 0 ? 170 : 232 + (i - 1) * 175 + 150) - 26, x2 = 232 + i * 175 - 26, y = 156 - 46
                return <path key={i} d={`M ${x1} ${y} C ${x1 + 24} ${y}, ${x2 - 24} ${y}, ${x2} ${y}`} pathLength={1} className="cx-e__wire" data-on={s.nodes > i || undefined} data-live={s.run > i + 1 || undefined} />
              })}
            </svg>
            <div className="cx-e__node cx-e__src" data-live={s.run >= 1 || undefined} style={{ left: 20, top: 120 }}>
              <span className="cx-e__stack"><Doc kind="pdf" lines={2} /><Doc kind="pdf" lines={2} /><Doc kind="pdf" lines={2} /></span>
              <b>3 PDFs</b><span>2.4 MB</span>
            </div>
            {NODES.map((n, i) => (
              <div key={n.t} className="cx-e__node" data-show={s.nodes > i || undefined} data-live={s.run > i + 1 || undefined} style={{ left: 232 + i * 175, top: 120 }}>
                <b>{n.t}</b><span>{n.s}</span>
              </div>
            ))}
            <div className="cx-e__suggest">
              <span className="cx-label">Suggested next</span>
              {NODES.map((n, i) => (
                <button key={n.t} className="cx-e__pill" data-target={`e-add${i + 1}`} data-used={s.nodes > i || undefined}>+ {n.t}</button>
              ))}
            </div>
            <div className="cx-e__foot">
              <span className="cx-e__est">Result about <Count value={s.nodes === 0 ? 2.4 : NODES[Math.min(s.nodes, 3) - 1].mb} format={(n) => `${n.toFixed(1)} MB`} /></span>
              <Button variant="primary" size="small" data-target="e-run" icon={<States value={s.run === 4 ? 'done' : s.run > 0 ? 'busy' : 'idle'} states={{ idle: <ArrowRight size={13} />, busy: <Spinner size={12} />, done: <Tick size={13} /> }} />}>{s.run === 4 ? 'Done' : s.run > 0 ? 'Running' : 'Run recipe'}</Button>
            </div>
          </div>
        </Window>
      )}
    </Stage>
  )
}

/* =========================================================================
   6. SMART STACKS
   ========================================================================= */
type F = { drop: boolean; sorted: boolean; open: boolean }
const F0: F = { drop: false, sorted: false, open: false }
async function scriptF(a: Act<F>) {
  await a.wait(700)
  a.mark('drop')
  await a.set({ drop: true })
  await a.wait(900)
  a.mark('sort')
  await a.set({ sorted: true })
  await a.wait(1200)
  a.mark('act')
  await a.click('f-go')
  await a.set({ open: true })
  await a.wait(2600)
  await a.set({ open: false })
  await a.wait(300)
  await a.set({ sorted: false })
  await a.wait(500)
  await a.set({ drop: false })
  await a.wait(500)
}
const PILE = [
  { k: 'pdf', n: 'Passport.pdf', g: 0 }, { k: 'img', n: 'Receipt_0412.jpg', g: 1 }, { k: 'ppt', n: 'Pitch v3.pptx', g: 2 },
  { k: 'img', n: 'Receipt_0419.jpg', g: 1 }, { k: 'heic', n: 'ID back.heic', g: 0 }, { k: 'img', n: 'Taxi receipt.jpg', g: 1 },
]
const GROUPS = [
  { t: 'ID documents', a: 'Merge into one PDF' },
  { t: 'Receipts', a: 'Totals to Excel', target: true },
  { t: 'Slides', a: 'Convert to PDF' },
]
export function SmartStacks() {
  return (
    <Stage<F> width={900} height={540} theme="dark" accent={LIME} initial={F0} poster={{ drop: true, sorted: true, open: true }} script={scriptF} cursor={{ at: { at: 'f-go', x: 0.5, y: 3 } }} className="cx cx-f">
      {(s) => (
        <Window url="docdrop.app" className="cx-win" style={{ left: 40, top: 40, width: 900 }}>
          <div className="cx-body cx-f__body">
            <div className="cx-top"><Logo /></div>
            <div className="cx-f__cols">
              {GROUPS.map((g, gi) => (
                <div key={g.t} className="cx-f__col" data-show={s.sorted || undefined}>
                  <b>{g.t} <em>{PILE.filter((p) => p.g === gi).length}</em></b>
                  <div className="cx-f__slot" />
                  <button className="cx-f__act" data-target={g.target ? 'f-go' : undefined} data-lit={(g.target && s.open) || undefined}>{g.a}</button>
                </div>
              ))}
            </div>
            {PILE.map((p, i) => {
              const k = PILE.slice(0, i).filter((q) => q.g === p.g).length
              const pileX = 300 + (i % 3) * 70 + (i > 2 ? 30 : 0), pileY = 120 + Math.floor(i / 3) * 60
              const x = s.sorted ? 40 + p.g * 268 + k * 14 : pileX
              const y = s.sorted ? 80 + k * 30 : pileY
              const r = s.sorted ? (k - 1) * 3 : [-14, 9, -4, 12, -8, 6][i]
              return (
                <div key={p.n} className="cx-f__file" style={{ transform: `translate(${x}px, ${y}px) rotate(${r}deg)`, opacity: s.drop ? 1 : 0, transitionDelay: `${i * 40}ms` }}>
                  <span className={`ctag ctag--${p.k}`}>{TAG[p.k]}</span>{p.n}
                </div>
              )
            })}
            <Collapse open={s.open} className="cx-f__sheet">
              <div className="cx-f__table">
                <span>Receipt_0412</span><span>€ 18.40</span>
                <span>Receipt_0419</span><span>€ 42.10</span>
                <span>Taxi receipt</span><span>€ 23.50</span>
                <b>Total</b><b className="cx-ok">€ 84.00</b>
              </div>
            </Collapse>
            <span className="cx-f__hint" data-hide={s.drop || undefined}><Sparkles size={15} /> Drop a pile of files</span>
          </div>
        </Window>
      )}
    </Stage>
  )
}

export const CONCEPTS = { a: GlassIntake, b: CommandBar, c: Outcomes, d: PortalMatch, e: RecipeCanvas, f: SmartStacks }
void FileText; void Lock; void Badge
