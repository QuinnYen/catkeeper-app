// 「匯入/匯出 CSV」區塊（共通元件）：匯率設定「基本」分頁最底下放整個帳本的範圍；帶 tripId 時是單一旅程的範圍。
// 匯出：固定格式 CSV（export.js）。匯入：選檔 → 預覽（旅程、帳戶、類別對應，金額雙幣別）→ 確認才寫入（write.js）。
import { useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import BackClose from '../../../components/BackClose'
import { getDocs, collection } from 'firebase/firestore'
import { db } from '../../../config/firebase'
import { getCurrency, fetchExchangeRate } from '../../../config/currencies'
import useCsvGate from '../../../hooks/useCsvGate'
import { useI18n } from '../../../i18n/I18nProvider'
import { useLedger } from '../../ledger/LedgerContext'
import { transactionsPath } from '../../ledger/paths'
import useDeliverFile from '../../ledger/useDeliverFile'
import { loadTripTxs } from '../data'
import { liveTrips, tripHome } from '../trips'
import { buildTripCsv, tripCsvFileName } from './export'
import { parseImportCsv } from './parse'
import { buildImportPlan, defaultMapping, fileTrips, fileAccounts, fileCategories, legacyToRecords, summarizePlan, planCategoryAdds, recordTxId, NEW, NONE } from './plan'
import { fetchExistingIds, writeImport } from './write'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }
const heading = { fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }
const hint = { fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.6 }
const select = { width: '100%', minWidth: 0, boxSizing: 'border-box', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-bg)', color: 'var(--cs-text)' }
const outline = (disabled) => ({ flex: 1, padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: disabled ? 'not-allowed' : 'pointer' })
const primary = (disabled) => ({ flex: 1, padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })
const subHeading = { fontSize: 13, color: 'var(--cs-text-sub)' }
const MAX_PROBLEMS = 20

const money = (n, c) => {
  const d = getCurrency(c)?.decimals ?? 2
  return `${c} ${n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`
}

// 對應表的一列：左右各占一半（標題｜選單）。容器窄到放不下兩個 140px 的欄位時，auto-fit 會自動改成上下排
const MapRow = ({ label, children }) => (
  <label style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', alignItems: 'center', gap: '4px 12px', fontSize: 14, color: 'var(--cs-text)' }}>
    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', overflowWrap: 'anywhere' }}>{label}</span>
    {children}
  </label>
)

const TripCsvPanel = ({ tripId = null }) => {
  const { uid, ledger, accounts, categories, categoryDocs, catName, trips, tripsReady, showToast } = useLedger()
  const { t } = useI18n()
  const ensureCsvAllowed = useCsvGate()
  const deliver = useDeliverFile(ledger.id)
  const fileInput = useRef(null)
  const [busy, setBusy] = useState(false)
  const [parsed, setParsed] = useState(null)
  const [fileName, setFileName] = useState('')
  const [existing, setExisting] = useState(new Set())
  const [overrides, setOverrides] = useState({ trips: {}, accounts: {}, categories: {}, opening: {} })
  const [legacyTripId, setLegacyTripId] = useState('')
  const [fallbackRates, setFallbackRates] = useState({})
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState(null)
  const [failed, setFailed] = useState(false)

  const live = useMemo(() => liveTrips(trips), [trips])
  const usable = useMemo(() => accounts.filter((a) => a.kind !== 'group' && !a.archived), [accounts])
  const scopeTrip = tripId ? live.find((x) => x.id === tripId) : null
  const legacy = parsed?.format === 'legacy'
  const forceTripId = tripId ?? (legacy ? legacyTripId || null : null)
  const forceTrip = live.find((x) => x.id === forceTripId)

  // 舊格式要先知道旅程的幣別才能轉成標準紀錄
  const converted = useMemo(() => {
    if (!parsed) return { records: [], errors: [] }
    if (!legacy) return { records: parsed.records, errors: [] }
    if (!forceTrip) return { records: [], errors: [] }
    return legacyToRecords(parsed.records, { tripCurrency: forceTrip.currency, homeCurrency: tripHome(forceTrip, ledger.baseCurrency) })
  }, [parsed, legacy, forceTrip, ledger.baseCurrency])
  const records = converted.records

  const files = useMemo(() => ({ trips: fileTrips(records), accounts: fileAccounts(records), categories: fileCategories(records) }), [records])
  const defaults = useMemo(() => defaultMapping(files, { liveTrips: live, accounts: usable, categories, nameOf: catName }), [files, live, usable, categories, catName])
  const mapping = useMemo(() => ({
    trips: { ...defaults.trips, ...overrides.trips }, accounts: { ...defaults.accounts, ...overrides.accounts },
    categories: { ...defaults.categories, ...overrides.categories }, opening: { ...defaults.opening, ...overrides.opening },
  }), [defaults, overrides])

  const plan = useMemo(() => {
    if (!parsed || records.length === 0) return null
    return buildImportPlan({ records, hash: parsed.hash, ledger, accounts, trips, categories, mapping, forceTripId, existingIds: existing, fallbackRates })
  }, [parsed, records, ledger, accounts, trips, categories, mapping, forceTripId, existing, fallbackRates])
  const catPlan = useMemo(() => (plan ? planCategoryAdds(categoryDocs, plan.newCategories, catName) : { sets: [] }), [plan, categoryDocs, catName])
  const summary = plan ? summarizePlan(plan.items) : null

  const problems = [
    ...(parsed?.errors ?? []), ...converted.errors, ...(plan?.errors ?? []),
    ...(catPlan.error ? [{ rowNo: 0, reason: `cat_${catPlan.error}`, detail: catPlan.detail }] : []),
    ...(legacy && !forceTrip ? [{ rowNo: 0, reason: 'trip' }] : []),
  ]
  const canRun = !!plan && !busy && !result && problems.length === 0 && summary.fresh > 0
  const missingRates = [...new Set((plan?.errors ?? []).filter((e) => e.reason === 'baseRate').map((e) => e.detail))]

  const reset = () => {
    setParsed(null); setFileName(''); setExisting(new Set()); setOverrides({ trips: {}, accounts: {}, categories: {}, opening: {} })
    setLegacyTripId(''); setFallbackRates({}); setResult(null); setFailed(false); setProgress('')
  }
  const closePreview = () => { if (!busy) reset() }
  const setOverride = (section, key, value) => setOverrides((o) => ({ ...o, [section]: { ...o[section], [key]: value } }))

  const exportCsv = () => {
    if (busy || !ensureCsvAllowed()) return
    setBusy(true)
    ;(async () => {
      try {
        const txs = tripId ? await loadTripTxs(uid, ledger.id, tripId) : (await getDocs(collection(db, ...transactionsPath(uid, ledger.id)))).docs.map((d) => ({ id: d.id, ...d.data() }))
        const { csv, count } = buildTripCsv({ ledger, accounts, transactions: txs, categories, trips, tripId, t })
        if (count === 0) return showToast?.(t('tripCsv.exportEmpty'))
        await deliver({ content: csv, filename: tripCsvFileName(scopeTrip?.name ?? ledger.name), mime: 'text/csv;charset=utf-8;', format: 'csv' })
      } catch (e) {
        console.error('Trip CSV export failed', e)
        alert(t('group.exportFailed'))
      } finally {
        setBusy(false)
      }
    })()
  }

  const pickFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // 同一個檔案可以再選一次
    if (!file) return
    reset()
    setFileName(file.name)
    const p = parseImportCsv(await file.text())
    setParsed(p)
    try {
      setExisting(await fetchExistingIds(uid, ledger.id, p.records.map((r) => recordTxId(r, p.hash))))
    } catch (err) {
      console.error('Failed to check existing entries', err)
    }
  }

  const loadRates = async () => {
    setBusy(true)
    try {
      const pairs = await Promise.all(missingRates.map((c) => fetchExchangeRate(c, ledger.baseCurrency).then((r) => [c, r]).catch(() => null)))
      setFallbackRates((prev) => ({ ...prev, ...Object.fromEntries(pairs.filter(Boolean)) }))
    } finally {
      setBusy(false)
    }
  }

  const run = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const r = await writeImport(uid, ledger.id, { plan, categorySets: catPlan.sets }, (d, n) => setProgress(`${d} / ${n}`))
      setResult(r)
      showToast?.(t('tripCsv.done', { written: r.written, skipped: r.skipped }))
    } catch (err) {
      console.error('Trip CSV import failed', err)
      setFailed(true)
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  const reasonText = (p) => {
    const key = `tripCsv.err.${p.reason}`
    const text = t(key, { detail: p.detail ?? '' })
    return `${p.rowNo ? t('tripCsv.row', { n: p.rowNo }) : ''}${text}${p.detail && !text.includes(String(p.detail)) ? ` (${p.detail})` : ''}`
  }

  return (
    <div style={card}>
      <div style={heading}>{t('tripCsv.title')}</div>
      <div style={hint}>{t(tripId ? 'tripCsv.descTrip' : 'tripCsv.desc')}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={exportCsv} disabled={busy || !tripsReady} style={outline(busy || !tripsReady)}>{busy && !parsed ? t('common.processing') : t('tripCsv.export')}</button>
        <button onClick={() => fileInput.current?.click()} disabled={busy || !tripsReady} style={outline(busy || !tripsReady)}>{t('tripCsv.import')}</button>
      </div>
      <input ref={fileInput} type="file" accept=".csv,text/csv" onChange={pickFile} aria-label={t('tripCsv.file')} style={{ display: 'none' }} />

      {parsed && (
        <>
        <BackClose onClose={closePreview} />
        <div onClick={closePreview} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--cs-overlay)' }} />
        <div
          role="dialog" aria-modal="true" aria-label={t('tripCsv.preview')}
          style={{ position: 'fixed', left: 12, right: 12, top: '50%', transform: 'translateY(-50%)', margin: '0 auto', maxWidth: 520, maxHeight: '88vh', zIndex: 201, background: 'var(--cs-bg)', borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 10px', borderBottom: '0.5px solid var(--cs-border)' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t('tripCsv.title')}</div>
          <button onClick={closePreview} disabled={busy} aria-label={t('tripCsv.close')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', cursor: busy ? 'not-allowed' : 'pointer', padding: 4, display: 'flex' }}><X size={20} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, color: 'var(--cs-text)' }}>{t('tripCsv.fileInfo', { name: fileName, n: parsed.records.length })}</div>

          {legacy && !tripId && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={subHeading}>{t('tripCsv.legacyPick')}</div>
              <select value={legacyTripId} onChange={(e) => setLegacyTripId(e.target.value)} style={select} aria-label={t('tripCsv.trip')}>
                <option value="">{t('tripCsv.pickTrip')}</option>
                {live.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.currency})</option>)}
              </select>
            </div>
          )}
          {forceTrip && <div style={hint}>{t('tripCsv.forced', { name: forceTrip.name })}</div>}

          {plan && !forceTripId && files.trips.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={subHeading}>{t('tripCsv.mapTrips')}</div>
              {files.trips.map((f) => (
                <div key={f.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <MapRow label={f.name}>
                    <select value={mapping.trips[f.key]} onChange={(e) => setOverride('trips', f.key, e.target.value)} style={select} aria-label={t('tripCsv.mapTripAria', { name: f.name })}>
                      <option value={NEW}>{t('tripCsv.newTrip', { name: f.name })}</option>
                      {live.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.currency})</option>)}
                      <option value={NONE}>{t('tripCsv.noTrip')}</option>
                    </select>
                  </MapRow>
                  {f.currencies.length > 1 && <div style={hint}>{t('tripCsv.multiCurrency', { list: f.currencies.join(', ') })}</div>}
                </div>
              ))}
            </div>
          )}

          {plan && files.accounts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={subHeading}>{t('tripCsv.mapAccounts')}</div>
              {files.accounts.map((f) => (
                <div key={f.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <MapRow label={f.name}>
                    <select value={mapping.accounts[f.name]} onChange={(e) => setOverride('accounts', f.name, e.target.value)} style={select} aria-label={t('tripCsv.mapAccountAria', { name: f.name })}>
                      <option value={NEW}>{t('tripCsv.newAccount', { name: f.name, currency: f.currency || ledger.baseCurrency })}</option>
                      {usable.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
                    </select>
                  </MapRow>
                  {mapping.accounts[f.name] === NEW && (
                    <MapRow label={t('tripCsv.opening')}>
                      <input value={mapping.opening[f.name]} onChange={(e) => setOverride('opening', f.name, e.target.value)} inputMode="decimal" aria-label={t('tripCsv.openingAria', { name: f.name })} style={{ ...select, textAlign: 'right' }} />
                    </MapRow>
                  )}
                </div>
              ))}
            </div>
          )}

          {plan && files.categories.some((f) => defaults.categories[f.mapKey] !== f.key) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={subHeading}>{t('tripCsv.mapCategories')}</div>
              {files.categories.filter((f) => defaults.categories[f.mapKey] !== f.key).map((f) => (
                <MapRow key={f.mapKey} label={f.name || f.key}>
                  <select value={mapping.categories[f.mapKey]} onChange={(e) => setOverride('categories', f.mapKey, e.target.value)} style={select} aria-label={t('tripCsv.mapCategoryAria', { name: f.name || f.key })}>
                    <option value={NEW}>{t('tripCsv.newCategory', { name: f.name || f.key })}</option>
                    {categories[f.kind === 'income' ? 'income' : 'expense'].map((c) => <option key={c.key} value={c.key}>{catName(f.kind, c.key)}</option>)}
                  </select>
                </MapRow>
              ))}
            </div>
          )}

          {plan?.recalc > 0 && <div style={hint}>{t('tripCsv.recalc', { n: plan.recalc, currency: ledger.baseCurrency })}</div>}
          {missingRates.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={hint}>{t('tripCsv.needRates', { list: missingRates.join(', '), currency: ledger.baseCurrency })}</div>
              <button onClick={loadRates} disabled={busy} style={outline(busy)}>{t('tripCsv.useCurrentRates')}</button>
            </div>
          )}
          {summary?.estimated > 0 && <div style={hint}>{t('tripCsv.estimated', { n: summary.estimated })}</div>}

          {problems.length > 0 && (
            <div role="alert" style={{ border: '0.5px solid var(--cs-danger)', borderRadius: 6, padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cs-danger)' }}>{t('tripCsv.problems', { n: problems.length })}</div>
              {problems.slice(0, MAX_PROBLEMS).map((p, i) => <div key={i} style={{ fontSize: 12.5, color: 'var(--cs-text)' }}>{reasonText(p)}</div>)}
              {problems.length > MAX_PROBLEMS && <div style={hint}>{t('tripCsv.moreProblems', { n: problems.length - MAX_PROBLEMS })}</div>}
            </div>
          )}

          {summary && summary.total > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>{t('tripCsv.preview')}</div>
              <div style={{ fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.7 }}>
                {t('tripCsv.summary', { fresh: summary.fresh, income: summary.incomes, skipped: summary.skipped })}<br />
                {t('tripCsv.range', { from: summary.from, to: summary.to })}<br />
                {Object.keys(summary.byCurrency).length > 0 && t('tripCsv.totals', {
                  list: Object.entries(summary.byCurrency).map(([c, n]) => money(n, c)).join(' / '), base: money(summary.base, ledger.baseCurrency),
                })}
              </div>
              {(plan.newTrips.length > 0 || plan.newAccounts.length > 0 || plan.newCategories.length > 0) && (
                <div style={hint}>{t('tripCsv.willCreate', { trips: plan.newTrips.length, accounts: plan.newAccounts.length, categories: plan.newCategories.length })}</div>
              )}
              <div style={hint}>{t('tripCsv.sample')}{plan.items.slice(0, 5).map((x) => {
                const base = x.data.currency !== ledger.baseCurrency ? ` ≈ ${money(x.data.baseAmount, ledger.baseCurrency)}` : ''
                return `${x.data.date} ${x.data.note || x.data.title || catName(x.data.type, x.data.category)} ${money(x.data.amount, x.data.currency)}${base}`
              }).join('; ')}</div>
            </div>
          )}

          <div style={hint}>{t('tripCsv.limits')}</div>
          {failed && <div role="alert" style={{ fontSize: 12.5, color: 'var(--cs-danger)' }}>{t('tripCsv.failed')}</div>}
          {result && <div role="status" style={{ fontSize: 13, color: 'var(--cs-text)' }}>{t('tripCsv.done', { written: result.written, skipped: result.skipped })}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, padding: '10px 16px calc(env(safe-area-inset-bottom, 0px) + 12px)', borderTop: '0.5px solid var(--cs-border)' }}>
          {!result && <button onClick={run} disabled={!canRun} style={primary(!canRun)}>{busy && progress ? t('tripCsv.writing', { progress }) : t('tripCsv.confirm', { n: summary?.fresh ?? 0 })}</button>}
          <button onClick={closePreview} disabled={busy} style={outline(busy)}>{result ? t('tripCsv.close') : t('common.cancel')}</button>
        </div>
        </div>
        </>
      )}
    </div>
  )
}

export default TripCsvPanel
