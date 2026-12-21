// StackIt's look on the phone: the same teal, ink and orange as the website, in light and dark.
// C holds the colours of the theme in use. Screens make their styles with themed(), so they are rebuilt
// for the other theme; the app re-renders its screens when the theme changes (see app/_layout.tsx).
import { useSyncExternalStore } from 'react'
import { Appearance, Platform } from 'react-native'
import { File, Paths } from 'expo-file-system'

const LIGHT = {
  page: '#edf2ef', soft: '#e3ebe7', card: '#ffffff', line: '#d6e1dc', line2: '#c2d1cb',
  ink: '#10211e', ink2: '#455854', ink3: '#5e6f6b',
  primary: '#0b5f54', primaryD: '#084a41', primaryL: '#d9ede7', mint: '#7fe0c9', accent: '#ea580c',
  dark: '#0b1412', dark2: '#16221f',
  /** teal as text or an icon on the page */ primaryT: '#0b5f54',
  /** a selected chip or tab, with white text on it */ fill: '#10211e',
  bad: '#c2362b', tint: 'rgba(16,33,30,0.06)', scrim: 'rgba(0,0,0,0.4)',
  /** the chosen option in a row of options */ raised: '#ffffff',
}
type Palette = typeof LIGHT
// green-black page, cards one step lighter, a brighter teal for text; teal buttons keep white text (5:1)
const DARK: Palette = {
  page: '#0d1513', soft: '#1d2925', card: '#18231f', line: '#24322d', line2: '#344640',
  ink: '#e6eeeb', ink2: '#adbcb7', ink3: '#8d9e99',
  primary: '#17806f', primaryD: '#12695b', primaryL: '#173a33', mint: '#7fe0c9', accent: '#fb8a4a',
  dark: '#0b1412', dark2: '#16221f',
  primaryT: '#5fcdb8', fill: '#17806f',
  bad: '#f07a6f', tint: 'rgba(255,255,255,0.07)', scrim: 'rgba(0,0,0,0.6)',
  raised: '#34463f',
}
const SHADOW = {
  light: { shadowColor: '#092e28', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 4 },
  dark: { shadowColor: '#000000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 4 },
}

export type Theme = 'light' | 'dark'
const file = Platform.OS === 'web' ? null : new File(Paths.document, 'theme.txt')
function savedTheme(): Theme | null {
  try {
    const t = file ? (file.exists ? file.textSync().trim() : '') : localStorage.getItem('stackit.theme')
    return t === 'light' || t === 'dark' ? t : null
  } catch { return null }
}
let theme: Theme = savedTheme() ?? (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light')

export const C: Palette = { ...(theme === 'dark' ? DARK : LIGHT) }
export const F = { r: 'InstrumentSans_400Regular', m: 'InstrumentSans_500Medium', s: 'InstrumentSans_600SemiBold', b: 'InstrumentSans_700Bold' }
export const shadow = { ...SHADOW[theme] }

const listeners = new Set<() => void>()
export function setTheme(t: Theme, save = true) {
  if (t === theme) return
  theme = t
  Object.assign(C, t === 'dark' ? DARK : LIGHT)
  Object.assign(shadow, SHADOW[t])
  if (save) try { if (file) file.write(t); else localStorage.setItem('stackit.theme', t) } catch { /* it still switches for now */ }
  listeners.forEach((f) => f())
}
/** How a switch from the switch itself happens: ThemeFade (app/_layout.tsx) fades the old screen away. */
let switcher: ((t: Theme) => void) | null = null
export const setSwitcher = (f: ((t: Theme) => void) | null) => { switcher = f }
export const switchTheme = (t: Theme) => (switcher ? switcher(t) : setTheme(t))
/** The screens report here once they are drawn in the new colours, so the fade can start then. */
let onDrawn: (() => void) | null = null
export const whenDrawn = (f: (() => void) | null) => { onDrawn = f }
export const drawn = () => { const f = onDrawn; onDrawn = null; f?.() }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useTheme = () => useSyncExternalStore(subscribe, () => theme)

// with no saved choice, follow the phone when it switches (for example at sunset)
Appearance.addChangeListener(({ colorScheme }) => { if (!savedTheme()) setTheme(colorScheme === 'dark' ? 'dark' : 'light', false) })

/** Styles that follow the theme: built on first use for each theme, then kept. */
export function themed<T extends object>(make: () => T): T {
  const made: Partial<Record<Theme, T>> = {}
  return new Proxy({} as T, { get: (_, k) => (made[theme] ??= make())[k as keyof T] })
}
