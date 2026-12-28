// 新增／編輯旅程的底部面板：名稱、旅行地貨幣、母國貨幣、預算（選填，母國貨幣）、記帳顯示狀態（不顯示／顯示不計入／顯示並計入）。
// 「刪除旅程」只是移到垃圾桶（見 trash.ts），30 天內可以還原。
// 新增：按「儲存」建立。編輯：沒有儲存鈕，欄位改了就自動儲存（停止輸入 0.7 秒後寫入；驗證失敗不寫入並提示；關閉時把還沒寫的補寫；判斷在 tripAutosave.ts）。
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import RequiredMark from '../../components/RequiredMark'
import CurrencySelect from '../../components/CurrencySelect'
import BackClose from '../../components/BackClose'
import { PINNED_CURRENCIES } from '../../config/currencies'
import { useLedger } from '../ledger/LedgerContext'
import { useGroupLinks } from '../ledger/hooks'
import { buildTripData, tripHome, TRIP_NAME_MAX } from './trips'
import { planAutoSave } from './tripAutosave'
import { tripMode, TRIP_MODES } from '../ledger/summary'
import { createTrip, updateTrip, trashTrip } from './data'
import { TRASH_DAYS } from './trash'
import type { Trip, TripStatsMode } from '../../types/ledger'

const inputStyle: CSSProperties = { display: 'block', width: '100%', marginTop: 6, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', background: 'var(--cs-card)', outline: 'none', boxSizing: 'border-box' }
const labelStyle: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)' }
const hintStyle: CSSProperties = { fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 6, lineHeight: 1.5 }

// 預設旅行地貨幣：日圓；母國貨幣本身就是日圓時改美元
const defaultCurrency = (base: string) => (base === 'JPY' ? 'USD' : 'JPY')

// trip：編輯時傳旅程文件；新增不傳。onClose(newTripId?)：新增成功時帶回新旅程 id。onTrashed：有給才顯示「刪除旅程」，旅程移到垃圾桶後呼叫
// （旅程明細頁的刪除在底部列，不傳；帳戶頁的旅程分頁沒有別的刪除入口，所以傳）
const TripSheet = ({ trip, onClose, onTrashed }: { trip?: Trip; onClose: (newTripId?: string) => void; onTrashed?: () => void }) => {
  const { uid, lite, groupLinks, ledger, trips } = useLedger()
  // 記帳底下 Provider 已經訂閱了群組連結，直接用；匯率頁（lite）沒有訂閱，才自己訂一份
  const ownLinks = useGroupLinks(uid, lite ? ledger.id : undefined)
  const links = lite ? ownLinks : groupLinks
  const { t } = useI18n()
  const editing = !!trip
  const [name, setName] = useState(trip?.name ?? '')
  // 母國貨幣預設是帳本的統計幣別（記帳仍以統計幣別存，母國貨幣只影響旅程明細的顯示與預算）
  const [homeCurrency, setHomeCurrency] = useState(tripHome(trip, ledger.baseCurrency))
  const [currency, setCurrency] = useState(trip?.currency ?? defaultCurrency(tripHome(trip, ledger.baseCurrency)))
  const [budget, setBudget] = useState(trip?.budget != null ? String(trip.budget) : '')
  const [statsMode, setStatsMode] = useState<TripStatsMode>(editing ? tripMode(trip) : 'show')
  const [groupId, setGroupId] = useState(trip?.groupId ?? '')
  const [ended, setEnded] = useState(!!trip?.ended)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle') // 編輯的自動儲存狀態
  const fields = { name, currency, homeCurrency, budget, statsMode, groupId, ended }

  // ---- 編輯：自動儲存 ----
  const fieldsRef = useRef(fields)
  useLayoutEffect(() => { fieldsRef.current = fields })
  const [initialJson] = useState(() => (trip ? planAutoSave({ name: trip.name, currency: trip.currency, homeCurrency: tripHome(trip, ledger.baseCurrency), budget: trip.budget != null ? String(trip.budget) : '', statsMode: tripMode(trip), groupId: trip.groupId ?? '', ended: !!trip.ended }, null).json ?? null : null))
  const lastJsonRef = useRef(initialJson) // 上次寫入（或剛打開時）的內容
  const chainRef = useRef(Promise.resolve()) // 寫入排隊，一次一筆，後面的看得到前面更新後的 lastJson
  const flush = () => {
    chainRef.current = chainRef.current.then(async () => {
      const plan = planAutoSave(fieldsRef.current, lastJsonRef.current)
      if (plan.action !== 'save') return
      setStatus('saving')
      try {
        await updateTrip(uid, ledger.id, trip!.id, plan.data)
        lastJsonRef.current = plan.json
        setStatus('saved')
        setError('')
      } catch (e) {
        console.error('Failed to auto-save trip', e)
        setStatus('idle')
        setError(t('fx.trip.failed'))
      }
    })
    return chainRef.current
  }
  const flushRef = useRef(flush)
  useLayoutEffect(() => { flushRef.current = flush })
  useEffect(() => {
    if (!editing) return
    const plan = planAutoSave(fields, lastJsonRef.current)
    if (plan.action === 'invalid') { setError(t('fx.trip.notSaved', { reason: t(`fx.trip.err.${plan.reason}`) })); return }
    setError('')
    if (plan.action !== 'save') return
    const timer = setTimeout(() => flushRef.current(), 700)
    return () => clearTimeout(timer)
  }, [name, currency, homeCurrency, budget, statsMode, groupId, ended]) // eslint-disable-line react-hooks/exhaustive-deps
  // 面板被卸載（例如直接換頁）時，把還沒寫的補寫
  useEffect(() => () => { if (editing) flushRef.current() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // 關閉：先補寫再關；驗證失敗的內容不寫入，直接關（畫面上已經提示過未儲存）
  const close = async () => {
    if (editing) await flushRef.current()
    onClose()
  }

  const save = async () => {
    const built = buildTripData({ name, currency, homeCurrency, budget, statsMode, groupId, ended })
    if (!built.ok) return setError(t(`fx.trip.err.${built.reason}`))
    setBusy(true)
    setError('')
    try {
      const id = await createTrip(uid, ledger.id, built.data)
      onClose(id)
    } catch (e) {
      console.error('Failed to save trip', e)
      setError(t('fx.trip.failed'))
      setBusy(false)
    }
  }

  const moveToTrash = async () => {
    if (!window.confirm(t('fx.trip.deleteConfirm', { name: trip!.name, days: TRASH_DAYS }))) return
    setBusy(true)
    setError('')
    try {
      await trashTrip(uid, ledger.id, trip!.id)
      onTrashed?.()
      onClose()
    } catch (e) {
      console.error('Failed to move trip to trash', e)
      setError(t('fx.trip.failed'))
      setBusy(false)
    }
  }

  // 只列已連結到帳本的群組；已被其他旅程綁走的不能再選（垃圾桶中的旅程不算）
  const takenGroups = new Set(trips.filter((x) => x.groupId && !x.deletedAt && x.id !== trip?.id).map((x) => x.groupId))
  const groupChoices = (links ?? []).filter((l) => !takenGroups.has(l.id))

  const title = t(editing ? 'fx.trip.edit' : 'fx.trip.new')
  return (
    <>
      <BackClose onClose={close} />
      <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--cs-overlay)' }} />
      <div
        className="cs-sheet" role="dialog" aria-modal="true" aria-label={title}
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, margin: '0 auto', maxWidth: 480, zIndex: 201, maxHeight: '92vh', overflowY: 'auto', background: 'var(--cs-bg)', borderRadius: '16px 16px 0 0', padding: '14px 16px calc(env(safe-area-inset-bottom, 0px) + 16px)', boxShadow: '0 -6px 24px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{title}</div>
          <button onClick={close} aria-label={t('ledger.entry.close')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', cursor: 'pointer', padding: 4, display: 'flex' }}><X size={20} /></button>
        </div>

        <label style={labelStyle}>
          {t('fx.trip.name')}<RequiredMark />
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={TRIP_NAME_MAX} placeholder={t('fx.trip.namePlaceholder')} autoFocus={!editing} aria-required="true" style={inputStyle} />
        </label>

        <div>
          <div style={labelStyle}>{t('fx.trip.currency')}<RequiredMark /></div>
          <div style={{ marginTop: 6 }}><CurrencySelect value={currency} onChange={setCurrency} exclude={[homeCurrency]} pinned={PINNED_CURRENCIES} /></div>
          <div style={hintStyle}>{t('fx.trip.currencyHint')}</div>
        </div>

        <div>
          <div style={labelStyle}>{t('fx.trip.home')}<RequiredMark /></div>
          <div style={{ marginTop: 6 }}><CurrencySelect value={homeCurrency} onChange={setHomeCurrency} exclude={[currency]} pinned={PINNED_CURRENCIES} /></div>
          <div style={hintStyle}>{t('fx.trip.homeHint')}</div>
        </div>

        <label style={labelStyle}>
          {t('fx.trip.budget', { currency: homeCurrency })}
          <input value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" placeholder={t('fx.trip.budgetPlaceholder')} style={inputStyle} />
          <div style={hintStyle}>{t('fx.trip.budgetHint')}</div>
        </label>

        <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend style={{ ...labelStyle, padding: 0 }}>{t('fx.trip.mode')}</legend>
          <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {TRIP_MODES.slice().reverse().map((m) => (
              <label key={m} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--cs-text)', cursor: 'pointer' }}>
                <input type="radio" name="tripStatsMode" value={m} checked={statsMode === m} onChange={() => setStatsMode(m)} style={{ width: 18, height: 18, accentColor: 'var(--cs-rc-stamp)', flexShrink: 0 }} />
                {t(`trip.mode.${m}`)}
              </label>
            ))}
          </div>
          <div style={hintStyle}>{t(`trip.mode.${statsMode}.hint`)}</div>
        </fieldset>

        <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--cs-text)', cursor: 'pointer' }}>
          <input type="checkbox" checked={ended} onChange={(e) => setEnded(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--cs-rc-stamp)', flexShrink: 0 }} />
          {t('fx.trip.ended')}
        </label>
        <div style={{ ...hintStyle, marginTop: -8 }}>{t('fx.trip.endedHint')}</div>

        <div>
          <label style={labelStyle} htmlFor="trip-group">{t('fx.trip.group')}</label>
          <select id="trip-group" value={groupId} onChange={(e) => setGroupId(e.target.value)} style={inputStyle}>
            <option value="">{t('fx.trip.groupNone')}</option>
            {groupChoices.map((g) => <option key={g.id} value={g.id}>{g.groupName}</option>)}
            {groupId && !groupChoices.some((g) => g.id === groupId) && <option value={groupId}>{t('fx.trip.groupUnlinked')}</option>}
          </select>
          <div style={hintStyle}>{t(links && links.length === 0 ? 'fx.trip.groupNoLinks' : 'fx.trip.groupHint')}</div>
        </div>

        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}

        {editing ? (
          <div role="status" style={{ fontSize: 12, color: 'var(--cs-text-mute)', textAlign: 'center', minHeight: 16 }}>
            {status === 'saving' ? t('fx.trip.saving') : status === 'saved' && !error ? t('fx.trip.saved') : t('fx.trip.autosaveHint')}
          </div>
        ) : (
          <button onClick={save} disabled={busy} style={{ width: '100%', padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer' }}>
            {busy ? t('common.processing') : t('common.save')}
          </button>
        )}

        {editing && onTrashed && (
          <>
            <button onClick={moveToTrash} disabled={busy} style={{ width: '100%', padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-danger)', background: 'transparent', color: 'var(--cs-danger)', fontSize: 14, cursor: busy ? 'not-allowed' : 'pointer' }}>{t('fx.trip.delete')}</button>
            <div style={{ ...hintStyle, marginTop: -6 }}>{t('fx.trip.deleteHint', { days: TRASH_DAYS })}</div>
          </>
        )}
      </div>
    </>
  )
}

export default TripSheet
