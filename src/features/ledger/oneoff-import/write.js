// P26 一次性匯入的 Firestore 寫入。每批在一個交易裡：先讀這批 id 是否已存在，只寫不存在的帳目，
// 並在同一個交易用 increment 更新帳戶餘額——重複執行或兩個分頁同時執行，餘額也只會加一次。
import { doc, getDoc, runTransaction, increment, serverTimestamp } from 'firebase/firestore'
import { db } from '../../../config/firebase'
import { transactionsPath, accountsPath } from '../paths.js'
import { balanceDeltas } from '../balance.js'
import { chunk } from '../batch.js'
import { invalidateMonthCache } from '../monthCache.js'

const TX_CHUNK = 150

// 預覽用：哪些 id 已經存在（略過）
export const fetchExistingIds = async (uid, ledgerId, ids) => {
  const found = await Promise.all(ids.map(async (id) => (await getDoc(doc(db, ...transactionsPath(uid, ledgerId), id))).exists() ? id : null))
  return new Set(found.filter(Boolean))
}

// items：[{ id, data }]。回傳 { written, skipped }；onProgress(已處理, 總數)
export const writeImport = async (uid, ledgerId, items, onProgress) => {
  let written = 0
  let skipped = 0
  let done = 0
  for (const part of chunk(items, TX_CHUNK)) {
    const res = await runTransaction(db, async (tx) => {
      const refs = part.map((x) => doc(db, ...transactionsPath(uid, ledgerId), x.id))
      const snaps = await Promise.all(refs.map((r) => tx.get(r)))
      const deltas = {}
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
  return { written, skipped }
}
