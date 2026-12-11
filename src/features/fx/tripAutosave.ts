// 編輯旅程自動儲存的判斷（純函式）：欄位 → 要不要寫入。
// 驗證失敗不寫入（回報原因給畫面提示）；內容和上次寫入的一樣（含剛打開時）也不寫。
import { buildTripData, type TripFields } from './trips.ts'

// lastJson：上次成功寫入（或剛打開時）的 JSON 字串，沒有就傳 null
export const planAutoSave = (fields: TripFields, lastJson: string | null) => {
  const built = buildTripData(fields)
  if (!built.ok) return { action: 'invalid' as const, reason: built.reason }
  const json = JSON.stringify(built.data)
  if (json === lastJson) return { action: 'skip' as const }
  return { action: 'save' as const, data: built.data, json }
}
