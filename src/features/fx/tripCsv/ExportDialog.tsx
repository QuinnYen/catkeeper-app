// 匯出 CSV 的選項彈窗：日期範圍（全部、本月、上個月、今年、過去 30 天、自訂起訖）、旅程篩選，再按「匯出」。範圍的計算見 exportRange.ts。
import { useState, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import Modal from '../../../components/Modal'
import { useI18n } from '../../../i18n/I18nProvider'
import { todayStr } from '../../ledger/dates'
import { RANGE_KEYS } from './exportRange'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'

const label: CSSProperties = { fontSize: 13, color: 'var(--cs-text-sub)' }

// trips：可選的旅程 [{ id, name }]；busy：匯出進行中；error：驗證或匯出的錯誤文字；onExport({ key, from, to, tripId })
export interface ExportChoice { key: string; from: string; to: string; tripId: string }

const ExportDialog = ({ trips, busy, error, onExport, onClose }: { trips: { id: string; name: string }[]; busy: boolean; error: string; onExport: (choice: ExportChoice) => void; onClose: () => void }) => {
  const { t } = useI18n()
  const [key, setKey] = useState('all')
  const [from, setFrom] = useState(todayStr())
  const [to, setTo] = useState(todayStr())
  const [tripId, setTripId] = useState('')
  const close = () => { if (!busy) onClose() }
  return (
    <Modal onClose={close} label={t('tripCsv.exportTitle')} style={{ position: 'fixed', left: 12, right: 12, top: '50%', transform: 'translateY(-50%)', margin: '0 auto', maxWidth: 420, maxHeight: '88vh', zIndex: 201, background: 'var(--cs-bg)', borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 10px', borderBottom: '0.5px solid var(--cs-border)' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t('tripCsv.exportTitle')}</div>
          <button onClick={close} disabled={busy} aria-label={t('tripCsv.close')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', cursor: busy ? 'not-allowed' : 'pointer', padding: 4, display: 'flex' }}><X size={20} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <legend style={{ ...label, padding: 0, marginBottom: 6 }}>{t('tripCsv.rangeTitle')}</legend>
            {RANGE_KEYS.map((k) => (
              <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--cs-text)', cursor: 'pointer' }}>
                <input type="radio" name="tripCsvRange" value={k} checked={key === k} onChange={() => setKey(k)} style={{ width: 18, height: 18, accentColor: 'var(--cs-rc-stamp)', flexShrink: 0 }} />
                {t(`tripCsv.range.${k}`)}
              </label>
            ))}
          </fieldset>
          {key === 'custom' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
              <label style={label}>{t('tripCsv.from')}<Input style={{ marginTop: 4 }} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-required="true" /></label>
              <label style={label}>{t('tripCsv.to')}<Input style={{ marginTop: 4 }} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-required="true" /></label>
            </div>
          )}
          {trips.length > 0 && (
            <label style={label}>{t('tripCsv.tripFilter')}
              <NativeSelect style={{ marginTop: 4 }} value={tripId} onChange={(e) => setTripId(e.target.value)}>
                <option value="">{t('tripCsv.allTrips')}</option>
                {trips.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </NativeSelect>
            </label>
          )}
          <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.6 }}>{t('tripCsv.rangeHint')}</div>
          {error && <div role="alert" style={{ fontSize: 12.5, color: 'var(--cs-danger)' }}>{error}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, padding: '10px 16px calc(env(safe-area-inset-bottom, 0px) + 12px)', borderTop: '0.5px solid var(--cs-border)' }}>
          <Button size="lg" style={{ flex: 1 }} onClick={() => onExport({ key, from, to, tripId })} disabled={busy}>{busy ? t('common.processing') : t('tripCsv.export')}</Button>
          <Button variant="outline" size="lg" style={{ flex: 1 }} onClick={close} disabled={busy}>{t('common.cancel')}</Button>
        </div>
      </Modal>
  )
}

export default ExportDialog
