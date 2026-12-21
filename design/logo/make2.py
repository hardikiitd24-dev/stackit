import json, sys
sys.path.insert(0, '.')
from make import disc
def build(discs, uid):
    defs = body = ''
    for i, (x, yt, rx, ry, h, side, top, rim) in enumerate(discs):
        d, s = disc(x, yt, rx, ry, h, side, top, rim, f'{uid}{i}')
        defs += d; body += s
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>{defs}</defs>{body}</svg>'
DEEP = (('#13806f', '#0c6457', '#063d35'), ('#3daa95', '#24917e'))
MID  = (('#2a9a86', '#1d8170', '#0f574c'), ('#6fc8b5', '#4cb29d'))
LITE = (('#6cc3b1', '#53b09d', '#358a79'), ('#d2f2e9', '#a8e1d3'))
ORNG = (('#f7894a', '#ea6a1f', '#b4440b'), ('#ffd0ad', '#fca46b'))
MINT = (('#9fe3d2', '#7fd3bf', '#55b29c'), ('#effcf8', '#c8f1e6'))
def col(levels, outs, rx=17, ratio=.38, h=8.5, gap=2.4, bottom=58, cx=29):
    ry = rx*ratio; out=[]
    for i, lv in enumerate(levels):
        yt = bottom - ry - h - i*(h+gap)
        out.append((cx + outs.get(i, 0), yt, rx, ry, h, lv[0], lv[1], '#ffffff'))
    return out
o = {
 'E pulled out, orange': build(col([DEEP, DEEP, ORNG, DEEP], {2: 9}), 'e'),
 'F pulled out, mint':   build(col([DEEP, MID, MINT, LITE], {2: 9}), 'f'),
 'G top pulled':         build(col([DEEP, MID, LITE, ORNG], {3: 8}), 'g'),
 'H three, middle out':  build(col([DEEP, ORNG, DEEP], {1: 10}, rx=18, h=11, gap=3), 'h'),
}
json.dump(o, open(sys.argv[1], 'w'))
