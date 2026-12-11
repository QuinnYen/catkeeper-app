import { doc, collection, getDocs, writeBatch, deleteDoc, updateDoc, increment, serverTimestamp } from 'firebase/firestore'
import { db } from '../config/firebase'
import { sumSaved, savedDelta, resolveSaved } from './savings.js'

const BATCH_LIMIT = 500 // Firestore 一個 batch 最多 500 筆操作

// 先刪光 entries 再刪目標：中途失敗時目標還在，重試即可繼續，不會留下找不到父層的孤兒紀錄
export const deleteSavingsGoal = async (uid, goalId) => {
  const snap = await getDocs(collection(db, 'users', uid, 'savingsGoals', goalId, 'entries'))
  for (let i = 0; i < snap.docs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db)
    snap.docs.slice(i, i + BATCH_LIMIT).forEach(d => batch.delete(d.ref))
    await batch.commit()
  }
  await deleteDoc(doc(db, 'users', uid, 'savingsGoals', goalId))
}

export const deleteAllSavings = async (uid) => {
  const snap = await getDocs(collection(db, 'users', uid, 'savingsGoals'))
  for (const d of snap.docs) await deleteSavingsGoal(uid, d.id)
}

// ---- P31：目標文件上的 savedAmount 彙總欄位（私有文件 specs/2026-12-11-p31-savings-aggregate.md）----
const goalRef = (uid, goalId) => doc(db, 'users', uid, 'savingsGoals', goalId)
const entriesRef = (uid, goalId) => collection(db, 'users', uid, 'savingsGoals', goalId, 'entries')

// 舊資料沒有 savedAmount：讀該目標全部 entries 加總並寫回，回傳加總。失敗不丟錯（顯示用，下次再補）。
export const backfillSavedAmount = async (uid, goalId) => {
  const snap = await getDocs(entriesRef(uid, goalId))
  const saved = sumSaved(snap.docs.map(d => d.data()))
  try { await updateDoc(goalRef(uid, goalId), { savedAmount: saved }) } catch (e) { console.error('Failed to backfill savedAmount', e) }
  return saved
}

// 寫入前先確保目標有 savedAmount，否則 increment 會把缺的欄位當 0
const ensureSaved = async (uid, goal) => { if (resolveSaved(goal) === null) await backfillSavedAmount(uid, goal.id) }

// 新增／編輯／刪除一筆存提款：紀錄與目標的 savedAmount 在同一個 batch 寫入（原子）。goal 是目標文件資料（含 id）
export const addSavingsEntry = async (uid, goal, data) => {
  await ensureSaved(uid, goal)
  const batch = writeBatch(db)
  batch.set(doc(entriesRef(uid, goal.id)), { ...data, createdAt: serverTimestamp() })
  batch.update(goalRef(uid, goal.id), { savedAmount: increment(savedDelta(null, data)) })
  await batch.commit()
}
export const updateSavingsEntry = async (uid, goal, oldEntry, data) => {
  await ensureSaved(uid, goal)
  const batch = writeBatch(db)
  batch.update(doc(entriesRef(uid, goal.id), oldEntry.id), data)
  batch.update(goalRef(uid, goal.id), { savedAmount: increment(savedDelta(oldEntry, data)) })
  await batch.commit()
}
export const deleteSavingsEntry = async (uid, goal, oldEntry) => {
  await ensureSaved(uid, goal)
  const batch = writeBatch(db)
  batch.delete(doc(entriesRef(uid, goal.id), oldEntry.id))
  batch.update(goalRef(uid, goal.id), { savedAmount: increment(savedDelta(oldEntry, null)) })
  await batch.commit()
}
