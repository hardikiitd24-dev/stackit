// Copies the Noto fonts the PDF writers use into src/engine/fonts/, regular and bold, and writes manifest.json:
// for each font file, the characters it covers. The engine reads the manifest to load only the files a document needs.
// Run after npm install: node scripts/fonts-prep.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, statSync } from 'node:fs'
const SRC = 'node_modules/@fontsource', OUT = 'src/engine/fonts', FILES = `${OUT}/files`
// [package, subsets, group]. Order is the lookup order; the CJK groups are reordered per document by the engine.
const SETS = [
  ['noto-sans', ['latin', 'latin-ext', 'vietnamese', 'greek', 'greek-ext', 'cyrillic', 'cyrillic-ext'], 'base'],
  ['noto-sans-arabic', ['arabic'], 'arabic'], ['noto-sans-hebrew', ['hebrew'], 'hebrew'],
  ['noto-sans-devanagari', ['devanagari'], 'devanagari'], ['noto-sans-bengali', ['bengali'], 'bengali'],
  ['noto-sans-gurmukhi', ['gurmukhi'], 'gurmukhi'], ['noto-sans-gujarati', ['gujarati'], 'gujarati'],
  ['noto-sans-oriya', ['oriya'], 'oriya'], ['noto-sans-tamil', ['tamil'], 'tamil'], ['noto-sans-telugu', ['telugu'], 'telugu'],
  ['noto-sans-kannada', ['kannada'], 'kannada'], ['noto-sans-malayalam', ['malayalam'], 'malayalam'], ['noto-sans-thai', ['thai'], 'thai'],
  ['noto-sans-sc', null, 'sc'], ['noto-sans-tc', null, 'tc'], ['noto-sans-jp', null, 'jp'], ['noto-sans-kr', null, 'kr'],
]
const ranges = (s) => s.split(',').map((r) => { const [a, b] = r.trim().replace(/^U\+/i, '').split('-'); return [parseInt(a, 16), parseInt(b ?? a, 16)] })
rmSync(OUT, { recursive: true, force: true }); mkdirSync(FILES, { recursive: true })
const manifest = []; let bytes = 0, cjk = 0
for (const [pkg, subsets, group] of SETS) {
  const uni = JSON.parse(readFileSync(`${SRC}/${pkg}/unicode.json`, 'utf8'))
  for (const key of subsets ?? Object.keys(uni).filter((k) => /^\[\d+\]$/.test(k))) {
    const sub = key.replace(/[[\]]/g, ''), files = {}
    for (const w of [400, 700]) {
      const name = `${pkg}-${sub}-${w}-normal.woff`
      copyFileSync(`${SRC}/${pkg}/files/${name}`, `${FILES}/${name}`); files[w] = name
      const n = statSync(`${FILES}/${name}`).size; bytes += n; if (!subsets) cjk += n
    }
    manifest.push({ id: `${group}-${sub}`, group, r: files[400], b: files[700], ranges: ranges(uni[key]) })
  }
}
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest))
copyFileSync(`${SRC}/noto-sans/LICENSE`, `${OUT}/OFL-LICENSE.txt`)
const mb = (n) => (n / 1048576).toFixed(1)
console.log(`${manifest.length} font files x2 weights, ${mb(bytes)} MB on disk (${mb(bytes - cjk)} MB without Chinese, Japanese, Korean); manifest ${mb(statSync(`${OUT}/manifest.json`).size)} MB`)
