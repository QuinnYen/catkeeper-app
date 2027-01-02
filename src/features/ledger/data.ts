// 個人帳本的 Firestore 讀寫（資料存取層）：畫面與 hooks 不直接組路徑或寫 batch，一律經過這裡。
// 餘額（accounts.balance）在記帳、編輯、刪除時於同一個 batch 用 increment 更新，增量由 balance.ts 算。
import { deleteField, collection, doc, writeBatch, increment, serverTimestamp, getDoc, getDocs, query, where, limit, onSnapshot, documentId } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { invalidateMonthCache } from './monthCache.ts'
import { commitBatch } from './writeSync.ts'
import { ledgersPath, ledgerPath, accountsPath, transactionsPath, categoriesPath, recurringPath } from './paths.ts'
import { monthIdRange } from '../invoice/match.ts'
import { planCategoryChange, type CategoryChange } from './categories.ts'
import { deltasForChange, planBalanceRepair } from './balance.ts'
import { roundMoney } from './money.ts'
import { LEDGER_NAME_MAX, ACCOUNT_NAME_MAX, ACCOUNT_NOTE_MAX } from './constants.ts'
import type { Uid } from '../../types/group.ts'
import type { Account, CategoryDoc, Ledger, LedgerRecurringRule, Transaction, TxData } from '../../types/ledger.ts'

/** 要寫進文件的欄位；值為 null 代表移除欄位 */
type Patch = Record<string, unknown>

export const DEFAULT_LEDGER_ID = 'default'
export const DEFAULT_ACCOUNT_ID = 'cash'

/**
 * 建立帳本，並同時建立一個「現金」帳戶（帳戶幣別 = 統計幣別），讓使用者可以馬上記帳。
 * id 不給就用自動 id；回傳帳本 id。名稱與現金帳戶的名稱由呼叫端依語言傳入。
 */
export const createLedger = async (uid: Uid, { name, baseCurrency, cashName, id }: { name: string; baseCurrency: string; cashName: string; id?: string }) => {
  const ledgerId = id ?? doc(collection(db, ...ledgersPath(uid))).id
  const batch = writeBatch(db)
  batch.set(doc(db, ...ledgerPath(uid, ledgerId)), {
    name: name.trim().slice(0, LEDGER_NAME_MAX),
    baseCurrency,
    createdAt: serverTimestamp(),
  })
  batch.set(doc(db, ...accountsPath(uid, ledgerId), DEFAULT_ACCOUNT_ID), {
    name: cashName,
    type: 'cash',
    currency: baseCurrency,
    initialBalance: 0,
    balance: 0,
    kind: 'normal',
    createdAt: serverTimestamp(),
  })
  await commitBatch(batch)
  return ledgerId
}

// 第一次進帳本：沒有任何帳本時建立固定 id 的預設帳本（已存在就什麼都不做，多個分頁同時開也安全）
export const ensureDefaultLedger = async (uid: Uid, { name, baseCurrency, cashName }: { name: string; baseCurrency: string; cashName: string }) => {
  const existing = await getDoc(doc(db, ...ledgerPath(uid, DEFAULT_LEDGER_ID)))
  if (existing.exists()) return DEFAULT_LEDGER_ID
  return createLedger(uid, { name, baseCurrency, cashName, id: DEFAULT_LEDGER_ID })
}

/**
 * 新增或編輯一筆帳目，並在同一個 batch 更新帳戶餘額。
 * id 不給就是新增；編輯要傳 id 與 oldTx（原本的帳目文件，用來算餘額的差額，並保留 createdAt）。
 * data 是 buildTransactionData 的結果（不含 createdAt）。回傳帳目 id。
 * 離線時不等伺服器確認（見 writeSync.ts），本機先生效、連線後自動送出。
 */
export const saveTransaction = async (uid: Uid, ledgerId: string, { id, data, oldTx }: { id?: string; data: TxData; oldTx?: Transaction | null }) => {
  const ref = id
    ? doc(db, ...transactionsPath(uid, ledgerId), id)
    : doc(collection(db, ...transactionsPath(uid, ledgerId)))
  const batch = writeBatch(db)
  batch.set(ref, { ...data, createdAt: oldTx?.createdAt ?? serverTimestamp() })
  for (const [accountId, delta] of Object.entries(deltasForChange(oldTx ?? null, data))) {
    batch.update(doc(db, ...accountsPath(uid, ledgerId), accountId), { balance: increment(delta) })
  }
  await commitBatch(batch, id ? [] : [{ path: ref.path, op: 'create' }]) // 新增才檢查（編輯是覆寫既有文件，離線被拒絕無法從「存在與否」判斷）
  invalidateMonthCache(uid, ledgerId)
  return ref.id
}

/**
 * 把 oldTx 換成另一個文件 id 的帳目（發票合併覆蓋手動帳目）。帳戶與金額必須和原本相同，所以餘額不用動。
 */
export const replaceTransaction = async (uid: Uid, ledgerId: string, { oldTx, id, data }: { oldTx: Transaction; id: string; data: TxData }) => {
  const ref = doc(db, ...transactionsPath(uid, ledgerId), id)
  const batch = writeBatch(db)
  batch.delete(doc(db, ...transactionsPath(uid, ledgerId), oldTx.id))
  batch.set(ref, { ...data, createdAt: oldTx.createdAt ?? serverTimestamp() })
  await commitBatch(batch, [{ path: ref.path, op: 'create' }])
  invalidateMonthCache(uid, ledgerId)
}

// 訂閱某個月已記進帳本的發票帳目（key 是帳目 id）（文件 id 是 einv_YYYYMMDD_號碼，帳目日期之後被改過也算得到）
export const subscribeInvoiceTxs = (uid: Uid, ledgerId: string, month: string, onTxs: (txs: Map<string, Transaction>) => void) => {
  const [from, to] = monthIdRange(month)
  return onSnapshot(query(collection(db, ...transactionsPath(uid, ledgerId)), where(documentId(), '>=', from), where(documentId(), '<', to)),
    (snap) => onTxs(new Map(snap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<Transaction, 'id'>) }]))),
    (e) => console.error('Failed to load invoice transactions', e))
}

// 同一個標題（店名）最近一次記帳用的類別
export const fetchCategoryByTitle = async (uid: Uid, ledgerId: string, title: string): Promise<string | undefined> => {
  const snap = await getDocs(query(collection(db, ...transactionsPath(uid, ledgerId)), where('title', '==', title), limit(20)))
  const txs = snap.docs.map((d) => d.data() as Transaction).filter((tx) => tx.type === 'expense')
  return txs.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))[0]?.category
}

// 刪除一筆帳目，並把它對帳戶餘額的影響退回去
export const deleteTransaction = async (uid: Uid, ledgerId: string, tx: Transaction) => {
  const batch = writeBatch(db)
  const ref = doc(db, ...transactionsPath(uid, ledgerId), tx.id)
  batch.delete(ref)
  for (const [accountId, delta] of Object.entries(deltasForChange(tx, null))) {
    batch.update(doc(db, ...accountsPath(uid, ledgerId), accountId), { balance: increment(delta) })
  }
  await commitBatch(batch, [{ path: ref.path, op: 'delete' }])
  invalidateMonthCache(uid, ledgerId)
}

// ---------- 帳戶管理 ----------

const accountRefOf = (uid: Uid, ledgerId: string, accountId: string) => doc(db, ...accountsPath(uid, ledgerId), accountId)

// 新增帳戶：幣別建立後不可改；餘額從期初餘額開始
export const createAccount = async (uid: Uid, ledgerId: string, { name, type, currency, initialBalance, icon, note, excluded }: { name: string; type: string; currency: string; initialBalance: number; icon?: string; note?: string; excluded?: boolean }) => {
  const ref = doc(collection(db, ...accountsPath(uid, ledgerId)))
  const batch = writeBatch(db)
  batch.set(ref, {
    name: name.trim().slice(0, ACCOUNT_NAME_MAX),
    type,
    currency,
    initialBalance,
    balance: initialBalance,
    kind: 'normal',
    ...(icon && { icon }),
    ...(note && { note: note.trim().slice(0, ACCOUNT_NOTE_MAX) }),
    ...(excluded && { excluded }),
    createdAt: serverTimestamp(),
  })
  await commitBatch(batch, [{ path: ref.path, op: 'create' }])
  return ref.id
}

// 編輯名稱、種類、備註、是否計入淨資產、圖示（沒給就不動）、期初餘額（餘額跟著差額調整）。account 是目前的帳戶文件
export const updateAccount = (uid: Uid, ledgerId: string, account: Account, { name, type, initialBalance, icon, note, excluded }: { name: string; type: string; initialBalance: number; icon?: string; note: string; excluded: boolean }) => {
  const patch: Patch = { name: name.trim().slice(0, ACCOUNT_NAME_MAX), type, note: note.trim().slice(0, ACCOUNT_NOTE_MAX), excluded, ...(icon && { icon }) }
  if (initialBalance !== account.initialBalance) {
    patch.initialBalance = initialBalance
    patch.balance = increment(roundMoney(initialBalance - (account.initialBalance ?? 0)))
  }
  const batch = writeBatch(db)
  batch.update(accountRefOf(uid, ledgerId, account.id), patch)
  return commitBatch(batch)
}

// 拖曳排序：照傳入的順序寫 order
export const saveAccountOrder = (uid: Uid, ledgerId: string, accountIds: string[]) => {
  const batch = writeBatch(db)
  accountIds.forEach((id, order) => batch.update(accountRefOf(uid, ledgerId, id), { order }))
  return commitBatch(batch)
}

export const setAccountArchived = (uid: Uid, ledgerId: string, accountId: string, archived: boolean) => {
  const batch = writeBatch(db)
  batch.update(accountRefOf(uid, ledgerId, accountId), { archived })
  return commitBatch(batch)
}

// 帳戶是否有帳目（記在這個帳戶，或轉帳轉入這個帳戶）；有帳目的帳戶不能刪除，只能封存
// 帳戶有沒有被帳目或固定收支用到（含轉帳的轉入方）：用過的帳戶只能封存，不能刪除
export const accountInUse = async (uid: Uid, ledgerId: string, accountId: string) => {
  for (const path of [transactionsPath(uid, ledgerId), recurringPath(uid, ledgerId)]) {
    for (const field of ['accountId', 'toAccountId']) {
      const snap = await getDocs(query(collection(db, ...path), where(field, '==', accountId), limit(1)))
      if (!snap.empty) return true
    }
  }
  return false
}

export const deleteAccount = (uid: Uid, ledgerId: string, accountId: string) => {
  const batch = writeBatch(db)
  batch.delete(accountRefOf(uid, ledgerId, accountId))
  return commitBatch(batch)
}

/**
 * 重新計算這個帳本所有帳戶的餘額（讀全部帳目，修復漂移或帳號合併後的餘額）。
 * 回傳被修正的帳戶 [{ id, from, to }]。用 update 直接寫入計算出的餘額。
 */
export const repairBalances = async (uid: Uid, ledgerId: string, accounts: Account[]) => {
  const snap = await getDocs(collection(db, ...transactionsPath(uid, ledgerId)))
  const txs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Transaction, 'id'>) }))
  const fixes = planBalanceRepair(accounts, txs)
  if (fixes.length === 0) return fixes
  const batch = writeBatch(db)
  for (const f of fixes) batch.update(accountRefOf(uid, ledgerId, f.id), { balance: f.to })
  await commitBatch(batch)
  return fixes
}

// 群組同步來的帳目只能改分類與備註；改過的欄位記在 source.edited，之後同步不再覆寫
export const saveSnapshotEdits = (uid: Uid, ledgerId: string, tx: Transaction, { category, note }: { category: string; note: string }) => {
  const edited: { category?: boolean; note?: boolean } = { ...(tx.source?.edited ?? {}) }
  if (category !== (tx.category ?? '')) edited.category = true
  if (note !== (tx.note ?? '')) edited.note = true
  const batch = writeBatch(db)
  batch.update(doc(db, ...transactionsPath(uid, ledgerId), tx.id), { category, note, source: { ...tx.source, ...(Object.keys(edited).length > 0 && { edited }) } })
  return commitBatch(batch).then(() => invalidateMonthCache(uid, ledgerId))
}

// 帳本改名（統計幣別建立後不可改，rules 也擋）
export const renameLedger = (uid: Uid, ledgerId: string, name: string) => {
  const batch = writeBatch(db)
  batch.update(doc(db, ...ledgerPath(uid, ledgerId)), { name: name.trim().slice(0, LEDGER_NAME_MAX) })
  return commitBatch(batch)
}

// 帳本的期間設定（見 dates.ts 的 periodSettings）：monthStartDay 0–28（0 是月末）、weekStartDay 0／1／6
export const updateLedgerPeriod = (uid: Uid, ledgerId: string, patch: Pick<Ledger, 'monthStartDay' | 'weekStartDay' | 'yearStartMonth' | 'holidayAdjust'>) => {
  const batch = writeBatch(db)
  batch.update(doc(db, ...ledgerPath(uid, ledgerId)), patch)
  return commitBatch(batch)
}

/**
 * 類別的新增、改名、刪除、排序（見 categories.ts 的 planCategoryChange）。stored 是目前的類別文件（沒有任何文件時是 []，
 * 第一次編輯會把整份預設清單寫成文件）。驗證沒過回傳 { error }，成功回傳 { ok: true }。
 */
export const applyCategoryChange = async (uid: Uid, ledgerId: string, stored: CategoryDoc[] | null | undefined, change: CategoryChange, nameOf: (kind: CategoryDoc['kind'], key: string) => string): Promise<{ error: string } | { ok: true }> => {
  const plan = planCategoryChange(stored, change, nameOf)
  if ('error' in plan) return { error: plan.error }
  if (plan.sets.length === 0 && plan.deletes.length === 0) return { ok: true }
  const batch = writeBatch(db)
  for (const s of plan.sets) batch.set(doc(db, ...categoriesPath(uid, ledgerId), s.id), s.data)
  for (const id of plan.deletes) batch.delete(doc(db, ...categoriesPath(uid, ledgerId), id))
  await commitBatch(batch)
  return { ok: true }
}

// 帳本的月預算與年預算（統計幣別，只算支出）：金額是正數，null 是取消預算（移除欄位）
export const updateLedgerBudget = (uid: Uid, ledgerId: string, patch: { monthBudget?: number | null; yearBudget?: number | null }) => {
  const data: Patch = {}
  for (const [k, v] of Object.entries(patch)) data[k] = v === null ? deleteField() : v
  const batch = writeBatch(db)
  batch.update(doc(db, ...ledgerPath(uid, ledgerId)), data)
  return commitBatch(batch)
}

// ---------- 固定收支與固定轉帳（規則）----------
// data 是規則欄位（不含 createdAt、generatedThrough）；沒有值的選填欄位不要放進去（undefined 會被 Firestore 拒絕）
export const createRecurring = async (uid: Uid, ledgerId: string, data: Omit<LedgerRecurringRule, 'id' | 'enabled' | 'generatedThrough' | 'createdAt'>) => {
  const ref = doc(collection(db, ...recurringPath(uid, ledgerId)))
  const batch = writeBatch(db)
  batch.set(ref, { ...data, enabled: true, createdAt: serverTimestamp() })
  await commitBatch(batch, [{ path: ref.path, op: 'create' }])
  return ref.id
}

// 修改規則：patch 裡值為 null 的欄位會被移除；已產生的帳目不受影響，只影響之後
export const updateRecurring = (uid: Uid, ledgerId: string, ruleId: string, patch: Patch) => {
  const data: Patch = {}
  for (const [k, v] of Object.entries(patch)) data[k] = v === null ? deleteField() : v
  const batch = writeBatch(db)
  batch.update(doc(db, ...recurringPath(uid, ledgerId), ruleId), data)
  return commitBatch(batch)
}

export const deleteRecurring = (uid: Uid, ledgerId: string, ruleId: string) => {
  const batch = writeBatch(db)
  batch.delete(doc(db, ...recurringPath(uid, ledgerId), ruleId))
  return commitBatch(batch)
}
