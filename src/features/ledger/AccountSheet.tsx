// 新增／編輯帳戶的底部面板。幣別建立後不可改。
// 儲存鈕左邊那顆依狀態切換：沒被帳目或固定收支用到＝刪除；用過（或最後一個可用帳戶）＝封存；已封存＝取消封存。
import { useEffect, useState, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import RequiredMark from '../../components/RequiredMark'
import CurrencySelect from '../../components/CurrencySelect'
import { PINNED_CURRENCIES, roundToCurrency } from '../../config/currencies'
import { useLedger } from './LedgerContext'
import { createAccount, updateAccount, setAccountArchived, deleteAccount, accountInUse } from './data'
import { ACCOUNT_TYPES, ACCOUNT_NAME_MAX, ACCOUNT_NOTE_MAX } from './constants'
import { Switch } from '@/components/ui/switch'
import Modal from '../../components/Modal'
import IconPicker from './IconPicker'
import { accountIconKey } from './iconKeys'
import type { Account } from '../../types/ledger'
import { confirmDialog } from '../../utils/dialogs'
import { inputStyle } from '../../components/formStyles'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'

const labelStyle: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)' }
const MAX_BALANCE = 1e11

// 期初餘額可以是負數（信用卡欠款）；空白視為 0。無效回傳 null
const parseBalance = (text: string, currency: string) => {
  const s = text.trim()
  if (s === '' || s === '-') return 0
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  const v = roundToCurrency(Number(s), currency)
  return Math.abs(v) < MAX_BALANCE ? v : null
}

const AccountSheet = ({ account, activeNormalCount, onClose }: { account?: Account; activeNormalCount: number; onClose: () => void }) => {
  const { uid, ledger, showToast } = useLedger()
  const { t, fmt } = useI18n()
  const editing = !!account
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState(account?.type ?? 'bank')
  const [icon, setIcon] = useState<string | null>(account?.icon ?? null) // null：沒選過，顯示（並依種類）用預設圖示，存檔時不寫入
  const [currency, setCurrency] = useState(account?.currency ?? ledger.baseCurrency)
  const [initial, setInitial] = useState(account ? String(account.initialBalance ?? 0) : '')
  const [note, setNote] = useState(account?.note ?? '')
  const [excluded, setExcluded] = useState(account?.excluded ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 最後一個可用的帳戶不能封存或刪除，否則無法記帳
  const isLastActive = editing && !account!.archived && activeNormalCount <= 1
  const checkId = editing && !account!.archived && !isLastActive ? account!.id : null
  const [inUse, setInUse] = useState<boolean | null>(null) // null：查詢中
  const checking = checkId !== null && inUse === null
  const canDelete = checkId !== null && inUse === false

  useEffect(() => {
    if (!checkId) return undefined
    let cancelled = false
    accountInUse(uid, ledger.id, checkId)
      .then((used) => { if (!cancelled) setInUse(used) })
      .catch((e) => {
        console.error('Failed to check account usage', e)
        if (!cancelled) setInUse(true) // 查不到就當作用過，只給封存
      })
    return () => { cancelled = true }
  }, [uid, ledger.id, checkId])

  const run = async (fn: () => Promise<unknown>, doneKey?: string) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      if (doneKey) showToast(t(doneKey))
      onClose()
    } catch (e) {
      console.error('Account operation failed', e)
      setError(t('ledger.account.failed'))
      setBusy(false)
    }
  }

  const save = () => {
    const trimmed = name.trim()
    if (!trimmed) return setError(t('ledger.account.needName'))
    const balance = parseBalance(initial, currency)
    if (balance === null) return setError(t('ledger.account.badBalance'))
    run(
      () => (editing
        ? updateAccount(uid, ledger.id, account!, { name: trimmed, type, initialBalance: balance, icon: icon ?? undefined, note, excluded })
        : createAccount(uid, ledger.id, { name: trimmed, type, currency, initialBalance: balance, icon: icon ?? undefined, note, excluded })),
      editing ? 'ledger.account.saved' : 'ledger.account.created',
    )
  }

  const toggleArchive = () => {
    if (isLastActive) return setError(t('ledger.account.lastOne'))
    run(() => setAccountArchived(uid, ledger.id, account!.id, !account!.archived), account!.archived ? 'ledger.account.unarchived' : 'ledger.account.archived')
  }

  const remove = async () => {
    if (!await confirmDialog(t('ledger.account.deleteConfirm', { name: account!.name }), { danger: true })) return
    run(() => deleteAccount(uid, ledger.id, account!.id), 'ledger.account.deleted')
  }

  return (
    <Modal onClose={onClose} label={t(editing ? 'ledger.account.editTitle' : 'ledger.account.newTitle')} style={{ position: 'fixed', left: 0, right: 0, bottom: 0, margin: '0 auto', maxWidth: 480, zIndex: 201, maxHeight: '92vh', overflowY: 'auto', background: 'var(--cs-bg)', borderRadius: '16px 16px 0 0', padding: '14px 16px calc(env(safe-area-inset-bottom, 0px) + 16px)', boxShadow: '0 -6px 24px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t(editing ? 'ledger.account.editTitle' : 'ledger.account.newTitle')}</div>
          <IconButton onClick={onClose} aria-label={t('ledger.entry.close')}><X size={20} /></IconButton>
        </div>

        <div>
          <label htmlFor="account-name" style={labelStyle}>{t('ledger.account.name')}<RequiredMark /></label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <IconPicker variant="field" value={icon ?? accountIconKey({ type })} onChange={setIcon} disabled={busy} />
            <Input style={{ width: 'auto', marginTop: 0, flex: 1, minWidth: 0 }} id="account-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={ACCOUNT_NAME_MAX} placeholder={t('ledger.account.namePlaceholder')} autoFocus={!editing} aria-required="true" />
          </div>
        </div>

        {/* 種類與幣別並排，兩個的提示文字合在它們下面 */}
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>
            <label style={labelStyle}>
              {t('ledger.account.type')}
              <NativeSelect style={{ marginTop: 6 }} value={type} onChange={(e) => setType(e.target.value)}>
                {ACCOUNT_TYPES.map((k) => <option key={k} value={k}>{t(`ledger.accountType.${k}`)}</option>)}
              </NativeSelect>
            </label>
            <div>
              <div style={labelStyle}>{t('ledger.account.currency')}</div>
              {editing ? (
                <div style={{ ...inputStyle, display: 'flex', alignItems: 'center', marginTop: 6, color: 'var(--cs-text-sub)', background: 'var(--cs-soft)' }}>{account.currency}</div>
              ) : (
                <div style={{ marginTop: 6 }}><CurrencySelect compact value={currency} onChange={setCurrency} pinned={[ledger.baseCurrency, ...PINNED_CURRENCIES]} style={{ width: '100%' }} /></div>
              )}
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 6, lineHeight: 1.5 }}>{t('ledger.account.currencyHint')}</div>
        </div>

        <label style={labelStyle}>
          {t('ledger.account.initial', { currency: editing ? account.currency : currency })}
          <Input style={{ marginTop: 6 }} value={initial} onChange={(e) => setInitial(e.target.value)} inputMode="decimal" placeholder="0" />
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 6, lineHeight: 1.5 }}>
            {editing ? t('ledger.account.initialEditHint', { balance: fmt.money(account.balance ?? 0, account.currency) }) : t('ledger.account.initialHint')}
          </span>
        </label>

        <label style={labelStyle}>
          {t('ledger.account.note')}
          <Input style={{ marginTop: 6 }} value={note} onChange={(e) => setNote(e.target.value)} maxLength={ACCOUNT_NOTE_MAX} />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 14, color: 'var(--cs-text)' }}>
            {t('ledger.account.excluded')}
            <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 2 }}>{t('ledger.account.excludedHint')}</span>
          </span>
          <Switch checked={excluded} onCheckedChange={setExcluded} />
        </label>

        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}

        {/* 編輯時：刪除／封存在左、儲存在右並排；新增只有儲存（整列） */}
        <div style={{ display: 'grid', gridTemplateColumns: editing ? 'minmax(0, 1fr) minmax(0, 4fr)' : '1fr', gap: 8 }}>
          {editing && (canDelete
            ? <Button variant="outline" size="lg" className="w-full border-destructive px-1 text-destructive hover:text-destructive" onClick={remove} disabled={busy}>{t('ledger.account.delete')}</Button>
            : <Button variant="outline" size="lg" className="w-full px-1" onClick={toggleArchive} disabled={busy || checking}>{t(account.archived ? 'ledger.account.unarchive' : 'ledger.account.archive')}</Button>)}
          <Button size="lg" onClick={save} disabled={busy}>
            {busy ? t('common.processing') : t('common.save')}
          </Button>
        </div>

        {editing && !canDelete && <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.5, marginTop: -6 }}>{t('ledger.account.archiveHint')}</div>}
      </Modal>
  )
}

export default AccountSheet
