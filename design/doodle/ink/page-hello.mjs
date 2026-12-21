// Hero card: a googly-eyed PDF page waving from a desk. Ink sketch style.
import * as K from './ink-kit.mjs';
const { PAL, OUT, C } = K;
K.setPrefix('ph-');
// desk top, seen slightly from above
const desk = [[48, 282], [432, 276], [440, 300], [44, 306]];
const dl0 = K.fillShape('desk', desk, PAL.wood.c, { off: [-2, 2], j: 1.2 });
K.mottle(dl0, PAL.wood.d, 0.4);
K.clipOpen(dl0);
for (let i = 0; i < 5; i++) K.stroke('grain' + i, [[60 + i * 70, 286 + (i % 2) * 6], [120 + i * 70, 288 + (i % 2) * 6], [170 + i * 70, 287 + (i % 2) * 6]], { w: 1.3, t0: 6, t1: 6 }, PAL.wood.deep, 0.6);
K.clipClose();
K.stroke('deskE1', [[44, 280], [240, 276], [436, 274]], { ...OUT([240, 290]), t0: 10, t1: 14 });
K.stroke('deskE2', [[46, 306], [250, 303], [440, 300]], { ...OUT([240, 290]), t0: 14, t1: 10 });
// contact shadow under the page
K.hatch('cast', K.arc(236, 280, 72, 5.5, 0, 360, 10), { ang: -56, sp: 3, w: 1.0, inset: 1.2, over: 0.4, op: 0.88 });
// the page: a soft sheet with a folded top-right corner
const ctrl = [[176, 92], [266, 88], [298, 116], [302, 200], [300, 270], [240, 276], [178, 274], [172, 200], [172, 140]];
const loop = K.fillShape('page', ctrl, C.paper, { off: [-3, 2.4], j: 1.3 });
K.mottle(loop, '#d9d2c4', 0.42);
K.clipOpen(loop);
K.stroke('shade', [[292, 130], [296, 200], [292, 262]], { w: 14, t0: 20, t1: 20, wob: 1.4 }, '#d9d2c4', 0.55);
for (let i = 0; i < 6; i++) K.stroke('ln' + i, [[192, 196 + i * 12], [232 + (i % 3) * 14, 195 + i * 12], [276 - (i === 5 ? 40 : 0), 197 + i * 12]], { w: 1.4, t0: 4, t1: 4, nib: 0.5 }, '#1d1a18', 0.5);
K.stroke('gl', [[184, 118], [186, 160]], { w: 5, t0: 8, t1: 10 }, '#ffffff', 0.9);
K.clipClose();
// fold
const fold = [[266, 88], [298, 116], [272, 118]];
K.fillShape('fold', fold, '#d9d2c4', { off: [-1, 1], j: 0.6 });
K.stroke('foldE', [[266, 90], [270, 116], [297, 117]], { w: 2.6, t0: 4, t1: 4, nib: 0.45 });
const d = K.resample(K.catmull(ctrl, true, 10), 1);
const o1 = K.stroke('o1', K.loopSlice(d, 0.18, 0.62), { ...OUT([238, 180]), dense: true, t0: 10, t1: 12 });
K.stroke('o2', K.ext(K.loopSlice(d, 0.66, 1.1), 3), { ...OUT([238, 180]), dense: true, t0: 10, t1: 8 });
K.hairs('hh', o1.C, 3, { c: [238, 180] });
// face
K.eye('eL', [214, 142], 21, [221, 145], 10);
K.eye('eR', [258, 138], 23, [265, 142], 11);
K.blush('bL', 202, 176); K.blush('bR', 278, 172);
K.stroke('smile', [[224, 172], [234, 181], [248, 180], [256, 170]], { w: 3, t0: 3, t1: 4, nib: 0.45, press: 0.4, pf: 8 });
// waving arm from the left edge
const T = K.tube(K.resample(K.catmull([[178, 210], [150, 196], [134, 172], [128, 146]], false, 14), 1.2), t => 15 - 5 * t);
K.shadeTube('arm', T, PAL.yellow, { sh: 0.7 });
K.limbOutline('arm', T, { under: loop });
K.hand('hd', [128, 147], -96, 1.05, [[-4.8, -20, 12], [0.6, -5, 14], [5.8, 12, 12.4]], [8.2, 4.5, -112, 10], { col: PAL.yellow });
// red PDF sticker, brush-lettered
const st = [[224, 228], [292, 222], [296, 254], [228, 260]];
const sl = K.fillShape('stk', st, PAL.red.c, { off: [-2, 2], j: 0.8 });
K.mottle(sl, PAL.red.d, 0.44);
K.stroke('stkE', [...st, st[0]].map((p) => [p[0], p[1]]), { w: 2.6, t0: 4, t1: 6, nib: 0.45 });
const L = { w: 2.6, t0: 2, t1: 3, nib: 0.45, press: 0.3, pf: 8 };
K.stroke('P1', [[238, 252], [236, 232]], L); K.stroke('P2', [[236, 232], [248, 231], [250, 238], [238, 242]], L);
K.stroke('D1', [[258, 250], [256, 230]], L); K.stroke('D2', [[256, 230], [268, 233], [270, 243], [258, 250]], L);
K.stroke('F1', [[278, 248], [276, 228]], L); K.stroke('F2', [[276, 228], [288, 227]], L); K.stroke('F3', [[277, 238], [286, 237]], L);
// spark burst, top right
for (let i = 0; i < 6; i++) { const a = i * 60 * K.deg; K.stroke('sp' + i, [[360 + 8 * Math.cos(a), 92 + 8 * Math.sin(a)], [360 + 20 * Math.cos(a), 92 + 20 * Math.sin(a)]], { w: 3, t0: 3, t1: 4, nib: 0.45 }, PAL.yellow.d, 1); }
[[86, 110, 1.4], [104, 128, 0.9], [400, 150, 1.2], [392, 236, 1.1], [80, 250, 1], [330, 60, 1.1], [140, 70, 1], [420, 110, 0.9], [62, 180, 1.2]].forEach((p, i) => K.fleck('fk' + i, ...p));
K.svgOut(new URL('./page-hello.svg', import.meta.url).pathname, { label: 'A PDF page waving hello, Ink sketch style' });
