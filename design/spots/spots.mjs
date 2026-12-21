// Professional spot illustrations for DocDrop: one upright document per tool, the tool's parts beside it.
// Built on the teal-spot kit's camera (fixed oblique view, hard shadows), recoloured per file family.
import fs from 'node:fs'
import { C, poly, frame, uprightFrame, rrect, circle, makeCam, card, spark, bbox } from './teal3d.mjs'
const FAM = {
  red: { main: '#e5483d', dark: '#bf352c', mid: '#f3a59d', pale: '#fde4e1', deep: '#6e1b16' },
  blue: { main: '#4a72e0', dark: '#3456bd', mid: '#a3b9f3', pale: '#e4ebfd', deep: '#1a2c6b' },
  green: { main: '#2f9e5a', dark: '#24804a', mid: '#94d3ab', pale: '#e1f4e8', deep: '#123f27' },
  orange: { main: '#ec7a32', dark: '#c9621f', mid: '#f6bb93', pale: '#fdebdd', deep: '#6b3210' },
  amber: { main: '#efae22', dark: '#c98d0f', mid: '#f6d47f', pale: '#fdf3d4', deep: '#614406' },
  violet: { main: '#7a61d8', dark: '#5f48bd', mid: '#bcaef0', pale: '#ece8fc', deep: '#2e2069' },
  teal: { main: '#2aa79b', dark: '#1f877d', mid: '#8fd8cf', pale: '#dcf4f1', deep: '#0e4a48' },
}
const INK = '#1b2235'
function theme(fam) { const F = FAM[fam]; Object.assign(C, { ink: INK, deep: F.deep, teal: F.main, tealD: F.dark, mid: F.mid, pale: F.pale, paleMid: F.mid, bg: 'none' }) }
const round = (pts) => pts

function scene(fam) {
  theme(fam)
  const cam = makeCam({ TH: -25, PH: 36, S: 0.94 })
  let s = ''
  const put = (x) => { s += x + '\n' }
  // an upright document standing on the floor: folded corner, coloured header, text bars, a badge
  const page = ({ at, W = 116, H = 150, f = fam, badge = '', bars = 4, depth = 10, face = '#ffffff', header = true, art = '' }) => {
    const F = FAM[f], fc = 26
    const pts = [[-W / 2, 0], [W / 2, 0], [W / 2, H - fc], [W / 2 - fc, H], [-W / 2, H]]
    const fr = frame(at, uprightFrame)
    // floor shadow cast from the plate's base and top
    const p3 = [...pts.map(([x, y]) => fr.at([x, y, 0])), ...pts.map(([x, y]) => fr.at([x, y, depth]))]
    put(`<path d="${poly(cam.castShadow(p3, at[2]))}" fill="${F.deep}"/>`)
    const g = []
    if (header) g.push(`<rect x="${-W / 2 + 12}" y="${-(H - 16)}" width="${W - 50}" height="16" rx="4" fill="${F.main}" stroke="${INK}" stroke-width="1" vector-effect="non-scaling-stroke"/>`)
    for (let i = 0; i < bars; i++) g.push(`<rect x="${-W / 2 + 12}" y="${-(H - 46 - i * 14)}" width="${(W - 24) * [1, 0.82, 0.92, 0.6, 0.76][i % 5]}" height="5" rx="2.5" fill="#d7dbe4"/>`)
    if (badge) g.push(`<g transform="translate(${W / 2 - 34} -30)"><rect x="-4" y="-14" width="34" height="26" rx="6" fill="${F.main}" stroke="${INK}" stroke-width="1" vector-effect="non-scaling-stroke"/>${badge}</g>`)
    if (art) g.push(art)
    const fold = `<path d="M${W / 2 - fc},${-H}L${W / 2 - fc},${-(H - fc)}L${W / 2},${-(H - fc)}Z" fill="${F.pale}" stroke="${INK}" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    const extra = `<g transform="${cam.mat(fr, depth)}">${g.join('')}${fold}</g>`
    const sl = cam.slab({ fr, pts, depth, face, side: F.main, extra })
    put(sl.svg)
    return sl
  }
  // a floating coin with a glyph, in the family colour
  const coin = (pos, glyph, f = fam, R = 19) => { const F = FAM[f]; const c = cam.coin({ pos, R, glyph, face: '#ffffff', col: { front: F.mid, left: F.mid, back: F.mid, right: F.main, up: F.mid, down: F.mid }, rim: F.mid }); put(c.shadow + c.svg); return c }
  // an upright accent plate (arrow, shield, lens...) with its own lift shadow
  const plate = (at, pts, f = fam, face = FAM[f].main, depth = 8, extra = '') => { const fr = frame(at, uprightFrame); const sl = cam.slab({ fr, pts, depth, face, side: FAM[f].dark, extra: extra ? `<g transform="${cam.mat(fr, depth)}">${extra}</g>` : '' }); put(sl.shadow() + sl.svg); return sl }
  return { cam, put, page, coin, plate, get svg() { return s } }
}
const G = {
  arrowR: `<path d="M-7,0H6M1,-6L7,0L1,6" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  plus: `<path d="M-7,0H7M0,-7V7" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`,
  check: `<path d="M-6,0L-1.6,4.4L6.4,-4.4" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  down: `<path d="M0,-7V6M-6,1L0,7L6,1" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,
}
const tagLines = `<path d="M3,-6H23M3,0H19M3,6H14" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`
const out = (name, sc, label) => {
  const c = card({ prefix: name + '-', label, scene: sc.svg, BOX: sc.cam.BOX, decor: (sh) => [] })
  const [x0, y0, x1, y1] = c.bbox.map(Number), pad = 18
  const vb = `${(x0 - pad).toFixed(1)} ${(y0 - pad).toFixed(1)} ${(x1 - x0 + 2 * pad).toFixed(1)} ${(y1 - y0 + 2 * pad).toFixed(1)}`
  fs.writeFileSync(new URL(`./${name}.svg`, import.meta.url), c.svg.replace(/<rect id="[^"]*bg"[^>]*\/>\n/, '').replace('viewBox="0 0 480 360"', `viewBox="${vb}"`))
  console.log(name, c.widthPct + '% x ' + c.heightPct + '%')
}
const arrowPts = (L = 70, h = 26) => [[-L / 2, -h / 4], [L / 2 - 18, -h / 4], [L / 2 - 18, -h / 2], [L / 2, 0], [L / 2 - 18, h / 2], [L / 2 - 18, h / 4], [-L / 2, h / 4]]

// COMPRESS: a page between two arrows pushing in, a "down" coin above
{ const k = scene('red'); k.plate([-150, 30, 70], arrowPts(), 'red'); k.page({ at: [0, 0, 0], W: 96, badge: tagLines }); k.plate([150, -40, 70], arrowPts().map(([x, y]) => [-x, y]), 'red'); k.coin([70, 60, 200], G.down, 'red'); out('spot-compress', k, 'A page pressed smaller') }
// MERGE: two pages, one behind, a plus coin
{ const k = scene('red'); k.page({ at: [-60, 60, 0], W: 104, H: 140, f: 'blue', badge: tagLines }); k.page({ at: [40, -30, 0], W: 110, badge: tagLines }); k.coin([-130, -40, 150], G.plus, 'red'); out('spot-merge', k, 'Two pages becoming one') }
// SPLIT: two half-pages pulled apart, a dashed cut between
{ const k = scene('amber'); k.page({ at: [-62, 0, 0], W: 96, H: 150, badge: '' , f: 'red'}); k.page({ at: [62, -10, 0], W: 96, H: 150, f: 'red', badge: tagLines }); k.coin([0, 40, 190], `<path d="M-7,-7L7,7M7,-7L-7,7" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`, 'amber'); out('spot-split', k, 'A PDF split into two') }
// SIGN: a page with a signature, a pen leaning on it
{ const k = scene('green'); k.page({ at: [-30, 0, 0], W: 124, H: 160, f: 'red', bars: 3, art: `<path d="M-44,-34C-34,-52 -26,-22 -16,-40S0,-46 6,-32 22,-40 30,-36" fill="none" stroke="#3456bd" stroke-width="2.6" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="M-48,-22H40" stroke="#b9c0cf" stroke-width="1.4"/>` }); k.plate([110, -40, 40], [[-6, 0], [6, 0], [6, 120], [-6, 120]].map(([x, y]) => [x * Math.cos(0.5) - y * Math.sin(0.5), x * Math.sin(0.5) + y * Math.cos(0.5)]), 'blue'); k.coin([-130, -20, 170], G.check, 'green'); out('spot-sign', k, 'A PDF with a signature and a pen') }
// CONVERT x5: source page back-left, arrow coin, PDF page front-right
const convert = (name, src, label, dst = 'red') => { const k = scene(dst); k.page({ at: [-80, 70, 0], W: 98, H: 128, f: src, badge: tagLines }); k.page({ at: [60, -30, 0], W: 112, H: 150, f: dst, badge: tagLines }); k.coin([-10, 10, 200], G.arrowR, 'amber'); out(name, k, label) }
convert('spot-word-pdf', 'blue', 'A Word page turning into a PDF')
convert('spot-pdf-word', 'red', 'A PDF turning into a Word page', 'blue')
convert('spot-excel-pdf', 'green', 'A spreadsheet turning into a PDF')
convert('spot-ppt-pdf', 'orange', 'A slide turning into a PDF')
convert('spot-jpg-pdf', 'amber', 'A photo turning into a PDF')
// OCR: a scanned page and a lens plate in front
{ const k = scene('teal'); k.page({ at: [-30, 10, 0], W: 124, H: 160, f: 'teal', bars: 5 }); k.plate([90, -60, 30], [...circle(0, 60, 40, 40)].map((p) => p), 'teal', '#e6f6f4', 8, `<path d="M-18,-66H18M-18,-56H10" stroke="#2aa79b" stroke-width="5" stroke-linecap="round"/>`); k.plate([120, -66, 12], [[-5, 0], [5, 0], [5, 36], [-5, 36]], 'teal', '#2aa79b'); out('spot-ocr', k, 'A scanned page under a lens') }
// PROTECT: a page and a shield with a keyhole
{ const k = scene('violet'); k.page({ at: [-40, 20, 0], W: 120, H: 156, f: 'red', badge: tagLines }); k.plate([90, -60, 20], [[-40, 64], [40, 64], [40, 24], [0, -8], [-40, 24]].map(([x, y]) => [x, y + 20]), 'violet', '#7a61d8', 9, `<circle cx="0" cy="-58" r="7" fill="#fff"/><path d="M-4,-54h8l2,16h-12z" fill="#fff"/>`); out('spot-protect', k, 'A PDF behind a shield') }
// RESIZE: a landscape photo with corner handles
{ const k = scene('blue'); const photo = `<rect x="-62" y="-92" width="124" height="80" rx="4" fill="#cfe1fb"/><path d="M-62,-12L-26,-52L-4,-30L14,-46L62,-12Z" fill="#2f9e5a"/><circle cx="36" cy="-72" r="9" fill="#efae22"/>`; k.page({ at: [0, 0, 0], W: 150, H: 110, f: 'blue', header: false, bars: 0, art: photo }); for (const [x, z] of [[-86, 4], [86, 4], [-86, 124], [86, 124]]) k.plate([x, -14, z], [[-7, -7], [7, -7], [7, 7], [-7, 7]], 'blue', '#ffffff', 6); k.coin([150, -60, 170], `<path d="M-6,6L6,-6M0,-6H6V0" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`, 'blue'); out('spot-resize', k, 'A photo being resized') }
// HERO: a tidy stack of a Word page, a spreadsheet and a PDF with a check coin
{ const k = scene('red'); k.page({ at: [-120, 90, 0], W: 104, H: 140, f: 'blue', badge: tagLines }); k.page({ at: [-10, 40, 0], W: 110, H: 150, f: 'green', badge: tagLines }); k.page({ at: [110, -20, 0], W: 120, H: 164, f: 'red', badge: tagLines }); k.coin([170, -80, 210], G.check, 'green', 22); k.coin([-170, -10, 190], G.arrowR, 'amber', 20); out('spot-hero', k, 'Office files and a PDF, checked') }
