// 產生說明網站 public/learn/**/index.html 與 public/sitemap.xml。
// 用法：node scripts/learn/build.mjs（改完 learn.css、learn.js、任何語言檔後都要重跑，再一起提交產出的檔案）
// 版型與共用邏輯在這裡；各語言的文字在 langs/<code>.mjs；語言清單在 langs/index.mjs。
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LANGS } from './langs/index.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(HERE, '..', '..', 'public')
const SITE = 'https://catkeeper.org'

// 頁面代號 → 網址片段。所有語言共用，所以「同一頁的其他語言」永遠找得到對應網址
export const SLUGS = {
  home: '',
  travel: 'travel-split/',
  roommate: 'roommate-split/',
  currency: 'multi-currency/',
  min: 'min-transfers/',
  group: 'features/group/',
  ledger: 'features/ledger/',
  savings: 'features/savings/',
  fx: 'features/fx/',
  faq: 'faq/',
}
const PAGE_IDS = Object.keys(SLUGS)

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const read = (p) => readFileSync(p, 'utf8')
const CSS = read(join(HERE, 'learn.css')).replace(/\s*\n\s*/g, ' ').trim()
const JS_V = createHash('md5').update(readFileSync(join(PUBLIC, 'learn', 'learn.js'))).digest('hex').slice(0, 8)

// 讀 webp 的寬高（VP8 / VP8L / VP8X 三種格式），圖檔內容不用在文章裡重複填尺寸
const imgSize = (file) => {
  const b = readFileSync(join(PUBLIC, 'learn', 'img', file))
  const kind = b.toString('ascii', 12, 16)
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1] }
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
  throw new Error(`不認得的 webp 格式：${file}`)
}

const jsonld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`

const MENU_ICONS =
  '<svg class="i-menu" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><rect x="3" y="4" width="6" height="16" rx="2" fill="currentColor" stroke="none" opacity=".35"/></svg>' +
  '<svg class="i-x" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'

const live = LANGS.filter((l) => !l.soon)
const urlOf = (lang, id) => lang.prefix + SLUGS[id]

// 給語言檔用的小工具
const makeCtx = (lang, L) => {
  const c = {
    u: (id) => urlOf(lang, id),
    shot: (file, alt, cap, phone = false) => {
      const [w, h] = imgSize(file)
      return `<figure class="${phone ? 'shot phone' : 'shot'}"><img src="/learn/img/${file}" width="${w}" height="${h}" loading="lazy" alt="${alt}"><figcaption>${cap}</figcaption></figure>`
    },
    bc: (label) => `<p class="crumbs"><a href="${urlOf(lang, 'home')}">${L.ui.guideName}</a> › ${label}</p>`,
    cta: `<p><a class="cta" href="/">${L.ui.cta}</a></p>`,
  }
  // 常見問題頁：群組標題 + 一問一答，同時產生 FAQPage 結構化資料（答案純文字；要放連結的答案用 html 欄位）
  c.faqPage = ({ name, h1, groups, next }) => {
    const parts = [c.bc(name), `<h1>${h1}</h1>`]
    const qa = []
    for (const g of groups) {
      parts.push(`<h2 id="${g.id}">${g.name}</h2>`)
      for (const it of g.items) {
        parts.push(`<details class="faq"><summary>${it.q}</summary><p>${it.html ?? it.a}</p></details>`)
        qa.push({ '@type': 'Question', name: it.q, acceptedAnswer: { '@type': 'Answer', text: it.a } })
      }
    }
    parts.push(next)
    return { body: parts.join('\n'), ld: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa } }
  }
  return c
}

const navHtml = (lang, L, active) => {
  const out = [`<nav aria-label="${esc(L.ui.navLabel)}">`]
  for (const [id, label] of L.nav) {
    if (id === 'g') out.push(`<div class="g">${label}</div>`)
    else out.push(`<a class="nav" href="${urlOf(lang, id)}"${id === active ? ' aria-current="page"' : ''}>${label}</a>`)
  }
  out.push('</nav>')
  // 語言切換：同一頁的其他語言；還沒有內容的語言灰色、不能點
  const items = LANGS.map((l) => {
    if (l.soon) return `<span class="off" lang="${l.code}" title="${esc(L.ui.soon)}">${l.label}<span class="sr"> ${esc(L.ui.soon)}</span></span>`
    if (l.code === lang.code) return `<a href="${urlOf(l, active)}" lang="${l.code}" hreflang="${l.code}" data-lang="${l.code}" aria-current="true">${l.label}</a>`
    return `<a href="${urlOf(l, active)}" lang="${l.code}" hreflang="${l.code}" data-lang="${l.code}">${l.label}</a>`
  })
  out.push(`<div class="langs" role="group" aria-label="${esc(L.ui.langLabel)}">${items.join('')}</div>`)
  return out.join('\n')
}

const render = (lang, L, id, p) => {
  const url = SITE + urlOf(lang, id)
  const head = SITE + urlOf(lang, 'home')
  const isHome = id === 'home'
  const ogType = isHome ? 'website' : 'article'
  const trail = [[L.ui.crumbSite, SITE + '/'], [L.ui.guideName, head]]
  if (!isHome) trail.push([p.name, url])
  const ld = [jsonld({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
  })]
  if (p.ld) ld.push(jsonld(p.ld))
  else if (!isHome) {
    ld.push(jsonld({
      '@context': 'https://schema.org', '@type': 'Article',
      headline: p.title.split(/\s*[｜|]\s*/)[0], description: p.desc, inLanguage: lang.code,
      image: SITE + '/og-image.png', mainEntityOfPage: url,
      datePublished: L.ui.published, dateModified: L.ui.published,
      author: { '@type': 'Organization', name: L.ui.orgName, url: SITE + '/' },
      publisher: { '@type': 'Organization', name: L.ui.orgName, url: SITE + '/', logo: { '@type': 'ImageObject', url: SITE + '/icon-512.png' } },
    }))
  }
  const alternates = live.map((l) => `<link rel="alternate" hreflang="${l.code}" href="${SITE + urlOf(l, id)}">`)
  alternates.push(`<link rel="alternate" hreflang="x-default" href="${SITE + urlOf(live[0], id)}">`)
  const otherLocales = live.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${l.ogLocale}">`)
  // 預設語言的說明首頁才依瀏覽器語言導向（learn.js），其他頁一律不導
  const auto = isHome && lang === live[0] ? ' data-autolang' : ''

  return `<!doctype html>
<html lang="${lang.code}" data-home="${urlOf(lang, 'home')}"${auto}>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#1b2a41">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.desc)}">
<link rel="canonical" href="${url}">
${alternates.join('\n')}
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(L.ui.siteName)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${lang.ogLocale}">
${otherLocales.join('\n')}
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${SITE}/og-image.png">
<style>${CSS}</style>
<script src="/learn/learn.js?v=${JS_V}" defer></script>
${ld.join('\n')}
</head>
<body>
<a class="skip" href="#main">${L.ui.skip}</a>
<input type="checkbox" id="menu" role="switch" aria-controls="side" aria-label="${esc(L.ui.menuCheckbox)}">
<header class="topbar"><label class="menu-btn" for="menu"><span class="sr">${L.ui.menuToggle}</span>${MENU_ICONS}</label><a class="top-brand" href="${urlOf(lang, 'home')}" aria-label="${esc(L.ui.backHome)}"><img src="/learn/img/logo.webp" width="32" height="32" alt=""><b>${L.ui.topTitle}</b></a></header>
<label class="scrim" for="menu" aria-hidden="true"></label>
<div class="layout">
<aside class="side" id="side">
<a class="brand" href="${urlOf(lang, 'home')}" aria-label="${esc(L.ui.backHome)}"><img src="/learn/img/logo.webp" width="40" height="40" alt=""><span><b>${L.ui.brandName}</b><small>${L.ui.brandSub}</small></span></a>
${navHtml(lang, L, id)}
</aside>
<main class="main" id="main">
<div class="content">
${p.body}
</div>
<footer class="foot">
<a href="/privacy.html">${L.ui.footer.privacy}</a><a href="/terms.html">${L.ui.footer.terms}</a><a href="/">${L.ui.footer.app}</a>
<p>${L.ui.footBrand}</p>
</footer>
</main>
</div>
</body>
</html>
`
}

const writePage = (lang, id, html) => {
  const full = join(PUBLIC, urlOf(lang, id), 'index.html')
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, html)
  console.log('wrote', full.replace(PUBLIC, 'public'))
}

for (const lang of live) {
  const L = (await lang.load()).default
  const c = makeCtx(lang, L)
  const pages = L.pages(c)
  const missing = PAGE_IDS.filter((id) => !pages[id])
  if (missing.length) throw new Error(`${lang.code} 缺少頁面：${missing.join(', ')}`)
  const navIds = new Set(L.nav.map(([id]) => id))
  for (const id of PAGE_IDS) if (!navIds.has(id)) throw new Error(`${lang.code} 的目錄沒有 ${id}`)
  for (const id of PAGE_IDS) writePage(lang, id, render(lang, L, id, pages[id]))
}

// sitemap：站內其他頁照舊，說明網站每頁附上各語言版本
const sitemapUrls = [`${SITE}/`, `${SITE}/terms.html`, `${SITE}/privacy.html`]
const entries = sitemapUrls.map((u) => `  <url><loc>${u}</loc></url>`)
for (const id of PAGE_IDS) {
  for (const l of live) {
    const links = live.map((a) => `<xhtml:link rel="alternate" hreflang="${a.code}" href="${SITE + urlOf(a, id)}"/>`).join('')
    entries.push(`  <url><loc>${SITE + urlOf(l, id)}</loc>${links}</url>`)
  }
}
writeFileSync(
  join(PUBLIC, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`,
)
console.log('wrote public/sitemap.xml')
