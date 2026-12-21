# Stack logo: a cylinder built from stacked discs. Exact geometry, written as SVG.
import json, sys
def disc(cx, yt, rx, ry, h, side, top, rim, uid, shade=True):
    # side band: left edge down, lower half ellipse across, right edge up, front half of top ellipse back
    band = f'M{cx-rx:.2f} {yt:.2f}V{yt+h:.2f}A{rx:.2f} {ry:.2f} 0 0 0 {cx+rx:.2f} {yt+h:.2f}V{yt:.2f}A{rx:.2f} {ry:.2f} 0 0 1 {cx-rx:.2f} {yt:.2f}Z'
    g = ''
    if shade:
        g = (f'<linearGradient id="s{uid}" x1="0" x2="1"><stop offset="0" stop-color="{side[0]}"/><stop offset=".55" stop-color="{side[1]}"/><stop offset="1" stop-color="{side[2]}"/></linearGradient>'
             f'<linearGradient id="t{uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{top[0]}"/><stop offset="1" stop-color="{top[1]}"/></linearGradient>')
        fs, ft = f'url(#s{uid})', f'url(#t{uid})'
    else:
        fs, ft = side[1], top[0]
    shapes = f'<path d="{band}" fill="{fs}"/><ellipse cx="{cx}" cy="{yt:.2f}" rx="{rx}" ry="{ry:.2f}" fill="{ft}"/>'
    if rim:  # a thin light line on the front edge catches the light
        shapes += f'<path d="M{cx-rx+0.4:.2f} {yt+0.3:.2f}A{rx-0.4:.2f} {ry-0.2:.2f} 0 0 0 {cx+rx-0.4:.2f} {yt+0.3:.2f}" fill="none" stroke="{rim}" stroke-width=".9" stroke-opacity=".55"/>'
    return g, shapes

def stack(n=4, rx=22, ratio=.36, h=8, gap=2.6, bottom=58, cx=32, levels=None, lift=0, offset=0, shade=True, rim='#ffffff', uid='a'):
    ry = rx * ratio
    defs, body = '', ''
    for i in range(n):  # bottom first
        yt = bottom - ry - h - i * (h + gap)
        x = cx
        if i == n - 1: yt -= lift; x += offset
        side, top = levels[i]
        d, s = disc(x, yt, rx, ry, h, side, top, rim, f'{uid}{i}', shade)
        defs += d; body += s
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>{defs}</defs>{body}</svg>'

# palettes: (side light, side mid, side dark), (top light, top dark); index 0 = bottom
TEAL_GRADED = [
    (('#0e6a5d', '#0b5a4f', '#073d36'), ('#1b8a78', '#137566')),
    (('#1b8573', '#157262', '#0d5248'), ('#3fae99', '#2a9784')),
    (('#3aa591', '#2f927f', '#1e6f61'), ('#7fd0bf', '#5fbfac')),
    (('#7ccbbb', '#68bba9', '#4b9f8e'), ('#d4f3ea', '#b2e6d9')),
]
TEAL_MONO = [(('#139080', '#0d7465', '#084b42'), ('#a8e3d6', '#7fcfbe'))] * 4
FLAT = [(('#0b5f54',)*3, ('#0b5f54', '#0b5f54'))] * 3

if __name__ == '__main__':
  opts = {
   'A graded': stack(levels=TEAL_GRADED, uid='a'),
   'B mono': stack(levels=TEAL_MONO, uid='b'),
   'C top lifting': stack(levels=TEAL_GRADED, lift=4.5, offset=0, uid='c', bottom=60),
   'D flat': stack(n=3, h=11, gap=3, levels=FLAT, shade=False, rim=None, uid='d', ratio=.34),
  }
  json.dump(opts, open(sys.argv[1], 'w'))
