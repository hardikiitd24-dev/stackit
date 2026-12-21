// The live demo on each notepad page, drawn with Canvas 2D into a 512x512
// tile that the page shader lays over its demo area. Transparent outside the
// drawn objects, so the ruled paper shows through. One loop per demo.

export const DEMO_PERIOD = 4 // seconds

const INK = '#1d1b19'
const PEN = '#1e6466'
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const seg = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

const KIND: Record<string, [string, string]> = { PDF: ['#d4503f', '#b33a2c'], DOC: ['#4d66c9', '#3a51ad'], PPT: ['#e07a32', '#c76224'], XLS: ['#3f9446', '#2f7a37'], IMG: ['#d9a628', '#bf8d18'], HEIC: ['#d9a628', '#bf8d18'], JPG: ['#d9a628', '#bf8d18'], ZIP: ['#a08a5c', '#86703f'] }

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}

function sheet(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rot = 0, opts: { title?: string; lines?: number; tint?: number } = {}) {
  g.save()
  g.translate(x + w / 2, y + h / 2); g.rotate(rot); g.translate(-w / 2, -h / 2)
  g.shadowColor = 'rgba(40,24,10,.35)'; g.shadowBlur = 16; g.shadowOffsetY = 7
  g.fillStyle = '#fffdf7'
  g.fillRect(0, 0, w, h)
  g.shadowColor = 'transparent'
  if (opts.tint) { g.fillStyle = `rgba(120,90,40,${opts.tint})`; g.fillRect(0, 0, w, h) }
  let ty = 22
  if (opts.title) { g.fillStyle = INK; g.font = `700 ${Math.round(w * 0.085)}px "Funnel Display", system-ui`; g.fillText(opts.title, 14, 30); ty = 46 }
  g.fillStyle = 'rgba(60,50,40,.2)'
  const n = opts.lines ?? Math.floor((h - ty - 10) / 16)
  for (let i = 0; i < n; i++) g.fillRect(14, ty + i * 16, (w - 28) * (i % 4 === 3 ? 0.6 : 0.95), 6)
  g.restore()
}

function sticker(g: CanvasRenderingContext2D, x: number, y: number, label: string, scale = 1, rot = -0.05) {
  const [a, b] = KIND[label] ?? ['#7b7480', '#5d5862']
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(scale, scale)
  const w = label.length > 3 ? 66 : 56
  const grd = g.createLinearGradient(0, -16, 0, 16); grd.addColorStop(0, a); grd.addColorStop(1, b)
  g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 3; g.shadowOffsetY = 1
  g.fillStyle = grd; rr(g, -w / 2, -16, w, 32, 6); g.fill()
  g.shadowColor = 'transparent'
  g.fillStyle = '#fff'; g.font = '800 17px "Funnel Sans", system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(label, 0, 1)
  g.restore()
}

function hand(g: CanvasRenderingContext2D, text: string, x: number, y: number, size = 30, color = PEN) {
  g.fillStyle = color; g.font = `700 ${size}px Caveat, cursive`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(text, x, y)
}

export function drawDemo(g: CanvasRenderingContext2D, i: number, time: number) {
  const t = (time % DEMO_PERIOD) / DEMO_PERIOD
  g.clearRect(0, 0, 512, 512)
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'
  ;[convert, slides, merge, compress, sign, protect, photo, zip, read][i]?.(g, t)
}

function convert(g: CanvasRenderingContext2D, t: number) {
  sheet(g, 150, 70, 220, 290, -0.03, { title: 'CV, Maya Lin' })
  const f = seg(t, 0.3, 0.45) - seg(t, 0.85, 0.98)
  const sx = Math.cos(f * Math.PI)
  g.save(); g.translate(330, 110); g.scale(Math.abs(sx) || 0.01, 1)
  sticker(g, 0, 0, sx > 0 ? 'DOC' : 'PDF', 1.4)
  g.restore()
  hand(g, f > 0.5 ? 'now a PDF' : 'a Word file', 170, 420, 36)
}

function slides(g: CanvasRenderingContext2D, t: number) {
  const out = [['Slides + notes', -150, -0.14], ['Notes only', 0, 0], ['Slide text', 150, 0.14]] as const
  out.forEach(([label, dx, r], k) => {
    const p = seg(t, 0.2 + k * 0.06, 0.45 + k * 0.06) * (1 - seg(t, 0.9, 1))
    const x = lerp(206, 206 + dx, p), y = lerp(150, 290, p)
    g.globalAlpha = Math.min(1, p * 1.6)
    sheet(g, x, y, 100, 130, r * p, { lines: 5 })
    sticker(g, x + 74, y + 18, 'DOC', 0.7)
    if (p > 0.7) hand(g, label, x - 10, y + 166, 24)
    g.globalAlpha = 1
  })
  // the slide
  g.save(); g.shadowColor = 'rgba(40,24,10,.35)'; g.shadowBlur = 16; g.shadowOffsetY = 7
  g.fillStyle = '#fffdf7'; rr(g, 136, 60, 240, 140, 6); g.fill(); g.restore()
  g.fillStyle = INK; g.font = '700 24px "Funnel Display", system-ui'; g.fillText('Q3 review', 156, 104)
  g.fillStyle = 'rgba(60,50,40,.2)'; g.fillRect(156, 124, 190, 7); g.fillRect(156, 142, 130, 7)
  sticker(g, 340, 84, 'PPT', 0.8)
}

function merge(g: CanvasRenderingContext2D, t: number) {
  const p = seg(t, 0.2, 0.45) * (1 - seg(t, 0.88, 1))
  ;[-150, 0, 150].forEach((dx, k) => {
    const x = lerp(196 + dx, 196 + k * 8, p), y = lerp(120, 120 + k * 8, p)
    sheet(g, x, y, 120, 160, lerp((k - 1) * 0.08, (k - 1) * 0.02, p), { lines: 7 })
    sticker(g, x + 92, y + 20, 'PDF', 0.7)
  })
  const c = seg(t, 0.46, 0.55) * (1 - seg(t, 0.86, 0.95))
  if (c > 0) {
    g.globalAlpha = c
    g.fillStyle = '#1b1b1b'; rr(g, 232, lerp(70, 104, c), 64, 30, 5); g.fill()
    g.strokeStyle = '#c9c7c0'; g.lineWidth = 4; g.beginPath(); g.moveTo(240, lerp(72, 106, c)); g.lineTo(246, lerp(52, 86, c)); g.lineTo(282, lerp(52, 86, c)); g.lineTo(288, lerp(72, 106, c)); g.stroke()
    g.globalAlpha = 1
    hand(g, 'one PDF', 210, 360, 36)
  }
}

function compress(g: CanvasRenderingContext2D, t: number) {
  const p = seg(t, 0.2, 0.6) * (1 - seg(t, 0.9, 1))
  const h = lerp(300, 210, p), w = lerp(230, 200, p)
  sheet(g, 130 + (230 - w) / 2, 380 - h, w, h, 0, { lines: Math.floor((h - 30) / 16) })
  sticker(g, 130 + (230 - w) / 2 + w - 34, 380 - h + 22, 'PDF', 0.9)
  const mb = lerp(18.4, 1.9, p)
  g.textAlign = 'right'
  g.fillStyle = mb <= 2 ? '#2f7a37' : '#b33a2c'
  g.font = '800 54px "Funnel Display", system-ui'
  g.fillText(`${mb.toFixed(1)} MB`, 480, 440)
  g.textAlign = 'left'
  hand(g, mb <= 2 ? 'under 2 MB ✓' : 'limit: 2 MB', 300, 486, 32)
}

function sign(g: CanvasRenderingContext2D, t: number) {
  sheet(g, 96, 60, 320, 300, 0.02, { title: 'Tenancy agreement', lines: 9 })
  g.strokeStyle = 'rgba(60,50,40,.55)'; g.lineWidth = 2
  g.beginPath(); g.moveTo(126, 330); g.lineTo(380, 336); g.stroke()
  const p = seg(t, 0.1, 0.6) * (1 - seg(t, 0.9, 1))
  // signature as a sampled curve, drawn up to p
  g.strokeStyle = '#173b7a'; g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round'
  g.beginPath()
  const n = Math.floor(160 * p)
  for (let k = 0; k <= n; k++) {
    const s = k / 160
    const x = 136 + s * 220
    const y = 318 - Math.sin(s * 22) * 14 * (1 - s * 0.4) - Math.sin(s * 7) * 6
    k ? g.lineTo(x, y) : g.moveTo(x, y)
  }
  g.stroke()
  hand(g, 'signed', 140, 420, 36)
}

function protect(g: CanvasRenderingContext2D, t: number) {
  g.save(); g.shadowColor = 'rgba(40,24,10,.35)'; g.shadowBlur = 16; g.shadowOffsetY = 7
  g.fillStyle = '#fffdf7'; g.fillRect(86, 60, 300, 320); g.restore()
  g.fillStyle = INK; g.font = '700 24px "Funnel Display", system-ui'; g.fillText('Bank statement', 104, 98)
  for (let k = 0; k < 9; k++) {
    const y = 124 + k * 26
    g.fillStyle = 'rgba(60,50,40,.2)'; g.fillRect(104, y, 250 * (k % 3 === 2 ? 0.6 : 0.95), 7)
    if (k % 3 === 1) {
      const p = seg(t, 0.12 + k * 0.03, 0.3 + k * 0.03) * (1 - seg(t, 0.9, 1))
      g.fillStyle = '#141212'; g.fillRect(100, y - 5, 260 * p, 17)
    }
  }
  // padlock
  const c = seg(t, 0.62, 0.7) * (1 - seg(t, 0.9, 1))
  g.strokeStyle = '#bdb8ae'; g.lineWidth = 10
  g.beginPath(); g.arc(430, 330 - 18 * (1 - c), 26, Math.PI, 0); g.lineTo(456, 352 - 18 * (1 - c)); g.moveTo(404, 330 - 18 * (1 - c)); g.lineTo(404, 352 - 18 * (1 - c)); g.stroke()
  const grd = g.createLinearGradient(0, 340, 0, 400); grd.addColorStop(0, '#e7c25a'); grd.addColorStop(1, '#bf9427')
  g.fillStyle = grd; rr(g, 392, 340, 76, 60, 9); g.fill()
  g.fillStyle = '#3a2c10'; g.beginPath(); g.arc(430, 366, 7, 0, Math.PI * 2); g.fill()
}

function photo(g: CanvasRenderingContext2D, t: number) {
  const p = seg(t, 0.25, 0.55) * (1 - seg(t, 0.9, 1))
  g.save()
  g.translate(256, 230)
  g.rotate(lerp(-0.16, 0, p))
  g.transform(1, 0, lerp(0.14, 0, p), 1, 0, 0)
  sheet(g, -110, -150, 220, 290, 0, { title: 'Receipt', lines: 11, tint: lerp(0.28, 0, p) })
  if (t > 0.08 && t < 0.42) {
    g.strokeStyle = PEN; g.lineWidth = 4
    for (const [x, y, sx, sy] of [[-118, -158, 1, 1], [118, -158, -1, 1], [-118, 148, 1, -1], [118, 148, -1, -1]]) { g.beginPath(); g.moveTo(x, y + sy * 26); g.lineTo(x, y); g.lineTo(x + sx * 26, y); g.stroke() }
  }
  g.restore()
  sticker(g, 120, 450, 'HEIC', 0.9); hand(g, '→', 166, 460, 40); sticker(g, 230, 450, 'JPG', 0.9)
}

function zip(g: CanvasRenderingContext2D, t: number) {
  const kinds = ['PDF', 'IMG', 'DOC', 'XLS', 'IMG']
  kinds.forEach((k, i) => {
    const p = seg(t, 0.15 + i * 0.05, 0.42 + i * 0.05) * (1 - seg(t, 0.9, 1))
    const x = lerp(70 + i * 82, 230, p), y = lerp(70 + (i % 2) * 40, 300, p)
    const s = lerp(1, 0.25, p)
    g.globalAlpha = 1 - p * 0.9
    g.save(); g.translate(x + 30, y + 40); g.scale(s, s)
    sheet(g, -30, -40, 60, 80, 0, { lines: 3 }); sticker(g, 0, -8, k, 0.6)
    g.restore()
    g.globalAlpha = 1
  })
  const pulse = 1 + 0.06 * Math.sin(Math.min(1, seg(t, 0.55, 0.7)) * Math.PI)
  g.save(); g.translate(256, 340); g.scale(pulse, pulse)
  const grd = g.createLinearGradient(0, -50, 0, 50); grd.addColorStop(0, '#e6c88f'); grd.addColorStop(1, '#cfa865')
  g.shadowColor = 'rgba(40,24,10,.35)'; g.shadowBlur = 14; g.shadowOffsetY = 6
  g.fillStyle = grd; rr(g, -80, -52, 160, 104, 8); g.fill(); g.shadowColor = 'transparent'
  for (let y = -52; y < 52; y += 8) { g.fillStyle = (y / 8) % 2 ? '#9c9a93' : '#dedcd5'; g.fillRect(-5, y, 10, 4) }
  g.restore()
  sticker(g, 256, 340, 'ZIP', 1.2, 0)
  if (t > 0.6) hand(g, 'one attachment', 170, 450, 32)
}

function read(g: CanvasRenderingContext2D, t: number) {
  g.save(); g.shadowColor = 'rgba(40,24,10,.35)'; g.shadowBlur = 16; g.shadowOffsetY = 7
  g.fillStyle = '#fffdf7'; g.fillRect(60, 50, 300, 330); g.restore()
  g.fillStyle = INK; g.font = '700 24px "Funnel Display", system-ui'; g.fillText('Chapter 3', 80, 88)
  for (let k = 0; k < 10; k++) {
    const y = 112 + k * 25, w = 260 * (k % 4 === 3 ? 0.62 : 0.95)
    if (k === 2 || k === 6) {
      const p = seg(t, 0.1 + k * 0.03, 0.3 + k * 0.03) * (1 - seg(t, 0.92, 1))
      g.fillStyle = 'rgba(250,210,50,.55)'; g.fillRect(76, y - 6, w * p + 8, 19)
    }
    g.fillStyle = 'rgba(60,50,40,.22)'; g.fillRect(80, y, w, 7)
  }
  const s = seg(t, 0.5, 0.62) * (1 - seg(t, 0.92, 1))
  if (s > 0) {
    g.save(); g.globalAlpha = s; g.translate(370, lerp(300, 270, s)); g.rotate(0.06)
    g.shadowColor = 'rgba(80,60,10,.4)'; g.shadowBlur = 12; g.shadowOffsetY = 6
    const grd = g.createLinearGradient(0, 0, 0, 170); grd.addColorStop(0, '#fff2a0'); grd.addColorStop(1, '#f8e481')
    g.fillStyle = grd; g.fillRect(-90, 0, 190, 170); g.shadowColor = 'transparent'
    g.fillStyle = '#6b5a20'; g.font = '700 16px "Funnel Sans", system-ui'; g.fillText('Summary', -72, 30)
    hand(g, 'Rent rises 3% in May', -72, 70, 26, '#2b2520'); hand(g, 'Deposit refundable', -72, 104, 26, '#2b2520'); hand(g, 'Notice: two months', -72, 138, 26, '#2b2520')
    g.restore()
  }
}
