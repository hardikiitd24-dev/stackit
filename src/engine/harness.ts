// Test bench: window.__run(id, files as base64, options) → outputs as base64. Used by scripts/engine-test.mjs.
import { ENGINE, runTool } from './index'
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
const un = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
Object.assign(window, {
  __ids: () => Object.keys(ENGINE),
  __bergamotBoot: async () => {
    const t0 = performance.now(), w = new Worker(await (await import('./translate'))._workerUrl())
    return new Promise((ok) => { w.onmessage = (e) => ok({ ...e.data, ms: Math.round(performance.now() - t0) }); w.onerror = (e) => ok({ error: String(e.message) }); w.postMessage({ id: 1, name: 'initialize', args: [{}] }) })
  },
  __run: async (id: string, files: { name: string; type: string; b64: string }[], opts: Record<string, string | number | boolean>) => {
    try { const r = await runTool(id, files.map((f) => ({ name: f.name, type: f.type, bytes: un(f.b64) })), opts)
      return { ok: true, note: r.note, text: r.text, files: r.files.map((f) => ({ name: f.name, type: f.type, b64: b64(f.bytes) })) }
    } catch (e) { return { ok: false, error: String((e as Error).message ?? e) } }
  },
})
document.title = 'ready'
