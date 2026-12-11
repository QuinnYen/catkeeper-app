// migrateMember 用到的純函式（沒有任何 import，方便用 node:test 直接測）

export const round2 = (n: number) => Math.round(n * 100) / 100

// 把 map 的 from 鍵併入 to 鍵（金額相加）；沒有 from 時原樣回傳 null 表示不用改
export const moveKey = (map: Record<string, number> | null | undefined, from: string, to: string): Record<string, number> | null => {
  if (!map || !(from in map)) return null
  const next = { ...map }
  next[to] = round2((next[to] || 0) + next[from])
  delete next[from]
  return next
}

export const swapId = <T>(value: T, from: string, to: string) => (value === from ? to : value)

// 各子集合裡要轉移成員的欄位：maps 是 { uid: 金額 } 的 map，ids 是存單一 uid 的欄位，lists 是 uid 陣列（轉移後去重）
export interface MigrationFields { maps: string[]; ids: string[]; lists?: string[] }
export const MIGRATION_FIELDS: Record<string, MigrationFields> = {
  expenses: { maps: ['payments', 'splits', 'shares'], ids: ['createdBy'] },
  settlements: { maps: [], ids: ['from', 'to', 'settledBy'] },
  incomes: { maps: ['received', 'splits', 'shares'], ids: ['createdBy'] },
  // 群組固定項目規則（P9）：付款人／收款人、份數、比例、自訂金額、分攤對象。比例與份數兩個帳號併成一個時相加才對
  recurring: { maps: ['paidBy', 'shares', 'percentages', 'customAmounts'], lists: ['splitUids'], ids: ['createdBy'] },
}

// 回傳把 fromId 轉成 toUid 的更新內容；沒有需要改的欄位時回傳 null
export const migrationPatch = (data: Record<string, unknown>, fields: MigrationFields, fromId: string, toUid: string) => {
  const patch: Record<string, unknown> = {}
  for (const field of fields.maps) {
    const moved = moveKey(data[field] as Record<string, number> | undefined, fromId, toUid)
    if (moved) patch[field] = moved
  }
  for (const field of fields.lists ?? []) {
    const list = data[field]
    if (Array.isArray(list) && list.includes(fromId)) patch[field] = [...new Set(list.map((u) => swapId(u, fromId, toUid)))]
  }
  for (const field of fields.ids) {
    if (data[field] === fromId) patch[field] = toUid
  }
  return Object.keys(patch).length ? patch : null
}
