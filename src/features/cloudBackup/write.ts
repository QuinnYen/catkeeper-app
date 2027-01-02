// 雲端備份設定檔還原的 Firestore 讀寫：補進「現有帳本」，只新增、不覆蓋（設計見 settingsBackup.ts）。
import { getDocs, getDoc, collection, doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { accountsPath, categoriesPath, tripsPath, recurringPath } from '../ledger/paths.ts'
import { chunk } from '../ledger/batch.ts'
import { fxSettingsPath } from '../fx/paths.ts'
import { backfillSavedAmount } from '../../utils/savingsData.ts'
import { goalSavedAmount } from './settingsBackup.ts'
import type { Uid } from '../../types/group.ts'
import type { Account, CategoryDoc, LedgerRecurringRule, Trip } from '../../types/ledger.ts'
import type { SavingsEntry, SavingsGoal } from '../../types/savings.ts'
import type { CurrentSettings } from './settingsBackup.ts'
import type { FsPath } from '../ledger/paths.ts'
import type { planSettingsMerge } from './settingsBackup.ts'

const readAll = async <T>(path: FsPath) => (await getDocs(collection(db, ...path))).docs.map((d) => ({ id: d.id, ...d.data() }) as T)

// 還原當下直接讀現況（畫面上的帳本資料是輕量版，沒訂閱固定項目）
export const loadCurrentSettings = async (uid: Uid, ledgerId: string): Promise<CurrentSettings> => {
  const [accounts, categories, trips, recurring, fx, spendMethods, goals] = await Promise.all([
    readAll<Account>(accountsPath(uid, ledgerId)),
    readAll<CategoryDoc>(categoriesPath(uid, ledgerId)),
    readAll<Trip>(tripsPath(uid, ledgerId)),
    readAll<LedgerRecurringRule>(recurringPath(uid, ledgerId)),
    getDoc(doc(db, ...fxSettingsPath(uid))),
    readAll<{ id: string; name?: string; type?: string }>(spendMethodsPath(uid)),
    readAll<SavingsGoal>(goalsPath(uid)),
  ])
  const savingsGoals = await Promise.all(goals.map(async (g) => ({ ...g, entries: await readAll<SavingsEntry>(entriesPath(uid, g.id)) })))
  return { accounts, categories, trips, recurring, fx: fx.exists() ? (fx.data() as Record<string, unknown>) : null, spendMethods, savingsGoals }
}

const spendMethodsPath = (uid: Uid): FsPath => ['users', uid, 'spendMethods']
const goalsPath = (uid: Uid): FsPath => ['users', uid, 'savingsGoals']
const entriesPath = (uid: Uid, goalId: string): FsPath => ['users', uid, 'savingsGoals', goalId, 'entries']
// 備份裡的時間（毫秒）→ Timestamp；沒有就用現在
const stamp = (v: number | null | undefined) => (typeof v === 'number' ? Timestamp.fromMillis(v) : serverTimestamp())

const strip = (o: object, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k, v]) => keys.includes(k) && v !== undefined && v !== null))
const CAT = ['kind', 'key', 'name', 'order', 'budget', 'icon']
const TRIP = ['name', 'currency', 'homeCurrency', 'budget', 'countInStats', 'statsMode', 'groupId', 'ended']
const ACC = ['name', 'type', 'currency', 'initialBalance', 'balance', 'kind', 'archived', 'icon', 'order', 'note', 'excluded']
const RULE = ['kind', 'name', 'accountId', 'toAccountId', 'amount', 'category', 'note', 'frequency', 'startDate', 'endDate', 'dayOfMonth', 'endCount', 'rate', 'enabled', 'generatedThrough']

// plan：planSettingsMerge 的結果。每批最多 400 個操作；順序類別 → 旅程 → 帳戶 → 固定項目（固定項目引用帳戶）。回傳寫入數量
export const writeSettingsMerge = async (uid: Uid, ledgerId: string, plan: ReturnType<typeof planSettingsMerge>) => {
  const ops = [
    ...plan.categories.map((c) => ({ ref: doc(db, ...categoriesPath(uid, ledgerId), c.id), data: strip(c, CAT) })),
    ...plan.trips.map((t) => ({ ref: doc(db, ...tripsPath(uid, ledgerId), t.id), data: { ...strip(t, TRIP), ...(t.deletedAt != null && { deletedAt: Timestamp.fromMillis(t.deletedAt) }), createdAt: serverTimestamp() } })),
    ...plan.accounts.map((a) => ({ ref: doc(db, ...accountsPath(uid, ledgerId), a.id), data: { ...strip(a, ACC), createdAt: serverTimestamp() } })),
    ...plan.recurring.map((r) => ({ ref: doc(db, ...recurringPath(uid, ledgerId), r.id), data: { ...strip(r, RULE), createdAt: serverTimestamp() } })),
    ...(plan.fx ? [{ ref: doc(db, ...fxSettingsPath(uid)), data: plan.fx }] : []),
    ...plan.spendMethods.map((m) => ({ ref: doc(collection(db, ...spendMethodsPath(uid))), data: { name: m.name, type: m.type, createdAt: stamp(m.createdAt) } })),
    ...plan.savingsGoals.flatMap(({ goal, existingId, entries }) => {
      const goalId = existingId ?? goal.id
      const entryOps = entries.map((e) => ({ ref: doc(collection(db, ...entriesPath(uid, goalId))), data: { type: e.type, amount: e.amount, title: e.title ?? '', date: e.date, createdAt: stamp(e.createdAt) } }))
      if (existingId) return entryOps
      const goalOp = { ref: doc(db, ...goalsPath(uid), goalId), data: { title: goal.title, targetAmount: goal.targetAmount, currency: goal.currency, targetDate: goal.targetDate ?? null, savedAmount: goalSavedAmount(entries), createdAt: stamp(goal.createdAt) } }
      return [goalOp, ...entryOps]
    }),
  ]
  for (const part of chunk(ops, 400)) {
    const batch = writeBatch(db)
    for (const o of part) batch.set(o.ref, o.data)
    await batch.commit()
  }
  // 既有目標補了紀錄：用全部紀錄重算已存金額（新目標已在建立時算好）
  for (const g of plan.savingsGoals) if (g.existingId) await backfillSavedAmount(uid, g.existingId)
  return ops.length
}
