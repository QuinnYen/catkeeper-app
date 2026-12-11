import { doc, collection, getDocs, runTransaction } from 'firebase/firestore'
import { db } from '../config/firebase'
import { computeGroupAggregates } from './expenseHelpers'
import { markGroupChanged } from '../features/ledger/syncInterval'
import type { Expense, Income, Settlement, Uid } from '../types/group.ts'

/**
 * 讀取群組全部支出、轉帳與收入，重算彙總欄位並寫回群組文件（編輯／刪除支出與收入、刪除轉帳共用）。
 * members 以交易內讀到的群組文件為準，傳入的 members 只當備援。
 */
export const recomputeGroupAggregates = async (groupId: string, members: Uid[]) => {
  // 這台裝置改了群組的帳目：個人帳本的群組同步時間間隔作廢，下次開記帳就同步（見 features/ledger/syncInterval.ts）
  markGroupChanged(localStorage, groupId)
  const groupRef = doc(db, 'groups', groupId)
  await runTransaction(db, async (tx) => {
    // 正確性只靠群組文件的版本：getDocs 不在交易的讀取集合內，
    // 但新增支出／轉帳的 batch 都會同時改群組文件，期間若有新增，這次提交會失敗並重跑
    const snap = await tx.get(groupRef)
    const currentMembers = snap.data()?.members ?? members
    const [expSnap, setSnap, incSnap] = await Promise.all([
      getDocs(collection(db, 'groups', groupId, 'expenses')),
      getDocs(collection(db, 'groups', groupId, 'settlements')),
      getDocs(collection(db, 'groups', groupId, 'incomes')),
    ])
    tx.update(groupRef, computeGroupAggregates(currentMembers, expSnap.docs as unknown as { data(): Expense }[], setSnap.docs as unknown as { data(): Settlement }[], incSnap.docs as unknown as { data(): Income }[]))
  })
}
