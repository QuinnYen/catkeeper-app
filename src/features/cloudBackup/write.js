// 雲端備份設定檔還原的 Firestore 讀寫：補進「現有帳本」，只新增、不覆蓋（設計見 settingsBackup.js）。
import { getDocs, collection, doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { accountsPath, categoriesPath, tripsPath, recurringPath } from '../ledger/paths.js'
import { chunk } from '../ledger/batch.js'

const readAll = async (path) => (await getDocs(collection(db, ...path))).docs.map((d) => ({ id: d.id, ...d.data() }))

// 還原當下直接讀現況（畫面上的帳本資料是輕量版，沒訂閱固定項目）
export const loadCurrentSettings = async (uid, ledgerId) => {
  const [accounts, categories, trips, recurring] = await Promise.all([accountsPath, categoriesPath, tripsPath, recurringPath].map((p) => readAll(p(uid, ledgerId))))
  return { accounts, categories, trips, recurring }
}

const strip = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k, v]) => keys.includes(k) && v !== undefined && v !== null))
const CAT = ['kind', 'key', 'name', 'order', 'budget']
const TRIP = ['name', 'currency', 'homeCurrency', 'budget', 'countInStats', 'statsMode', 'groupId']
const ACC = ['name', 'type', 'currency', 'initialBalance', 'balance', 'kind', 'archived']
const RULE = ['kind', 'name', 'accountId', 'toAccountId', 'amount', 'category', 'note', 'frequency', 'startDate', 'endDate', 'dayOfMonth', 'rate', 'enabled', 'generatedThrough']

// plan：planSettingsMerge 的結果。每批最多 400 個操作；順序類別 → 旅程 → 帳戶 → 固定項目（固定項目引用帳戶）。回傳寫入數量
export const writeSettingsMerge = async (uid, ledgerId, plan) => {
  const ops = [
    ...plan.categories.map((c) => ({ ref: doc(db, ...categoriesPath(uid, ledgerId), c.id), data: strip(c, CAT) })),
    ...plan.trips.map((t) => ({ ref: doc(db, ...tripsPath(uid, ledgerId), t.id), data: { ...strip(t, TRIP), ...(t.deletedAt != null && { deletedAt: Timestamp.fromMillis(t.deletedAt) }), createdAt: serverTimestamp() } })),
    ...plan.accounts.map((a) => ({ ref: doc(db, ...accountsPath(uid, ledgerId), a.id), data: { ...strip(a, ACC), createdAt: serverTimestamp() } })),
    ...plan.recurring.map((r) => ({ ref: doc(db, ...recurringPath(uid, ledgerId), r.id), data: { ...strip(r, RULE), createdAt: serverTimestamp() } })),
  ]
  for (const part of chunk(ops, 400)) {
    const batch = writeBatch(db)
    for (const o of part) batch.set(o.ref, o.data)
    await batch.commit()
  }
  return ops.length
}
