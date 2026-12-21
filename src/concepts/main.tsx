import { createRoot } from 'react-dom/client'
import { CONCEPTS } from './Concepts'
const c = (new URLSearchParams(location.search).get('c') || 'a') as keyof typeof CONCEPTS
const C = CONCEPTS[c] ?? CONCEPTS.a
Promise.all(['400 14px Geist', '500 14px Geist', '600 14px Geist', '700 14px Geist'].map((f) => document.fonts.load(f).catch(() => null))).then(() => createRoot(document.getElementById('example')!).render(<C />))
