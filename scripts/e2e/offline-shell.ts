// P19 2a 的瀏覽器驗證：離線外殼（Service Worker）。需要先 build，並用 vite preview 提供 dist（預設 http://localhost:4173/）。
// 驗證：安裝後預快取完成 → 離線「關掉重開」（新分頁開深層網址）App 仍能起來 → 新版部署後出現等待中的新版、
// 按更新接手後舊快取被刪、仍可離線 → 說明網站與 .well-known 不被攔截。
// 版本更新用改 dist/sw-app.js 的版本號模擬（執行完會還原）。執行方式見 project-notes 的 guides/offline.md。
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_DIR ?? `${process.env.NODE_GLOBAL ?? '/opt/node22/lib/node_modules'}/playwright`) as typeof import('playwright')

const APP = process.env.APP_URL ?? 'http://localhost:4173/'
const SW_FILE = new URL('../../dist/sw-app.js', import.meta.url)
const original = readFileSync(SW_FILE, 'utf8')
const waitFor = async (fn: () => Promise<boolean>, what: string, ms = 20000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 250)) }
  throw new Error(`timeout: ${what}`)
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ serviceWorkers: 'allow' })
// 手動開啟離線外殼（一般瀏覽器預設不啟用，見 src/utils/swRegister.ts）
await ctx.addInitScript(() => { try { localStorage.setItem('cs_offline_shell', '1') } catch { /* */ } })
const cacheNames = (p: import('playwright').Page) => p.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('catkeeper-shell-')))
const hasApp = (p: import('playwright').Page) => p.evaluate(() => (document.getElementById('root')?.children.length ?? 0) > 0 && document.body.innerText.length > 0)

try {
  const page = await ctx.newPage()
  await page.goto(APP)
  // 1) 註冊並安裝：預快取完成、接管頁面
  await waitFor(async () => (await cacheNames(page)).length === 1, '預快取建立')
  const [cache1] = await cacheNames(page)
  const cached = await page.evaluate(async (n) => (await (await caches.open(n)).keys()).length, cache1)
  assert.ok(cached > 100, `預快取檔數 ${cached}`)
  await waitFor(() => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.active?.state === 'activated')), 'activated')
  console.log('ok: 安裝完成，預快取', cached, '個檔案', cache1)

  // 2) 離線關掉重開：新分頁直接開深層網址
  await page.close()
  await ctx.setOffline(true)
  const p2 = await ctx.newPage()
  await p2.goto(new URL('/split', APP).toString())
  await waitFor(() => hasApp(p2), '離線重開後 App 起來')
  console.log('ok: 離線關掉重開（/split）App 起來了')
  // 沒登入、離線：登入頁不放登入按鈕，只說明需要網路
  const loginText = await p2.evaluate(() => document.body.innerText)
  assert.ok(/offline|離線/i.test(loginText) && !/Sign in with LINE|使用 LINE 登入/.test(loginText), '離線登入頁')
  console.log('ok: 離線的登入頁只顯示需要網路的說明')
  // 已登入過（有快取的使用者）、離線重開：直接進 App，頭像列顯示離線，沒有最上方橫幅
  await p2.evaluate(() => localStorage.setItem('catsplit_user', JSON.stringify({ uid: 'u_e2e', name: 'E2E', avatar: null })))
  await p2.goto(new URL('/home', APP).toString())
  await waitFor(() => p2.evaluate(() => /\[(Offline|離線模式)\]/.test(document.body.innerText)), '頭像列顯示離線')
  assert.equal(await p2.evaluate(() => document.querySelectorAll('[role="status"]').length > 0 && [...document.querySelectorAll('[role="status"]')].some((e) => (e as HTMLElement).style.top === '0px')), false, '有頭像列時不該有頂端橫幅')
  const bg = await p2.evaluate(() => ({ off: document.documentElement.hasAttribute('data-offline'), head: getComputedStyle(document.querySelector('.cs-header')!).backgroundColor, want: (() => { const d = document.createElement('div'); d.style.background = 'var(--cs-rc-head-offline)'; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c })() }))
  assert.ok(bg.off && bg.head === bg.want, `離線時頂部列要變成離線色：${JSON.stringify(bg)}`)
  console.log('ok: 已登入過離線重開，頭像列顯示離線、頂部列變色、沒有頂端橫幅')
  await p2.evaluate(() => localStorage.removeItem('catsplit_user'))
  const p3 = await ctx.newPage()
  await p3.goto(new URL('/ledger/accounts', APP).toString())
  await waitFor(() => hasApp(p3), '離線深層路徑')
  console.log('ok: 離線深層路徑也行')

  // 3) 不攔截：說明網站離線時要失敗（不能回外殼冒充）
  const learn = await p3.goto(new URL('/learn/', APP).toString()).catch(() => null)
  assert.equal(learn, null, '離線時 /learn/ 應該打不開（不攔截、不回外殼冒充）')
  console.log('ok: /learn/ 不被攔截')
  await p3.close(); await p2.close()
  await ctx.setOffline(false)

  // 4) 新版：改版本號，請瀏覽器檢查更新 → 出現等待中的新版（不自動接管）
  writeFileSync(SW_FILE, original.replace(/const VERSION = '[0-9a-f]+'/, "const VERSION = 'ffffffff'"))
  const p4 = await ctx.newPage()
  await p4.goto(APP)
  await waitFor(() => p4.evaluate(() => navigator.serviceWorker.controller !== null), '被接管')
  await p4.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()))
  await waitFor(() => p4.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.waiting?.state === 'installed')), '新版等待中')
  assert.deepEqual((await cacheNames(p4)).sort(), [cache1, 'catkeeper-shell-ffffffff'].sort(), '新舊快取並存，舊版還能用')
  console.log('ok: 新版安裝完成但沒有自動接管（等使用者按更新）')

  // 5) 按「立即更新」（SKIP_WAITING）：接手後舊快取被刪，離線仍可重開
  await p4.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.waiting!.postMessage({ type: 'SKIP_WAITING' })))
  await waitFor(async () => (await cacheNames(p4)).join() === 'catkeeper-shell-ffffffff', '舊快取被清掉')
  await p4.close()
  await ctx.setOffline(true)
  const p5 = await ctx.newPage()
  await p5.goto(new URL('/split', APP).toString())
  await waitFor(() => hasApp(p5), '更新後離線重開')
  console.log('ok: 更新接手後舊快取已刪，離線仍可重開')
  console.log('PASS')
} finally {
  writeFileSync(SW_FILE, original)
  await browser.close()
}
