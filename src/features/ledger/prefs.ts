import type { Uid } from '../../types/group.ts'
import type { StorageLike } from '../../types/merge.ts'
import type { Account, Ledger } from '../../types/ledger.ts'

/** 每個帳本最近用的帳戶與分類 */
export interface LastUsed { accountId?: string; expenseCategory?: string; incomeCategory?: string }
// 本機偏好（localStorage，不同步到帳號）：目前帳本、每個帳本最近用的帳戶與分類。
// storage 由呼叫端傳入（瀏覽器用 localStorage），讀寫失敗（無痕模式、容量滿）一律靜默忽略。
const lastKey = (uid: Uid, ledgerId: string) => `cs-ledger-last:${uid}:${ledgerId}`
const activeKey = (uid: Uid) => `cs-ledger-active:${uid}`

const readJson = (storage: StorageLike, key: string): LastUsed => {
  try {
    const v = JSON.parse(storage.getItem(key) ?? 'null')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

export const readLastUsed = (storage: StorageLike, uid: Uid, ledgerId: string) => readJson(storage, lastKey(uid, ledgerId))

export const writeLastUsed = (storage: StorageLike, uid: Uid, ledgerId: string, patch: LastUsed) => {
  try {
    storage.setItem(lastKey(uid, ledgerId), JSON.stringify({ ...readLastUsed(storage, uid, ledgerId), ...patch }))
  } catch { /* 存不了就不記，不影響記帳 */ }
}

export const readActiveLedgerId = (storage: StorageLike, uid: Uid) => {
  try {
    return storage.getItem(activeKey(uid)) || null
  } catch {
    return null
  }
}

export const writeActiveLedgerId = (storage: StorageLike, uid: Uid, ledgerId: string) => {
  try {
    storage.setItem(activeKey(uid), ledgerId)
  } catch { /* 同上 */ }
}

// 目前帳本：存的 id 還在就用它，否則用第一個（已排序）帳本；沒有帳本回 null
// 帳戶、類別、旅程等子集合要訂閱哪個帳本：帳本清單還沒回來時，先用本機記的上次帳本 id 提前開始訂閱（和帳本清單同時進行，不用等它）；
// 清單回來後以實際的目前帳本為準，id 不同就換訂閱（存的帳本已被刪除時，提前訂閱的是空集合，不影響結果）。沒有任何線索回傳 undefined（不訂閱）
export const subscribeLedgerId = (ledger: Pick<Ledger, 'id'> | null | undefined, savedId: string | null | undefined) => ledger?.id ?? savedId ?? undefined

export const pickActiveLedgerId = (ledgers: Pick<Ledger, 'id'>[], savedId: string | null | undefined) =>
  ledgers.some((l) => l.id === savedId) ? savedId : (ledgers[0]?.id ?? null)

// 新增帳目的預設帳戶與分類：最近用的還在清單就沿用，否則取第一個（快照帳戶與封存帳戶不能選）
export const pickEntryDefaults = ({ accounts, last = {}, kind, categories }: { accounts: Account[]; last?: LastUsed; kind: string; categories: string[] }) => {
  const usable = accounts.filter((a) => a.kind !== 'group' && !a.archived)
  const accountId = last.accountId !== undefined && usable.some((a) => a.id === last.accountId) ? last.accountId : (usable[0]?.id ?? '')
  const lastCategory = kind === 'income' ? last.incomeCategory : last.expenseCategory
  const category = lastCategory !== undefined && categories.includes(lastCategory) ? lastCategory : (categories[0] ?? '')
  return { accountId, category }
}
