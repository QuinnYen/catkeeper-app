/** 登入後的使用者物件（本機快取與 AppContext 共用） */
export interface SessionUser {
  uid: string
  lineUserId?: string | null
  name?: string
  avatar?: string | null
  /** 只有「沒有 LINE 名字可退回」的 Google 帳號才有 */
  provider?: 'google'
  guest?: boolean
  /** 有設定暱稱時，原本的 LINE 名字 */
  lineName?: string
  /** 訪客所屬群組 */
  groupId?: string
}
