// /fx — 匯率計算機頁。外層負責資料：目前旅程、帳號的換算列與設定（useFxCalc）、記帳（開記帳面板）。
// 訪客沒有帳本與旅程，只有純換算（FxCalculatorGuest）。
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from '../ledger/LedgerContext'
import FxCalculator from './FxCalculator'
import UserHeader from '../../components/UserHeader'
import HomeButton from '../../components/HomeButton'
import { SkeletonBlock } from '../../components/PageSkeleton'
import FxTabBar, { FX_TABBAR_HEIGHT } from './FxTabBar'
import { DEFAULT_FX_SETTINGS, sanitizeRows } from './fxMath'
import { defaultRowsFor } from './fxSettings'
import { detectCurrencyHere } from '../ledger/detectCurrency'
import { useFxCalc } from './useFxCalc'
import { readLocalCalc, writeLocalCalc } from './fxLocalPrefs'
import { ROUTES } from '../../routes'

const FxCalculatorPage = () => {
  const { openEntry } = useLedger()
  const { t } = useI18n()
  const navigate = useNavigate()
  const calc = useFxCalc()

  // 預設金額只在計算機一開始帶入，所以要等設定載入完才顯示
  // 載入中也放底部列（格子和載入完後一樣，明細要等目前旅程載入才能點），畫面不會整片空白、底部列也不會消失再出現
  if (!calc.tripsReady || !calc.ready) {
    // 版面比照 FxCalculator：三列換算列撐滿、鍵盤貼在底部列上方
    return (
      <div aria-busy="true" style={{ height: '100dvh', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: 'var(--cs-bg)', paddingBottom: `calc(${FX_TABBAR_HEIGHT}px + env(safe-area-inset-bottom, 0px))` }}>
        <span className="sr-only" role="status">{t('common.loading')}</span>
        <UserHeader right={<HomeButton />}>
          <div aria-hidden="true" style={{ width: '40%', margin: '7px auto 0' }}><SkeletonBlock height={16} onHeader /></div>
        </UserHeader>
        <div className="cs-body" aria-hidden="true" style={{ flex: 1, minHeight: 0, width: '100%', boxSizing: 'border-box', padding: '4px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {[0, 1, 2].map((i) => <div key={i} style={{ flex: 1, maxHeight: 92, display: 'flex' }}><span className="cs-sk" style={{ width: '100%', height: 'auto', margin: 0, borderRadius: 8 }} /></div>)}
          <div style={{ marginTop: 'auto' }}><SkeletonBlock height={282} /></div>
        </div>
        <FxTabBar onDetail={() => {}} onCurrencies={() => navigate(ROUTES.fxCurrencies)} onSettings={() => navigate(ROUTES.fxSettings)} />
      </div>
    )
  }

  return (
    <FxCalculator
      base={calc.base} settings={calc.settings} currentTrip={calc.current} rows={calc.rows}
      onRowsChange={calc.saveRows}
      onManageTrips={() => navigate(ROUTES.fxTrips)}
      onOpenDetail={() => navigate(ROUTES.fxTrip(calc.current!.id))} onOpenCurrencies={() => navigate(ROUTES.fxCurrencies)} onOpenSettings={() => navigate(ROUTES.fxSettings)}
      canRecord onRecord={(preset) => openEntry(undefined, preset)}
    />
  )
}

// 訪客：沒有帳本、旅程，也不能記帳；換算列存本機
export const FxCalculatorGuest = () => {
  const { user } = useApp()
  const navigate = useNavigate()
  const [local, setLocal] = useState(() => readLocalCalc(localStorage, user!.uid))
  // 訪客沒有帳本：基準幣依裝置語言與時區推測（detectCurrency），沒存過換算列時第一列就是它
  const [base] = useState(detectCurrencyHere)
  const rows = sanitizeRows(local.rows) ?? defaultRowsFor(base)
  const saveRows = (next: string[]) => {
    writeLocalCalc(localStorage, user!.uid, { rows: next })
    setLocal((prev) => ({ ...prev, rows: next }))
  }
  return (
    <FxCalculator
      base={base} settings={DEFAULT_FX_SETTINGS} currentTrip={null} rows={rows}
      onRowsChange={saveRows}
      onOpenCurrencies={() => navigate(ROUTES.fxCurrencies)}
      canRecord={false} onRecord={() => {}}
    />
  )
}

export default FxCalculatorPage
