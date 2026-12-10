// P28 匯出的讀取：整個帳本，或只讀日期範圍內的帳目（date 單欄位範圍查詢，不需要複合索引；旅程篩選由呼叫端在前端做）。
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '../../../config/firebase'
import { transactionsPath } from '../../ledger/paths.js'

export const loadLedgerTransactions = async (uid, ledgerId, range = null) => {
  const col = collection(db, ...transactionsPath(uid, ledgerId))
  const q = range ? query(col, where('date', '>=', range.start), where('date', '<=', range.end)) : col
  return (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }))
}
