import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectPrecache, precacheVersion, renderSw } from '../../build/swPrecache.ts'

test('預快取清單：App 本體要有，說明網站與驗證檔、Service Worker 自己不要', () => {
  const urls = selectPrecache(['index.html', 'assets/index-abc.js', 'assets/index-abc.js.map', 'boot.js', 'flags/tw.svg', 'flags/LICENSE', 'learn/index.html', 'learn/img/a.webp', '.well-known/assetlinks.json', 'sw.js', 'sw-app.js', 'privacy.html', 'terms.html', 'google6e37.html', 'robots.txt', 'sitemap.xml', 'manifest.webmanifest'])
  assert.deepEqual(urls, ['/assets/index-abc.js', '/boot.js', '/flags/tw.svg', '/index.html', '/manifest.webmanifest'])
})

test('版本號：和檔案順序無關；任何檔案內容或清單變了就變', () => {
  const a = [{ path: '/a', hash: '1' }, { path: '/b', hash: '2' }]
  assert.equal(precacheVersion(a), precacheVersion([...a].reverse()))
  assert.notEqual(precacheVersion(a), precacheVersion([{ path: '/a', hash: '1' }, { path: '/b', hash: '3' }]))
  assert.notEqual(precacheVersion(a), precacheVersion([...a, { path: '/c', hash: '1' }]))
  assert.match(precacheVersion(a), /^[0-9a-f]{8}$/)
})

test('renderSw 換掉占位符；範本缺占位符就丟錯', () => {
  const tpl = "// __SW_VERSION__ 說明文字\nconst VERSION = '__SW_VERSION__'\nconst PRECACHE = __PRECACHE_URLS__\n"
  const out = renderSw(tpl, 'abc12345', ['/x'])
  assert.match(out, /const VERSION = 'abc12345'/)
  assert.match(out, /const PRECACHE = \["\/x"\]/)
  assert.throws(() => renderSw('const VERSION = 1', 'v', []), /占位符/)
})
