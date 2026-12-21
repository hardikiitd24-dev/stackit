import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import App from './App'
import './site.css'

// Paper grain, drawn once into a small tile. An SVG noise filter as a CSS
// background re-rasterises for every sheet size; one bitmap does not.
function grain(size: number, alpha: number) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const img = g.createImageData(size, size)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 90 + Math.random() * 60
    img.data[i] = v + 10; img.data[i + 1] = v; img.data[i + 2] = v - 14
    img.data[i + 3] = Math.random() * alpha
  }
  g.putImageData(img, 0, 0)
  return c.toDataURL('image/png')
}
document.documentElement.style.setProperty('--paper-grain', `url(${grain(160, 34)})`)
document.documentElement.style.setProperty('--room-grain', `url(${grain(200, 26)})`)
createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><App /></MotionConfig>)
