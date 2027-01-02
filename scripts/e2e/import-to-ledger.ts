// 分帳支出「導入記帳」的瀏覽器驗證（Playwright + Auth／Firestore 模擬器 + vite dev，啟動方式同 offline.ts）。
// 驗證：連結的群組才有按鈕、導入後扣自己的分攤、群組改金額與刪除後帳戶餘額跟著調整。SHOTS=資料夾 會另存手機寬度截圖。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import type { Page } from 'playwright'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_DIR ?? `${process.env.NODE_GLOBAL ?? '/opt/node22/lib/node_modules'}/playwright`) as typeof import('playwright')

const APP = process.env.APP_URL ?? 'http://localhost:5173/'
const SHOTS = process.env.SHOTS
const FS = 'http://127.0.0.1:8080'
const UID = 'import-e2e-user'
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = Math.floor(Date.now() / 1000)
const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iss: 'firebase-auth-emulator@example.com', sub: 'firebase-auth-emulator@example.com', iat: now, exp: now + 3600, uid: UID })}.`

type W = typeof window & { __dep: Record<string, string> }
const src = await (await fetch(new URL('src/config/firebase.ts', APP))).text()
const dep = (name: string) => src.match(new RegExp(`from "(/node_modules/\\.vite/deps/firebase_${name}\\.js[^"]*)"`))![1]
const DEPS = { auth: dep('auth'), firestore: dep('firestore') }

await fetch(`${FS}/emulator/v1/projects/demo-catsplit/databases/(default)/documents`, { method: 'DELETE' })
const browser = await chromium.launch()
const ctx = await browser.newContext({ locale: 'zh-TW', viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const page: Page = await ctx.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.addInitScript((d) => { (window as W).__dep = d }, DEPS)
await page.goto(APP + 'home')

const nav = (path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')) }, path)
const shot = async (name: string) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const doc_ = async (path: string) => (await (await fetch(`${FS}/v1/projects/demo-catsplit/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } })).json()) as { fields?: Record<string, Record<string, string>> }
const balance = async () => { const f = (await doc_(`users/${UID}/ledgers/default/accounts/card`)).fields?.balance; return Number(f?.integerValue ?? f?.doubleValue) }
const until = async (fn: () => Promise<boolean>, label: string) => {
  const end = Date.now() + 15000
  while (Date.now() < end) { if (await fn()) return; await page.waitForTimeout(300) }
  throw new Error(`waitFor timeout: ${label}`)
}

await page.evaluate(async (t) => {
  const { auth, db } = await import('/src/config/firebase.ts')
  const { signInWithCustomToken } = await import((window as W).__dep.auth)
  const { doc, setDoc, serverTimestamp } = await import((window as W).__dep.firestore)
  await auth.authStateReady()
  await new Promise((r) => setTimeout(r, 1500))
  await signInWithCustomToken(auth, t)
  const uid = auth.currentUser!.uid
  const { createLedger, createAccount } = await import('/src/features/ledger/data.ts')
  await createLedger(uid, { name: '我的帳本', baseCurrency: 'TWD', cashName: '現金', id: 'default' })
  await createAccount(uid, 'default', { name: '國泰 CUBE', type: 'credit', currency: 'TWD', initialBalance: 0 })
  await setDoc(doc(db, 'users', uid, 'settings', 'profile'), { nickname: 'Quinn' }, { merge: true })
  const members = [uid, 'p_a', 'p_b']
  await setDoc(doc(db, 'groups', 'g1'), { name: '東京旅行', icon: 'users', iconColor: '#000', createdBy: uid, members: [uid], memberProfiles: { [uid]: { name: 'Quinn', avatar: null } }, totalAmount: 0, totalExpenses: 0, memberExpenseCounts: {}, baseCurrency: 'TWD', createdAt: serverTimestamp() })
  await setDoc(doc(db, 'groups', 'g1', 'expenses', 'e1'), { title: '晚餐', category: 'food', currency: 'TWD', originalAmount: 3000, exchangeRate: 1, amount: 3000, payments: { [members[0]]: 3000 }, splits: { [uid]: 1000, p_a: 1000, p_b: 1000 }, splitType: 'equal', createdBy: uid, createdAt: serverTimestamp() })
  await setDoc(doc(db, 'groups', 'g1', 'expenses', 'e2'), { title: '車票', category: 'transport', currency: 'TWD', originalAmount: 600, exchangeRate: 1, amount: 600, payments: { [uid]: 600 }, splits: { [uid]: 200, p_a: 200, p_b: 200 }, splitType: 'equal', createdBy: uid, createdAt: serverTimestamp() })
}, token)
// createAccount 產生隨機 id：改成固定的 card 方便讀餘額
await page.evaluate(async () => {
  const { auth, db } = await import('/src/config/firebase.ts')
  const { collection, getDocs, doc, writeBatch } = await import((window as W).__dep.firestore)
  const { linkGroup } = await import('/src/features/ledger/groupSync.ts')
  const uid = auth.currentUser!.uid
  const col = collection(db, 'users', uid, 'ledgers', 'default', 'accounts')
  const card = (await getDocs(col)).docs.find((d) => d.data().name === '國泰 CUBE')!
  const batch = writeBatch(db)
  batch.set(doc(col, 'card'), card.data())
  batch.delete(card.ref)
  await batch.commit()
  await linkGroup(uid, { id: 'default', baseCurrency: 'TWD' }, { id: 'g1', name: '東京旅行' })
  const { setDoc, serverTimestamp } = await import((window as W).__dep.firestore)
  await setDoc(doc(db, 'users', uid, 'ledgers', 'default', 'trips', 't1'), { name: '東京', currency: 'JPY', statsMode: 'count', countInStats: true, groupId: 'g1', createdAt: serverTimestamp() })
})
await page.reload()
await page.waitForTimeout(2500)

await nav('/group/g1/expense/e1')
const button = page.getByRole('button', { name: '導入記帳' })
await button.waitFor()
await shot('1-detail')
await button.click()
await page.getByRole('dialog').locator('select').selectOption('card')
await until(() => page.getByRole('button', { name: '導入', exact: true }).isEnabled(), '導入鈕可按')
await shot('2-dialog')
await page.getByRole('button', { name: '導入', exact: true }).click()
await page.getByRole('button', { name: '已導入' }).waitFor()
await until(async () => (await balance()) === -1000, '扣 1000')
await shot('3-done')
console.log('ok: 導入後帳戶 -1000')
await page.goto(APP + 'ledger/accounts?tab=group')
await page.getByText('已導入 1 筆 · 同步 1 筆').waitFor()
await shot('7-split-count')
await page.goto(APP + 'ledger/settings?tab=group')
await page.getByText('已同步 1 筆 · 已導入 1 筆').waitFor()
await shot('8-settings-count')
console.log('ok: 兩個頁面都顯示已導入筆數')

const setShare = (share: number) => page.evaluate(async (s) => {
  const { auth, db } = await import('/src/config/firebase.ts')
  const { doc, updateDoc, deleteDoc } = await import((window as W).__dep.firestore)
  const ref = doc(db, 'groups', 'g1', 'expenses', 'e1')
  if (s === 0) return deleteDoc(ref)
  await updateDoc(ref, { amount: s * 3, originalAmount: s * 3, splits: { [auth.currentUser!.uid]: s, p_a: s, p_b: s } })
}, share)
const openLedger = async () => {
  await page.evaluate(() => localStorage.removeItem('catsplit-group-sync/import-e2e-user/default/g1'))
  await page.goto(APP + 'ledger')
}

await setShare(1200)
await openLedger()
await until(async () => (await balance()) === -1200, '改成 1200')
console.log('ok: 群組改金額，帳戶跟著變 -1200')
await page.getByText('晚餐').first().click()
await shot('4-entry')
await page.goto(APP + 'ledger/accounts?tab=trips')
await page.getByText('東京').first().waitFor()
await shot('5-trips-tab')
await page.goto(APP + 'ledger/accounts?tab=group')
await page.getByText('分帳同步').first().waitFor()
await shot('6-split-tab')

await setShare(0)
await openLedger()
await until(async () => (await balance()) === 0, '刪除後退回')
console.log('ok: 群組刪除，帳戶退回 0')

await browser.close()
console.log('PASS')
