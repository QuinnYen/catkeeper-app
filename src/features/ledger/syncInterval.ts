import type { Uid } from '../../types/group.ts'
import type { StorageLike } from '../../types/merge.ts'
// 群組同步的時間間隔：每個群組記住這台裝置上次成功同步的時間，間隔內再開記帳頁就不重新讀整個群組（省 Firestore 讀取）。
// 「重新整理」不看間隔；這台裝置在群組新增、編輯、刪除帳目後會清掉那個群組的紀錄（markGroupChanged），下次開記帳就同步；
// 別的裝置改了群組，這台最多晚一個間隔才看到（按重新整理可立刻更新）。連結、取消連結、匯入帳戶時也會清掉（useLedgerSync 的 forget）。
export const SYNC_INTERVAL_MS = 10 * 60 * 1000

const PREFIX = 'catsplit-group-sync/'
const keyOf = (uid: Uid, ledgerId: string, groupId: string) => `${PREFIX}${uid}/${ledgerId}/${groupId}`

// 要不要同步：沒記錄、記錄的時間在未來（時鐘被調過）、或距離上次已超過間隔就同步；force（手動重新整理）一律同步
export const shouldSyncGroup = ({ lastAt, now, force = false, intervalMs = SYNC_INTERVAL_MS }: { lastAt: number | null | undefined; now: number; force?: boolean; intervalMs?: number }) => {
  if (force) return true
  if (typeof lastAt !== 'number' || !Number.isFinite(lastAt)) return true
  if (lastAt > now) return true
  return now - lastAt >= intervalMs
}

export const readLastSync = (storage: StorageLike, uid: Uid, ledgerId: string, groupId: string) => {
  try {
    const n = Number(storage.getItem(keyOf(uid, ledgerId, groupId)))
    return Number.isFinite(n) && n > 0 ? n : null
  } catch { return null }
}

export const writeLastSync = (storage: StorageLike, uid: Uid, ledgerId: string, groupId: string, at: number) => {
  try { storage.setItem(keyOf(uid, ledgerId, groupId), String(at)) } catch { /* 存不了就下次再同步 */ }
}

// 這個群組在這台裝置上所有（使用者、帳本）的紀錄都清掉
export const markGroupChanged = (storage: Storage, groupId: string) => {
  try {
    const suffix = `/${groupId}`
    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k?.startsWith(PREFIX) && k.endsWith(suffix)) keys.push(k)
    }
    for (const k of keys) storage.removeItem(k)
  } catch { /* 清不掉最壞只是晚一個間隔才同步 */ }
}
