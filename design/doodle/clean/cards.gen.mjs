// Clean outlined-cartoon page characters for DocDrop. Local units, scaled by compose() (0.84).
import * as K from '/Users/hardikagrawal/.claude/skills/illustration-outlined-cartoon/scripts/outline-kit.mjs'
import fs from 'node:fs'
const { C, W, WO, WI, path, line, circ, ell, fold, dash, tubeStroke, sparkle, ring, dot, square, compose, f } = K
const out = (n, s) => { fs.writeFileSync(new URL('./' + n + '.svg', import.meta.url), s); console.log('wrote', n) }

// a page body with a folded corner; returns its frame
function page({ cx, top, w, h, fill = C.white, tag = null, tagCol = C.red, bars = 4, barCol = C.blueP }) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = top + h, r = 12, fc = Math.min(30, w * 0.26)
  const d = `M${f(x0 + r)},${f(top)}H${f(x1 - fc)}L${f(x1)},${f(top + fc)}V${f(y1 - r)}Q${f(x1)},${f(y1)} ${f(x1 - r)},${f(y1)}H${f(x0 + r)}Q${f(x0)},${f(y1)} ${f(x0)},${f(y1 - r)}V${f(top + r)}Q${f(x0)},${f(top)} ${f(x0 + r)},${f(top)}Z`
  let s = path(d, fill, WO)
  s += path(`M${f(x1 - fc)},${f(top)}L${f(x1 - fc)},${f(top + fc - 6)}Q${f(x1 - fc)},${f(top + fc)} ${f(x1 - fc + 6)},${f(top + fc)}H${f(x1)}Z`, fill === C.white ? C.steel : C.blueP, W)
  // shade sliver down the right side
  s += fold([[x1 - 7, top + fc + 12], [x1 - 6, top + h * 0.6], [x1 - 8, y1 - 14]], 1.6, fill === C.white ? C.greyL : C.blueD)
  const by = top + h * 0.56
  for (let i = 0; i < bars; i++) { const wd = (w - 44) * [1, 0.86, 0.94, 0.6, 0.8][i % 5]; s += `<rect x="${f(x0 + 22)}" y="${f(by + i * 15)}" width="${f(wd)}" height="6" rx="3" fill="${barCol}"/>` }
  if (tag) { const tw = 70, tx = x1 - tw - 12, ty = y1 - 46; s += path(`M${f(tx + 8)},${f(ty)}H${f(tx + tw - 8)}Q${f(tx + tw)},${f(ty)} ${f(tx + tw)},${f(ty + 8)}V${f(ty + 22)}Q${f(tx + tw)},${f(ty + 30)} ${f(tx + tw - 8)},${f(ty + 30)}H${f(tx + 8)}Q${f(tx)},${f(ty + 30)} ${f(tx)},${f(ty + 22)}V${f(ty + 8)}Q${f(tx)},${f(ty)} ${f(tx + 8)},${f(ty)}Z`, tagCol, W) + `<text x="${f(tx + tw / 2)}" y="${f(ty + 21.5)}" text-anchor="middle" font-family="Arial Rounded MT Bold, Helvetica Neue, Arial, sans-serif" font-weight="800" font-size="17" fill="#ffffff" letter-spacing="0.5">${tag}</text>` }
  return { s, x0, x1, top, y1, cx }
}
// a face: eyes looking toward lx, brows, open smile, blush
function face(cx, ey, { lx = 0, mood = 'happy', sc = 1 } = {}) {
  const E = (x, rx, ry) => ell(x, ey, rx * sc, ry * sc, C.white, WI) + circ(x + lx * sc, ey + 1.5 * sc, 4.2 * sc, K.INK, 0) + circ(x + lx * sc + 1.6 * sc, ey - 0.4 * sc, 1.4 * sc, C.white, 0) + fold([[x - rx * sc, ey - ry * sc * 0.55], [x, ey - ry * sc - 1.2], [x + rx * sc, ey - ry * sc * 0.55]], 2.0)
  let s = E(cx - 15 * sc, 8.2, 9.6) + E(cx + 15 * sc, 8.8, 10.2)
  s += fold([[cx - 24 * sc, ey - 16 * sc], [cx - 15 * sc, ey - 20 * sc], [cx - 7 * sc, ey - 17 * sc]], 3.8) + fold([[cx + 7 * sc, ey - 18 * sc], [cx + 16 * sc, ey - 21 * sc], [cx + 25 * sc, ey - 17 * sc]], 4.0)
  s += ell(cx - 29 * sc, ey + 13 * sc, 5.4 * sc, 3.1 * sc, C.pink, 0) + ell(cx + 30 * sc, ey + 13 * sc, 5.4 * sc, 3.1 * sc, C.pink, 0)
  const my = ey + 15 * sc
  if (mood === 'happy') s += path(`M${f(cx - 10 * sc)},${f(my)}Q${f(cx)},${f(my + 2 * sc)} ${f(cx + 10 * sc)},${f(my)}Q${f(cx + 8 * sc)},${f(my + 13 * sc)} ${f(cx)},${f(my + 13 * sc)}Q${f(cx - 8 * sc)},${f(my + 13 * sc)} ${f(cx - 10 * sc)},${f(my)}Z`, C.mouth, 1.9) + ell(cx + 1 * sc, my + 9.5 * sc, 4.6 * sc, 2.4 * sc, C.tongue, 0)
  if (mood === 'squeeze') s += path(`M${f(cx - 11 * sc)},${f(my + 2 * sc)}H${f(cx + 11 * sc)}Q${f(cx + 10 * sc)},${f(my + 9 * sc)} ${f(cx)},${f(my + 9 * sc)}Q${f(cx - 10 * sc)},${f(my + 9 * sc)} ${f(cx - 11 * sc)},${f(my + 2 * sc)}Z`, C.white, 1.9) + line(`M${f(cx - 4 * sc)},${f(my + 2 * sc)}V${f(my + 8.5 * sc)}M${f(cx + 4 * sc)},${f(my + 2 * sc)}V${f(my + 8.5 * sc)}`, 1.3)
  return s
}
// legs and sneakers under a page
function legs(cx, y0, gap = 44, col = C.red) {
  let s = ''
  for (const dx of [-gap / 2, gap / 2]) {
    const x = cx + dx
    s += tubeStroke(`M${f(x)},${f(y0 - 4)}V${f(y0 + 26)}`, C.white, 8, W)
    s += path(`M${f(x - 13)},${f(y0 + 36)}Q${f(x - 14)},${f(y0 + 24)} ${f(x)},${f(y0 + 24)}Q${f(x + 16)},${f(y0 + 24)} ${f(x + 20)},${f(y0 + 33)}V${f(y0 + 36)}Z`, col, WO)
    s += path(`M${f(x - 14)},${f(y0 + 36)}H${f(x + 21)}V${f(y0 + 40)}Q${f(x + 21)},${f(y0 + 42)} ${f(x + 19)},${f(y0 + 42)}H${f(x - 12)}Q${f(x - 14)},${f(y0 + 42)} ${f(x - 14)},${f(y0 + 40)}Z`, C.white, W)
    s += fold([[x + 2, y0 + 28], [x + 7, y0 + 27], [x + 11, y0 + 29]], 1.8, C.white)
  }
  return s
}
// an arm: tube from shoulder to a round hand
function arm(pts, col = C.yel, handAt = null) {
  const d = 'M' + pts.map((p) => p.map(f).join(',')).join('L')
  const h = handAt ?? pts[pts.length - 1]
  return tubeStroke(d, col, 9, W) + circ(h[0], h[1], 8.6, col, W) + fold([[h[0] - 3, h[1] - 7], [h[0] - 1, h[1] - 3]], 1.15) + fold([[h[0] + 2.5, h[1] - 7.5], [h[0] + 3.5, h[1] - 3]], 1.15)
}
const decor = (spark, extra = '') => sparkle(...spark) + extra

// HERO: a PDF page waving
{
  const p = page({ cx: 280, top: 70, w: 150, h: 196, tag: 'PDF' })
  let s = legs(280, 262) + arm([[208, 190], [178, 168], [160, 128]]) + arm([[352, 196], [372, 214], [380, 236]], C.yel) + p.s + face(272, 132, { lx: -1, sc: 1.3 })
  out('hero-wave', compose({ id: 'dd-hero', label: 'A PDF page waving hello', decor: decor([380, 70], ring(100, 120) + ring(398, 250, 4.4) + dot(96, 250, C.yel) + dot(420, 160, C.blue) + dot(130, 70, C.red) + square(400, 120)), scene: s, TX: 6, TY: 30 }))
}
// COMPRESS: a page squeezed by two arrows
{
  const p = page({ cx: 285, top: 84, w: 92, h: 188, bars: 4 })
  const arrow = (x, dir) => path(`M${f(x)},${f(166)}h${f(dir * 46)}v-14l${f(dir * 28)},26l${f(-dir * 28)},26v-14h${f(-dir * 46)}Z`, C.blue, WO) + dash([[x + dir * 8, 172], [x + dir * 30, 172]], 2.2)
  let s = legs(285, 268, 40, C.blue) + arrow(128, 1) + arrow(442, -1) + p.s + face(285, 138, { mood: 'squeeze', sc: 1.0 })
  s += fold([[238, 108], [242, 96]], 2.2, C.blueP) + fold([[330, 108], [326, 96]], 2.2, C.blueP)
  out('block-compress', compose({ id: 'dd-cmp', label: 'A page squeezed smaller', decor: decor([388, 66], ring(96, 96) + dot(410, 262, C.yel) + dot(90, 270, C.red) + square(104, 220, 12)), scene: s, TX: 0, TY: 22 }))
}
// SIGN: a page holding a big pen, its signature on the line
{
  const p = page({ cx: 250, top: 70, w: 150, h: 200, bars: 3 })
  let s = legs(250, 266, 44, C.green) + arm([[176, 196], [158, 214], [154, 238]]) + p.s + face(240, 130, { lx: 2, sc: 1.25 })
  s += line(`M196,240C204,226 210,252 218,236S232,232 240,242 258,236 266,238`, 2.6, C.blueD) + line('M192,252H290', 1.5, C.grey)
  // pen: barrel, grip, nib
  s += `<g transform="rotate(32 350 170)">` + path('M338,96h24v120h-24Z', C.blue, WO) + path('M338,196h24v20h-24Z', C.yel, W) + path('M338,216h24l-12,26Z', C.white, W) + path('M346,232l4,10l4,-10Z', K.INK, 0) + dash([[344, 108], [344, 176]], 2.4) + '</g>'
  s += arm([[324, 200], [336, 188]], C.yel, [346, 180])
  out('block-sign', compose({ id: 'dd-sgn', label: 'A page signing itself', decor: decor([96, 70], ring(410, 110) + dot(420, 250, C.red) + dot(98, 230, C.yel) + square(390, 290, 10)), scene: s, TX: 4, TY: 24 }))
}
// MERGE: two pages leaning in, one hug
{
  const a = page({ cx: 205, top: 96, w: 120, h: 172, fill: C.blueL, bars: 3, barCol: C.blueP })
  const b = page({ cx: 318, top: 82, w: 124, h: 186, bars: 4 })
  let s = legs(205, 264, 40, C.blue) + legs(318, 264, 40, C.red) + a.s + face(198, 148, { sc: 1.05, lx: 2 }) + b.s + face(312, 136, { sc: 1.1, lx: -2 }) + arm([[254, 202], [238, 196], [226, 204]], C.yel)
  out('block-merge', compose({ id: 'dd-mrg', label: 'Two pages joining into one', decor: decor([258, 58], ring(96, 120) + ring(420, 230, 4.4) + dot(410, 120, C.yel) + dot(90, 250, C.red) + square(116, 70)), scene: s, TX: 8, TY: 30 }))
}

// ---------- round two: the rest of the popular tools ----------
const fatArrow = (x, y, len, col = C.yel) => path(`M${f(x)},${f(y - 9)}h${f(len)}v-12l${f(26)},${f(21)}l${f(-26)},${f(21)}v-12h${f(-len)}Z`, col, WO) + dash([[x + 6, y - 3], [x + len - 4, y - 3]], 2.2)
const tint = { blue: '#dfe7fb', green: '#e3f2df', orange: '#fde6d4', red: '#fde0de' }
const ORANGE = '#e8742a', BLUE2 = '#3b6fd8', GREEN2 = '#2f9e4f'
// a small source-file character on the left, a PDF character on the right
function convertCard(id, label, src, out2) {
  let s = ''
  const L = src.photo ? photoChar(150, 150) : page({ cx: 150, top: 108, w: 112, h: 150, fill: src.fill, bars: src.grid ? 0 : 3, barCol: src.bar, tag: src.tag, tagCol: src.tagCol })
  if (!src.photo) {
    if (src.grid) { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s += `<rect x="${f(110 + c * 26)}" y="${f(176 + r * 11)}" width="22" height="8" rx="2" fill="${r === 0 ? GREEN2 : '#bfe3c5'}"/>` }
    if (src.chart) { [10, 17, 25].forEach((h, i) => { s += `<rect x="${f(114 + i * 18)}" y="${f(206 - h)}" width="12" height="${h}" rx="2" fill="${i === 2 ? ORANGE : '#f6c9a8'}"/>` }) }
  }
  const R = page({ cx: 352, top: 92, w: (out2?.w ?? 128), h: 168, fill: out2?.fill ?? C.white, tag: out2?.tag ?? 'PDF', tagCol: out2?.tagCol ?? C.red, bars: 4, barCol: out2?.bar ?? C.blueP })
  s = legs(150, src.photo ? 228 : 254, 36, src.shoe ?? C.blue) + legs(352, 256, 40, C.red) + L.s + s + (src.photo ? '' : face(146, 148, { sc: 0.9, lx: 3 })) + fatArrow(222, 176, 52) + R.s + face(346, 136, { sc: 1.05, lx: -2 })
  return compose({ id, label, decor: sparkle(404, 52) + ring(70, 90) + ring(430, 250, 4.4) + dot(84, 290, C.yel) + dot(250, 70, C.red) + square(250, 286, 14), scene: s, TX: 34, TY: 22 })
}
// a photo character: a framed picture with mountains and a sun
function photoChar(cx, cy, w = 130, h = 104) {
  const x0 = cx - w / 2, y0 = cy - h / 2 + 30
  let s = path(`M${f(x0 + 10)},${f(y0)}h${f(w - 20)}q10,0 10,10v${f(h - 20)}q0,10 -10,10h${f(-(w - 20))}q-10,0 -10,-10v${f(-(h - 20))}q0,-10 10,-10Z`, C.white, WO)
  s += path(`M${f(x0 + 12)},${f(y0 + 12)}h${f(w - 24)}v${f(h - 24)}h${f(-(w - 24))}Z`, '#cfe6fb', WI)
  s += path(`M${f(x0 + 12)},${f(y0 + h - 12)}l${f(30)},${f(-34)}l${f(22)},${f(22)}l${f(16)},${f(-14)}l${f(w - 92)},${f(26)}Z`, C.green, W)
  s += circ(x0 + w - 30, y0 + 28, 8, C.yel, W)
  s += face(cx - 6, y0 + 34, { sc: 0.78, lx: 3 })
  return { s, x0, x1: x0 + w, top: y0, y1: y0 + h, cx }
}
out('block-word-pdf', convertCard('dd-wp', 'A Word page handing over to a PDF', { fill: tint.blue, bar: '#a9bff2', tag: 'DOC', tagCol: BLUE2, shoe: C.blue }))
out('block-pdf-word', convertCard('dd-pw', 'A PDF handing over to a Word page', { fill: C.white, bar: C.blueP, tag: 'PDF', tagCol: C.red, shoe: C.red }, { fill: tint.blue, tag: 'DOC', tagCol: BLUE2, bar: '#a9bff2' }))
out('block-excel-pdf', convertCard('dd-xp', 'A spreadsheet handing over to a PDF', { fill: tint.green, grid: true, tag: 'XLS', tagCol: GREEN2, shoe: C.green }))
out('block-ppt-pdf', convertCard('dd-pp', 'A slide handing over to a PDF', { fill: tint.orange, chart: true, bar: '#f6c9a8', tag: 'PPT', tagCol: ORANGE, shoe: C.yel }))
out('block-jpg-pdf', convertCard('dd-jp', 'A photo handing over to a PDF', { photo: true, shoe: C.yel }))

// SPLIT: a page cut down the middle by big scissors, each half waving
{
  const a = page({ cx: 196, top: 96, w: 104, h: 170, bars: 3 }), b = page({ cx: 304, top: 96, w: 104, h: 170, bars: 3 })
  let s = legs(196, 262, 36, C.blue) + legs(304, 262, 36, C.red) + a.s + face(190, 146, { sc: 0.95, lx: -2 }) + b.s + face(298, 146, { sc: 0.95, lx: 2 })
  // scissors above the gap
  s += `<g transform="rotate(90 250 70)">` + circ(220, 62, 13, C.white, WO) + circ(220, 88, 13, C.white, WO) + path('M232,58L292,76L290,80L234,68Z', '#c9c6d6', W) + path('M232,92L292,74L290,70L234,82Z', '#c9c6d6', W) + circ(240, 75, 3.6, C.red, W) + '</g>'
  s += line('M250,108V270', 2, C.grey).replace('stroke-linecap="round"', 'stroke-linecap="round" stroke-dasharray="7 8"')
  out('block-split', compose({ id: 'dd-spl', label: 'A page split into two', decor: sparkle(396, 64) + ring(90, 100) + dot(420, 250, C.yel) + dot(88, 260, C.red) + square(120, 66), scene: s, TX: 18, TY: 26 }))
}
// OCR: a scanned page under a big magnifier, the words lighting up
{
  const p = page({ cx: 226, top: 80, w: 150, h: 190, fill: '#f3f1ec', bars: 5, barCol: '#cfcab8' })
  let s = legs(226, 266, 44, C.green) + p.s + face(218, 132, { sc: 1.15, lx: 4 })
  s += `<rect x="175" y="198" width="74" height="7" rx="3.5" fill="${C.yel}"/>`
  s += tubeStroke('M330,236L372,282', '#8a6a4a', 12, W) + circ(310, 210, 44, 'none', WO) + `<circle cx="310" cy="210" r="41" fill="${C.blueL}" fill-opacity="0.5"/>` + circ(310, 210, 44, 'none', WO) + dash([[284, 192], [292, 180]], 2.4)
  out('block-ocr', compose({ id: 'dd-ocr', label: 'A scanned page read under a magnifier', decor: sparkle(396, 64) + ring(90, 110) + dot(96, 250, C.red) + dot(420, 140, C.yel) + square(410, 290, 12), scene: s, TX: 2, TY: 24 }))
}
// PROTECT: a page hugging a big padlock
{
  const p = page({ cx: 230, top: 80, w: 150, h: 190, bars: 4 })
  let s = legs(230, 266, 44, C.red) + p.s + face(222, 130, { sc: 1.15, lx: 3 })
  s += path('M296,176v-18a26,26 0 0 1 52,0v18', 'none', 9).replace(`stroke="${K.INK}" stroke-width="9"`, `stroke="${K.INK}" stroke-width="13"`) + line('M296,176v-18a26,26 0 0 1 52,0v18', 7, '#c9c6d6')
  s += path('M282,174h80q8,0 8,8v54q0,8 -8,8h-80q-8,0 -8,-8v-54q0,-8 8,-8Z', C.yel, WO) + circ(322, 202, 7, K.INK, 0) + path('M319,206h6l2,16h-10Z', K.INK, 0) + dash([[288, 184], [288, 214]], 2.4)
  s += arm([[300, 214], [286, 214]], C.yel, [282, 216])
  out('block-protect', compose({ id: 'dd-pro', label: 'A page holding a padlock', decor: sparkle(100, 66) + ring(410, 110) + dot(420, 250, C.red) + dot(96, 240, C.yel) + square(400, 290, 12), scene: s, TX: 2, TY: 24 }))
}
// RESIZE: a photo character stretched by corner handles
{
  const ph = photoChar(240, 150, 190, 150)
  let s = legs(240, 254, 52, C.blue) + ph.s
  const H = (x, y) => `<rect x="${f(x - 7)}" y="${f(y - 7)}" width="14" height="14" rx="2" fill="#fff" stroke="${K.INK}" stroke-width="2"/>`
  s += `<rect x="${f(ph.x0 - 16)}" y="${f(ph.top - 16)}" width="${f(222)}" height="${f(182)}" rx="4" fill="none" stroke="${C.blue}" stroke-width="2.4" stroke-dasharray="8 7"/>`
  s += H(ph.x0 - 16, ph.top - 16) + H(ph.x0 + 206, ph.top - 16) + H(ph.x0 - 16, ph.top + 166) + H(ph.x0 + 206, ph.top + 166)
  s += fatArrow(ph.x0 + 220, ph.top + 172, 26, C.blue).replace(/<path/, `<path transform="rotate(38 ${f(ph.x0 + 220)} ${f(ph.top + 172)})"`)
  out('block-resize', compose({ id: 'dd-rsz', label: 'A photo being resized', decor: sparkle(396, 50) + ring(80, 120) + dot(90, 280, C.red) + dot(420, 200, C.yel) + square(110, 60), scene: s, TX: 0, TY: 30 }))
}
