// 底部導覽列中間鈕的行為：預設是「記帳」（LedgerShell 提供），帳戶頁登記 { onAdd, addLabel } 換成「新增帳戶」。
// context 的值是 LedgerShell 的 setFab；頁面離開時要登記回 null
import { createContext } from 'react'

export interface LedgerFab {
  onAdd: () => void
  /** 中間鈕文字的 i18n key */
  addLabel?: string
}

export const LedgerFabContext = createContext<(fab: LedgerFab | null) => void>(() => {})
