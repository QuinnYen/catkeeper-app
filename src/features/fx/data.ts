// 旅程的 Firestore 讀寫（資料存取層）：畫面不直接組路徑。旅程文件欄位見 私有文件（project-notes）。
import { collection, doc, setDoc, updateDoc, deleteDoc, getDocs, query, where, serverTimestamp, deleteField, Timestamp } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { tripsPath, transactionsPath } from '../ledger/paths.ts'
import { invalidateMonthCache } from '../ledger/monthCache.ts'
import { fxSettingsPath } from './paths.ts'
import { purgeTrip as purgeTripCore } from './trashPurge.ts'
import type { Uid } from '../../types/group.ts'
import type { Transaction, TripStatsMode } from '../../types/ledger.ts'
import type { CustomRates, CustomShortcut, FxSettings } from '../../types/fx.ts'
import type { TripData } from './trips.ts'

// 早期版本寫過、現在不用的欄位（出發與回程日、旅程自己的換算列與實付幣別）：編輯旅程時順便從文件移除
const LEGACY_FIELDS = ['startDate', 'endDate', 'rows', 'payCurrency']

// data 是 buildTripData 的結果；回傳新旅程 id
export const createTrip = async (uid: Uid, ledgerId: string, data: TripData) => {
  const ref = doc(collection(db, ...tripsPath(uid, ledgerId)))
  await setDoc(ref, { ...data, createdAt: serverTimestamp() })
  return ref.id
}

// 編輯旅程：data 裡沒有的預算、群組綁定（使用者清空了）會從文件移除，舊欄位一併清掉
export const updateTrip = (uid: Uid, ledgerId: string, tripId: string, data: TripData) => {
  const patch: Record<string, unknown> = { ...data }
  if (!('budget' in data)) patch.budget = deleteField()
  if (!('groupId' in data)) patch.groupId = deleteField()
  if (!('ended' in data)) patch.ended = deleteField()
  for (const key of LEGACY_FIELDS) patch[key] = deleteField()
  return updateDoc(doc(db, ...tripsPath(uid, ledgerId), tripId), patch)
}

// 只改記帳顯示狀態（hidden、show、count）；countInStats 一併寫入，舊版程式才讀得懂
export const setTripMode = (uid: Uid, ledgerId: string, tripId: string, mode: TripStatsMode) =>
  updateDoc(doc(db, ...tripsPath(uid, ledgerId), tripId), { statsMode: mode, countInStats: mode === 'count' })

// 結束／恢復旅程：結束＝寫入 ended: true，恢復＝移除欄位
export const setTripEnded = (uid: Uid, ledgerId: string, tripId: string, ended: boolean) =>
  updateDoc(doc(db, ...tripsPath(uid, ledgerId), tripId), { ended: ended ? true : deleteField() })

// ---------- 計算機設定（users/{uid}/settings/fx）----------

// 只寫有改的欄位（merge）；patch 的欄位與驗證見 fxSettings.ts 的 parseSetting
export const saveFxSettings = (uid: Uid, patch: Partial<Pick<FxSettings, 'decimals' | 'defaultAmount' | 'showSymbol' | 'showCurrencyName' | 'keepAmountOnSwitch' | 'taxFreePercent' | 'cardFeePercent' | 'serviceFeePercent' | 'addTaxPercent' | 'tipPercent' | 'showShortcuts' | 'rows'>> & { rowsByBase?: Record<string, string[]> }) => setDoc(doc(db, ...fxSettingsPath(uid)), patch, { merge: true })

// 設定目前旅程（null＝不選旅程）：只動這個帳本那一項，其他帳本的不受影響
export const setCurrentTrip = (uid: Uid, ledgerId: string, tripId: string | null) =>
  setDoc(doc(db, ...fxSettingsPath(uid)), { currentTripByLedger: { [ledgerId]: tripId ?? deleteField() } }, { merge: true })

// 自訂匯率：整個 customRates 欄位一起寫（mergeFields 會取代整個欄位，單純 merge 會留下已刪除的鍵）
export const saveCustomRates = (uid: Uid, customRates: CustomRates) => setDoc(doc(db, ...fxSettingsPath(uid)), { customRates }, { mergeFields: ['customRates'] })

// 自訂捷徑：整個 customShortcuts 欄位一起寫（理由同上）
export const saveCustomShortcuts = (uid: Uid, customShortcuts: CustomShortcut[]) => setDoc(doc(db, ...fxSettingsPath(uid)), { customShortcuts }, { mergeFields: ['customShortcuts'] })

// 還原預設值：刪掉整份設定文件
export const resetFxSettings = (uid: Uid) => deleteDoc(doc(db, ...fxSettingsPath(uid)))

// ---------- 旅程垃圾桶（見 trash.ts、trashPurge.ts）----------

// 移到垃圾桶：只寫 deletedAt，帳目不動。用客戶端時間（不是 serverTimestamp），寫入當下就有值，旅程不會在列表上閃一下又消失
export const trashTrip = (uid: Uid, ledgerId: string, tripId: string) =>
  updateDoc(doc(db, ...tripsPath(uid, ledgerId), tripId), { deletedAt: Timestamp.now() })

export const restoreTrip = (uid: Uid, ledgerId: string, tripId: string) =>
  updateDoc(doc(db, ...tripsPath(uid, ledgerId), tripId), { deletedAt: deleteField() })

// 旅程的全部帳目（永久刪除前預覽筆數與要退回的餘額用）
export const loadTripTxs = async (uid: Uid, ledgerId: string, tripId: string) =>
  (await getDocs(query(collection(db, ...transactionsPath(uid, ledgerId)), where('tripId', '==', tripId)))).docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction)

// 永久刪除：連同帳目刪除並退回餘額，見 trashPurge.ts；opts.maxTxs 限制這次最多刪幾筆
// 永久刪除會刪帳目：統計頁的過去月份快取要清掉（中途失敗也可能已刪了一部分，所以不論成敗都清）
export const purgeTrip = (uid: Uid, ledgerId: string, tripId: string, opts?: { maxTxs?: number }) => purgeTripCore(db, uid, ledgerId, tripId, opts).finally(() => invalidateMonthCache(uid, ledgerId))
