// Three direction samples for the doodle redesign: same copy and drawings, three looks.
import fs from 'node:fs'
import { chromium } from '/Users/hardikagrawal/Documents/Claude/DocDrop/node_modules/playwright-core/index.mjs'
const svg = (n) => fs.readFileSync(new URL('./ink/' + n + '.svg', import.meta.url), 'utf8').replace('<svg ', '<svg class="art" ')
const chalk = (s) => s.replaceAll('#1d1a18', '#f3efe4').replaceAll('#fffaf0', 'rgba(255,255,255,.10)').replaceAll('#d9d2c4', 'rgba(255,255,255,.08)').replaceAll('#ffffff"', '#f3efe4" fill-opacity=".9"')
const blocks = [
  ['block-compress', 'Make it smaller', 'Shrink big PDFs and photos to fit email and upload limits.', 'Compress'],
  ['block-sign', 'Sign it', 'Add your signature to a PDF without printing it.', 'Sign'],
  ['block-merge', 'Join files', 'Put several PDFs or photos together into one.', 'Merge'],
]
const page = (t) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?${t.fonts}&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box} body{margin:0;background:${t.bg};color:${t.ink};font:400 18px/1.55 ${t.body};-webkit-font-smoothing:antialiased}
.wrap{max-width:1280px;margin:0 auto;padding:0 56px}
nav{display:flex;align-items:center;gap:28px;height:84px}
.brand{font:700 26px/1 ${t.head};display:flex;align-items:center;gap:10px}
.brand i{display:inline-block;width:30px;height:34px;border:2.5px solid ${t.line};border-radius:4px 10px 4px 4px;background:${t.markBg};transform:rotate(-6deg)}
nav a{margin-left:auto;color:${t.ink2};text-decoration:none;font-size:17px} nav a+a{margin-left:0}
.btn{display:inline-flex;align-items:center;height:56px;padding:0 26px;border-radius:14px;border:2.5px solid ${t.line};background:${t.btn};color:${t.btnInk};font:600 18px/1 ${t.body};box-shadow:${t.btnShadow}}
.btn.ghost{background:transparent;color:${t.ink};box-shadow:none}
.hero{display:grid;grid-template-columns:1.05fr 1fr;align-items:center;gap:32px;padding:36px 0 56px}
h1{font:${t.h1};margin:0 0 20px;letter-spacing:${t.track}}
h1 em{font-style:normal;background:${t.hl};padding:0 6px;border-radius:6px}
.lead{font-size:21px;color:${t.ink2};max-width:30ch;margin:0 0 30px}
.acts{display:flex;gap:14px;align-items:center}
.drop{margin-top:22px;font:${t.note};color:${t.ink2}}
.art{width:100%;height:auto;display:block;${t.artCss}}
.heroart{${t.heroArt}}
h2{font:${t.h2};margin:0 0 26px;letter-spacing:${t.track}}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;padding-bottom:64px}
.card{border-radius:22px;padding:8px 22px 26px;${t.card}}
.card:nth-child(1){${t.c1}} .card:nth-child(2){${t.c2}} .card:nth-child(3){${t.c3}}
.card h3{font:${t.h3};margin:0 0 6px} .card p{margin:0 0 16px;color:${t.ink2};font-size:16.5px}
.card span{font:600 15px/1 ${t.body};text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:2px}
${t.extra || ''}
</style></head><body><div class="wrap">
<nav><div class="brand"><i></i>DocDrop</div><a href="#">How it works</a><a href="#">All tools</a><a class="btn" style="height:44px;font-size:16px;padding:0 18px">Choose a file</a></nav>
<section class="hero"><div><h1>Fix, convert or sign <em>any file</em>, right in your browser</h1>
<p class="lead">PDFs, Word files, slides and photos. Drop one in and the right tools show up first.</p>
<div class="acts"><a class="btn">Choose a file</a><a class="btn ghost">Try a sample</a></div>
<p class="drop">${t.dropNote}</p></div><div class="heroart">${t.map(svg('page-hello'))}</div></section>
<h2>${t.blocksTitle}</h2><div class="grid">${blocks.map(([f, h, p, a]) => `<div class="card">${t.map(svg(f))}<h3>${h}</h3><p>${p}</p><span>${a} a file →</span></div>`).join('')}</div>
</div></body></html>`
const id = (s) => s
const T = {
  'A-ipad-notes': { map: id, bg: '#fbfbf7 radial-gradient(circle at 1px 1px, #cdd6e3 1.2px, transparent 1.5px) 0 0 / 26px 26px', ink: '#1d1a18', ink2: '#4b4742', line: '#1d1a18', markBg: '#ffc83d',
    fonts: 'family=Shantell+Sans:wght@500;700;800&family=Figtree:wght@400;600', head: '"Shantell Sans"', body: 'Figtree, sans-serif',
    h1: '800 66px/1.04 "Shantell Sans"', h2: '700 36px/1.1 "Shantell Sans"', h3: '700 24px/1.2 "Shantell Sans"', track: '-0.01em', note: '500 17px/1.4 "Shantell Sans"',
    hl: 'linear-gradient(104deg, transparent 2%, #fff1b0 4%, #ffe27a 92%, transparent 96%)', btn: '#ffc83d', btnInk: '#1d1a18', btnShadow: '3px 4px 0 #1d1a18',
    card: 'background:#fff;border:2.5px solid #1d1a18;box-shadow:4px 5px 0 #1d1a18', c1: 'transform:rotate(-1deg)', c2: 'transform:rotate(.8deg);background:#f1fbff', c3: 'transform:rotate(-.6deg);background:#f0fbf8',
    artCss: '', heroArt: '', blocksTitle: 'What do you need to do?', dropNote: '↖ or just drop a file anywhere on this page' },
  'B-sticker-book': { map: id, bg: 'linear-gradient(180deg,#fff6e9 0,#fff6e9 640px,#ffffff 640px)', ink: '#1f2340', ink2: '#555a78', line: '#1f2340', markBg: '#ff8a6a',
    fonts: 'family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700', head: 'Fredoka', body: 'Nunito, sans-serif',
    h1: '700 68px/1.02 Fredoka', h2: '600 38px/1.1 Fredoka', h3: '600 25px/1.2 Fredoka', track: '-0.015em', note: '600 16px/1.4 Nunito',
    hl: '#bfe8f7', btn: '#f0563d', btnInk: '#fff', btnShadow: '0 4px 0 #9a2414',
    card: 'border:0;background:#fff;box-shadow:0 1px 0 rgba(31,35,64,.06)', c1: 'background:#ffe9e2', c2: 'background:#e4f6fc', c3: 'background:#e3f7f3',
    artCss: 'filter:drop-shadow(0 0 0 #fff) drop-shadow(3px 0 0 #fff) drop-shadow(-3px 0 0 #fff) drop-shadow(0 3px 0 #fff) drop-shadow(0 -3px 0 #fff) drop-shadow(0 10px 14px rgba(31,35,64,.18))', heroArt: 'transform:rotate(3deg)', blocksTitle: 'Pick a job, we\'ll handle the file', dropNote: 'Files stay on your device. Nothing is uploaded.',
    extra: '.hero{padding-bottom:90px}' },
  'C-blackboard': { map: chalk, bg: '#2f4a3f radial-gradient(120% 80% at 50% 0,#3a5a4c,#27403a)', ink: '#f3efe4', ink2: '#cfd8cf', line: '#f3efe4', markBg: '#ffc83d',
    fonts: 'family=Gochi+Hand&family=Figtree:wght@400;600', head: '"Gochi Hand"', body: 'Figtree, sans-serif',
    h1: '400 72px/1.02 "Gochi Hand"', h2: '400 42px/1.1 "Gochi Hand"', h3: '400 30px/1.15 "Gochi Hand"', track: '0', note: '400 22px/1.3 "Gochi Hand"',
    hl: 'none;color:#ffd66b', btn: '#f3efe4', btnInk: '#27403a', btnShadow: 'none',
    card: 'border:2px dashed rgba(243,239,228,.45);background:rgba(255,255,255,.03)', c1: '', c2: '', c3: '',
    artCss: 'filter:url(#none)', heroArt: '', blocksTitle: 'What do you need to do?', dropNote: '↖ or drop a file anywhere on the board' },
}
const b = await chromium.launch({ channel: 'chrome' })
for (const [name, t] of Object.entries(T)) {
  fs.writeFileSync(new URL(`./${name}.html`, import.meta.url), page(t))
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await p.goto(new URL(`./${name}.html`, import.meta.url).href); await p.waitForTimeout(1800)
  await p.screenshot({ path: new URL(`./${name}.png`, import.meta.url).pathname, fullPage: true })
  console.log('shot', name)
}
await b.close()
