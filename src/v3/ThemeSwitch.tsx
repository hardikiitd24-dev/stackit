// The light/dark switch in the top bar. The page starts in the saved choice (set before it paints, in the
// page's <head>), or the device's own setting when nothing was chosen. The choice is kept in this browser only.
import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { Moon, Sun } from 'lucide-react'

type Theme = 'light' | 'dark'
const KEY = 'stackit.theme'
const system = (): Theme => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
const saved = (): Theme | null => { try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : null } catch { return null } }

function apply(t: Theme) {
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0d1513' : '#0f6b5f')
}

// on-screen movement: ease-in-out, slow enough to see the circle travel across the page
const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'

/** The new theme spreads out in a circle from the switch. Reduced motion gets a short fade instead;
 *  browsers without view transitions get a colour fade. */
function reveal(t: Theme, from: HTMLElement) {
  const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void>; finished: Promise<void> } }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!doc.startViewTransition) {
    const root = document.documentElement
    root.classList.add('theme-fading'); apply(t)
    setTimeout(() => root.classList.remove('theme-fading'), 360)
    return
  }
  const b = from.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  // give the knob a moment to travel first, so the circle grows from where it lands
  setTimeout(() => {
    const root = document.documentElement
    // inside the circle the new theme is already finished: the page's own colour transitions wait
    const vt = doc.startViewTransition!(() => { root.classList.add('theme-still'); apply(t) })
    vt.finished.finally(() => root.classList.remove('theme-still'))
    vt.ready.then(() => {
      const el = document.documentElement
      if (still) el.animate({ opacity: [0, 1] }, { duration: 300, easing: 'ease', pseudoElement: '::view-transition-new(root)' })
      else el.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 650, easing: EASE, pseudoElement: '::view-transition-new(root)' })
    }).catch(() => undefined)
  }, still ? 0 : 120)
}

export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) || saved() || system())

  // with no saved choice, follow the device when it switches (for example at sunset)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => { if (!saved()) { const t = system(); apply(t); setTheme(t) } }
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const flip = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const t: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(t)
    try { localStorage.setItem(KEY, t) } catch { /* storage off: it still switches for this visit */ }
    reveal(t, e.currentTarget)
  }

  return (
    <button type="button" className="theme" role="switch" aria-checked={theme === 'dark'} aria-label="Dark mode" title={theme === 'dark' ? 'Switch to light' : 'Switch to dark'} onClick={flip}>
      <span className="theme__icons" aria-hidden="true"><Sun size={13} /><Moon size={13} /></span>
      <span className="theme__thumb" aria-hidden="true">{theme === 'dark' ? <Moon size={14} strokeWidth={2.4} /> : <Sun size={14} strokeWidth={2.4} />}</span>
    </button>
  )
}
