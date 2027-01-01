// /fx/currencies — 幣別：計算機顯示哪些幣別、順序、自訂匯率。底部列的「幣別」進來，標題列返回計算機。
// 換算列與自訂匯率都存在帳號設定（users/{uid}/settings/fx 的 rows、customRates），不跟旅程或帳本走。
// 訪客只能調整換算列（存本機），不能自訂匯率。
import { defaultRowsFor } from './fxSettings'
import { detectCurrencyHere } from '../ledger/detectCurrency'
import { useNavigate } from 'react-router-dom'
import LoadingScreen from '../../components/LoadingScreen'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import { useState, type ReactNode } from 'react'
import CurrencyEditor from './CurrencyEditor'
import FxTabBar from './FxTabBar'
import { useFxMemberNav } from './hooks'
import UserHeader from '../../components/UserHeader'
import { useFxCalc } from './useFxCalc'
import { saveCustomRates } from './data'
import { sanitizeRows } from './fxMath'
import { readLocalCalc, writeLocalCalc } from './fxLocalPrefs'
import { ROUTES } from '../../routes'
import { useBackTo } from '../../hooks/useBackTo'

const Shell = ({ title, subtitle, tabBar, children }: { title: string; subtitle?: string; tabBar: ReactNode; children: ReactNode }) => {
  const { t } = useI18n()
  const back = useBackTo(ROUTES.fx)
  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <UserHeader title={title} onBack={back} backLabel={t('tab.fx')}>
        {subtitle && <div style={{ fontSize: 12, opacity: 0.8, marginTop: 10 }}>{subtitle}</div>}
      </UserHeader>
      <div className="cs-body" style={{ padding: 16, maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {children}
      </div>
      {tabBar}
    </div>
  )
}

const FxCurrenciesPage = () => {
  const { t } = useI18n()
  const calc = useFxCalc()
  const { settings } = calc
  const nav = useFxMemberNav()
  if (!calc.tripsReady || !calc.ready) return <LoadingScreen />
  return (
    <Shell title={t('fx.cur.title')} tabBar={<FxTabBar active="currencies" {...nav} />}>
      <CurrencyEditor
        base={calc.base} rows={calc.rows} onRowsChange={calc.saveRows}
        customRates={settings.customRates}
        onCustomRatesChange={(next) => saveCustomRates(calc.uid, next).catch((e) => console.error('Failed to save custom rates', e))}
      />
    </Shell>
  )
}

// 訪客：換算列存本機，沒有自訂匯率
export const FxCurrenciesGuest = () => {
  const { t } = useI18n()
  const { user } = useApp()
  const navigate = useNavigate()
  const [local, setLocal] = useState(() => readLocalCalc(localStorage, user!.uid))
  const [base] = useState(detectCurrencyHere) // 訪客的基準幣：依裝置語言與時區推測，和計算機頁一致
  const rows = sanitizeRows(local.rows) ?? defaultRowsFor(base)
  return (
    <Shell title={t('fx.cur.title')} tabBar={<FxTabBar active="currencies" onCurrencies={() => navigate(ROUTES.fxCurrencies, { replace: true })} />}>
      <CurrencyEditor
        base={base} rows={rows} customRates={null} onCustomRatesChange={() => {}}
        onRowsChange={(next) => { writeLocalCalc(localStorage, user!.uid, { rows: next }); setLocal((prev) => ({ ...prev, rows: next })) }}
      />
    </Shell>
  )
}

export default FxCurrenciesPage
