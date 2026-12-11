import type { Uid } from '../../types/group.ts'

/** 路徑片段（至少一段），可直接展開給 Firestore 的 doc()／collection() */
export type FsPath = [string, ...string[]]
// 個人帳本的 Firestore 路徑與固定 id。路徑以陣列表示，可直接展開給 doc()／collection()：
//   collection(db, ...transactionsPath(uid, ledgerId))
export const ledgersPath = (uid: Uid): FsPath => ['users', uid, 'ledgers']
export const ledgerPath = (uid: Uid, ledgerId: string): FsPath => [...ledgersPath(uid), ledgerId]
export const accountsPath = (uid: Uid, ledgerId: string): FsPath => [...ledgerPath(uid, ledgerId), 'accounts']
export const transactionsPath = (uid: Uid, ledgerId: string): FsPath => [...ledgerPath(uid, ledgerId), 'transactions']
export const categoriesPath = (uid: Uid, ledgerId: string): FsPath => [...ledgerPath(uid, ledgerId), 'categories']
export const recurringPath = (uid: Uid, ledgerId: string): FsPath => [...ledgerPath(uid, ledgerId), 'recurring']
export const groupLinksPath = (uid: Uid, ledgerId: string): FsPath => [...ledgerPath(uid, ledgerId), 'groupLinks']
// 旅程（匯率頁）：帳目用選填欄位 tripId 指向它
export const tripsPath = (uid: Uid, ledgerId: string): FsPath => [...ledgerPath(uid, ledgerId), 'trips']

// 快照帳戶的 id 固定，重複連結同一個群組不會產生第二個
export const snapshotAccountId = (groupId: string) => `snap_${groupId}`

// 群組帳目同步成個人帳目的固定 id：重複同步就是覆寫，不會重複入帳（kind: 'expense' | 'income'）
export const syncedTxId = (groupId: string, kind: string, itemId: string) => `g_${groupId}_${kind === 'income' ? 'i' : 'e'}_${itemId}`
