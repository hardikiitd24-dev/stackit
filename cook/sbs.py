# side-by-side without ffmpeg: reference left, render right, one row per pair, labelled by caption only in the filename list
import sys
from PIL import Image
out=sys.argv[1]; pairs=sys.argv[2:]
H=540
rows=[]
for i in range(0,len(pairs),2):
    a=Image.open(pairs[i]).convert('RGB'); b=Image.open(pairs[i+1]).convert('RGB')
    a=a.resize((int(a.width*H/a.height),H)); b=b.resize((int(b.width*H/b.height),H))
    r=Image.new('RGB',(a.width+b.width+12,H),(40,40,40)); r.paste(a,(0,0)); r.paste(b,(a.width+12,0)); rows.append(r)
W=max(r.width for r in rows)
img=Image.new('RGB',(W,H*len(rows)+12*(len(rows)-1)),(40,40,40))
for i,r in enumerate(rows): img.paste(r,(0,i*(H+12)))
img.save(out,quality=88)
print(out, img.size)
