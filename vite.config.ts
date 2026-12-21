import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { cloudflare } from "@cloudflare/vite-plugin";
// The dev server (npm run dev) shows the current StackIt site at the home address, like the published build does.
// The old black-and-brass draft is kept at /v2.html.
const home = (): Plugin => ({
  name: 'home',
  configureServer(server) { server.middlewares.use((req, _res, next) => { if (req.url === '/' || req.url?.startsWith('/?') || req.url === '/index.html') req.url = '/board.html' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''); next() }) },
})
export default defineConfig({ plugins: [react(), home(), cloudflare()], base: './', build: { assetsInlineLimit: 0, rollupOptions: { input: 'v2.html' } } })
