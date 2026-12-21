import { useLayoutEffect, useRef } from 'react'
import { ArrowRight, Check as Tick, FileOutput, X } from 'lucide-react'
import { Bar, Button, Collapse, Spinner, Stage, States, Window, type Act, type Layout, type Point } from '../kit'
import './drop-demo.css'

// The site's main flow as a product shot. A Word file sits on the desktop
// beside the DocDrop page. The user drags it in: the drop band lights under it;
// on the drop the file row opens with what DocDrop read from it, then the
// ranked suggestions open one by one, the first one largest. The cursor presses
// Convert on the top row: the button runs, and the row becomes the finished
// PDF. The cursor clears the file with its ×, which closes everything: the
// start of the loop.
//
// Real words only on the story: the file, the four suggestions, the result.
// One look per art direction, switched by the `look` class; the beats are the same.

export type Look = 'platform' | 'counter' | 'usual'

type Ghost = { on: boolean; dropped: boolean; off: Point; at: Point }
type S = { file: boolean; read: boolean; picks: number; run: 'idle' | 'busy' | 'done'; ghost: Ghost }

const initial: S = { file: false, read: false, picks: 0, run: 'idle', ghost: { on: false, dropped: false, off: { x: 0, y: 0 }, at: { x: 0, y: 0 } } }
const poster: S = { file: true, read: true, picks: 4, run: 'done', ghost: initial.ghost }

const FILE = 'Offer letter.docx'
const PICKS = [
  { name: 'Word to PDF', why: 'Most picked for Word files' },
  { name: 'Word to PowerPoint', why: 'Often picked' },
  { name: 'Sign document', why: 'Often picked' },
  { name: 'Translate', why: 'Works with Word files' },
]

const GEO: Record<Layout, { win: { x: number; y: number; w: number; h: number }; desk: { x: number; y: number } }> = {
  wide: { win: { x: 176, y: 36, w: 720, h: 500 }, desk: { x: 36, y: 300 } },
  compact: { win: { x: 20, y: 120, w: 360, h: 420 }, desk: { x: 18, y: 14 } },
}

const LABEL: Record<Look, { url: string; band: string; head: string }> = {
  platform: { url: 'docdrop.app', band: 'Drop a file. Your tool is on platform 1.', head: 'Departures for this file' },
  counter: { url: 'docdrop.app', band: 'Hand it over. We know what it needs.', head: 'For this file' },
  usual: { url: 'docdrop.app', band: 'Drop a file here', head: 'Best match first' },
}

async function script(a: Act<S>) {
  await a.wait(700)

  a.mark('grab')
  const icon = a.rect('desk-icon')
  const file = a.rect('desk-file')
  const grab = { x: icon.x + icon.width / 2, y: icon.y + icon.height * 0.55 }
  await a.move(grab)
  await a.wait(220)
  const off = { x: grab.x - file.x, y: grab.y - file.y }

  a.mark('drag')
  const band = a.rect('band')
  await a.drag({ x: band.x + band.width * 0.42, y: band.y + band.height * 0.5 }, (at) => {
    a.put({ ghost: { on: true, dropped: false, off, at } })
  }, { duration: 1200, cursor: 'preserve' })

  a.mark('drop')
  await a.set((s) => ({ file: true, ghost: { ...s.ghost, dropped: true } }))
  await a.wait(650)
  await a.set({ read: true })
  await a.wait(350)

  a.mark('suggest')
  for (const n of [1, 2, 3, 4]) {
    await a.set({ picks: n })
    await a.wait(n === 1 ? 260 : 120)
  }
  await a.wait(1100)

  a.mark('convert')
  await a.click('convert')
  await a.set({ run: 'busy' })
  await a.wait(1500)
  await a.set({ run: 'done' })
  await a.wait(2600)

  a.mark('clear')
  await a.click('clear')
  await a.set({ picks: 0, read: false })
  await a.wait(260)
  await a.set({ file: false, ghost: initial.ghost })
  const home = a.rect('band')
  await a.move({ x: home.x + home.width * 0.42, y: home.y + home.height * 0.5 })
  await a.wait(500)
  await a.snap({ run: 'idle' })
}

export function DropDemo({ look = 'usual' }: { look?: Look }) {
  const L = LABEL[look]
  return (
    <Stage<S>
      width={860}
      height={500}
      compact={{ below: 600, width: 400, height: 500 }}
      initial={initial}
      poster={poster}
      script={script}
      cursor={{ at: { at: 'band', x: 0.42, y: 0.5 }, ripple: true }}
      className={`dd look-${look}`}
    >
      {(s, _rect, layout) => {
        const g = GEO[layout]
        const lifted = s.ghost.on && !s.ghost.dropped
        return (
          <>

            <Window className="dd-window" url={L.url} urlShape="pill" style={{ left: g.win.x, top: g.win.y, width: g.win.w, height: g.win.h }} body={{ className: 'dd-body', 'data-crop': true }}>
              <SiteHead look={look} />
              <div className="dd-page">
                <div className="dd-band" data-target="band" data-drop data-has={s.file || undefined}>
                  <States
                    value={s.file ? 'file' : 'empty'}
                    align="start"
                    states={{
                      empty: <span className="dd-band__hint">{L.band}</span>,
                      file: (
                        <span className="dd-filerow">
                          <DocIcon small />
                          <span className="dd-filerow__text">
                            <b>{FILE}</b>
                            <States value={s.read ? 'read' : 'reading'} align="start" states={{ reading: <span>Reading…</span>, read: <span>Word document, 2 pages, 84 KB</span> }} />
                          </span>
                          <span className="dd-clear" data-target="clear" data-cursor="pointer"><X size={14} strokeWidth={2} /></span>
                        </span>
                      ),
                    }}
                  />
                </div>

                <div className="dd-list" data-open={s.picks > 0 || undefined}>
                  <Collapse open={s.picks > 0}>
                    <div className="dd-head">{L.head}</div>
                  </Collapse>
                  {PICKS.map((p, i) => (
                    <Collapse key={p.name} open={s.picks > i}>
                      <div className="dd-pick" data-top={i === 0 || undefined}>
                        <span className="dd-rank">{i + 1}</span>
                        <span className="dd-pick__text">
                          {i === 0 ? (
                            <States
                              value={s.run === 'done' ? 'done' : 'pick'}
                              align="start"
                              states={{
                                pick: <span className="dd-two"><b>{p.name}</b><span>{p.why}</span></span>,
                                done: <span className="dd-two"><b>Offer letter.pdf</b><span>Ready, 212 KB</span></span>,
                              }}
                            />
                          ) : (
                            <>
                              <b>{p.name}</b>
                              <span>{p.why}</span>
                            </>
                          )}
                        </span>
                        {i === 0 ? (
                          <Button
                            variant="primary"
                            size="large"
                            className="dd-go"
                            data-target="convert"
                            icon={<States value={s.run} states={{ idle: <FileOutput size={15} strokeWidth={2} />, busy: <Spinner size={14} />, done: <Tick size={15} strokeWidth={2.5} /> }} />}
                          >
                            {s.run === 'busy' ? 'Converting' : s.run === 'done' ? 'Download' : 'Convert'}
                          </Button>
                        ) : (
                          <ArrowRight className="dd-arrow" size={16} strokeWidth={1.75} />
                        )}
                      </div>
                    </Collapse>
                  ))}
                </div>

                <div className="dd-cat">
                  <div className="dd-cat__head">All 56 tools</div>
                  <div className="dd-cat__grid">
                    {CAT.map((c, i) => (
                      <div className="dd-cat__card" key={i}>
                        <i style={{ background: c.color }}>{c.tag}</i>
                        <Bar w={c.w} h={7} tone={3} />
                        <Bar w={c.w + 30} h={5} tone={2} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Window>

            <div className="dd-downloads" data-gone={(s.file && !s.ghost.on) || (s.file && s.ghost.dropped) || undefined} style={{ left: g.desk.x, top: g.desk.y }}>
              <div className="dd-downloads__head">Downloads</div>
              <div className="dd-desk" data-target="desk-file" data-lifted={lifted || undefined}>
                <span data-target="desk-icon"><DocIcon /></span>
                <span className="dd-desk__name">{FILE}</span>
              </div>
            </div>

            <DragImage ghost={s.ghost} />
          </>
        )
      }}
    </Stage>
  )
}

const CAT = [
  { tag: 'PDF', color: '#e5322d', w: 74 },
  { tag: 'DOC', color: '#2b5cd6', w: 92 },
  { tag: 'PPT', color: '#d2501f', w: 66 },
  { tag: 'XLS', color: '#1d7a46', w: 84 },
  { tag: 'IMG', color: '#7a5af0', w: 70 },
  { tag: 'PDF', color: '#e5322d', w: 88 },
]

function SiteHead({ look }: { look: Look }) {
  if (look === 'platform')
    return (
      <div className="dd-site dd-site--pf">
        <span className="dd-site__name">DocDrop</span>
        <span className="dd-site__nav"><Bar w={52} h={6} tone={5} /><Bar w={64} h={6} tone={5} /><Bar w={44} h={6} tone={5} /></span>
      </div>
    )
  if (look === 'counter')
    return (
      <div className="dd-site dd-site--ct">
        <span className="dd-site__name">DocDrop</span>
        
      </div>
    )
  return (
    <div className="dd-site dd-site--us">
      <span className="dd-site__name">DocDrop</span>
      <span className="dd-site__nav"><Bar w={48} h={6} tone={2} /><Bar w={60} h={6} tone={2} /><Bar w={40} h={6} tone={2} /></span>
    </div>
  )
}

function DocIcon({ small }: { small?: boolean }) {
  return (
    <span className="dd-doc" data-small={small || undefined}>
      <span className="dd-doc__band">{small ? null : 'DOC'}</span>
    </span>
  )
}

function DragImage({ ghost }: { ghost: Ghost }) {
  const ref = useRef<HTMLDivElement>(null)
  const over = useRef<HTMLElement | null>(null)
  const following = ghost.on && !ghost.dropped
  const { x: ox, y: oy } = ghost.off
  const { x, y } = ghost.at
  useLayoutEffect(() => {
    const root = ref.current?.closest<HTMLElement>('.ss-stage')
    let next: HTMLElement | null = null
    if (following && root) {
      const box = root.getBoundingClientRect()
      const scale = box.width / root.offsetWidth || 1
      const hit = document.elementFromPoint(box.left + x * scale, box.top + y * scale)?.closest<HTMLElement>('[data-drop]') ?? null
      if (hit && root.contains(hit)) next = hit
    }
    if (next !== over.current) {
      over.current?.removeAttribute('data-over')
      next?.setAttribute('data-over', '')
      over.current = next
    }
  }, [following, x, y])
  useLayoutEffect(() => () => over.current?.removeAttribute('data-over'), [])
  return (
    <div ref={ref} className="dd-drag" data-show={following || undefined} data-dropped={ghost.dropped || undefined} style={{ transform: `translate(${x - ox}px, ${y - oy}px)` }} aria-hidden>
      <div className="dd-drag__inner" style={{ transformOrigin: `${ox}px ${oy}px` }}>
        <DocIcon />
        <span className="dd-drag__name">{FILE}</span>
      </div>
    </div>
  )
}
