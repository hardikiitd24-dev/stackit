import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { renameSync, existsSync } from 'node:fs'
import { writePages } from './scripts/site-pages'
// The whiteboard version: its own entry page and its own build folder, separate from the black-and-brass site.
// SITE_URL (e.g. https://stackit.app) makes the link-preview tags absolute, which WhatsApp, X and LinkedIn need.
// SITE_CONTACT (an email address) shows how to reach you on the privacy and terms pages.
const OUT = process.env.SITE_OUT ?? 'dist-board' // SITE_OUT: build somewhere else, for a test
const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/$/, ''), CONTACT = process.env.SITE_CONTACT ?? ''
const site = (): Plugin => ({
  name: 'site',
  transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', SITE_URL).replace(/<!--contact-->[\s\S]*?<!--\/contact-->/g, (m) =>
    CONTACT ? m.replaceAll('%SITE_CONTACT%', CONTACT) : ''),
  closeBundle() { // the home page must be index.html, or the bare domain shows "not found"
    if (existsSync(`${OUT}/board.html`)) renameSync(`${OUT}/board.html`, `${OUT}/index.html`)
    // a page per tool, the sitemap and robots.txt need the real address, so only a build with SITE_URL makes them
    if (SITE_URL) console.log(`\n  ${writePages(OUT, SITE_URL)} pages in the sitemap, one for each tool`)
    if (!SITE_URL) console.warn('\n  SITE_URL is not set: link previews will not show a picture. Build with SITE_URL=https://your-domain')
    if (!CONTACT) console.warn('  SITE_CONTACT is not set: the privacy and terms pages have no contact line. Build with SITE_CONTACT=you@your-domain\n')
  },
})
export default defineConfig({ plugins: [react(), site()], base: './', build: { outDir: OUT, assetsInlineLimit: 0,
  rollupOptions: { input: { board: 'board.html', privacy: 'privacy.html', terms: 'terms.html' } } } })
