import sys; sys.path.insert(0, '.')
from make import disc
DEEP=(('#14806f','#0c6457','#063d35'),('#2f9c87','#1d8571'))
LIT=(('#14806f','#0c6457','#063d35'),('#7fd3c0','#4db6a0'))
PICK=(('#f7894a','#ea580c','#a63c06'),('#ffd2b0','#fb9a5c'))
# on dark: discs go light so they stand off the deep teal
DK_BASE=(('#bfeadf','#97d8c8','#5fb4a0'),('#eafaf5','#c8efe5'))
DK_TOP=(('#bfeadf','#97d8c8','#5fb4a0'),('#ffffff','#dcf5ee'))
def mark(levels, out=10, uid='x', whole=False):
    defs=body=''
    for i,(cy,lv) in enumerate(zip((40.16,26.16,12.16),levels)):
        x = 27 + (out if i==1 and not whole else 0)
        d,s = disc(x,cy,18,6.84,11,lv[0],lv[1],'#ffffff',f'{uid}{i}')
        defs+=d; body+=s
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>{defs}</defs>{body}</svg>'
light=mark((DEEP,PICK,LIT),uid='l'); whole=mark((DEEP,PICK,LIT),uid='w',whole=True); dark=mark((DK_BASE,PICK,DK_TOP),uid='d')
open('stack-mark.svg','w').write(light); open('stack-mark-dark.svg','w').write(dark)
html=f'''<!doctype html><meta charset=utf-8><link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@500;700&display=swap" rel="stylesheet">
<style>body{{margin:0;padding:32px;background:#edf2ef;font-family:'Instrument Sans',sans-serif;color:#10211e}}svg{{display:block;width:100%;height:100%}}
.g{{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:18px;width:1180px}}.c{{border-radius:18px;padding:32px;display:grid;place-items:center;gap:14px;min-height:240px;background:#fff;box-shadow:0 0 0 1px rgb(9 46 40/.06),0 12px 24px -12px rgb(9 46 40/.14)}}
.d{{background:radial-gradient(120% 140% at 0 0,#0f4a41,#08292a)}}.l{{display:flex;align-items:center;gap:14px}}.l b{{font-size:64px;font-weight:700;letter-spacing:-.04em}}
.icon{{width:132px;height:132px;border-radius:30px;padding:16px;box-sizing:border-box;background:linear-gradient(160deg,#127567,#073f37);box-shadow:0 20px 40px -18px rgb(8 74 65/.7),inset 0 1px 0 rgb(255 255 255/.18)}}
small{{font-size:13px;font-weight:500;color:#5e6f6b}}.d small{{color:#a9c9c1}}.row{{display:flex;align-items:end;gap:24px}}.two{{display:flex;gap:40px;align-items:center}}.two div{{width:120px;height:120px}}</style>
<div class=g>
<div class=c><div class=l><div style="width:84px;height:84px">{light}</div><b>Stack</b></div><small>Logo on light</small></div>
<div class=c><div class=icon>{dark.replace("uid","")}</div><small>App icon</small></div>
<div class="c d"><div class=l style="color:#fff"><div style="width:60px;height:60px">{mark((DK_BASE,PICK,DK_TOP),uid='d2')}</div><b style="font-size:46px">Stack</b></div><small>Logo on dark</small></div>
<div class=c style="grid-column:span 2"><div class=two><div>{whole}</div><div style="width:28px;color:#5e6f6b;font-size:28px">→</div><div>{mark((DEEP,PICK,LIT),uid='p')}</div></div><small>On load the three discs stand as one cylinder, then the orange one slides out, the way the right tool is picked. Hover the logo and it slides back in.</small></div>
<div class=c><div class=row>{''.join(f'<div style="width:{s}px;height:{s}px">{mark((DEEP,PICK,LIT),uid="s"+str(s))}</div>' for s in (64,32,24,16))}</div><small>Holds its shape down to 16 px</small></div>
</div>'''
open('stack-logo.html','w').write(html)
