// P28 匯入的 Firestore 寫入。順序：類別 → 旅程 → 帳戶 → 帳目。
// 帳目每批在一個交易裡：先讀這批 id 是否已存在，只寫不存在的帳目，並在同一個交易用 increment 更新帳戶餘額——
// 重複執行或兩個分頁同時執行，餘額也只會加一次。旅程用檔案的 tripId 當文件 id，帳戶依名稱對應，所以中途失敗後重新匯入同一個檔案不會建出重複的旅程與帳戶。
import { doc, getDoc, runTransaction, increment, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../../../config/firebase'
import { transactionsPath, accountsPath, categoriesPath, tripsPath } from '../../ledger/paths.ts'
import { balanceDeltas } from '../../ledger/balance.ts'
import { createAccount } from '../../ledger/data.ts'
import { chunk } from '../../ledger/batch.ts'
import { invalidateMonthCache } from '../../ledger/monthCache.ts'
import type { Uid } from '../../../types/group.ts'
import type { CategoryDoc } from '../../../types/ledger.ts'
import type { ImportPlan } from './plan.ts'

const TX_CHUNK = 150

// 預覽用：哪些帳目 id 已經存在（略過）；一次最多 50 個並行讀取
export const fetchExistingIds = async (uid: Uid, ledgerId: string, ids: string[]) => {
  const found: string[] = []
  for (const part of chunk(ids, 50)) {
    const res = await Promise.all(part.map(async (id) => ((await getDoc(doc(db, ...transactionsPath(uid, ledgerId), id))).exists() ? id : null)))
    found.push(...res.filter((id): id is string => id !== null))
  }
  return new Set(found)
}

/**
 * plan：buildImportPlan 的結果；categorySets：planCategoryAdds 的結果。
 * 回傳 { written, skipped, trips, accounts, categories }；onProgress(已處理, 總數) 只回報帳目。
 */
export const writeImport = async (uid: Uid, ledgerId: string, { plan, categorySets }: { plan: ImportPlan; categorySets: { id: string; data: Omit<CategoryDoc, 'id'> }[] }, onProgress?: (done: number, total: number) => void) => {
  if (categorySets.length > 0) {
    const batch = writeBatch(db)
    for (const s of categorySets) batch.set(doc(db, ...categoriesPath(uid, ledgerId), s.id), s.data)
    await batch.commit()
  }
  if (plan.newTrips.length > 0) {
    const batch = writeBatch(db)
    for (const x of plan.newTrips) batch.set(doc(db, ...tripsPath(uid, ledgerId), x.id), { ...x.data, createdAt: serverTimestamp() })
    await batch.commit()
  }
  const accountIds: Record<string, string> = {}
  for (const a of plan.newAccounts) {
    accountIds[`new:${a.name}`] = await createAccount(uid, ledgerId, { name: a.name, type: 'other', currency: a.currency, initialBalance: a.initialBalance })
  }
  const items = plan.items.filter((x) => !x.skip).map((x) => ({ id: x.id, data: { ...x.data, accountId: accountIds[x.data.accountId] ?? x.data.accountId } }))

  let written = 0
  let skipped = 0
  let done = 0
  for (const part of chunk(items, TX_CHUNK)) {
    const res = await runTransaction(db, async (tx) => {
      const refs = part.map((x) => doc(db, ...transactionsPath(uid, ledgerId), x.id))
      const snaps = await Promise.all(refs.map((r) => tx.get(r)))
      const deltas: Record<string, number> = {}
      let w = 0
      part.forEach((x, i) => {
        if (snaps[i].exists()) return
        tx.set(refs[i], { ...x.data, createdAt: serverTimestamp() })
        w += 1
        for (const [accountId, d] of Object.entries(balanceDeltas(x.data))) deltas[accountId] = (deltas[accountId] ?? 0) + d
      })
      for (const [accountId, d] of Object.entries(deltas)) tx.update(doc(db, ...accountsPath(uid, ledgerId), accountId), { balance: increment(d) })
      return { w, s: part.length - w }
    })
    written += res.w
    skipped += res.s
    done += part.length
    onProgress?.(done, items.length)
  }
  invalidateMonthCache(uid, ledgerId)
  return { written, skipped: skipped + plan.items.filter((x) => x.skip).length, trips: plan.newTrips.length, accounts: plan.newAccounts.length, categories: categorySets.length }
}
