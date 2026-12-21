import * as THREE from 'three'

// Paper, after the 3d-paper-material skill, scaled down for a desk seen from
// arm's length: a fibre field drawn once into canvases (albedo + height),
// a sheet with a slight lift at one corner and a sag, and a thin second layer
// so the edge has thickness. Ink is drawn into the same canvas and bleeds a
// little along the fibres.

const INK = '#1e1b1b'
const rnd = (s: number) => {
  let x = Math.sin(s * 9301 + 49297) * 233280
  return () => ((x = Math.sin(x) * 10000), x - Math.floor(x))
}

let fibreCanvas: HTMLCanvasElement | null = null
/** One shared fibre field: speckle, cloudy formation, and short fibres at random angles. */
export function fibreField(size = 1024) {
  if (fibreCanvas) return fibreCanvas
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = '#808080'
  g.fillRect(0, 0, size, size)
  const r = rnd(7)
  // formation clouds
  for (let i = 0; i < 260; i++) {
    const x = r() * size, y = r() * size, rad = 20 + r() * 90
    const grd = g.createRadialGradient(x, y, 0, x, y, rad)
    const v = r() > 0.5 ? 255 : 0
    grd.addColorStop(0, `rgba(${v},${v},${v},0.05)`)
    grd.addColorStop(1, `rgba(${v},${v},${v},0)`)
    g.fillStyle = grd
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  // fibres
  g.lineCap = 'round'
  for (let i = 0; i < 9000; i++) {
    const x = r() * size, y = r() * size, a = r() * Math.PI, l = 4 + r() * 22
    const v = r() > 0.45 ? 255 : 40
    g.strokeStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.12})`
    g.lineWidth = 0.4 + r() * 0.9
    g.beginPath()
    g.moveTo(x, y)
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 4, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 4, x + Math.cos(a) * l, y + Math.sin(a) * l)
    g.stroke()
  }
  // tooth
  const img = g.getImageData(0, 0, size, size)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 22
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n
  }
  g.putImageData(img, 0, 0)
  fibreCanvas = c
  return c
}

/** A canvas the size of a sheet with paper tone and fibre already painted in. */
export function paperCanvas(w: number, h: number, tint = '#f7f3ea') {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = tint
  g.fillRect(0, 0, w, h)
  g.globalAlpha = 0.16
  g.globalCompositeOperation = 'multiply'
  g.drawImage(fibreField(), 0, 0, w, h)
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  return c
}

export function paperMaterial(map: THREE.CanvasTexture, opts: { rough?: number } = {}) {
  const bump = new THREE.CanvasTexture(fibreField())
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping
  bump.colorSpace = THREE.NoColorSpace
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return new THREE.MeshPhysicalMaterial({
    map,
    bumpMap: bump,
    bumpScale: 0.35,
    roughness: opts.rough ?? 0.9,
    sheen: 0.35,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#ffffff'),
    side: THREE.DoubleSide,
  })
}

/** A sheet lying flat (in XZ), w x d units, with a lifted corner and a faint sag. */
export function sheetGeometry(w: number, d: number, lift = 0.12, seed = 1) {
  const g = new THREE.PlaneGeometry(w, d, 28, 36)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  const r = rnd(seed)
  const cx = r() > 0.5 ? 1 : -1
  const cz = r() > 0.5 ? 1 : -1
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    const u = (x / w + 0.5), v = (z / d + 0.5)
    const du = cx > 0 ? u : 1 - u, dv = cz > 0 ? v : 1 - v
    const corner = Math.pow(Math.max(0, du + dv - 1.35) / 0.65, 2.2) * lift
    const sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.012
    p.setY(i, corner + sag)
  }
  g.computeVertexNormals()
  return g
}

export type Mood = 'idle' | 'curious' | 'reading' | 'working' | 'happy' | 'wave'

/** Pip's face: a few fineliner strokes on the card, nothing more. Redrawn on look or mood change. */
export function drawFace(c: HTMLCanvasElement, base: HTMLCanvasElement, mood: Mood, lx: number, ly: number, blink: boolean) {
  const g = c.getContext('2d')!
  g.drawImage(base, 0, 0)
  const s = c.width / 512
  g.save()
  g.scale(s, s)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = '#211d1d'
  g.fillStyle = '#211d1d'
  g.shadowColor = 'rgba(33,29,29,0.45)' // ink sinking into the fibres
  g.shadowBlur = 1.6
  const happy = mood === 'happy' || mood === 'wave'
  const ex = [214, 298], ey = 190
  const px = lx * 7, py = ly * 6
  if (happy) {
    g.lineWidth = 6
    for (const x of ex) { g.beginPath(); g.moveTo(x - 16, ey + 6); g.quadraticCurveTo(x, ey - 14, x + 16, ey + 6); g.stroke() }
  } else if (blink) {
    g.lineWidth = 5
    for (const x of ex) { g.beginPath(); g.moveTo(x - 14, ey + 2); g.lineTo(x + 14, ey + 2); g.stroke() }
  } else {
    const rx = mood === 'curious' ? 11 : 9, ry = mood === 'curious' ? 15 : 13
    for (const x of ex) { g.beginPath(); g.ellipse(x + px, ey + py, rx, ry, 0, 0, Math.PI * 2); g.fill() }
  }
  if (mood === 'curious') {
    g.lineWidth = 4.5
    g.beginPath(); g.moveTo(194, 150); g.quadraticCurveTo(214, 140, 232, 148); g.stroke()
    g.beginPath(); g.moveTo(280, 148); g.quadraticCurveTo(298, 140, 318, 150); g.stroke()
  }
  g.lineWidth = 5.5
  if (mood === 'curious') { g.beginPath(); g.ellipse(256, 262, 10, 13, 0, 0, Math.PI * 2); g.stroke() }
  else if (happy) { g.beginPath(); g.moveTo(222, 248); g.quadraticCurveTo(256, 290, 290, 248); g.stroke() }
  else if (mood === 'working' || mood === 'reading') { g.beginPath(); g.moveTo(240, 258); g.lineTo(272, 258); g.stroke() }
  else { g.beginPath(); g.moveTo(232, 252); g.quadraticCurveTo(256, 272, 280, 252); g.stroke() }
  g.restore()
}

const KIND_INK: Record<string, string> = { pdf: '#d9473b', word: '#4a62c9', ppt: '#e07a2e', excel: '#3f9446', csv: '#3f9446', image: '#d9a520', heic: '#d9a520', text: '#7b7480', html: '#7b7480', epub: '#c96a86', json: '#6b6670', zip: '#9a8350' }
const KIND_TAG: Record<string, string> = { pdf: 'PDF', word: 'DOC', ppt: 'PPT', excel: 'XLS', csv: 'CSV', image: 'IMG', heic: 'HEIC', text: 'TXT', html: 'WEB', epub: 'BOOK', json: 'JSON', zip: 'ZIP' }

/** A printed document: title, body lines, and a coloured file-type label stuck on. */
export function drawDocument(name: string, kind: string | null, seed: number, stamp = false, big = false) {
  const W = 840, H = 1188
  const c = paperCanvas(W, H)
  const g = c.getContext('2d')!
  const r = rnd(seed)
  g.fillStyle = '#2a2626'
  g.font = big ? '800 92px "Funnel Display", system-ui, sans-serif' : '700 46px "Funnel Display", system-ui, sans-serif'
  const title = name.replace(/\.[^.]+$/, '')
  wrap(g, title, 90, big ? 300 : 170, big ? 660 : 600, big ? 100 : 54)
  g.fillStyle = 'rgba(40,36,36,0.32)'
  let y = big ? 560 : 330
  for (let i = 0; i < 22; i++) {
    const w = i % 7 === 6 ? 260 + r() * 140 : 560 + r() * 100
    g.fillRect(90, y, w, 12)
    y += i % 7 === 6 ? 62 : 34
  }
  // label sticker, top right
  if (kind) {
  const k = kind
  g.save()
  g.translate(big ? 560 : 640, big ? 70 : 110)
  g.rotate(-0.06)
  if (big) g.scale(1.9, 1.9)
  g.shadowColor = 'rgba(0,0,0,0.18)'; g.shadowBlur = 6; g.shadowOffsetY = 2
  g.fillStyle = KIND_INK[k]
  roundRect(g, 0, 0, 130, 62, 10); g.fill()
  g.shadowColor = 'transparent'
  g.fillStyle = '#fff'
  g.font = '800 34px "Funnel Sans", system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText(KIND_TAG[k], 65, 44)
  g.restore()
  }
  if (stamp) drawStamp(g, 520, 900, seed)
  return c
}

/** A rubber stamp in green ink, slightly uneven. */
function drawStamp(g: CanvasRenderingContext2D, x: number, y: number, seed: number) {
  const r = rnd(seed + 11)
  g.save()
  g.translate(x, y)
  g.rotate(-0.22)
  g.strokeStyle = 'rgba(46,140,70,0.86)'
  g.fillStyle = 'rgba(46,140,70,0.86)'
  g.lineWidth = 9
  roundRect(g, -150, -66, 300, 132, 18); g.stroke()
  g.lineWidth = 3
  roundRect(g, -136, -52, 272, 104, 12); g.stroke()
  g.font = '800 76px "Funnel Display", system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('DONE', 0, 26)
  // ink gaps
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 520; i++) {
    g.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.6})`
    g.beginPath(); g.arc((r() - 0.5) * 320, (r() - 0.5) * 150, 0.8 + r() * 3.2, 0, Math.PI * 2); g.fill()
  }
  g.restore()
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  const words = text.split(/\s+/)
  let line = ''
  let n = 0
  for (const w of words) {
    const t = line ? `${line} ${w}` : w
    if (g.measureText(t).width > max && line) {
      g.fillText(line, x, y + n * lh); line = w; n++
      if (n > 1) break
    } else line = t
  }
  if (n < 2) g.fillText(line, x, y + n * lh)
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r)
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r)
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath()
}
