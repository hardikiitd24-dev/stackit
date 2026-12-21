import { createRoot } from 'react-dom/client'
import { DropDemo, type Look } from './demos/DropDemo'
const faces = ['800 34px "Anek Latin"', '400 16px "Mukta"', '600 16px "Mukta"', '400 30px "Yatra One"', '600 20px "Host Grotesk"', '500 16px "Geist"']
Promise.all(faces.map((f) => document.fonts.load(f).catch(() => null))).then(() => {
  document.querySelectorAll<HTMLElement>('[data-look]').forEach((el) => createRoot(el).render(<DropDemo look={el.dataset.look as Look} />))
})
