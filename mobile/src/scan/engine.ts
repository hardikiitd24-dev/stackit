// StackIt's scanner engine for the phone. Pure TypeScript on raw pixels, so it runs the same
// on iPhone, Android and the web preview, entirely on the device: nothing is sent anywhere.
export type Img = { data: Uint8Array; width: number; height: number } // RGBA, 4 bytes a pixel
export type Pt = { x: number; y: number }
export type Quad = [Pt, Pt, Pt, Pt] // top-left, top-right, bottom-right, bottom-left
export type Box = { x: number; y: number; w: number; h: number }

export const blank = (w: number, h: number): Img => ({ data: new Uint8Array(w * h * 4), width: w, height: h })
export function resize(src: Img, maxSide: number): Img { // area-average downscale; never upscales
  const k = Math.min(1, maxSide / Math.max(src.width, src.height))
  if (k === 1) return src
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k)), o = blank(w, h)
  const sx = src.width / w, sy = src.height / h
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx)), y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy))
    let r = 0, g = 0, b = 0, n = 0
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * src.width + xx) * 4; r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; n++ }
    const j = (y * w + x) * 4; o.data[j] = r / n; o.data[j + 1] = g / n; o.data[j + 2] = b / n; o.data[j + 3] = 255
  }
  return o
}
const grey = (im: Img) => { const g = new Float32Array(im.width * im.height); for (let i = 0; i < g.length; i++) g[i] = 0.299 * im.data[i * 4] + 0.587 * im.data[i * 4 + 1] + 0.114 * im.data[i * 4 + 2]; return g }

/* ---------------------------------------------------------------- find the page */
// Three independent guesses at where the page is, each scored by how well its four sides sit on real edges:
//  1. brightness: paper is usually lighter than what it lies on
//  2. difference from the background, sampled around the border of the photo (works on white desks)
//  3. closed outlines in the edge map (works when colours are close but the page edge is crisp)
// The best one is then snapped side by side onto the strongest nearby edge for precise corners.
const WORK = 480
export function detect(im: Img): { quad: Quad; found: boolean } {
  const s = resize(im, WORK), w = s.width, h = s.height, k = im.width / w, n = w * h
  const g = boxBlur(grey(s), w, h, 1)
  const grad = sobel(g, w, h)
  const cands: Pt[][] = []
  // 1. brightness
  { const gb = boxBlur(g, w, h, 2), t = otsu(gb), m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = gb[i] > t ? 1 : 0; const q = quadOf(m, w, h); if (q) cands.push(q) }
  // 2. difference from the border colour
  { const ring = Math.max(3, Math.round(Math.min(w, h) * 0.04)), rs: number[] = [], gs: number[] = [], bs: number[] = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < ring || y < ring || x >= w - ring || y >= h - ring) { const i = (y * w + x) * 4; rs.push(s.data[i]); gs.push(s.data[i + 1]); bs.push(s.data[i + 2]) }
    const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1], br = med(rs), bgc = med(gs), bb = med(bs)
    let dist = new Float32Array(n); for (let i = 0; i < n; i++) dist[i] = Math.min(255, Math.abs(s.data[i * 4] - br) + Math.abs(s.data[i * 4 + 1] - bgc) + Math.abs(s.data[i * 4 + 2] - bb))
    dist = boxBlur(dist, w, h, 2); const t = Math.max(18, otsu(dist)), m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = dist[i] > t ? 1 : 0
    const q = quadOf(m, w, h); if (q) cands.push(q) }
  // 3. closed outlines: everything the border can't reach without crossing an edge is inside something
  { const sorted = Float32Array.from(grad).sort()
    for (const [pct, grow] of [[0.9, 1], [0.82, 1], [0.74, 2], [0.66, 2]] as const) { // fainter outlines (a white page on a white desk) need a lower bar and wider gap-closing
      const t = sorted[Math.floor(n * pct)], edge = new Uint8Array(n); for (let i = 0; i < n; i++) edge[i] = grad[i] > t ? 1 : 0
      let e2 = dilate(edge, w, h); if (grow > 1) e2 = dilate(e2, w, h)
      const out = new Uint8Array(n), st: number[] = []
      for (let x = 0; x < w; x++) { st.push(x, (h - 1) * w + x) } for (let y = 0; y < h; y++) { st.push(y * w, y * w + w - 1) }
      while (st.length) { const p = st.pop()!; if (out[p] || e2[p]) continue; out[p] = 1; const px = p % w, py = (p / w) | 0
        if (px > 0) st.push(p - 1); if (px < w - 1) st.push(p + 1); if (py > 0) st.push(p - w); if (py < h - 1) st.push(p + w) }
      const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = out[i] ? 0 : 1
      const q = quadOf(m, w, h); if (q) cands.push(q)
    }
  }
  const sortedG = Float32Array.from(grad).sort(), edgeBar = Math.max(6, sortedG[Math.floor(n * 0.5)] * 2.5) // a gradient clearly above the photo's own noise
  // keep page-shaped candidates, then take the largest one whose sides sit on strong edges:
  // the text block or a stamp box inside a page also has strong edges, but the page itself is bigger
  const ok = cands.map((q) => ({ q, area: polyArea(q) / n, sup: support(q, grad, w, h, edgeBar) })).filter((c) => c.area >= 0.08 && c.area <= 0.97 && sane(c.q))
  const top = Math.max(0, ...ok.map((c) => c.sup))
  const strong = ok.filter((c) => c.sup >= Math.max(0.55, top * 0.8)).sort((a, b) => b.area - a.area)
  const best = strong[0]?.q ?? null, bestSupport = strong[0]?.sup ?? 0
  const fallback = (): { quad: Quad; found: boolean } => { const mx = im.width * 0.1, my = im.height * 0.1
    return { quad: [{ x: mx, y: my }, { x: im.width - mx, y: my }, { x: im.width - mx, y: im.height - my }, { x: mx, y: im.height - my }], found: false } }
  if (!best) return fallback()
  const refined = snap(order(best), grad, w, h)
  const finalQ = sane(refined) ? refined : order(best)
  const found = bestSupport > 0.72 // most of the outline sits on a real edge
  return { quad: finalQ.map((p) => ({ x: Math.min(im.width, Math.max(0, p.x * k)), y: Math.min(im.height, Math.max(0, p.y * k)) })) as Quad, found }
}
function sobel(g: Float32Array, w: number, h: number) {
  const o = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x
    const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1]
    const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1]
    o[i] = Math.hypot(gx, gy) }
  return o
}
function dilate(m: Uint8Array, w: number, h: number) { const o = new Uint8Array(m.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let dy = -1; dy <= 1 && !v; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]) { v = 1; break } } o[y * w + x] = v }
  return o }
// the largest region in a mask, wrapped and reduced to the four points that enclose the most of it
function quadOf(m: Uint8Array, w: number, h: number): Pt[] | null {
  const n = w * h, lab = new Int32Array(n).fill(-1), st: number[] = []; let best = -1, bestSize = 0
  for (let i = 0; i < n; i++) { if (!m[i] || lab[i] !== -1) continue; let size = 0; st.push(i); lab[i] = i
    while (st.length) { const p = st.pop()!; size++; const px = p % w, py = (p / w) | 0
      if (px > 0 && m[p - 1] && lab[p - 1] === -1) { lab[p - 1] = i; st.push(p - 1) }
      if (px < w - 1 && m[p + 1] && lab[p + 1] === -1) { lab[p + 1] = i; st.push(p + 1) }
      if (py > 0 && m[p - w] && lab[p - w] === -1) { lab[p - w] = i; st.push(p - w) }
      if (py < h - 1 && m[p + w] && lab[p + w] === -1) { lab[p + w] = i; st.push(p + w) } }
    if (size > bestSize) { bestSize = size; best = i } }
  if (best < 0 || bestSize < n * 0.06) return null
  const pts: Pt[] = []
  for (let y = 0; y < h; y++) { let l = -1, r = -1; for (let x = 0; x < w; x++) if (lab[y * w + x] === best) { if (l < 0) l = x; r = x }
    if (l >= 0) { pts.push({ x: l, y }); pts.push({ x: r + 1, y }) } }
  let hull = convexHull(pts)
  if (hull.length > 40) { const step = hull.length / 40; hull = Array.from({ length: 40 }, (_, i) => hull[Math.floor(i * step)]) }
  if (hull.length < 4) return null
  let bq: Pt[] = [], ba = 0; const c = hull.length
  for (let a = 0; a < c; a++) for (let b = a + 1; b < c; b++) for (let d = b + 1; d < c; d++) for (let e = d + 1; e < c; e++) {
    const ar = polyArea([hull[a], hull[b], hull[d], hull[e]]); if (ar > ba) { ba = ar; bq = [hull[a], hull[b], hull[d], hull[e]] } }
  return bq
}
// how much of the outline sits on a real edge: the share of points along the four sides with a clear edge
// right there (sampled away from the corners, which a thumb often covers). A page edge, even a faint one,
// is continuous; the outline of a text block is broken up by the gaps between lines.
function support(q: Pt[], grad: Float32Array, w: number, h: number, bar: number) {
  let hit = 0, cnt = 0
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], L = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(10, Math.round(L / 3))
    for (let j = 1; j < steps; j++) { const t = j / steps; if (t < 0.1 || t > 0.9) continue
      const x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t); let m = 0
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) m = Math.max(m, grad[yy * w + xx]) }
      if (m > bar) hit++; cnt++ } }
  return cnt ? hit / cnt : 0
}
// a page seen in a photo is convex with no very sharp or very flat corners
function sane(q: Pt[]) {
  let sign = 0
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x); if (!sign) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) return false
    const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y
    const ang = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) + 1e-6)))) * 180 / Math.PI
    if (ang < 45 || ang > 135) return false }
  return true
}
// fit each side to the page edge from many points along it. Each point finds the strongest edge near it;
// the side is then drawn through the middle of the first-half and second-half points, so a stretch hidden
// by a thumb or a shadow is outvoted by the rest. Corners are where the fitted sides meet.
function snap(q: Quad, grad: Float32Array, w: number, h: number): Quad {
  const lines = [0, 1, 2, 3].map((i) => {
    const a = q[i], b = q[(i + 1) % 4], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L
    const pts: { t: number; off: number }[] = []
    for (let t = 0.04; t <= 0.96; t += 0.015) {
      let bo = 0, bv = -1
      for (let off = -18; off <= 18; off += 0.5) { const x = Math.round(a.x + dx * t + nx * off), y = Math.round(a.y + dy * t + ny * off)
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue; const v = grad[y * w + x] - Math.abs(off) * 0.25; if (v > bv) { bv = v; bo = off } }
      pts.push({ t, off: bo })
    }
    // consensus: the line through two points that the most other points agree with, then a least-squares fit on those
    let bestIn: typeof pts = [], tol = 1.6
    for (let i = 0; i < pts.length; i += 2) for (let j = i + 6; j < pts.length; j += 2) {
      const s1 = (pts[j].off - pts[i].off) / (pts[j].t - pts[i].t), c = pts[i].off - s1 * pts[i].t
      const inl = pts.filter((p) => Math.abs(p.off - (s1 * p.t + c)) < tol)
      if (inl.length > bestIn.length) bestIn = inl }
    if (bestIn.length < 4) bestIn = pts
    const mt = bestIn.reduce((s, p) => s + p.t, 0) / bestIn.length, mo = bestIn.reduce((s, p) => s + p.off, 0) / bestIn.length
    let sxy = 0, sxx = 0; for (const p of bestIn) { sxy += (p.t - mt) * (p.off - mo); sxx += (p.t - mt) ** 2 }
    const slope = sxx > 1e-9 ? sxy / sxx : 0, o0 = mo - slope * mt, o1 = o0 + slope
    const p1 = { x: a.x + nx * o0, y: a.y + ny * o0 }, p2 = { x: b.x + nx * o1, y: b.y + ny * o1 }
    return { p: p1, d: { x: p2.x - p1.x, y: p2.y - p1.y } }
  })
  const cross = (l1: (typeof lines)[number], l2: (typeof lines)[number]): Pt => {
    const den = l1.d.x * l2.d.y - l1.d.y * l2.d.x; if (Math.abs(den) < 1e-6) return l2.p
    const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / den
    return { x: l1.p.x + l1.d.x * t, y: l1.p.y + l1.d.y * t } }
  return [cross(lines[3], lines[0]), cross(lines[0], lines[1]), cross(lines[1], lines[2]), cross(lines[2], lines[3])]
}
function boxBlur(a: Float32Array, w: number, h: number, r: number) {
  const o = new Float32Array(a.length), t = new Float32Array(a.length), d = 2 * r + 1
  for (let y = 0; y < h; y++) { let acc = 0; for (let x = -r; x <= r; x++) acc += a[y * w + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) { t[y * w + x] = acc / d; acc += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)] } }
  for (let x = 0; x < w; x++) { let acc = 0; for (let y = -r; y <= r; y++) acc += t[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) { o[y * w + x] = acc / d; acc += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x] } }
  return o
}
function otsu(g: Float32Array) {
  const hist = new Float64Array(256); for (const v of g) hist[Math.min(255, Math.max(0, v | 0))]++
  const total = g.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0, wB = 0, best = 0, t = 128
  for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break
    sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF, bt = wB * wF * (mB - mF) ** 2; if (bt > best) { best = bt; t = i } }
  return t
}
function convexHull(p: Pt[]): Pt[] {
  const s = [...p].sort((a, b) => a.x - b.x || a.y - b.y), cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lo: Pt[] = [], up: Pt[] = []
  for (const q of s) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (let i = s.length - 1; i >= 0; i--) { const q = s[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}
export function polyArea(p: Pt[]) { let a = 0; for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; a += p[i].x * p[j].y - p[j].x * p[i].y } return Math.abs(a) / 2 }
export function order(p: Pt[]): Quad {
  const cx = p.reduce((s, q) => s + q.x, 0) / p.length, cy = p.reduce((s, q) => s + q.y, 0) / p.length
  const s = [...p].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  let k = 0; s.forEach((q, i) => { if (q.x + q.y < s[k].x + s[k].y) k = i })
  return [0, 1, 2, 3].map((i) => s[(k + i) % 4]) as Quad
}

/* ---------------------------------------------------------------- straighten */
function homography(from: Pt[], to: Pt[]) {
  const A: number[][] = [], b: number[] = []
  for (let i = 0; i < 4; i++) { const { x, y } = from[i], { x: u, y: v } = to[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v) }
  for (let c = 0; c < 8; c++) { let m = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r
    ;[A[c], A[m]] = [A[m], A[c]]; [b[c], b[m]] = [b[m], b[c]]
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c] } }
  return b.map((v, i) => v / A[i][i]).concat(1)
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
export function warp(src: Img, q: Quad, maxSide = 1600): Img {
  let W = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), H = Math.max(dist(q[0], q[3]), dist(q[1], q[2]))
  const k = Math.min(1, maxSide / Math.max(W, H)); W = Math.max(8, Math.round(W * k)); H = Math.max(8, Math.round(H * k))
  const m = homography([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], q)
  const o = blank(W, H), sw = src.width, sh = src.height, sd = src.data, od = o.data
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = m[6] * x + m[7] * y + m[8], u = (m[0] * x + m[1] * y + m[2]) / z, v = (m[3] * x + m[4] * y + m[5]) / z
    const x0 = Math.min(sw - 2, Math.max(0, u | 0)), y0 = Math.min(sh - 2, Math.max(0, v | 0))
    const fx = Math.min(1, Math.max(0, u - x0)), fy = Math.min(1, Math.max(0, v - y0))
    const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, j = (y * W + x) * 4
    for (let c = 0; c < 3; c++) od[j + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy
    od[j + 3] = 255
  }
  return o
}
export function rotate90(src: Img): Img {
  const W = src.height, H = src.width, o = blank(W, H)
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) { const i = (y * src.width + x) * 4, j = (x * W + (W - 1 - y)) * 4
    o.data[j] = src.data[i]; o.data[j + 1] = src.data[i + 1]; o.data[j + 2] = src.data[i + 2]; o.data[j + 3] = 255 }
  return o
}

/* ---------------------------------------------------------------- filters, and the suggestion */
export type FilterId = 'original' | 'auto' | 'clean' | 'vibrant' | 'noshadow' | 'lighten' | 'whiteboard' | 'photo' | 'grey' | 'bw' | 'contrast'
// The set big scanner apps converge on (Auto, Magic colour, No shadow, Lighten, Whiteboard, Grey, B&W), each tuned here
export const FILTERS: { id: FilterId; name: string }[] = [
  { id: 'original', name: 'Original' }, { id: 'auto', name: 'Auto' }, { id: 'clean', name: 'Clean' }, { id: 'vibrant', name: 'Vibrant' },
  { id: 'noshadow', name: 'No shadow' }, { id: 'lighten', name: 'Lighten' }, { id: 'whiteboard', name: 'Whiteboard' }, { id: 'photo', name: 'Photo' },
  { id: 'grey', name: 'Grey' }, { id: 'bw', name: 'B&W' }, { id: 'contrast', name: 'High contrast' },
]
// All passes below work on whole rows with integer maths and lookup tables, so a 2200 px page stays fast on a phone.
const lum = (d: Uint8Array, i: number) => (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8
function shadeGain(im: Img, white = 246): Float32Array { // the paper's own shading (small copy, ink grown over by paper, blurred), as a per-pixel gain
  const s = resize(im, 64), w = s.width, h = s.height, mx = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let m = 0
    for (let dy = -2; dy <= 2; dy++) { const yy = Math.min(h - 1, Math.max(0, y + dy)) * w
      for (let dx = -2; dx <= 2; dx++) { const v = s.data[(yy + Math.min(w - 1, Math.max(0, x + dx))) * 4 + c]; if (v > m) m = v } }
    mx[(y * w + x) * 3 + c] = m }
  const ch = [0, 1, 2].map((c) => { const a = new Float32Array(w * h); for (let i = 0; i < w * h; i++) a[i] = white / Math.max(24, mx[i * 3 + c]); return boxBlur(boxBlur(a, w, h, 1), w, h, 1) })
  const W = im.width, H = im.height, out = new Float32Array(W * H * 3)
  const xi = new Int32Array(W), xt = new Float32Array(W)
  for (let x = 0; x < W; x++) { const fx = Math.min(w - 1.001, Math.max(0, (x + 0.5) * w / W - 0.5)); xi[x] = fx | 0; xt[x] = fx - xi[x] }
  for (let y = 0; y < H; y++) { const fy = Math.min(h - 1.001, Math.max(0, (y + 0.5) * h / H - 0.5)), y0 = fy | 0, ty = fy - y0
    for (let c = 0; c < 3; c++) { const a = ch[c]
      for (let x = 0, o = y * W * 3 + c; x < W; x++, o += 3) { const i = y0 * w + xi[x], tx = xt[x]
        out[o] = (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + w] * (1 - tx) + a[i + w + 1] * tx) * ty } } }
  return out
}
function flatten(d: Uint8Array, gain: Float32Array) { for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { d[i] = Math.min(255, d[i] * gain[j]); d[i + 1] = Math.min(255, d[i + 1] * gain[j + 1]); d[i + 2] = Math.min(255, d[i + 2] * gain[j + 2]) } }
function applyLut(d: Uint8Array, lut: Uint8Array) { for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]] } }
function stretch(d: Uint8Array, lowP = 0.01, highP = 0.99) {
  const hist = new Uint32Array(256); for (let i = 0; i < d.length; i += 16) hist[lum(d, i)]++ // every 4th pixel is plenty for the histogram
  const n = d.length / 16; let acc = 0, lo = 0, hi = 255
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc < n * lowP) lo = i; if (acc < n * highP) hi = i }
  const span = Math.max(30, hi - lo), lut = new Uint8Array(256)
  for (let v = 0; v < 256; v++) lut[v] = Math.min(255, Math.max(0, Math.round(((v - lo) * 255) / span)))
  applyLut(d, lut)
}
function saturate(d: Uint8Array, k: number) { for (let i = 0; i < d.length; i += 4) { const l = lum(d, i)
  d[i] = Math.min(255, Math.max(0, l + (d[i] - l) * k)); d[i + 1] = Math.min(255, Math.max(0, l + (d[i + 1] - l) * k)); d[i + 2] = Math.min(255, Math.max(0, l + (d[i + 2] - l) * k)) } }
function vibrance(d: Uint8Array, k: number) { // lifts muted colour more than strong colour, so stamps and highlights pop without skin or logos going neon
  for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    const c = mx - mn; if (c < 20) continue // paper, ink and leftover noise stay neutral
    const l = lum(d, i), f = 1 + k * Math.min(1, (c - 20) / 30) * (1 - c / 255) // eases in, so faint tints never jump
    d[i] = Math.min(255, Math.max(0, l + (r - l) * f)); d[i + 1] = Math.min(255, Math.max(0, l + (g - l) * f)); d[i + 2] = Math.min(255, Math.max(0, l + (b - l) * f)) } }
// Phone photos carry blotchy colour noise (sensor + JPEG). Smooth the colour (not the brightness, so text stays sharp)
// and let colour that is nearly grey become grey, so paper stays white instead of speckled when colour is boosted.
function cleanColour(im: Img, knee = 14) {
  const w = im.width, h = im.height, d = im.data, n = w * h, cb = new Float32Array(n), cr = new Float32Array(n), y = new Float32Array(n)
  for (let i = 0, j = 0; i < n; i++, j += 4) { const Y = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114; y[i] = Y; cb[i] = d[j + 2] - Y; cr[i] = d[j] - Y }
  const r = Math.max(1, Math.round(Math.max(w, h) / 900)), B = boxBlur(cb, w, h, r), R = boxBlur(cr, w, h, r)
  const k1 = knee * knee, k2 = 4 * k1
  for (let i = 0, j = 0; i < n; i++, j += 4) { let b = B[i], c = R[i]; const m2 = b * b + c * c
    if (m2 < k2) { const k = m2 <= k1 ? 0 : (Math.sqrt(m2) - knee) / knee; b *= k; c *= k } // soft knee: no hard edge where colour starts
    const Y = y[i], Rr = Y + c, Bb = Y + b, G = (Y - 0.299 * Rr - 0.114 * Bb) / 0.587
    d[j] = Rr < 0 ? 0 : Rr > 255 ? 255 : Rr; d[j + 1] = G < 0 ? 0 : G > 255 ? 255 : G; d[j + 2] = Bb < 0 ? 0 : Bb > 255 ? 255 : Bb }
}
// Room light tints the whole page (warm bulbs, cool daylight). Find the paper (the brightest part of the page) and scale
// each channel so it comes out neutral; strength < 1 keeps some warmth for real photos.
function whiteBalance(d: Uint8Array, strength: number) {
  if (strength <= 0) return
  const hist = new Uint32Array(256); for (let i = 0; i < d.length; i += 16) hist[lum(d, i)]++
  const n = d.length / 16; let acc = 0, cut = 255; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.15) { cut = v; break } }
  let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < d.length; i += 16) if (lum(d, i) >= cut) { r += d[i]; g += d[i + 1]; b += d[i + 2]; c++ }
  if (!c) return; r /= c; g /= c; b /= c; const m = (r + g + b) / 3
  const gain = [m / r, m / g, m / b].map((x) => 1 + (Math.min(1.5, Math.max(0.7, x)) - 1) * strength)
  const luts = gain.map((k) => { const l = new Uint8Array(256); for (let v = 0; v < 256; v++) l[v] = Math.min(255, Math.round(v * k)); return l })
  for (let i = 0; i < d.length; i += 4) { d[i] = luts[0][d[i]]; d[i + 1] = luts[1][d[i + 1]]; d[i + 2] = luts[2][d[i + 2]] }
}
function sharpen(im: Img, amount: number) { // unsharp mask on brightness: crisper letters without colour fringes
  const w = im.width, h = im.height, d = im.data, g = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) g[i] = lum(d, i * 4)
  const b = boxBlur(g, w, h, 1)
  for (let i = 0, j = 0; i < w * h; i++, j += 4) { const delta = (g[i] - b[i]) * amount; if (delta > -1 && delta < 1) continue
    d[j] = Math.min(255, Math.max(0, d[j] + delta)); d[j + 1] = Math.min(255, Math.max(0, d[j + 1] + delta)); d[j + 2] = Math.min(255, Math.max(0, d[j + 2] + delta)) }
}
// darkens only the dark half of the tones: grey-looking text turns black, paper and light colours stay as they are
const deepen = (a: number) => { const lut = new Uint8Array(256); for (let v = 0; v < 256; v++) lut[v] = v < 128 ? Math.max(0, Math.round(v - a * (128 - v))) : v; return lut }
const sCurve = (k: number) => { const lut = new Uint8Array(256); for (let v = 0; v < 256; v++) { const x = v / 255, y = x < 0.5 ? 0.5 * Math.pow(2 * x, k) : 1 - 0.5 * Math.pow(2 * (1 - x), k); lut[v] = Math.round(y * 255) } return lut }
const gamma = (g: number) => { const lut = new Uint8Array(256); for (let v = 0; v < 256; v++) lut[v] = Math.round(255 * Math.pow(v / 255, g)); return lut }
function toGrey(d: Uint8Array) { for (let i = 0; i < d.length; i += 4) { const l = lum(d, i); d[i] = d[i + 1] = d[i + 2] = l } }
function adaptiveBW(im: Img, k: number, ink: number) { // each pixel is compared with its own neighbourhood, so faint text in a shadow survives
  const w = im.width, h = im.height, d = im.data, r = Math.max(8, Math.round(Math.max(w, h) / 60)), W1 = w + 1
  const integ = new Float64Array(W1 * (h + 1))
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += lum(d, (y * w + x) * 4); integ[(y + 1) * W1 + x + 1] = integ[y * W1 + x + 1] + row } }
  const band = 14
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const mean = (integ[y1 * W1 + x1] - integ[y0 * W1 + x1] - integ[y1 * W1 + x0] + integ[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0))
      // a soft ramp around the cut keeps letter edges smooth instead of jagged black-or-white
      const i = (y * w + x) * 4, v = lum(d, i), t = Math.min(235, mean * (1 - k)), dark = Math.min(ink, v * 0.4)
      const out = v <= t - band ? dark : v >= t + band ? 255 : Math.round(dark + (255 - dark) * (v - (t - band)) / (2 * band))
      d[i] = d[i + 1] = d[i + 2] = out } }
}
// Each filter's settings, tuned on 48 photographed sample pages with known clean originals (shadows, dim and warm light,
// pencil, stamps, highlighter, whiteboards, phone noise) and checked on 16 more; a few were then set by hand to keep each look distinct.
export type FP = { deep?: number; wb?: number; white?: number; lo?: number; hi?: number; sat?: number; vib?: number; curve?: number; gamma?: number; sharp?: number; knee?: number; k?: number; ink?: number }
export const PARAMS: Record<FilterId, FP> = {
  original: {},
  auto: { deep: 0.45, wb: 0.983, lo: 0, hi: 0.81, sat: 1.369, sharp: 0.65, knee: 10.447 },
  photo: { wb: 0.829, lo: 0, hi: 0.75, curve: 1.288, sat: 1.35, sharp: 0.522, knee: 12.843 },
  lighten: { wb: 1, lo: 0, hi: 0.753, gamma: 0.8, sat: 1.392, sharp: 0.879, knee: 7.496 },
  noshadow: { deep: 0.35, white: 239.513, lo: 0, hi: 0.791, sharp: 0.69, knee: 4.397 },
  clean: { deep: 0.35, white: 242.288, lo: 0, hi: 0.77, sat: 1.344, sharp: 0.788, knee: 4 },
  vibrant: { deep: 0.35, white: 243.864, lo: 0, hi: 0.843, vib: 1.056, curve: 1.269, sharp: 0.472, knee: 8.602 },
  whiteboard: { white: 248.588, lo: 0, hi: 0.993, vib: 1.158, curve: 1.248, sharp: 1.026, knee: 16.248 },
  grey: { white: 255, lo: 0, hi: 0.857, sharp: 0.793 },
  bw: { white: 249.711, k: 0.24, ink: 0 },
  contrast: { white: 253.875, lo: 0, hi: 0.932, curve: 1.141, sharp: 1.158 },
}
export function applyFilter(im: Img, id: FilterId, over?: FP): Img {
  const o: Img = { data: new Uint8Array(im.data), width: im.width, height: im.height }, d = o.data, p = { ...PARAMS[id], ...over }
  if (id === 'original') return o
  if (p.wb) whiteBalance(d, p.wb)
  if (p.knee !== undefined) cleanColour(o, p.knee)
  if (id === 'auto') { stretch(d, p.lo, p.hi); saturate(d, p.sat!); if (p.deep) applyLut(d, deepen(p.deep)); sharpen(o, p.sharp!); return o }
  if (id === 'photo') { stretch(d, p.lo, p.hi); applyLut(d, sCurve(p.curve!)); saturate(d, p.sat!); sharpen(o, p.sharp!); return o }
  if (id === 'lighten') { stretch(d, p.lo, p.hi); applyLut(d, gamma(p.gamma!)); saturate(d, p.sat!); sharpen(o, p.sharp!); return o } // dim or faded pages, pencil
  flatten(d, shadeGain(im, p.white))
  if (id === 'noshadow') { stretch(d, p.lo, p.hi); sharpen(o, p.sharp!) }
  if (id === 'clean') { stretch(d, p.lo, p.hi); saturate(d, p.sat!); sharpen(o, p.sharp!) }
  if (id === 'vibrant' || id === 'whiteboard') { stretch(d, p.lo, p.hi); vibrance(d, p.vib!); applyLut(d, sCurve(p.curve!)); sharpen(o, p.sharp!) } // white paper, rich colour; whiteboard pushes harder
  if (id === 'grey') { toGrey(d); stretch(d, p.lo, p.hi); sharpen(o, p.sharp!) }
  if (id === 'bw') adaptiveBW(o, p.k!, p.ink!)
  if (p.deep) applyLut(d, deepen(p.deep))
  if (id === 'contrast') { toGrey(d); stretch(d, p.lo, p.hi); applyLut(d, sCurve(p.curve!)); sharpen(o, p.sharp!) }
  return o
}
export function suggest(im: Img): { id: FilterId; why: string } {
  const s = resize(im, 200), d = s.data, n = d.length / 4; let colour = 0, dark = 0
  for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx - mn > 48 && mx > 60) colour++; if (mx < 110) dark++ }
  const cf = colour / n, df = dark / n
  if (cf > 0.3) return { id: 'photo', why: 'Mostly pictures or colour' }
  if (cf > 0.12) return { id: 'auto', why: 'Text with colour' }
  if (cf > 0.003) return { id: 'clean', why: 'Keeps colour marks' }
  if (df < 0.3) return { id: 'bw', why: 'Plain text, crisp' }
  return { id: 'grey', why: 'Keeps detail on a dark page' }
}

/* ---------------------------------------------------------------- count things inside an area */
export function countObjects(im: Img, box: Box): Pt[] {
  const bx = Math.max(0, Math.round(box.x)), by = Math.max(0, Math.round(box.y)), bw = Math.min(im.width - bx, Math.round(box.w)), bh = Math.min(im.height - by, Math.round(box.h))
  const crop = blank(bw, bh); for (let y = 0; y < bh; y++) crop.data.set(im.data.subarray(((by + y) * im.width + bx) * 4, ((by + y) * im.width + bx + bw) * 4), y * bw * 4)
  const s = resize(crop, 640), w = s.width, h = s.height, k = bw / w
  let g = grey(s); g = boxBlur(g, w, h, 1)
  const th = otsu(g); let light = 0; for (let i = 0; i < w * h; i++) if (g[i] > th) light++
  const lightThings = light < w * h / 2
  let m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = (g[i] > th) === lightThings ? 1 : 0
  const morph = (src: Uint8Array, grow: boolean) => { const o = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 1
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy, q = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : src[yy * w + xx]; v = grow ? v | q : v & q }
      o[y * w + x] = v } return o }
  m = morph(morph(m, false), true)
  const lab = new Int32Array(w * h).fill(-1), blobs: { n: number; sx: number; sy: number; sxx: number; syy: number; sxy: number }[] = [], st: number[] = []
  for (let i = 0; i < w * h; i++) { if (!m[i] || lab[i] !== -1) continue
    const b = { n: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0 }; lab[i] = blobs.length; st.push(i)
    while (st.length) { const p = st.pop()!, px = p % w, py = (p / w) | 0; b.n++; b.sx += px; b.sy += py; b.sxx += px * px; b.syy += py * py; b.sxy += px * py
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = px + dx, yy = py + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (m[q] && lab[q] === -1) { lab[q] = blobs.length; st.push(q) } } }
    blobs.push(b) }
  const big = blobs.filter((b) => b.n >= 12 && b.n < w * h * 0.4); if (!big.length) return []
  const med = big.map((b) => b.n).sort((a, b) => a - b)[Math.floor(big.length / 2)], out: Pt[] = []
  for (const b of big) { if (b.n < med * 0.25) continue
    const n = b.n > med * 1.7 ? Math.min(6, Math.round(b.n / med)) : 1, cx = b.sx / b.n, cy = b.sy / b.n
    if (n === 1) { out.push({ x: bx + cx * k, y: by + cy * k }); continue }
    // things stuck together usually sit in a row: spread the markers along the blob's long axis, one per thing
    const vxx = b.sxx / b.n - cx * cx, vyy = b.syy / b.n - cy * cy, vxy = b.sxy / b.n - cx * cy
    const ang = 0.5 * Math.atan2(2 * vxy, vxx - vyy), half = Math.sqrt(Math.max(1, (vxx + vyy + Math.hypot(vxx - vyy, 2 * vxy)) / 2) * 3)
    for (let j = 0; j < n; j++) { const t = n === 1 ? 0 : (j / (n - 1) - 0.5) * 2 * half * (n - 1) / n
      out.push({ x: bx + (cx + Math.cos(ang) * t) * k, y: by + (cy + Math.sin(ang) * t) * k }) } }
  return out
}

/* ---------------------------------------------------------------- PDF, made on the phone */
export function pdfFromJpegs(pages: { jpg: Uint8Array; width: number; height: number }[]): Uint8Array {
  const enc = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b }
  const parts: Uint8Array[] = [], offs: number[] = []; let len = 0
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc(x) : x; parts.push(b); len += b.length }
  const n = pages.length, objs = 2 + n * 3
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  offs[1] = len; put('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  offs[2] = len; put(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`)
  pages.forEach((p, i) => { const pg = 3 + i * 3, im = pg + 1, ct = pg + 2, pw = 595.28, ph = +(pw * p.height / p.width).toFixed(2)
    offs[pg] = len; put(`${pg} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>\nendobj\n`)
    offs[im] = len; put(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`); put(p.jpg); put('\nendstream\nendobj\n')
    const c = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`; offs[ct] = len; put(`${ct} 0 obj\n<< /Length ${c.length} >>\nstream\n${c}\nendstream\nendobj\n`) })
  const xref = len
  put(`xref\n0 ${objs + 1}\n0000000000 65535 f \n${Array.from({ length: objs }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

/* ---------------------------------------------------------------- photo checks: blur and glare */
/** How sharp the photo is: the spread of the Laplacian over the middle of the frame. Text in focus scores high; a soft or shaken photo scores low. */
export function sharpness(im: Img): number {
  const s = resize(im, 720), w = s.width, h = s.height, g = grey(s)
  const x0 = Math.floor(w * 0.15), x1 = Math.ceil(w * 0.85), y0 = Math.floor(h * 0.15), y1 = Math.ceil(h * 0.85)
  let sum = 0, sum2 = 0, n = 0
  for (let y = y0 + 1; y < y1 - 1; y++) for (let x = x0 + 1; x < x1 - 1; x++) {
    const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]
    sum += l; sum2 += l * l; n++
  }
  const m = sum / n
  return sum2 / n - m * m
}
export const BLURRY = 450 // below this text reads soft; sharp test pages scored 2000+, a shaken one 328, a blurred one 15

/** Share of the page that is blown out by a reflection: pure white patches much brighter than the paper around them. */
export function glare(page: Img): number {
  const s = resize(page, 360), d = s.data, n = d.length / 4
  const lum = new Uint8Array(n); for (let i = 0; i < n; i++) lum[i] = Math.round(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114)
  const hist = new Uint32Array(256); for (const v of lum) hist[v]++
  let acc = 0, paper = 255; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.6) { paper = v; break } } // most of a page is paper
  if (paper > 238) return 0 // the paper itself is near white: can't tell a reflection from it, so don't guess
  let hot = 0; for (const v of lum) if (v >= 250 && v > paper + 18) hot++
  return hot / n
}
export const GLARY = 0.015

/** When no page edge is found, use the phone's tilt at the moment of the shot to undo the slant: a page on a table
 *  looks narrower at the far end. beta is forward tilt, gamma sideways tilt, in degrees (0, 0 is flat). */
export function tiltQuad(w: number, h: number, beta: number, gamma: number): Quad {
  const m = 0.06, k = 0.9
  const fb = Math.min(0.28, Math.sin(Math.abs(beta) * Math.PI / 180) * k), fg = Math.min(0.28, Math.sin(Math.abs(gamma) * Math.PI / 180) * k)
  // tilting the top of the phone away makes the top of the photo see further, so the top edge shrinks (and the bottom when tilted the other way)
  const topIn = beta > 0 ? fb : 0, botIn = beta < 0 ? fb : 0, leftIn = gamma < 0 ? fg : 0, rightIn = gamma > 0 ? fg : 0
  const X0 = w * m, X1 = w * (1 - m), Y0 = h * m, Y1 = h * (1 - m), W = X1 - X0, H = Y1 - Y0
  return [
    { x: X0 + W * topIn / 2, y: Y0 + H * leftIn / 2 },
    { x: X1 - W * topIn / 2, y: Y0 + H * rightIn / 2 },
    { x: X1 - W * botIn / 2, y: Y1 - H * rightIn / 2 },
    { x: X0 + W * botIn / 2, y: Y1 - H * leftIn / 2 },
  ]
}

/* ---------------------------------------------------------------- ID cards and books */
/** Front and back of a card, one above the other on a single A4 page, at real proportions. */
export function composeId(front: Img, back: Img): Img {
  const W = 1240, H = 1754, o = blank(W, H); o.data.fill(255)
  const cw = Math.round(W * 0.62)
  const place = (c: Img, top: number) => { const ch = Math.round(cw * c.height / c.width), x0 = Math.round((W - cw) / 2), sc = resize(c, Math.max(cw, ch))
    const sx = sc.width / cw, sy = sc.height / ch
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const si = (Math.min(sc.height - 1, Math.floor(y * sy)) * sc.width + Math.min(sc.width - 1, Math.floor(x * sx))) * 4, di = ((top + y) * W + x0 + x) * 4
      o.data[di] = sc.data[si]; o.data[di + 1] = sc.data[si + 1]; o.data[di + 2] = sc.data[si + 2] } }
  place(front, Math.round(H * 0.12)); place(back, Math.round(H * 0.54))
  return o
}
/** A two-page spread cut down the middle into a left and a right page. */
export function splitBook(spread: Img): [Img, Img] {
  const half = Math.floor(spread.width / 2), make = (x0: number) => { const o = blank(half, spread.height)
    for (let y = 0; y < spread.height; y++) o.data.set(spread.data.subarray((y * spread.width + x0) * 4, (y * spread.width + x0 + half) * 4), y * half * 4)
    return o }
  return [make(0), make(spread.width - half)]
}
