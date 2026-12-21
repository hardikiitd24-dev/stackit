// Sample files for the media family (images, zips, text). Run: node scripts/media-fixtures.mjs
// Uses python3 + Pillow for images, macOS `sips` for HEIC, the `docx` and `pptxgenjs` packages for Office files.
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { zipSync, strToU8 } from 'fflate'
import { Document, Packer, Paragraph, HeadingLevel } from 'docx'
import PptxGenJS from 'pptxgenjs'
const F = 'src/engine/fixtures/'

const ARTICLE = `The Riverside Library reopens

After two years of building work, the Riverside Library reopened to the public on 14 March. The renovation cost 18 million and was paid for by the city council and a regional arts fund.

The old building had a leaking roof, poor heating and no step-free entrance. Engineers found that the roof timbers were rotting in several places, so the whole roof was replaced. The new roof carries 420 solar panels, which are expected to supply about a third of the building's electricity.

Inside, the ground floor is now one open hall. The children's section moved from the basement to the ground floor, next to a new garden with a small outdoor reading area. A lift and two ramps make every floor reachable without stairs.

The library now opens seven days a week. On weekdays it opens from 8 am to 9 pm, and at weekends from 10 am to 6 pm. Borrowing remains free for everyone who lives, works or studies in the city.

Membership has grown quickly since the reopening. In the first month, 3,100 people signed up for a new library card, more than in the whole of the previous year. Staff say the study rooms are often full by mid-morning, so the library plans to let people book them online from June.

There were problems too. The opening was delayed by six months because the steel for the new lift arrived late. Some residents also complained that the café takes space that used to hold the local history collection. The council says the collection has been moved to the second floor, where it is kept in a room with controlled temperature and humidity.

The head librarian, Maria Okafor, said the building should now last for at least fifty years. She thanked the volunteers who helped move more than 90,000 books back onto the shelves in just three weeks.

Next year the library will add a repair café, where people can bring broken lamps, clothes and bicycles to be fixed for free by volunteers. A small makerspace with two 3D printers and a laser cutter will open in the autumn.
`
writeFileSync(F + 'media-article.txt', ARTICLE)

// Messy text for dedupe / line-break / case tools
writeFileSync(F + 'media-list.txt', 'apples\nBananas\napples\n  cherries  \nbananas\n\nApples\ncherries\ndates\n')
writeFileSync(F + 'media-broken.txt', 'This paragraph was copied out of a PDF, so every\nline ends early and some words are split with hyph-\nens at the end of a line.\n\n\n\nA second paragraph starts here and also\nbreaks in odd places.\n\n- a list item stays\n- on its own line\n')
writeFileSync(F + 'media-notes.md', `# Trip notes

Plans for **June**, with a [map](https://example.com/map) and some \`code\`.

## Packing

1. Passport
2. Charger
   - USB-C cable
3. *Light* jacket

> Remember to check in online.

| Day | City |
| --- | ---- |
| 1 | Lisbon |
| 2 | Porto |

\`\`\`
let x = 1 < 2
\`\`\`

---

<script>alert(1)</script> [bad](javascript:alert(1))
`)

// Word file
const doc = new Document({ sections: [{ children: [new Paragraph({ text: 'The Riverside Library reopens', heading: HeadingLevel.HEADING_1 }),
  ...ARTICLE.split('\n\n').slice(1).map((p) => new Paragraph(p.trim()))] }] })
writeFileSync(F + 'media-article.docx', await Packer.toBuffer(doc))

// PowerPoint
const pp = new PptxGenJS()
const slides = [['Quarterly review', 'Sales grew 12 percent in the third quarter, led by the new subscription plan.'],
  ['Customers', 'We now serve 4,800 customers in nine countries. Churn fell to 2.1 percent a month.'],
  ['Next steps', 'Hire two support staff before December. Launch the mobile app in February.']]
for (const [t, b] of slides) { const s = pp.addSlide(); s.addText(t, { x: 0.5, y: 0.4, w: 9, h: 1, fontSize: 32 }); s.addText(b, { x: 0.5, y: 1.6, w: 9, h: 2, fontSize: 18 }) }
writeFileSync(F + 'media-deck.pptx', Buffer.from(await pp.write({ outputType: 'arraybuffer' })))

// Zips: a normal one (with a folder and macOS junk), and a "bomb" that inflates past 500 MB
writeFileSync(F + 'media-bundle.zip', zipSync({ 'docs/': {}, 'docs/readme.txt': strToU8('hello from the zip\n'), 'notes.txt': strToU8('top-level notes\n'),
  'pics/logo.png': readFileSync(F + 'logo.png'), '__MACOSX/._notes.txt': strToU8('junk'), 'docs/.DS_Store': strToU8('junk') }))

// Images via Pillow (EXIF with GPS, ICC profile, XMP; PNG/WebP with metadata; product shot on a plain wall)
execFileSync('python3', ['-c', `
from PIL import Image, ImageDraw, ImageFilter, ImageCms
import io, random
F = ${JSON.stringify(F)}
src = Image.open(F + 'photo.jpg').convert('RGB')
ex = Image.Exif()
ex[0x010F] = 'TestCam'; ex[0x0110] = 'Model X'; ex[0x0112] = 6  # Make, Model, Orientation (rotate 90 CW to view)
ex[0x0132] = '2026:05:01 10:00:00'
gps = {1: 'N', 2: (28.0, 36.0, 50.0), 3: 'E', 4: (77.0, 12.0, 30.0)}
ex.get_ifd(0x8825).update(gps)
icc = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
xmp = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="28,36.83N"/></rdf:RDF></x:xmpmeta>'
src.save(F + 'media-gps.jpg', quality=90, exif=ex.tobytes(), icc_profile=icc, xmp=xmp)
src.save(F + 'media-photo.webp', quality=85, exif=ex.tobytes())
from PIL.PngImagePlugin import PngInfo
pi = PngInfo(); pi.add_text('Author', 'Someone'); pi.add_text('Comment', 'secret')
Image.open(F + 'logo.png').save(F + 'media-meta.png', pnginfo=pi, exif=ex.tobytes())
# product shot: a mug on a slightly uneven off-white wall, with a soft shadow
W, H = 1000, 800
bg = Image.new('RGB', (W, H))
px = bg.load(); random.seed(1)
for y in range(H):
  for x in range(W):
    v = 236 - int(14 * y / H) + random.randint(-3, 3)
    px[x, y] = (v, v - 2, v - 6)
sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).ellipse((330, 600, 690, 660), fill=90); sh = sh.filter(ImageFilter.GaussianBlur(14))
bg.paste((150, 148, 140), (0, 0), sh)
d = ImageDraw.Draw(bg)
d.rounded_rectangle((350, 260, 650, 630), 40, fill=(200, 40, 50))
d.ellipse((350, 230, 650, 300), fill=(170, 30, 40))
d.ellipse((610, 340, 760, 540), outline=(200, 40, 50), width=34)
d.rectangle((380, 330, 420, 580), fill=(225, 80, 90))
bg.save(F + 'media-product.jpg', quality=92)
# a busy picture with no plain background (remove-bg must refuse it)
random.seed(2); busy = Image.new('RGB', (300, 200)); busy.putdata([(random.randint(0, 255), random.randint(0, 255), random.randint(0, 255)) for _ in range(300 * 200)]); busy.save(F + 'media-busy.png')
`])
// HEIC via macOS sips
execFileSync('sips', ['-s', 'format', 'heic', F + 'photo.jpg', '--out', F + 'media-photo.heic'], { stdio: 'ignore' })
writeFileSync(F + 'media-logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" rx="12" fill="#1b1b1b"/><circle cx="50" cy="50" r="30" fill="#c9a24a"/><text x="95" y="62" font-family="Arial" font-size="34" fill="#fff">Stack</text></svg>')
writeFileSync(F + 'media-bad.jpg', 'this is not really a picture')
console.log('media fixtures written', existsSync(F + 'media-photo.heic') ? '(with HEIC)' : '(no HEIC)')
