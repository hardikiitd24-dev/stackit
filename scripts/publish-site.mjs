// Builds the StackIt website and uploads it to Cloudflare Pages (https://stackit-docs.pages.dev).
//   npm run publish:site            build, then upload
//   npm run publish:site -- --build  build only, to check before uploading
// Set SITE_CONTACT=you@example.com to put a contact line on the privacy and terms pages.
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, rmSync } from 'node:fs'

const SITE = process.env.SITE_URL || 'https://stackit-docs.pages.dev'
const OUT = process.env.SITE_OUT || 'dist-board'
const run = (cmd, env = {}) => execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } })

rmSync(OUT, { recursive: true, force: true })
run('npx vite build -c vite.board.config.ts', { SITE_URL: SITE, SITE_OUT: OUT })

// pictures in public/ that only the old drafts use: they stay in the project, but aren't published
for (const f of readdirSync(OUT)) if (/\.(jpe?g|png|webp)$/i.test(f) && f !== 'og.png') { rmSync(`${OUT}/${f}`, { recursive: true }); console.log(`left out ${f} (not used by the site)`) }
if (!existsSync(`${OUT}/models/registry.json`)) throw new Error('The language files are missing from the build; Translate would not work')
for (const f of ['sitemap.xml', 'robots.txt', '404.html', 'compress-pdf.html']) if (!existsSync(`${OUT}/${f}`)) throw new Error(`${f} is missing from the build`)

if (process.argv.includes('--build')) { console.log(`\nBuilt ${OUT} for ${SITE}. Not uploaded.`); process.exit(0) }
run(`npx wrangler pages deploy ${OUT} --project-name stackit-docs --branch main --commit-dirty=true`)
console.log(`\nPublished: ${SITE}`)
