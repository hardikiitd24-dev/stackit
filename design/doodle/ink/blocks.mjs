// Tool block cards in the ink-sketch hand: compress, sign, merge. One page character, three jobs.
import * as K from './ink-kit.mjs';
const { PAL, OUT, C } = K;
const here = (n) => new URL('./' + n, import.meta.url).pathname;

function desk(key) {
  const d = [[56, 290], [424, 285], [430, 306], [52, 311]];
  const l = K.fillShape(key, d, PAL.wood.c, { off: [-2, 2], j: 1.2 }); K.mottle(l, PAL.wood.d, 0.4);
  K.stroke(key + 'e1', [[52, 288], [240, 285], [428, 283]], { ...OUT([240, 298]), t0: 10, t1: 14 });
  K.stroke(key + 'e2', [[54, 311], [250, 308], [432, 305]], { ...OUT([240, 298]), t0: 14, t1: 10 });
}
// a page body from its base centre; w/h size, tint fill; returns the fill loop
function page(key, cx, by, w, h, tint = C.paper, shade = '#d9d2c4', o = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = by - h, f = Math.min(26, w * 0.28)
  const ctrl = [[x0 + 4, y0 + 2], [x1 - f, y0], [x1, y0 + f], [x1 + 1, by - h * 0.45], [x1 - 1, by - 4], [cx, by], [x0 + 2, by - 3], [x0 - 2, by - h * 0.5], [x0, y0 + h * 0.2]]
  K.hatch(key + 'cast', K.arc(cx + 4, by + 2, w * 0.55, 5, 0, 360, 10), { ang: -56, sp: 3, w: 1.0, inset: 1.2, over: 0.4, op: 0.88 })
  const loop = K.fillShape(key, ctrl, tint, { off: o.off ?? [-3, 2.4], j: 1.3 })
  K.mottle(loop, shade, 0.42)
  K.clipOpen(loop)
  K.stroke(key + 'sh', [[x1 - 6, y0 + f + 10], [x1 - 4, by - h * 0.4], [x1 - 7, by - 10]], { w: 12, t0: 18, t1: 18, wob: 1.4 }, shade, 0.55)
  if (o.lines !== false) for (let i = 0; i < (o.lines ?? 5); i++) { const y = by - h * 0.42 + i * 11; if (y > by - 10) break; K.stroke(key + 'ln' + i, [[x0 + 14, y], [cx, y - 1], [x1 - 14 - (i === 4 ? 24 : 0), y + 1]], { w: 1.4, t0: 4, t1: 4, nib: 0.5 }, '#1d1a18', 0.5) }
  K.stroke(key + 'gl', [[x0 + 10, y0 + 22], [x0 + 11, y0 + 58]], { w: 5, t0: 8, t1: 10 }, '#ffffff', 0.9)
  K.clipClose()
  K.fillShape(key + 'fold', [[x1 - f, y0], [x1, y0 + f], [x1 - f + 4, y0 + f + 2]], shade, { off: [-1, 1], j: 0.5 })
  K.stroke(key + 'foldE', [[x1 - f, y0 + 2], [x1 - f + 4, y0 + f + 2], [x1 - 1, y0 + f + 1]], { w: 2.4, t0: 4, t1: 4, nib: 0.45 })
  const d = K.resample(K.catmull(ctrl, true, 10), 1)
  const o1 = K.stroke(key + 'o1', K.loopSlice(d, 0.18, 0.62), { ...OUT([cx, by - h / 2]), dense: true, t0: 10, t1: 12 })
  K.stroke(key + 'o2', K.ext(K.loopSlice(d, 0.66, 1.1), 3), { ...OUT([cx, by - h / 2]), dense: true, t0: 10, t1: 8 })
  K.hairs(key + 'hh', o1.C, 3, { c: [cx, by - h / 2] })
  return { loop, x0, x1, y0, by, cx }
}
const smile = (k, x, y, s = 1) => K.stroke(k, [[x - 12 * s, y - 2], [x - 4 * s, y + 6 * s], [x + 6 * s, y + 6 * s], [x + 12 * s, y - 3]], { w: 3, t0: 3, t1: 4, nib: 0.45, press: 0.4, pf: 8 })
const fl = (pts) => pts.forEach((p, i) => K.fleck('fk' + i, ...p))
const arrowStroke = (k, pts, col = '#1d1a18') => { K.stroke(k, pts, { w: 3.4, t0: 4, t1: 6, nib: 0.45 }, col); const [a, b] = pts.slice(-2); const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); for (const s of [-1, 1]) K.stroke(k + s, [b, [b[0] - 13 * Math.cos(ang + s * 0.55), b[1] - 13 * Math.sin(ang + s * 0.55)]], { w: 3.2, t0: 3, t1: 4, nib: 0.45 }, col) }

// 1. compress: a page squeezed thin between two arrows, sweating
K.reset(); K.setPrefix('bc-')
desk('desk')
const p1 = page('pg', 240, 288, 92, 178, C.paper)
K.eye('eL', [226, 158], 17, [230, 162], 8.5, { lid: 0.42 }); K.eye('eR', [256, 156], 18, [260, 160], 9, { lid: 0.42 })
K.stroke('mouth', [[228, 192], [236, 186], [244, 192], [252, 186]], { w: 2.8, t0: 3, t1: 3, nib: 0.45 })
K.blush('bL', 214, 182, { rx: 6 }); K.blush('bR', 268, 180, { rx: 6 })
arrowStroke('aL', [[92, 186], [118, 186], [168, 186]], PAL.red.c); arrowStroke('aR', [[388, 186], [362, 186], [312, 186]], PAL.red.c)
K.sweatDrop('sw', [300, 120])
for (const [k, x] of [['mL', 150], ['mR', 330]]) { K.stroke(k + '1', [[x, 150], [x - (x < 240 ? 6 : -6), 186], [x, 222]], { w: 2.2, t0: 6, t1: 6 }, '#1d1a18', 0.7) }
fl([[80, 110, 1.3], [100, 250, 1], [400, 120, 1.2], [410, 250, 1.1], [180, 70, 1], [320, 64, 1.2], [60, 160, 0.9], [430, 180, 1], [140, 260, 1]])
K.svgOut(here('block-compress.svg'), { label: 'A page squeezed smaller, Ink sketch style' })

// 2. sign: a page holding a blue pen next to its fresh signature
K.reset(); K.setPrefix('bs-')
desk('desk')
const p2 = page('pg', 218, 288, 140, 190, C.paper, '#d9d2c4', { lines: 3 })
K.eye('eL', [194, 150], 19, [201, 156], 9.5); K.eye('eR', [238, 146], 21, [245, 153], 10.5)
smile('sm', 218, 184); K.blush('bL', 180, 180); K.blush('bR', 258, 176)
K.stroke('sig', [[166, 262], [174, 248], [180, 262], [188, 246], [194, 262], [204, 252], [214, 258], [230, 250], [248, 256]], { w: 2.6, t0: 3, t1: 5, nib: 0.4, press: 0.5, pf: 8 }, PAL.blue.d)
K.stroke('sigl', [[160, 270], [262, 268]], { w: 1.4, t0: 4, t1: 4 }, '#1d1a18', 0.6)
// pen
const pen = K.tube(K.resample(K.catmull([[342, 150], [318, 196], [292, 244]], false, 12), 1.2), (t) => 13 - 2 * t)
K.shadeTube('pen', pen, PAL.blue, { sh: 0.6 }); K.limbOutline('pen', pen, {})
K.stroke('nib', [[292, 244], [286, 258], [296, 250]], { w: 2.6, t0: 2, t1: 3, nib: 0.45 })
const arm = K.tube(K.resample(K.catmull([[288, 200], [306, 208], [316, 196]], false, 12), 1.2), (t) => 13 - 3 * t)
K.shadeTube('arm', arm, PAL.yellow, { sh: 0.7 }); K.limbOutline('arm', arm, { under: p2.loop })
K.hand('hd', [318, 196], -30, 0.95, [[-4.8, -12, 11], [0.6, -2, 12], [5.8, 8, 11]], [-8, 4, -70, 9], { col: PAL.yellow })
fl([[84, 110, 1.3], [96, 240, 1], [400, 110, 1.2], [420, 250, 1.1], [150, 64, 1], [380, 70, 1.2], [70, 170, 0.9], [440, 190, 1], [120, 280, 1]])
K.svgOut(here('block-sign.svg'), { label: 'A page signing itself, Ink sketch style' })

// 3. merge: two pages leaning together into one stack
K.reset(); K.setPrefix('bm-')
desk('desk')
const pa = page('pa', 196, 288, 104, 160, PAL.teal.l, PAL.teal.d, { lines: 3, off: [3, 2] })
K.eye('aL', [180, 166], 16, [186, 170], 8); K.eye('aR', [212, 164], 17, [218, 168], 8.5); smile('as', 196, 196, 0.8)
const pb = page('pb', 278, 288, 108, 176, C.paper, '#d9d2c4', { lines: 4 })
K.eye('bL', [262, 152], 18, [256, 156], 9); K.eye('bR', [296, 150], 19, [290, 155], 9.5); smile('bs', 280, 186, 0.9); K.blush('bb', 306, 182)
const hug = K.tube(K.resample(K.catmull([[236, 214], [220, 206], [206, 214]], false, 12), 1.2), () => 11)
K.shadeTube('hug', hug, PAL.yellow, { sh: 0.7 }); K.limbOutline('hug', hug, { under: pb.loop })
for (let i = 0; i < 6; i++) { const a = (i * 60 + 15) * K.deg; K.stroke('sp' + i, [[240 + 7 * Math.cos(a), 84 + 7 * Math.sin(a)], [240 + 18 * Math.cos(a), 84 + 18 * Math.sin(a)]], { w: 3, t0: 3, t1: 4, nib: 0.45 }, PAL.yellow.d, 1) }
fl([[84, 120, 1.3], [96, 240, 1], [400, 110, 1.2], [420, 250, 1.1], [140, 70, 1], [360, 64, 1.2], [70, 180, 0.9], [440, 190, 1], [120, 270, 1]])
K.svgOut(here('block-merge.svg'), { label: 'Two pages joining into one, Ink sketch style' })
