import { createRoot } from 'react-dom/client'
import { DropDemo, type Look } from './demos/DropDemo'
const look = (new URLSearchParams(location.search).get('look') || 'usual') as Look
const faces = ['800 34px "Anek Latin"', '400 16px "Mukta"', '600 16px "Mukta"', '700 16px "Mukta"', '600 12px "Martian Mono"', '400 30px "Yatra One"', '600 20px "Host Grotesk"', '500 16px "Geist"', '600 16px "Geist"']
Promise.all(faces.map((f) => document.fonts.load(f).catch(() => null))).then(() => createRoot(document.getElementById('example')!).render(<DropDemo look={look} />))
