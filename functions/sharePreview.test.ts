import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeHl, previewText, escapeHtml, injectPreview } from './sharePreview.ts'

test('normalizeHl：只認 en，其他值（含 lang 風格的 zh-TW、ja、空值）一律是繁體中文', () => {
  assert.equal(normalizeHl('en'), 'en')
  for (const v of [undefined, '', 'zh-TW', 'EN', 'ja', ['en', 'en'], null]) assert.equal(normalizeHl(v), 'zh-TW')
})

test('previewText：中文版與改動前逐字相同', () => {
  assert.deepEqual(previewText('墾丁之旅', undefined), { site: '貓掌櫃 CatKeeper', description: '分帳群組・點開進入記帳', title: '墾丁之旅｜貓掌櫃 CatKeeper' })
  assert.equal(previewText(undefined, undefined).title, '貓掌櫃 CatKeeper')
})

test('previewText：hl=en 時整組文字都是英文', () => {
  const p = previewText('Trip', 'en')
  assert.equal(p.title, 'Trip | CatKeeper')
  assert.equal(p.site, 'CatKeeper')
  assert.ok(!/[㐀-鿿]/.test(Object.values(p).join('')))
  assert.equal(previewText(undefined, 'en').title, 'CatKeeper')
})

const TEMPLATE = '<!doctype html><html lang="zh-Hant"><head><title>貓掌櫃 CatKeeper</title><script>var a="x"</script></head><body></body></html>'
const metaOf = (title: string) => `<meta property="og:title" content="${escapeHtml(title)}" />`

test('injectPreview：換標題、在 </head> 前加 og 標籤', () => {
  const out = injectPreview(TEMPLATE, { title: '墾丁之旅｜貓掌櫃', tags: metaOf('墾丁之旅'), hl: undefined })
  assert.match(out, /<title>墾丁之旅｜貓掌櫃<\/title>/)
  assert.match(out, /<meta property="og:title" content="墾丁之旅" \/>\n  <\/head>/)
  assert.ok(out.includes('<html lang="zh-Hant">'))
})

test('injectPreview：英文版把 lang 改成 en', () => {
  assert.ok(injectPreview(TEMPLATE, { title: 'x', tags: '', hl: 'en' }).includes('<html lang="en">'))
})

test('injectPreview：群組名稱含 $& $` $\' 等取代語法時照字面輸出，不會把文件塞進標題與屬性', () => {
  for (const name of ['$&', '$`', "$'", '$1', '$$', 'a$&b$`c$\'d']) {
    const out = injectPreview(TEMPLATE, { title: name, tags: metaOf(name), hl: undefined })
    assert.ok(out.includes(`<title>${escapeHtml(name)}</title>`), `標題要照字面：${name}`)
    assert.ok(out.includes(`content="${escapeHtml(name)}"`), `屬性要照字面：${name}`)
    assert.equal(out.match(/<title>/g)!.length, 1, `只有一個 <title>：${name}`)
    assert.equal(out.match(/<script>/g)!.length, 1, `腳本不能被複製：${name}`)
  }
})
