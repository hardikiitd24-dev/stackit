// Whiteboard direction: clean cartoon characters on a light writing board.
import fs from 'node:fs'
import { chromium } from '/Users/hardikagrawal/Documents/Claude/DocDrop/node_modules/playwright-core/index.mjs'
const art = (n) => fs.readFileSync(new URL('./clean/' + n + '.svg', import.meta.url), 'utf8').replace('<svg ', '<svg class="art" ')
// a file-type icon: folded-corner file in the format's colour with its short name
const fileIcon = (label, col, w = 44) => `<svg class="ficon" width="${w}" height="${w * 1.22}" viewBox="0 0 44 54" aria-label="${label} file"><path d="M6 2h22l12 12v34a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" fill="${col}" stroke="#1e1b1b" stroke-width="2.2" stroke-linejoin="round"/><path d="M28 2v8a4 4 0 0 0 4 4h8" fill="#ffffff" fill-opacity=".55" stroke="#1e1b1b" stroke-width="2" stroke-linejoin="round"/><text x="21" y="40" text-anchor="middle" font-family="Figtree, sans-serif" font-weight="800" font-size="${label.length > 3 ? 9.5 : 11.5}" fill="#fff">${label}</text></svg>`
const F = { PDF: '#e5281d', DOC: '#3b6fd8', XLS: '#2f9e4f', PPT: '#e8742a', JPG: '#f6b52e', HEIC: '#8f6ad8' }
const blocks = [
  ['block-compress', 'Compress', 'Shrink big PDFs and photos to fit email and upload limits.', 'Compress a file', '#eef1fd', ['PDF', 'JPG']],
  ['block-sign', 'Sign PDF', 'Add your signature to a PDF without printing it.', 'Sign a PDF', '#eef8ef', ['PDF', 'DOC']],
  ['block-merge', 'Merge', 'Put several PDFs or photos together, in the order you choose.', 'Merge files', '#fdf0f3', ['PDF', 'JPG']],
]
const html = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Shantell+Sans:wght@600;700&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--ink:#1e1b1b;--ink2:#5a5560;--wall:#eef0f3;--board:#fdfdfc;--blue:#6b7fd4;--yel:#f6c343;--red:#e5281d;--green:#4ea54a}
*{box-sizing:border-box} body{margin:0;background:var(--wall);color:var(--ink);font:400 18px/1.55 Figtree,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1320px;margin:0 auto;padding:0 40px}
nav{display:flex;align-items:center;gap:30px;height:80px}
.brand{display:flex;align-items:center;gap:10px;font:700 25px/1 "Shantell Sans"} .brand svg{transform:rotate(-8deg)}
nav a{color:var(--ink2);text-decoration:none;font-size:16.5px;font-weight:500} nav .first{margin-left:auto}
.btn{display:inline-flex;align-items:center;gap:8px;height:54px;padding:0 24px;border-radius:12px;border:2.2px solid var(--ink);background:var(--blue);color:#fff;font:700 17px/1 Figtree;box-shadow:3px 3px 0 var(--ink);text-decoration:none}
.btn.alt{background:#fff;color:var(--ink)} .btn.sm{height:42px;padding:0 16px;font-size:15px}
/* the board */
.board{position:relative;background:var(--board);border-radius:18px;padding:56px 64px 70px;box-shadow:0 0 0 10px #dfe2e8,0 0 0 12px #c7cbd3,0 30px 60px -30px rgba(30,27,27,.35)}
.board:before{content:"";position:absolute;inset:0;border-radius:18px;background:radial-gradient(60% 50% at 80% 30%,rgba(107,127,212,.05),transparent),radial-gradient(40% 40% at 20% 80%,rgba(246,195,67,.05),transparent);pointer-events:none}
.tray{position:absolute;left:64px;right:64px;bottom:-26px;height:16px;border-radius:0 0 8px 8px;background:linear-gradient(#d6d9df,#c2c6ce);display:flex;gap:14px;padding-left:40px;align-items:flex-start}
.tray i{display:block;width:64px;height:12px;border-radius:6px;border:1.8px solid var(--ink);margin-top:-8px} .tray i:nth-child(1){background:var(--red)} .tray i:nth-child(2){background:var(--blue)} .tray i:nth-child(3){background:var(--green)}
.hero{display:grid;grid-template-columns:1.08fr .92fr;align-items:center;gap:24px}
h1{font:700 64px/1.06 "Shantell Sans";margin:0 0 20px;letter-spacing:-.01em}
.mark{position:relative;white-space:nowrap;isolation:isolate} .mark svg{position:absolute;left:-6px;right:-6px;bottom:2px;width:calc(100% + 12px);height:22px;z-index:-1}
.lead{font-size:20.5px;color:var(--ink2);max-width:33ch;margin:0 0 28px}
.acts{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.formats{display:flex;gap:10px;align-items:center;margin-top:30px;color:var(--ink2);font-size:15px}
.note{position:absolute;right:70px;bottom:40px;width:210px;padding:16px 16px 18px;background:#fff1a8;transform:rotate(3deg);box-shadow:0 10px 18px -10px rgba(30,27,27,.35);font:600 16px/1.35 "Shantell Sans"}
.note:before{content:"";position:absolute;top:-9px;left:50%;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:var(--red);border:2px solid var(--ink)}
.art{width:100%;height:auto;display:block} .heroart{transform:scale(1.32) translate(-2%,-6%)}
h2{font:700 38px/1.1 "Shantell Sans";margin:70px 0 8px} .sub{color:var(--ink2);margin:0 0 28px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:26px;padding-bottom:90px}
.card{position:relative;background:#fff;border:2.2px solid var(--ink);border-radius:18px;padding:6px 22px 24px;box-shadow:4px 4px 0 var(--ink)}
.card .pic{border-radius:12px;margin:12px 0 14px}
.card h3{font:700 25px/1.2 "Shantell Sans";margin:0 0 6px;display:flex;align-items:center;gap:10px} .card p{margin:0 0 18px;color:var(--ink2);font-size:16.5px}
.card .row{display:flex;align-items:center;justify-content:space-between}
.card a{font-weight:700;color:var(--ink);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:5px}
.card .fl{display:flex;gap:6px}
</style></head><body><div class="wrap">
<nav><div class="brand">${fileIcon('', '#6b7fd4', 26)}DocDrop</div><a class="first" href="#">How it works</a><a href="#">All tools</a><a class="btn sm" href="#">Choose a file</a></nav>
<section class="board"><div class="hero"><div>
<h1>Fix, convert or sign <span class="mark">any file<svg viewBox="0 0 300 22" preserveAspectRatio="none"><path d="M4 14C60 6 150 4 296 9L294 19C170 14 80 16 6 21Z" fill="#f6c343" fill-opacity=".75"/></svg></span>, right in your browser</h1>
<p class="lead">PDFs, Word files, slides and photos. Drop one on this board and the right tools show up first.</p>
<div class="acts"><a class="btn" href="#">Choose a file</a><a class="btn alt" href="#">Try a sample</a></div>
<div class="formats">Works with ${Object.entries(F).map(([k, c]) => fileIcon(k, c, 30)).join('')}</div>
</div><div class="heroart">${art('hero-wave')}</div></div>
<div class="note">Nothing is uploaded. Your files stay on your device.</div>
<div class="tray"><i></i><i></i><i></i></div></section>
<h2>Popular tools</h2><p class="sub">Pick a tool, add your file, done.</p>
<div class="grid">${blocks.map(([f, h, p, a, bg, fl]) => `<div class="card"><div class="pic" style="background:${bg}">${art(f)}</div><h3>${h}</h3><p>${p}</p><div class="row"><a href="#">${a} →</a><span class="fl">${fl.map((k) => fileIcon(k, F[k], 24)).join('')}</span></div></div>`).join('')}</div>
</div></body></html>`
fs.writeFileSync(new URL('./D-whiteboard.html', import.meta.url), html)
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
await p.goto(new URL('./D-whiteboard.html', import.meta.url).href); await p.waitForTimeout(1800)
await p.screenshot({ path: new URL('./D-whiteboard.png', import.meta.url).pathname, fullPage: true })
await b.close(); console.log('shot')
