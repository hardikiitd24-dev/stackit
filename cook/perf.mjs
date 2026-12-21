import { chromium } from '../node_modules/playwright-core/index.mjs'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] })
const sample = (ms, during) => `(async () => { const d=[]; let l=performance.now(); let r=true; const f=(t)=>{d.push(t-l); l=t; if(r) requestAnimationFrame(f)}; requestAnimationFrame(f); ${during || ''}; await new Promise(x=>setTimeout(x, ${ms})); r=false; d.shift(); d.sort((a,b)=>a-b); return { fps: Math.round(1000/d[d.length>>1]), p95: +d[Math.floor(d.length*.95)].toFixed(1), long: d.filter(x=>x>25).length, n: d.length } })()`
for (const [label, vp, thr] of [['desktop 1x', { width: 1440, height: 900 }, 1], ['desktop 4x', { width: 1440, height: 900 }, 4], ['phone 4x', { width: 390, height: 844 }, 4]]) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2 }); const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p)
  await p.goto('http://localhost:5181/'); await p.waitForTimeout(3500)
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
  if (thr > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: thr })
  const hero = await p.evaluate(sample(2000))
  await p.getByRole('button', { name: 'try a sample' }).click()
  const drop = await p.evaluate(sample(2500))
  const scroll = await p.evaluate(sample(3000, `const H=document.body.scrollHeight-innerHeight; const t0=performance.now(); (function s(){ const k=Math.min(1,(performance.now()-t0)/3000); scrollTo(0, k*H); if(k<1) requestAnimationFrame(s) })()`))
  console.log(label, 'hero', JSON.stringify(hero), 'drop', JSON.stringify(drop), 'scroll', JSON.stringify(scroll))
  await ctx.close()
}
await b.close()
