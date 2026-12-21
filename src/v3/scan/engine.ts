// The scanner's engine. Everything runs on the device: finding the page, straightening it, filters, PDF.
export type Pt = { x: number; y: number }
export type Quad = [Pt, Pt, Pt, Pt] // top-left, top-right, bottom-right, bottom-left

/* ---------------------------------------------------------------- 1. find the page */
// Works on a small copy (max 320px). Paper is usually brighter than what it lies on, so:
// blur, split light from dark (Otsu), take the largest light region, wrap it (convex hull),
// and pick the four hull points that enclose the most area.
export function detect(src: CanvasImageSource, sw: number, sh: number): { quad: Quad; found: boolean } {
  const s = Math.min(1, 320 / Math.max(sw, sh))
  const w = Math.max(8, Math.round(sw * s)), h = Math.max(8, Math.round(sh * s))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(src, 0, 0, w, h)
  const d = x.getImageData(0, 0, w, h).data
  let g = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  g = boxBlur(boxBlur(g, w, h, 2), w, h, 2)
  const t = otsu(g)
  const on = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) on[i] = g[i] > t ? 1 : 0
  // largest connected light region
  const label = new Int32Array(w * h).fill(-1)
  let best = -1, bestSize = 0
  const stack: number[] = []
  for (let i = 0; i < w * h; i++) {
    if (!on[i] || label[i] !== -1) continue
    let size = 0; stack.push(i); label[i] = i
    while (stack.length) {
      const p = stack.pop()!; size++
      const px = p % w, py = (p / w) | 0
      if (px > 0 && on[p - 1] && label[p - 1] === -1) { label[p - 1] = i; stack.push(p - 1) }
      if (px < w - 1 && on[p + 1] && label[p + 1] === -1) { label[p + 1] = i; stack.push(p + 1) }
      if (py > 0 && on[p - w] && label[p - w] === -1) { label[p - w] = i; stack.push(p - w) }
      if (py < h - 1 && on[p + w] && label[p + w] === -1) { label[p + w] = i; stack.push(p + w) }
    }
    if (size > bestSize) { bestSize = size; best = i }
  }
  const fallback = (): { quad: Quad; found: boolean } => {
    const mx = sw * 0.1, my = sh * 0.1
    return { quad: [{ x: mx, y: my }, { x: sw - mx, y: my }, { x: sw - mx, y: sh - my }, { x: mx, y: sh - my }], found: false }
  }
  if (best < 0 || bestSize < w * h * 0.08) return fallback()
  // the region's outline: leftmost and rightmost pixel on each row
  const pts: Pt[] = []
  for (let y = 0; y < h; y++) {
    let l = -1, r = -1
    for (let xx = 0; xx < w; xx++) if (label[y * w + xx] === best) { if (l < 0) l = xx; r = xx }
    if (l >= 0) { pts.push({ x: l, y }); pts.push({ x: r + 1, y }) }
  }
  let hull = convexHull(pts)
  if (hull.length > 36) { const step = hull.length / 36; hull = Array.from({ length: 36 }, (_, i) => hull[Math.floor(i * step)]) }
  if (hull.length < 4) return fallback()
  // the four hull points with the largest area
  let bq: Pt[] = [], ba = 0
  const n = hull.length
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let cc = b + 1; cc < n; cc++) for (let dd = cc + 1; dd < n; dd++) {
    const ar = polyArea([hull[a], hull[b], hull[cc], hull[dd]])
    if (ar > ba) { ba = ar; bq = [hull[a], hull[b], hull[cc], hull[dd]] }
  }
  const frame = w * h, hullArea = polyArea(hull)
  // a page fills a fair part of the frame, isn't the whole frame, and is close to four-sided
  const found = ba > frame * 0.1 && ba < frame * 0.97 && ba / hullArea > 0.88
  const quad = order(bq.map((p) => ({ x: p.x / s, y: p.y / s })))
  return found ? { quad, found } : fallback()
}

function boxBlur(a: Float32Array, w: number, h: number, r: number) {
  const o = new Float32Array(a.length), t = new Float32Array(a.length)
  for (let y = 0; y < h; y++) { let acc = 0; for (let x = -r; x <= r; x++) acc += a[y * w + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) { t[y * w + x] = acc / (2 * r + 1); acc += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)] } }
  for (let x = 0; x < w; x++) { let acc = 0; for (let y = -r; y <= r; y++) acc += t[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) { o[y * w + x] = acc / (2 * r + 1); acc += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x] } }
  return o
}
function otsu(g: Float32Array) {
  const hist = new Float64Array(256); for (const v of g) hist[Math.min(255, Math.max(0, v | 0))]++
  const total = g.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0, wB = 0, best = 0, t = 128
  for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break
    sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2
    if (between > best) { best = between; t = i } }
  return t
}
function convexHull(p: Pt[]): Pt[] {
  const s = [...p].sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lo: Pt[] = [], up: Pt[] = []
  for (const q of s) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (let i = s.length - 1; i >= 0; i--) { const q = s[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}
export function polyArea(p: Pt[]) { let a = 0; for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; a += p[i].x * p[j].y - p[j].x * p[i].y } return Math.abs(a) / 2 }
// clockwise on screen, starting at the top-left corner
export function order(p: Pt[]): Quad {
  const cx = p.reduce((s, q) => s + q.x, 0) / p.length, cy = p.reduce((s, q) => s + q.y, 0) / p.length
  const s = [...p].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  let k = 0; s.forEach((q, i) => { if (q.x + q.y < s[k].x + s[k].y) k = i })
  return [0, 1, 2, 3].map((i) => s[(k + i) % 4]) as Quad
}

/* ---------------------------------------------------------------- 2. straighten it */
function homography(from: Pt[], to: Pt[]) { // maps `from` onto `to`
  const A: number[][] = [], b: number[] = []
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i], { x: u, y: v } = to[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v)
  }
  for (let c = 0; c < 8; c++) { // Gaussian elimination
    let m = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r
    ;[A[c], A[m]] = [A[m], A[c]]; [b[c], b[m]] = [b[m], b[c]]
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c] }
  }
  return b.map((v, i) => v / A[i][i]).concat(1)
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
export function warp(img: HTMLCanvasElement, q: Quad, maxSide = 1600): HTMLCanvasElement {
  let W = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), H = Math.max(dist(q[0], q[3]), dist(q[1], q[2]))
  const k = Math.min(1, maxSide / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k)
  const m = homography([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], q)
  const sw = img.width, sh = img.height
  const sd = img.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, sw, sh).data
  const out = document.createElement('canvas'); out.width = W; out.height = H
  const ox = out.getContext('2d')!; const od = ox.createImageData(W, H); const o = od.data
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = m[6] * x + m[7] * y + m[8]
    const u = (m[0] * x + m[1] * y + m[2]) / z, v = (m[3] * x + m[4] * y + m[5]) / z
    const x0 = Math.min(sw - 2, Math.max(0, u | 0)), y0 = Math.min(sh - 2, Math.max(0, v | 0))
    const fx = Math.min(1, Math.max(0, u - x0)), fy = Math.min(1, Math.max(0, v - y0))
    const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, j = (y * W + x) * 4
    for (let c = 0; c < 3; c++) o[j + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy
    o[j + 3] = 255
  }
  ox.putImageData(od, 0, 0)
  return out
}

/* ---------------------------------------------------------------- 3. filters, and which one to suggest */
export type FilterId = 'original' | 'enhanced' | 'magic' | 'grey' | 'bw'
export const FILTERS: { id: FilterId; name: string }[] = [
  { id: 'original', name: 'Original' }, { id: 'enhanced', name: 'Enhanced' }, { id: 'magic', name: 'Magic colour' },
  { id: 'grey', name: 'Grey' }, { id: 'bw', name: 'Black & white' },
]
// the paper's own shading, so uneven light and shadows can be divided out
function background(c: HTMLCanvasElement) {
  const W = c.width, H = c.height, s = 48 / Math.max(W, H)
  const sm = document.createElement('canvas'); sm.width = Math.max(4, Math.round(W * s)); sm.height = Math.max(4, Math.round(H * s))
  const sx = sm.getContext('2d', { willReadFrequently: true })!
  sx.filter = 'blur(2px)'; sx.drawImage(c, 0, 0, sm.width, sm.height)
  // grow the light (paper) over the dark (ink) so text doesn't count as background
  const d = sx.getImageData(0, 0, sm.width, sm.height); const o = new Uint8ClampedArray(d.data)
  for (let y = 0; y < sm.height; y++) for (let x = 0; x < sm.width; x++) for (let ch = 0; ch < 3; ch++) {
    let mx = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = Math.min(sm.width - 1, Math.max(0, x + dx)), yy = Math.min(sm.height - 1, Math.max(0, y + dy))
      mx = Math.max(mx, d.data[(yy * sm.width + xx) * 4 + ch]) }
    o[(y * sm.width + x) * 4 + ch] = mx }
  sx.putImageData(new ImageData(o, sm.width, sm.height), 0, 0)
  const big = document.createElement('canvas'); big.width = W; big.height = H
  const bx = big.getContext('2d', { willReadFrequently: true })!; bx.imageSmoothingQuality = 'high'; bx.filter = 'blur(6px)'; bx.drawImage(sm, 0, 0, W, H)
  return bx.getImageData(0, 0, W, H).data
}
function stretch(d: Uint8ClampedArray, lowP = 0.01, highP = 0.99) {
  const hist = new Uint32Array(256); for (let i = 0; i < d.length; i += 4) hist[(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0]++
  const n = d.length / 4; let acc = 0, lo = 0, hi = 255
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc < n * lowP) lo = i; if (acc < n * highP) hi = i }
  const span = Math.max(30, hi - lo)
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = ((d[i + c] - lo) * 255) / span
}
function saturate(d: Uint8ClampedArray, k: number) {
  for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
    for (let c = 0; c < 3; c++) d[i + c] = l + (d[i + c] - l) * k }
}
export function applyFilter(c: HTMLCanvasElement, id: FilterId): HTMLCanvasElement {
  const W = c.width, H = c.height
  const out = document.createElement('canvas'); out.width = W; out.height = H
  const ox = out.getContext('2d', { willReadFrequently: true })!
  ox.drawImage(c, 0, 0)
  if (id === 'original') return out
  const img = ox.getImageData(0, 0, W, H), d = img.data
  if (id === 'enhanced') { stretch(d); saturate(d, 1.15) }
  else {
    const bg = background(c)
    for (let i = 0; i < d.length; i += 4) for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.min(255, (d[i + ch] / Math.max(24, bg[i + ch])) * 245)
    if (id === 'magic') { stretch(d, 0.02, 0.9); saturate(d, 1.35) }
    if (id === 'grey') { for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; d[i] = d[i + 1] = d[i + 2] = l } stretch(d, 0.02, 0.92) }
    if (id === 'bw') { for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; const v = l < 168 ? Math.max(0, (l - 80) * 1.2) : 255; d[i] = d[i + 1] = d[i + 2] = v } }
  }
  ox.putImageData(img, 0, 0)
  return out
}
// colourful pages keep their colour; plain text on paper reads best in black and white
export function suggest(c: HTMLCanvasElement): { id: FilterId; why: string } {
  const s = Math.min(1, 200 / Math.max(c.width, c.height))
  const t = document.createElement('canvas'); t.width = Math.max(4, Math.round(c.width * s)); t.height = Math.max(4, Math.round(c.height * s))
  const tx = t.getContext('2d', { willReadFrequently: true })!; tx.drawImage(c, 0, 0, t.width, t.height)
  const d = tx.getImageData(0, 0, t.width, t.height).data
  let colour = 0, dark = 0; const n = d.length / 4
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2])
    if (mx - mn > 48 && mx > 60) colour++
    if (mx < 110) dark++
  }
  const cf = colour / n, df = dark / n
  if (cf > 0.12) return { id: 'enhanced', why: 'This page has photos or colour, so Enhanced keeps them true while lifting the contrast.' }
  if (cf > 0.003) return { id: 'magic', why: 'Some colour, like a stamp, a logo or a signature. Magic colour whitens the paper and keeps those marks.' }
  if (df < 0.3) return { id: 'bw', why: 'Mostly text on plain paper, so black and white keeps it crisp and the file small.' }
  return { id: 'grey', why: 'A dark or heavily printed page. Grey keeps the detail that black and white would lose.' }
}

/* ---------------------------------------------------------------- 4. save as a PDF, made right here */
export async function toPdf(c: HTMLCanvasElement): Promise<Blob> {
  const jpg = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.86))).arrayBuffer())
  const pw = 595.28, ph = +(pw * c.height / c.width).toFixed(2)
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const offs: number[] = []; let len = 0
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length }
  const obj = (n: number, body: string) => { offs[n] = len; put(`${n} 0 obj\n${body}\nendobj\n`) }
  put('%PDF-1.4\n%âãÏÓ\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`)
  offs[4] = len; put(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); put(jpg); put('\nendstream\nendobj\n')
  const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
  const xref = len
  put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((i) => String(offs[i]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

/* ---------------------------------------------------------------- 5. count things inside an area */
// Splits the area into things and background (whichever side has fewer pixels is "things"),
// finds each separate thing, and counts a thing that is clearly two or three stuck together as that many.
export type Box = { x: number; y: number; w: number; h: number }
export function countObjects(c: HTMLCanvasElement, box: Box): Pt[] {
  const s = Math.min(1, 640 / Math.max(box.w, box.h))
  const w = Math.max(8, Math.round(box.w * s)), h = Math.max(8, Math.round(box.h * s))
  const t = document.createElement('canvas'); t.width = w; t.height = h
  const tx = t.getContext('2d', { willReadFrequently: true })!; tx.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, w, h)
  const d = tx.getImageData(0, 0, w, h).data
  let g = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  g = boxBlur(g, w, h, 1)
  const th = otsu(g)
  let light = 0; for (let i = 0; i < w * h; i++) if (g[i] > th) light++
  const thingsAreLight = light < w * h / 2
  let m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = (g[i] > th) === thingsAreLight ? 1 : 0
  // open (shrink then grow) so things that barely touch come apart
  const morph = (src: Uint8Array, grow: boolean) => { const o = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 1
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy
        const q = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : src[yy * w + xx]; if (grow) v |= q; else v &= q }
      o[y * w + x] = v }
    return o }
  m = morph(morph(m, false), true)
  const lab = new Int32Array(w * h).fill(-1); const blobs: { n: number; sx: number; sy: number }[] = []; const st: number[] = []
  for (let i = 0; i < w * h; i++) {
    if (!m[i] || lab[i] !== -1) continue
    const b = { n: 0, sx: 0, sy: 0 }; lab[i] = blobs.length; st.push(i)
    while (st.length) { const p = st.pop()!; const px = p % w, py = (p / w) | 0; b.n++; b.sx += px; b.sy += py
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = px + dx, yy = py + dy
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx
        if (m[q] && lab[q] === -1) { lab[q] = blobs.length; st.push(q) } } }
    blobs.push(b)
  }
  const big = blobs.filter((b) => b.n >= 12 && b.n < w * h * 0.4)
  if (!big.length) return []
  const sorted = big.map((b) => b.n).sort((a, b) => a - b); const med = sorted[Math.floor(sorted.length / 2)]
  const out: Pt[] = []
  for (const b of big) {
    if (b.n < med * 0.25) continue // specks
    const k = b.n > med * 1.7 ? Math.min(6, Math.round(b.n / med)) : 1
    const cx = b.sx / b.n, cy = b.sy / b.n, rr = Math.sqrt(med / Math.PI) * 0.7
    for (let j = 0; j < k; j++) { const a = (j / k) * Math.PI * 2, off = k > 1 ? rr : 0
      out.push({ x: box.x + (cx + Math.cos(a) * off) / s, y: box.y + (cy + Math.sin(a) * off) / s }) }
  }
  return out
}

/* ---------------------------------------------------------------- 6. several pages, one PDF */
export async function toPdfPages(pages: HTMLCanvasElement[]): Promise<Blob> {
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const offs: number[] = []; let len = 0
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length }
  const n = pages.length, objs = 2 + n * 3
  put('%PDF-1.4\n%âãÏÓ\n')
  offs[1] = len; put('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  offs[2] = len; put(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`)
  for (let i = 0; i < n; i++) {
    const c = pages[i], pg = 3 + i * 3, im = pg + 1, ct = pg + 2
    const jpg = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.86))).arrayBuffer())
    const pw = 595.28, ph = +(pw * c.height / c.width).toFixed(2)
    offs[pg] = len; put(`${pg} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>\nendobj\n`)
    offs[im] = len; put(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); put(jpg); put('\nendstream\nendobj\n')
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`
    offs[ct] = len; put(`${ct} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`)
  }
  const xref = len
  put(`xref\n0 ${objs + 1}\n0000000000 65535 f \n${Array.from({ length: objs }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
