// 設定頁「基本」分頁最上面的帳本卡片：下拉選單切換帳本，下方可編輯（改名、刪除）目前帳本與新增帳本。
// 新增帳本要先說明統計幣別建立後不可改。從前是帳本主頁左上角的彈出選單（LedgerMenu），現在放在設定裡。
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import CurrencySelect from '../../components/CurrencySelect'
import { PINNED_CURRENCIES } from '../../config/currencies'
import { useLedger } from './LedgerContext'
import { createLedger, renameLedger } from './data'
import { deleteLedger } from '../../utils/ledgerApi'
import { MAX_LEDGERS, LEDGER_NAME_MAX } from './constants'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }
const input = { display: 'block', width: '100%', marginTop: 6, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', background: 'var(--cs-bg)', outline: 'none', boxSizing: 'border-box' }
const primary = (busy) => ({ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer' })
const secondary = { flex: 1, padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer' }

const LedgerSwitchCard = () => {
  const { uid, ledgers, ledger, setActiveLedger, showToast } = useLedger()
  const { t } = useI18n()
  const [mode, setMode] = useState(null) // null | 'edit' | 'add'
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState(ledger.baseCurrency)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const open = (next) => {
    setError('')
    if (mode === next) return setMode(null)
    setName(next === 'edit' ? ledger.name : '')
    setCurrency(ledger.baseCurrency)
    setMode(next)
  }

  const saveEdit = async () => {
    const trimmed = name.trim()
    if (!trimmed) return setError(t('ledger.new.needName'))
    setBusy(true)
    setError('')
    try {
      await renameLedger(uid, ledger.id, trimmed)
      showToast(t('ledger.edit.saved'))
      setMode(null)
    } catch (e) {
      console.error('Failed to rename ledger', e)
      setError(t('ledger.edit.failed'))
    }
    setBusy(false)
  }

  const remove = async () => {
    if (ledgers.length <= 1 || busy || !window.confirm(t('ledger.edit.deleteConfirm', { name: ledger.name }))) return
    setBusy(true)
    setError('')
    try {
      await deleteLedger(ledger.id)
      showToast(t('ledger.edit.deleted'))
      setMode(null)
    } catch (e) {
      console.error('Failed to delete ledger', e)
      setError(t('ledger.edit.deleteFailed'))
    }
    setBusy(false)
  }

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed) return setError(t('ledger.new.needName'))
    if (ledgers.length >= MAX_LEDGERS) return setError(t('ledger.new.limit', { n: MAX_LEDGERS }))
    setBusy(true)
    setError('')
    try {
      const id = await createLedger(uid, { name: trimmed, baseCurrency: currency, cashName: t('ledger.default.cash') })
      setActiveLedger(id)
      showToast(t('ledger.new.created', { name: trimmed }))
      setMode(null)
    } catch (e) {
      console.error('Failed to create ledger', e)
      setError(t('ledger.new.failed'))
    }
    setBusy(false)
  }

  return (
    <div style={card}>
      <label style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>
        {t('ledger.switch')}
        <select
          value={ledger.id} onChange={(e) => { setMode(null); setError(''); setActiveLedger(e.target.value) }}
          style={{ ...input, appearance: 'auto' }}
        >
          {ledgers.map((l) => <option key={l.id} value={l.id}>{l.name} · {t('ledger.baseCaption', { currency: l.baseCurrency })}</option>)}
        </select>
      </label>

      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => open('edit')} aria-expanded={mode === 'edit'} aria-label={t('ledger.edit.open', { name: ledger.name })} style={secondary}>{t('common.edit')}</button>
        <button onClick={() => open('add')} aria-expanded={mode === 'add'} style={secondary}>{t('ledger.new')}</button>
      </div>

      {mode === 'edit' && (
        <>
          <label style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>
            {t('ledger.new.name')}
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LEDGER_NAME_MAX} autoFocus style={input} />
          </label>
          <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)' }}>{t('ledger.edit.currencyLocked', { currency: ledger.baseCurrency })}</div>
          {error && <div role="alert" style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={saveEdit} disabled={busy} style={primary(busy)}>{busy ? t('common.processing') : t('common.save')}</button>
            <button onClick={() => { setMode(null); setError('') }} disabled={busy} style={secondary}>{t('common.cancel')}</button>
          </div>
          <button onClick={remove} disabled={ledgers.length <= 1 || busy} style={{ width: '100%', padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-danger)', background: 'transparent', color: 'var(--cs-danger)', fontSize: 14, cursor: ledgers.length <= 1 || busy ? 'not-allowed' : 'pointer', opacity: ledgers.length <= 1 ? 0.5 : 1 }}>
            {t('ledger.edit.delete')}
          </button>
          {ledgers.length <= 1 && <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('ledger.edit.deleteLast')}</div>}
        </>
      )}

      {mode === 'add' && (
        <>
          <label style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>
            {t('ledger.new.name')}
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LEDGER_NAME_MAX} placeholder={t('ledger.new.namePlaceholder')} autoFocus style={input} />
          </label>
          <div>
            <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginBottom: 6 }}>{t('ledger.new.currency')}</div>
            <CurrencySelect value={currency} onChange={setCurrency} pinned={PINNED_CURRENCIES} />
            <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 6, lineHeight: 1.5 }}>{t('ledger.new.currencyHint')}</div>
          </div>
          {error && <div role="alert" style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={create} disabled={busy} style={primary(busy)}>{busy ? t('common.processing') : t('ledger.new.create')}</button>
            <button onClick={() => { setMode(null); setError('') }} disabled={busy} style={secondary}>{t('common.cancel')}</button>
          </div>
        </>
      )}
    </div>
  )
}

export default LedgerSwitchCard
