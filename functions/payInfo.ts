// 收款人的公開收款方式：只有「和收款人同一個群組的成員」拿得到（由雲端函式用 Admin SDK 代讀，Firestore rules 不開放別人直接讀）。
// 純函式放這裡，方便用 node:test 測；端點在 index.ts 的 getPayeeMethods。

// LINE userId（U + 32 個十六進位）、內部 uid（u_ 開頭）。只允許安全字元：uid 會組進 Firestore 路徑，不能有 /
export const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
export const isValidUid = (uid: unknown) => typeof uid === 'string' && UID_PATTERN.test(uid)

// 虛擬成員（訪客名字）沒有帳號，不會有收款方式
const isPlaceholderId = (id: unknown) => typeof id === 'string' && id.startsWith('p_')

/**
 * 呼叫者能不能看這位收款人的公開收款方式：群組存在、兩個人都是這個群組的成員、收款人有帳號。
 * 訪客（p_ 開頭的 uid）也可以看（轉帳頁要顯示收款資訊），但前提是他在 members 裡。
 * @returns { ok: true } | { ok: false, reason: 'group_not_found' | 'not_a_member' | 'payee_not_member' | 'no_account' }
 */
export const canReadPayeeMethods = ({ group, callerUid, payeeUid }: { group: { members?: string[] } | null | undefined; callerUid: string; payeeUid: string }): { ok: true } | { ok: false; reason: 'group_not_found' | 'not_a_member' | 'payee_not_member' | 'no_account' } => {
  if (!group || !Array.isArray(group.members)) return { ok: false, reason: 'group_not_found' }
  if (!group.members.includes(callerUid)) return { ok: false, reason: 'not_a_member' }
  if (!group.members.includes(payeeUid)) return { ok: false, reason: 'payee_not_member' }
  if (isPlaceholderId(payeeUid)) return { ok: false, reason: 'no_account' }
  return { ok: true }
}

// 回傳給前端的欄位（沒有 createdAt、isPublic 等內部欄位）；只留字串欄位
const FIELDS = ['providerId', 'value', 'label', 'bankCode', 'customName', 'qr']
export interface PublicMethod { id: string; order?: number; [field: string]: string | number | undefined }
export const publicMethodView = (id: string, data: Record<string, unknown> | null | undefined) => {
  const out: PublicMethod = { id }
  for (const k of FIELDS) if (typeof data?.[k] === 'string') out[k] = data[k] as string
  if (typeof data?.order === 'number') out.order = data.order
  return out
}

// 依 order 排序，沒有 order 的（舊資料）排在後面，再依 id 讓順序穩定。只用 order，不回傳建立時間
export const sortPublicMethods = (methods: PublicMethod[]) =>
  [...methods].sort((a, b) => {
    const oa = typeof a.order === 'number' ? a.order : Infinity
    const ob = typeof b.order === 'number' ? b.order : Infinity
    if (oa !== ob) return oa < ob ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
