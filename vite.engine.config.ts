import { defineConfig } from 'vite'
export default defineConfig({ root: 'src/engine', publicDir: '../../public', server: { port: 5190, strictPort: true }, build: { outDir: '../../dist-engine-harness', emptyOutDir: true } })
