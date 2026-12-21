// After the website is built: one page per tool (compress-pdf.html, served at /compress-pdf), each with its
// own title, description and address, so a search for that tool can find its page; then sitemap.xml,
// robots.txt and a 404 page. Each tool page is the home page with that tool ready, plus its own words in the
// HTML, which search engines read before the app starts.
import { readFileSync, writeFileSync } from 'node:fs'
import { CATS, KINDS, TOOLS, slugOf, type Tool } from '../src/data'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const takes = (t: Tool) => {
  const k = [...new Set(t.from)].map((x) => KINDS[x].plural)
  return k.length > 1 ? `${k.slice(0, -1).join(', ')} or ${k[k.length - 1]}` : k[0]
}
export const describe = (t: Tool) => `${t.desc} Free, with no sign-up, and it runs in your browser: your file is never uploaded.`

/** Swap one meta tag's content (by name or property) in the page. */
function meta(html: string, key: string, value: string) {
  const re = new RegExp(`(<meta (?:name|property)="${key.replace(/[.:]/g, (c) => '\\' + c)}" content=")[^"]*(")`)
  if (!re.test(html)) throw new Error(`The home page has no ${key} tag`)
  return html.replace(re, `$1${esc(value)}$2`)
}

export function writePages(out: string, site: string) {
  const home = readFileSync(`${out}/index.html`, 'utf8')
  const today = new Date().toISOString().slice(0, 10)
  const urls: string[] = [`${site}/`, `${site}/privacy`, `${site}/terms`]
  const seen = new Set<string>()
  for (const t of TOOLS) {
    const slug = slugOf(t)
    if (seen.has(slug)) throw new Error(`Two tools would share the address /${slug}`)
    seen.add(slug)
    const url = `${site}/${slug}`, title = `${t.name}: free, private, in your browser | StackIt`
    const cat = CATS.find((c) => c.id === t.cat)
    let html = home
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`)
    html = meta(html, 'description', describe(t))
    html = meta(html, 'og:title', title)
    html = meta(html, 'og:description', describe(t))
    html = meta(html, 'og:url', url)
    html = html.replace('</head>', `<meta name="stackit:tool" content="${t.id}">\n</head>`)
    // what search engines read first; the app replaces it the moment it starts
    html = html.replace('<div id="root"></div>', `<div id="root"><main class="wrap seo">
<h1>${esc(t.name)}</h1>
<p>${esc(describe(t))}</p>
<p>Takes ${esc(takes(t))}. Gives you ${esc(t.out)}.${cat ? ` Part of ${esc(cat.name)}: ${esc(cat.blurb)}` : ''}</p>
<p><a href="./">See all 86 StackIt tools</a></p>
</main></div>`)
    writeFileSync(`${out}/${slug}.html`, html)
    urls.push(url)
  }

  writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`)
  // the language files are data, not pages: no need for search engines to fetch 1.3 GB of them
  writeFileSync(`${out}/robots.txt`, `User-agent: *\nAllow: /\nDisallow: /models/\n\nSitemap: ${site}/sitemap.xml\n`)

  // a real "not found" page (status 404), so a mistyped address isn't counted as a copy of the home page
  let missing = home.replace(/<title>[^<]*<\/title>/, '<title>Page not found | StackIt</title>')
    .replace(/<link rel="canonical" href="[^"]*">\n?/, '')
    .replace('</head>', '<meta name="robots" content="noindex">\n</head>')
  missing = missing.replace('<div id="root"></div>', '<div id="root"><main class="wrap seo"><h1>Page not found</h1><p><a href="./">Go to the StackIt home page</a></p></main></div>')
  writeFileSync(`${out}/404.html`, missing)
  return urls.length
}
