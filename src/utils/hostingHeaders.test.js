// firebase.json 的快取標頭：每個會回傳 index.html 的網址（App.jsx 的路由）都必須有「no-cache」規則，
// 且不能和 /assets/**（長期快取）重疊。漏掉的話，部署後瀏覽器最多一小時內還會拿到舊的 HTML 和舊的 JS。
// 新增路由時，記得把網址加進 firebase.json 的 hosting.headers。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROUTE_PATTERNS } from '../routes.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const headers = JSON.parse(read('../../firebase.json')).hosting.headers
const cacheValue = (h) => h.headers.find((x) => x.key === 'Cache-Control')?.value

// 只支援 ** 與 *（本專案用到的 glob）
const globToRegExp = (glob) =>
  new RegExp('^' + glob.split('**').map((part) => part.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$')
// 快取規則（有 Cache-Control 的）；全站的安全標頭規則（source: '**'）另外測
const rulesFor = (path) => headers.filter((h) => cacheValue(h) !== undefined && globToRegExp(h.source).test(path))

test('每個路由（routes.js 的 ROUTE_PATTERNS）都有 no-cache 規則（不會被快取成舊的 index.html）', () => {
  // 路由表在 routes.js 的 ROUTE_PATTERNS（App.jsx 只引用）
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
  assert.match(cacheValue(rules[0]), /immutable/)
})

test('/index.html 與 /sw.js 不快取', () => {
  for (const p of ['/index.html', '/sw.js']) assert.ok(rulesFor(p).some((h) => /no-store/.test(cacheValue(h) ?? '')), p)
})

test('全站安全標頭：nosniff、Referrer-Policy、Permissions-Policy，而且不碰快取', () => {
  const rule = headers.find((h) => h.source === '**')
  assert.ok(rule, '要有 source 為 ** 的安全標頭規則')
  const value = (key) => rule.headers.find((x) => x.key === key)?.value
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
