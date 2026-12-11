// P19 離線使用的瀏覽器驗證（Playwright + Firebase 模擬器 + vite dev）。執行方式見 project-notes 的 guides/offline.md。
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
const waitFor = async (fn: () => Promise<boolean>, ms = 15000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 300)) }
  throw new Error('waitFor timeout')
}

// 頁面裡的動態 import 不認得套件名稱：從 vite 轉換後的原始碼取出預先打包的 firebase 網址（要和 App 用同一份模組）
type W = typeof window & { __dep: Record<string, string> }
const src = await (await fetch(new URL('src/config/firebase.ts', APP))).text()
const dep = (name: string) => src.match(new RegExp(`from "(/node_modules/\\.vite/deps/firebase_${name}\\.js[^"]*)"`))![1]
const DEPS = { auth: dep('auth'), firestore: dep('firestore') }

await fetch(`${FS}/emulator/v1/projects/demo-catsplit/databases/(default)/documents`, { method: 'DELETE' }) // 每次從空資料開始

const browser = await chromium.launch()
const ctx = await browser.newContext()
const page: Page = await ctx.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.addInitScript((d) => { (window as W).__dep = d }, DEPS)
await page.goto(APP)

// 1) 登入並建立帳本（上線）
await page.evaluate(async (t) => {
  const { auth } = await import('/src/config/firebase.ts')
  const { signInWithCustomToken } = await import((window as W).__dep.auth)
  await auth.authStateReady()
  await new Promise((r) => setTimeout(r, 1500)) // 等 App 自己的匿名登入跑完，免得它蓋掉我們的登入
  await signInWithCustomToken(auth, t)
  const { createLedger } = await import('/src/features/ledger/data.ts')
  if (auth.currentUser!.uid !== 'offline-e2e-user') throw new Error('登入的 uid 不對：' + auth.currentUser!.uid)
  await createLedger(auth.currentUser!.uid, { name: 'e2e', baseCurrency: 'TWD', cashName: 'cash', id: 'default' })
}, token)
console.log('ok: 上線建立帳本')

// 2) 離線記一筆：必須很快完成（不等伺服器）
await ctx.setOffline(true)
const t0 = Date.now()
const savedId = await page.evaluate(async () => {
  const { saveTransaction } = await import('/src/features/ledger/data.ts')
  const { auth } = await import('/src/config/firebase.ts')
  const data = { type: 'expense', date: '2026-12-11', amount: 100, currency: 'TWD', exchangeRate: 1, baseAmount: 100, accountId: 'cash', category: 'food', source: { type: 'manual' } }
  return Promise.race([
    saveTransaction(auth.currentUser!.uid, 'default', { data } as never),
    new Promise<string>((_, rej) => setTimeout(() => rej(new Error('離線記帳卡住')), 4000)),
  ])
})
assert.ok(Date.now() - t0 < 4000)
console.log('ok: 離線記帳立即完成', savedId)
assert.equal((await serverDocs(`users/${UID}/ledgers/default/transactions`)).documents?.length ?? 0, 0, '離線時伺服器不該有這筆')

// 3) 本機看得到，且標為尚未同步
const pending = await page.evaluate(async (id) => {
  const { getDocFromCache, doc } = await import((window as W).__dep.firestore)
  const { db, auth } = await import('/src/config/firebase.ts')
  const s = await getDocFromCache(doc(db, 'users', auth.currentUser!.uid, 'ledgers', 'default', 'transactions', id))
  return { exists: s.exists(), pending: s.metadata.hasPendingWrites }
}, savedId)
assert.deepEqual(pending, { exists: true, pending: true })
console.log('ok: 本機有資料且為尚未同步')

// 4) 連線但擋住 Firestore，重新載入：快取要還在（落地快取）
await ctx.setOffline(false)
await page.route(`${FS}/**`, (r) => r.abort())
await page.reload()
const afterReload = await page.evaluate(async (id) => {
  const { getDocFromCache, doc } = await import((window as W).__dep.firestore)
  const { db } = await import('/src/config/firebase.ts')
  const { auth } = await import('/src/config/firebase.ts')
  await auth.authStateReady()
  const s = await getDocFromCache(doc(db, 'users', auth.currentUser!.uid, 'ledgers', 'default', 'transactions', id))
  return { exists: s.exists(), pending: s.metadata.hasPendingWrites }
}, savedId)
assert.deepEqual(afterReload, { exists: true, pending: true })
console.log('ok: 重新載入後本機仍有資料，排隊的寫入還在')

// 5) 放行：自動同步到伺服器，餘額正確
await page.unroute(`${FS}/**`)
await waitFor(async () => (await serverDocs(`users/${UID}/ledgers/default/transactions`)).documents?.length === 1)
await waitFor(async () => {
  const a = await serverDocs(`users/${UID}/ledgers/default/accounts`)
  const f = a.documents?.[0]?.fields.balance
  return Number(f?.integerValue ?? f?.doubleValue) === -100
})
console.log('ok: 連線後自動同步，餘額 -100')

// 6) 登出清除本機快取
await page.evaluate(async () => {
  const { signOut } = await import((window as W).__dep.auth)
  const { auth, wipeLocalCache } = await import('/src/config/firebase.ts')
  await signOut(auth)
  void wipeLocalCache()
})
await page.waitForLoadState('load')
await new Promise((r) => setTimeout(r, 1500))
const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => n.startsWith('firestore/')))
// 重新載入後 App 又會建立一個空的 firestore 資料庫；重點是裡面不能有帳目
const leftover = await page.evaluate(async () => {
  const { getDocsFromCache, collection } = await import((window as W).__dep.firestore)
  const { db } = await import('/src/config/firebase.ts')
  try { return (await getDocsFromCache(collection(db, 'users', 'offline-e2e-user', 'ledgers', 'default', 'transactions'))).size } catch { return 0 }
})
assert.equal(leftover, 0)
console.log('ok: 登出後本機快取已清除', dbs)

await browser.close()
console.log('PASS')
