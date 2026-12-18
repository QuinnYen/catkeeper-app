import { apiFetch } from './apiFetch'
import { doc, collection, getDocs, writeBatch, deleteDoc } from 'firebase/firestore'
import { db, auth } from '../config/firebase'
import { deleteAllSavings } from './savingsData'
import { resetFxSettings } from '../features/fx/data'
import type { Group, Uid } from '../types/group.ts'

// 只有自己一人、且自己是建立者的群組會整個刪除（Firestore 規則只允許建立者刪群組）；其餘一律退出
const isSoleOwnedGroup = (group: Pick<Group, 'members' | 'createdBy'>, uid: Uid) =>
  group.members.length === 1 && group.createdBy === uid

// 訪客名字的 id 以 p_ 開頭（LINE userId 不含底線）
const isGuestId = (id: unknown) => typeof id === 'string' && id.startsWith('p_')

// 建立者退出且沒有其他 LINE 成員時，雲端函式會把整個群組刪除（見 detachMember）
const isDissolvedOnLeave = (group: Pick<Group, 'members' | 'createdBy'>, uid: Uid) =>
  group.createdBy === uid && !group.members.some(m => m !== uid && !isGuestId(m))

export const planDeleteMyData = <G extends Pick<Group, 'members' | 'createdBy'>>(groups: G[], uid: Uid) => {
  const toDelete = groups.filter(g => isSoleOwnedGroup(g, uid))
  const toLeave = groups.filter(g => !isSoleOwnedGroup(g, uid))
  return { toDelete, toLeave, toDissolve: toLeave.filter(g => isDissolvedOnLeave(g, uid)) }
}

const DETACH_MEMBER_URL = import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/detachMember')

// 退出群組但保留帳目：雲端函式把自己轉成訪客名字（沿用原名字）；建立者退出時會轉讓給其他 LINE 成員。
// deleteAccount：全部退出後連登入紀錄（Auth）一併刪除
export const detachFromGroups = async (groupIds: string[], { deleteAccount = false }: { deleteAccount?: boolean } = {}) => {
  const idToken = await auth.currentUser!.getIdToken()
  const res = await apiFetch(DETACH_MEMBER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ groupIds, deleteAccount }),
  })
  if (!res.ok) throw new Error(`detachMember ${res.status}`)
  const { failed }: { failed: string[] } = await res.json()
  if (failed.length > 0) throw new Error(`detachMember failed: ${failed.join(',')}`)
}

const deleteMyPaymentMethods = async (uid: Uid) => {
  const snap = await getDocs(collection(db, 'users', uid, 'paymentMethods'))
  if (snap.empty) return
  const batch = writeBatch(db)
  snap.docs.forEach(d => batch.delete(d.ref))
  await batch.commit()
}

const deleteMySpendMethods = async (uid: Uid) => {
  const snap = await getDocs(collection(db, 'users', uid, 'spendMethods'))
  if (snap.empty) return
  const batch = writeBatch(db)
  snap.docs.forEach(d => batch.delete(d.ref))
  await batch.commit()
}

const deleteMyNickname = (uid: Uid) => deleteDoc(doc(db, 'users', uid, 'settings', 'profile'))
const deleteMyOaPrompt = (uid: Uid) => deleteDoc(doc(db, 'users', uid, 'settings', 'oaPrompt'))

// 依序處理；中途失敗會丟出錯誤，已處理的群組不會回復，重按一次即可繼續。
// 登入紀錄必須最後刪（收款方式要用登入身分才刪得掉），前面失敗就不會刪，重試時仍能登入
export const deleteMyData = async (groups: (Pick<Group, 'members' | 'createdBy'> & { id: string })[], uid: Uid) => {
  // 只有自己的群組（toDelete）自己是建立者、沒有其他成員，雲端函式的退出流程會把它整個刪除（detachMember），
  // 所以和其他群組一起交給後端處理，不在客戶端用單一 batch 刪（帳目超過 500 筆會失敗）
  const { toDelete, toLeave } = planDeleteMyData(groups, uid)
  await deleteMyPaymentMethods(uid)
  await deleteMySpendMethods(uid)
  await deleteAllSavings(uid)
  await deleteMyNickname(uid)
  await deleteMyOaPrompt(uid)
  await resetFxSettings(uid) // 匯率計算機的個人設定（users/{uid}/settings/fx）
  await detachFromGroups([...toDelete, ...toLeave].map(g => g.id), { deleteAccount: true })
}
