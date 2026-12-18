// P19 2c：離線排隊寫入的待同步筆數與「重新整理後才被拒絕」的偵測。
// （檔案開頭沿用 offline.ts 的設定）P19 離線使用的瀏覽器驗證（Playwright + Firebase 模擬器 + vite dev）。執行方式見 project-notes 的 guides/offline.md。
// 驗證：離線記帳不卡住並顯示尚未同步、頁面重新載入後本機仍有資料、連線後自動同步且餘額正確、登出清掉本機快取。
// 不是用畫面操作，而是在頁面裡 import 真正的 src 模組（和 App 共用同一份 db），測的是資料層與快取行為。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import type { Page } from 'playwright'
// playwright 不是專案相依套件（雲端環境全域已裝）：先找 PLAYWRIGHT_DIR，再找全域
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_DIR ?? `${process.env.NODE_GLOBAL ?? '/opt/node22/lib/node_modules'}/playwright`) as typeof import('playwright')

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const FS = 'http://127.0.0.1:8080'
const UID = 'offline-e2e-user'
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = Math.floor(Date.now() / 1000)
// Auth 模擬器接受未簽章的 custom token
const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iss: 'firebase-auth-emulator@example.com', sub: 'firebase-auth-emulator@example.com', iat: now, exp: now + 3600, uid: UID })}.`

const serverDocs = async (path: string) => {
  const r = await fetch(`${FS}/v1/projects/demo-catsplit/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })
  return (await r.json()) as { documents?: { name: string; fields: Record<string, Record<string, string>> }[] }
}
const waitFor = async (fn: () => Promise<boolean>, label = '', ms = 15000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 300)) }
  throw new Error(`waitFor timeout: ${label}`)
}

// 頁面裡的動態 import 不認得套件名稱：從 vite 轉換後的原始碼取出預先打包的 firebase 網址（要和 App 用同一份模組）
type W = typeof window & { __dep: Record<string, string> }
const src = await (await fetch(new URL('src/config/firebase.ts', APP))).text()
const dep = (name: string) => src.match(new RegExp(`from "(/node_modules/\\.vite/deps/firebase_${name}\\.js[^"]*)"`))![1]
const DEPS = { auth: dep('auth'), firestore: dep('firestore') }

await fetch(`${FS}/emulator/v1/projects/demo-catsplit/databases/(default)/documents`, { method: 'DELETE' }) // 每次從空資料開始


await fetch(`${FS}/emulator/v1/projects/demo-catsplit/databases/(default)/documents`, { method: 'DELETE' })
const browser = await chromium.launch()
const ctx = await browser.newContext({ locale: 'en-US' })
const page: Page = await ctx.newPage()
let sawRejected = false
page.on('console', (m) => { if (/Queued write was rejected/.test(m.text())) sawRejected = true })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.addInitScript((d) => { (window as W).__dep = d }, DEPS)
await page.goto(APP + 'home')

// 登入、建立帳本（上線）
await page.evaluate(async (t) => {
  const { auth } = await import('/src/config/firebase.ts')
  const { signInWithCustomToken } = await import((window as W).__dep.auth)
  await auth.authStateReady()
  await new Promise((r) => setTimeout(r, 1500))
  await signInWithCustomToken(auth, t)
  const { createLedger } = await import('/src/features/ledger/data.ts')
  await createLedger(auth.currentUser!.uid, { name: 'e2e', baseCurrency: 'TWD', cashName: 'cash', id: 'default' })
}, token)
await page.reload()
await waitFor(async () => (await page.evaluate(() => document.body.innerText)).length > 20, '首頁')

const save = (amount: number) => page.evaluate(async (a) => {
  const { saveTransaction } = await import('/src/features/ledger/data.ts')
  const { auth } = await import('/src/config/firebase.ts')
  const data = { type: 'expense', date: '2026-12-11', amount: a, currency: 'TWD', exchangeRate: 1, baseAmount: a, accountId: 'cash', category: 'food', source: { type: 'manual' } }
  return saveTransaction(auth.currentUser!.uid, 'default', { data } as never)
}, amount)

// 1) 離線記一筆：頭像列顯示待同步筆數
await ctx.setOffline(true)
await save(100)
await waitFor(async () => /1 pending/.test(await page.evaluate(() => document.body.innerText)), '頭像列顯示 1 pending')
console.log('ok: 離線記一筆，頭像列顯示「1 pending」')

// 2) 離線再記一筆「伺服器會拒絕」的（金額為負，rules 不允許），然後重新整理：紀錄要留著
await save(-5)
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('cs_outbox_v1') ?? '[]').length)
assert.equal(stored, 2)
await ctx.setOffline(false)
await page.route(`${FS}/**`, (r) => r.abort()) // 連線但擋住 Firestore，模擬「重新整理時還沒送出」
await page.reload()
await waitFor(async () => (await page.evaluate(() => document.body.innerText)).length > 20, '重新整理後')
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cs_outbox_v1') ?? '[]').length), 2, '重新整理後紀錄還在')
console.log('ok: 重新整理後待送出紀錄還在')

// 3) 放行：排隊的寫入送出，好的被接受、壞的被拒絕，要跳提示，紀錄清空
await page.unroute(`${FS}/**`)
await waitFor(async () => sawRejected, '被拒絕的提示（reportWriteFailed 已觸發）', 60000)
await waitFor(async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('cs_outbox_v1') ?? '[]').length)) === 0, '紀錄清空')
const docs = await serverDocs(`users/${UID}/ledgers/default/transactions`)
assert.equal(docs.documents?.length, 1, '伺服器只有那筆合法的')
console.log('ok: 重新整理後才被拒絕的寫入有提示，紀錄清空，合法的那筆已同步')

await browser.close()
console.log('PASS')
