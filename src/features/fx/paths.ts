import type { Uid } from '../../types/group.ts'
import type { FsPath } from '../ledger/paths.ts'
// 匯率頁的 Firestore 路徑（旅程在 ledger/paths.js 的 tripsPath，因為旅程屬於帳本）
export const fxSettingsPath = (uid: Uid): FsPath => ['users', uid, 'settings', 'fx']
