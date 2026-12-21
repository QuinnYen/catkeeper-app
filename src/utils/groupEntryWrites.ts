// 離線編輯／刪除「還沒同步的帳目」（P19 2h-2）：帳目文件的改動與群組彙總的差額 increment 放同一個 batch。
// 還沒同步的帳目別人看不到、不可能被別人同時改，所以差額是安全的；已同步的帳目不走這裡（見 groupAggregates.ts 的重算）。
import { doc, increment, writeBatch, type UpdateData, type DocumentData } from 'firebase/firestore'
import { db } from '../config/firebase'
import { commitBatch } from '../features/ledger/writeSync'
import { markGroupChanged } from '../features/ledger/syncInterval'
import { changeDeltas, toIncrements, type EntryParts } from './groupWrites'

export const commitPendingEntryChange = async (
  groupId: string, kind: 'expense' | 'income', entryId: string,
  old: EntryParts, change: { patch: UpdateData<DocumentData>; next: EntryParts } | 'delete',
) => {
  const entryRef = doc(db, 'groups', groupId, kind === 'income' ? 'incomes' : 'expenses', entryId)
  const batch = writeBatch(db)
  if (change === 'delete') batch.delete(entryRef)
  else batch.update(entryRef, change.patch)
  const deltas = changeDeltas(kind, old, change === 'delete' ? null : change.next)
  if (Object.keys(deltas).length) batch.update(doc(db, 'groups', groupId), toIncrements(deltas, increment))
  await commitBatch(batch, change === 'delete' ? [{ path: entryRef.path, op: 'delete' }] : [])
  markGroupChanged(localStorage, groupId)
}
