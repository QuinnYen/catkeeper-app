/** bindIdentity 回傳的合併預覽（確認頁顯示用；端點說明見 project-notes） */
export interface MergeConflict {
  path: string
  suggested: 'keep' | 'drop'
  keepNickname?: string | null
  dropNickname?: string | null
}

export interface MergePreview {
  mergeId?: string
  expiresAtMs?: number
  initiatorIsDropped?: boolean
  provider?: string
  groups?: { bothIn?: unknown[]; dropOnly?: unknown[] }
  impact?: { expenses?: number; settlements?: number; incomes?: number; selfTransfers?: number }
  personal?: { docCount?: number; needsChoice?: MergeConflict[] }
}

export type MergeChoice = 'initiator' | 'other'
export type MergeResolution = 'keep' | 'drop'

/** localStorage 的最小介面 */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}
