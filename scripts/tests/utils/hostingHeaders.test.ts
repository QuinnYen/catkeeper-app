// firebase.json 的快取標頭：每個會回傳 index.html 的網址（App.tsx 的路由）都必須有「no-cache」規則，
// 且不能和 /assets/**（長期快取）重疊。漏掉的話，部署後瀏覽器最多一小時內還會拿到舊的 HTML 和舊的 JS。
// 新增路由時，記得把網址加進 firebase.json 的 hosting.headers。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROUTE_PATTERNS } from '../../../src/routes.ts'
import { buildCsp, CSP_HEADER_NAME } from '../../../functions/csp.ts'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
type HeaderRule = { source: string; headers: { key: string; value: string }[] }
const headers: HeaderRule[] = JSON.parse(read('../../../firebase.json')).hosting.headers
const cacheValue = (h: HeaderRule) => h.headers.find((x) => x.key === 'Cache-Control')?.value

// 只支援 ** 與 *（本專案用到的 glob）
const globToRegExp = (glob: string) =>
  new RegExp('^' + glob.split('**').map((part) => part.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$')
// 快取規則（有 Cache-Control 的）；全站的安全標頭規則（source: '**'）另外測
const rulesFor = (path: string) => headers.filter((h) => cacheValue(h) !== undefined && globToRegExp(h.source).test(path))

test('每個路由（routes.ts 的 ROUTE_PATTERNS）都有 no-cache 規則（不會被快取成舊的 index.html）', () => {
  // 路由表在 routes.ts 的 ROUTE_PATTERNS（App.tsx 只引用）
  const routes = Object.values(ROUTE_PATTERNS)
  assert.ok(routes.length > 15, '應該讀到所有路由')
  for (const route of routes) {
    const sample = route.replace(/\/\*$/, '/x').replace(/:[A-Za-z]+/g, 'x')
    const values = rulesFor(sample).map(cacheValue)
    assert.ok(values.some((v) => /no-cache|no-store/.test(v ?? '')), `${route}（例 ${sample}）沒有 no-cache 規則，請加進 firebase.json`)
    assert.ok(!values.some((v) => /immutable|max-age/.test(v ?? '')), `${route} 不能被長期快取的規則匹配`)
  }
})

test('/assets/** 維持長期快取，而且不和 no-cache 規則重疊', () => {
  const rules = rulesFor('/assets/index-abc123.js')
  assert.equal(rules.length, 1, '只該有一條規則匹配 /assets/')
  assert.match(cacheValue(rules[0]) as never, /immutable/)
})

test('/flags/** 國旗圖檔長期快取（網址帶 ?v=，換圖時更新 FLAG_VERSION）', () => {
  const rules = rulesFor('/flags/tw.svg')
  assert.ok(rules.some((h) => /immutable/.test(cacheValue(h) ?? '')))
  assert.ok(!rules.some((h) => /no-cache|no-store/.test(cacheValue(h) ?? '')))
})

test('/index.html、/sw.js、/sw-app.js 不快取', () => {
  for (const p of ['/index.html', '/sw.js', '/sw-app.js']) assert.ok(rulesFor(p).some((h) => /no-store/.test(cacheValue(h) ?? '')), p)
})

test('全站安全標頭：nosniff、Referrer-Policy、Permissions-Policy，而且不碰快取', () => {
  const rule = headers.find((h) => h.source === '**')
  assert.ok(rule, '要有 source 為 ** 的安全標頭規則')
  const value = (key: string) => rule.headers.find((x) => x.key === key)?.value
  assert.equal(value('X-Content-Type-Options'), 'nosniff')
  // 不能比 strict-origin-when-cross-origin 更嚴：Firebase 網頁 API 金鑰靠 HTTP referrer（來源）限制網域，no-referrer 會讓它失效
  assert.equal(value('Referrer-Policy'), 'strict-origin-when-cross-origin')
  assert.match(value('Permissions-Policy') ?? '', /geolocation=\(\)/)
  assert.equal(value('Cache-Control'), undefined, '安全標頭規則不放快取，避免蓋掉各路由的快取設定')
})

test('全站規則不加 X-Frame-Options：Firebase Auth 的 /__/auth/iframe 由同一個 Hosting 提供，會被 authDomain 的另一個網域嵌入', () => {
  for (const h of headers) {
    for (const x of h.headers) assert.ok(!/^x-frame-options$/i.test(x.key), `${h.source} 不能設 X-Frame-Options`)
  }
})

// ---------- CSP ----------
const headerOf = (h: HeaderRule, key: string) => h.headers.find((x) => x.key === key)?.value

test('每個 App 路由（會回傳 index.html 的網址）都帶 CSP 標頭，內容和 functions/csp.ts 的政策一致', () => {
  const expected = buildCsp()
  for (const route of Object.values(ROUTE_PATTERNS)) {
    const sample = route.replace(/\/\*$/, '/x').replace(/:[A-Za-z]+/g, 'x')
    const values = headers.filter((h) => globToRegExp(h.source).test(sample)).map((h) => headerOf(h, CSP_HEADER_NAME)).filter(Boolean)
    assert.ok(values.length >= 1, `${route}（例 ${sample}）沒有 ${CSP_HEADER_NAME}，請加進 firebase.json`)
    assert.ok(values.every((v) => v === expected), `${route} 的 CSP 和 functions/csp.ts 不一致`)
  }
  assert.ok(headers.some((h) => h.source === '/index.html' && headerOf(h, CSP_HEADER_NAME) === expected), '/index.html 也要帶')
})

test('CSP 不能套到 /__/（Firebase Auth 的 iframe 與 handler 頁面由同一個 Hosting 提供，政策會讓它壞掉）、也不放全站規則', () => {
  for (const h of headers) {
    const csp = headerOf(h, CSP_HEADER_NAME) ?? headerOf(h, 'Content-Security-Policy')
    if (!csp) continue
    assert.notEqual(h.source, '**', 'CSP 不能放在全站規則')
    assert.ok(!globToRegExp(h.source).test('/__/auth/iframe'), `${h.source} 會套到 /__/auth/iframe`)
    assert.ok(!/\.(js|css|webp|png)$/.test(h.source), `${h.source} 不是文件，不需要 CSP`)
  }
})

test('/boot.js、/boot.css 長期快取（網址帶內容雜湊，見 vite.config.js 的 bootAssets）', () => {
  for (const p of ['/boot.js', '/boot.css']) {
    const rules = headers.filter((h) => globToRegExp(h.source).test(p))
    assert.equal(rules.filter((h) => cacheValue(h) !== undefined).length, 1, `${p} 只該有一條快取規則`)
    assert.match(cacheValue(rules.find((h) => cacheValue(h) !== undefined) as never) as never, /immutable/)
  }
})

test('index.html 沒有內嵌腳本與樣式（CSP 不放行 unsafe-inline）；引用的 boot 檔案存在', () => {
  const html = read('../../../index.html')
  const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)].filter((m) => !/application\/ld\+json/.test(m[1]))
  assert.equal(inlineScripts.length, 0, '不能有內嵌的 <script>（JSON-LD 資料區塊除外）')
  assert.ok(!/<style[\s>]/.test(html), '不能有內嵌的 <style>')
  assert.match(html, /<script src="\/boot\.js"><\/script>/)
  assert.match(html, /<link rel="stylesheet" href="\/boot\.css" \/>/)
  for (const f of ['boot.js', 'boot.css']) assert.ok(read(`../../../public/${f}`).length > 0)
})

// ---------- P20：Google Play（TWA）需要的 /.well-known/assetlinks.json ----------
test('assetlinks.json 能被 Hosting 直接提供：不被 ignore 規則擋掉、Content-Type 為 JSON、結構正確', () => {
  const hosting = JSON.parse(read('../../../firebase.json')).hosting
  // 以前 ignore 有 **/.*，會把 .well-known 整個擋掉（Hosting 不會部署），上架驗證就會失敗
  for (const pattern of hosting.ignore as string[]) {
    assert.ok(!globToRegExp(pattern).test('/.well-known/assetlinks.json'.slice(1)) && !globToRegExp(pattern).test('.well-known/assetlinks.json'), `ignore 規則 ${pattern} 會擋掉 .well-known`)
  }
  const rule = headers.find((h) => globToRegExp(h.source).test('/.well-known/assetlinks.json') && headerOf(h, 'Content-Type'))
  assert.match(headerOf(rule as HeaderRule, 'Content-Type') ?? '', /^application\/json/)
  assert.ok(!(rule as HeaderRule).headers.some((x) => /^content-security-policy/i.test(x.key)))
  const links = JSON.parse(read('../../../public/.well-known/assetlinks.json'))
  assert.equal(links[0].relation[0], 'delegate_permission/common.handle_all_urls')
  assert.equal(links[0].target.namespace, 'android_app')
  assert.ok(Array.isArray(links[0].target.sha256_cert_fingerprints) && links[0].target.sha256_cert_fingerprints.length >= 1)
})

test('manifest：TWA／安裝需要的欄位（id、start_url、scope、standalone、maskable 圖示）', () => {
  const m = JSON.parse(read('../../../public/manifest.webmanifest'))
  assert.equal(m.id, '/')
  assert.equal(m.start_url, '/')
  assert.equal(m.scope, '/')
  assert.equal(m.display, 'standalone')
  assert.ok(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable'))
  assert.ok(m.icons.some((i: { sizes: string }) => i.sizes === '512x512'))
  // PWABuilder 打包 Android 時從這裡帶入套件名稱與方向（與 assetlinks.json 的 package_name 一致）
  assert.equal(m.related_applications[0].id, 'org.catkeeper.app')
  assert.equal(m.prefer_related_applications, false)
  assert.equal(m.orientation, 'any')
})
