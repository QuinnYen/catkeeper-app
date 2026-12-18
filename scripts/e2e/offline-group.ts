// P19 2f-1：分帳群組離線新增支出（用真正的新增頁面操作）。離線新增 → 群組頁顯示該筆與「尚未同步」→ 連線後伺服器有帳目、群組彙總正確。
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
  const { db } = await import('/src/config/firebase.ts')
  const { doc, setDoc, serverTimestamp } = await import((window as W).__dep.firestore)
  await setDoc(doc(db, 'groups', 'g1'), { name: 'G', icon: 'users', iconColor: '#000', createdBy: auth.currentUser!.uid, members: [auth.currentUser!.uid], memberProfiles: { [auth.currentUser!.uid]: { name: 'Dev Test User', avatar: null } }, totalAmount: 0, totalExpenses: 0, memberExpenseCounts: {}, baseCurrency: 'TWD', createdAt: serverTimestamp() })
}, token)
await page.reload()
await waitFor(async () => (await page.evaluate(() => document.body.innerText)).length > 20, '首頁')


// 進群組頁（上線，讓群組資料進快取）
await page.evaluate(() => { history.pushState({}, '', '/group/g1'); dispatchEvent(new PopStateEvent('popstate')) })
await waitFor(async () => /No expenses|Add|G/.test(await page.evaluate(() => document.body.innerText)), '群組頁')
await page.waitForTimeout(2000)

// 先上線進一次新增頁（dev 的分頁是延遲載入；正式版由 Service Worker 預快取），再回群組頁
await page.evaluate(() => { history.pushState({}, '', '/group/g1/add'); dispatchEvent(new PopStateEvent('popstate')) })
await waitFor(async () => (await page.locator('input[type=number]').count()) > 0, '新增頁（上線）')
await page.evaluate(() => { history.pushState({}, '', '/group/g1'); dispatchEvent(new PopStateEvent('popstate')) })
await page.waitForTimeout(1500)

// 離線：站內導覽到新增頁，填寫並送出（不重新載入頁面）
await ctx.setOffline(true)
await page.evaluate(() => { history.pushState({}, '', '/group/g1/add'); dispatchEvent(new PopStateEvent('popstate')) })
await waitFor(async () => (await page.locator('input[type=number]').count()) > 0, '新增頁（離線可進入）')
assert.ok(!/needs a network|need.*network/i.test(await page.evaluate(() => document.body.innerText)), '離線不該擋住新增頁')
await page.locator('input[type=text]').first().fill('offline lunch')
await page.locator('input[type=number]').first().fill('120')
await page.getByRole('button', { name: 'Add', exact: true }).click()
await waitFor(async () => /\/group\/g1$/.test(new URL(page.url()).pathname), '送出後回到群組頁')
await waitFor(async () => /offline lunch/.test(await page.evaluate(() => document.body.innerText)) && /Not synced|pending|尚未同步/i.test(await page.evaluate(() => document.body.innerText)), '群組頁顯示該筆與尚未同步')
console.log('ok: 離線新增支出：不卡住，群組頁顯示該筆與「尚未同步」')

// 連線：同步完成，標記消失，伺服器有帳目、彙總正確
await ctx.setOffline(false)
await waitFor(async () => ((await serverDocs('groups/g1/expenses')).documents?.length ?? 0) === 1, '伺服器有帳目', 30000)
await waitFor(async () => !/Not synced|尚未同步/.test(await page.evaluate(() => document.body.innerText)), '尚未同步標記消失', 30000)
const g = await (await fetch(`${FS}/v1/projects/demo-catsplit/databases/(default)/documents/groups/g1`, { headers: { Authorization: 'Bearer owner' } })).json() as { fields: Record<string, Record<string, string>> }
assert.equal(Number(g.fields.totalAmount.integerValue ?? g.fields.totalAmount.doubleValue), 120, '群組彙總 totalAmount')
console.log('ok: 連線後同步，標記消失，群組彙總 = 120')

await browser.close()
console.log('PASS')
