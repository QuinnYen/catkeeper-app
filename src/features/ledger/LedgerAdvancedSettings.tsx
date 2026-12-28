// 設定頁「進階」分頁：週開始日、月開始日、年開始月（帳本層級）。只影響月曆、總計、圖表與預算怎麼分期間，資料不變；選了立刻儲存。
import { useState } from 'react'
import type { Ledger } from '../../types/ledger'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { updateLedgerPeriod } from './data'
import { periodSettings } from './dates'
import { NativeSelect } from '@/components/ui/native-select'

const WEEK_STARTS = [0, 1, 6]
const MONTH_STARTS = [...Array.from({ length: 28 }, (_, i) => i + 1), 0] // 0 = 月末

const LedgerAdvancedSettings = () => {
  const { uid, ledger, showToast } = useLedger()
  const { t } = useI18n()
  const { monthStartDay, weekStartDay, yearStartMonth } = periodSettings(ledger)
  const [busy, setBusy] = useState(false)

  const save = async (patch: Parameters<typeof updateLedgerPeriod>[2]) => {
    setBusy(true)
    try {
      await updateLedgerPeriod(uid, ledger.id, patch)
      showToast(t('ledger.edit.saved'))
    } catch (e) {
      console.error('Failed to save ledger period settings', e)
      showToast(t('ledger.edit.failed'))
    }
    setBusy(false)
  }

  return (
    <div style={{ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label style={{ fontSize: 13, color: 'var(--cs-text-sub)' }}>
        {t('ledger.adv.weekStart')}
        <NativeSelect style={{ marginTop: 6 }} value={weekStartDay} disabled={busy} onChange={(e) => save({ weekStartDay: Number(e.target.value) })}>
          {WEEK_STARTS.map((d) => <option key={d} value={d}>{t(`ledger.adv.week.${d}`)}</option>)}
        </NativeSelect>
      </label>
      <label style={{ fontSize: 13, color: 'var(--cs-text-sub)' }}>
        {t('ledger.adv.monthStart')}
        <NativeSelect style={{ marginTop: 6 }} value={monthStartDay} disabled={busy} onChange={(e) => save({ monthStartDay: Number(e.target.value) })}>
          {MONTH_STARTS.map((d) => <option key={d} value={d}>{d === 0 ? t('ledger.adv.monthEnd') : t('ledger.adv.day', { n: d })}</option>)}
        </NativeSelect>
      </label>
      <label style={{ fontSize: 13, color: 'var(--cs-text-sub)' }}>
        {t('ledger.adv.yearStart')}
        <NativeSelect style={{ marginTop: 6 }} value={yearStartMonth} disabled={busy} onChange={(e) => save({ yearStartMonth: Number(e.target.value) })}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{t('ledger.adv.monthN', { n: m })}</option>)}
        </NativeSelect>
      </label>
      <label style={{ fontSize: 13, color: 'var(--cs-text-sub)' }}>
        {t('ledger.adv.holiday')}
        <NativeSelect style={{ marginTop: 6 }} value={ledger.holidayAdjust ?? 'none'} disabled={busy} onChange={(e) => save({ holidayAdjust: e.target.value as Ledger['holidayAdjust'] })}>
          {['none', 'before', 'after'].map((m) => <option key={m} value={m}>{t(`ledger.adv.holiday.${m}`)}</option>)}
        </NativeSelect>
        <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 4, lineHeight: 1.6 }}>{t('ledger.adv.holidayHint')}</span>
      </label>
      <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.7 }}>
        <div>{t('ledger.adv.hint')}</div>
        <div>{t('ledger.adv.example')}</div>
      </div>
    </div>
  )
}

export default LedgerAdvancedSettings
