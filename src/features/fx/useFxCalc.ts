// 計算機與「幣別」頁共用的狀態（已登入、在 LedgerProvider 底下用）：目前旅程（存本機）、帳號層級的換算列與計算機設定。
// 換算列存在 users/{uid}/settings/fx 的 rowsByBase：每種帳本統計幣別各一份（換旅程不會變；換到不同統計幣別的帳本時，沒存過就由統計幣別推導，見 fxSettings.ts 的 resolveRows）。
// 舊版的全域 rows 當作統計幣別 TWD 那一份保留。
import { useMemo, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from '../ledger/LedgerContext'
import { readCurrentTripId } from './fxLocalPrefs'
import { saveFxSettings } from './data'
import { useFxSettings } from './hooks'
import { resolveRows } from './fxSettings'

export const useFxCalc = () => {
  const { uid, ledger, trips, tripsReady, showToast } = useLedger()
  const { t } = useI18n()
  const { settings, ready } = useFxSettings(uid)
  // 垃圾桶中的旅程不能選
  const pickable = useMemo(() => trips.filter((x) => !x.deletedAt), [trips])
  // 目前旅程在「管理旅程」頁選，回到這裡時重新讀（頁面是重新掛載的）
  const [currentId] = useState(() => readCurrentTripId(localStorage, uid, ledger.id))
  const current = pickable.find((x) => x.id === currentId) ?? null

  const base = ledger.baseCurrency
  const rows = useMemo(() => resolveRows(settings, base), [settings, base])
  // 只寫目前統計幣別那一份（merge 會把巢狀的 map 逐鍵合併，其他統計幣別的不受影響）
  const saveRows = (next: string[]) => {
    saveFxSettings(uid, { rowsByBase: { [base]: next } }).catch((e) => { console.error('Failed to save calculator rows', e); showToast(t('fx.trip.failed')) })
  }

  return { uid, ledger, base, tripsReady, ready, settings, current, rows, saveRows }
}
