// 帳戶的顯示順序：排過序的照 order；沒有 order 的（沒排過、或之後新增的）排在後面，照建立時間。
import type { Account } from '../../types/ledger.ts'

// 剛寫入、createdAt 還是伺服器時間待確認的文件（null）排在最後
const createdMs = (a: Account) => a.createdAt?.toMillis?.() ?? Infinity
const compare = (x: number, y: number) => (x === y ? 0 : x - y)

export const sortAccounts = (list: Account[]) =>
  [...list].sort((a, b) => compare(a.order ?? Infinity, b.order ?? Infinity) || compare(createdMs(a), createdMs(b)))
