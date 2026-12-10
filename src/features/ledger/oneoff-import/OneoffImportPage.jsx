// /fx/import-csv — P26 一次性 CSV 匯入（隱藏網址，沒有選單入口）：選檔 → 選旅程與帳戶對應 → 預覽 → 確認寫入。
// 用完連同整個 oneoff-import 資料夾與 FxShell 的這條路由一起刪除。畫面文字直接寫中文，不進 i18n。
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import UserHeader from '../../../components/UserHeader'
import HomeButton from '../../../components/HomeButton'
import { useLedger } from '../LedgerContext'
import { createAccount } from '../data.js'
import { liveTrips, tripHome } from '../../fx/trips'
import { getCurrency } from '../../../config/currencies'
import { parseImportCsv, buildImportPlan, summarizePlan, TAG_TO_CATEGORY } from './convert.js'
import { fetchExistingIds, writeImport } from './write.js'
import { ROUTES } from '../../../routes'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }
const select = { width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-bg)', color: 'var(--cs-text)' }
const btn = (disabled) => ({ padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })
const NEW = '__new__'
const REASONS = { date: '日期格式錯誤', amount: '金額缺漏或不是正數', sameCurrency: '旅行地貨幣與母國貨幣相同', category: '標籤沒有對應的類別', account: '帳冊沒有對應的帳戶', accountCurrency: '帳戶幣別不是旅程的母國貨幣或旅行地貨幣', base: '旅程的旅行地貨幣與母國貨幣都不是帳本的統計幣別，無法換算', trip: '尚未選旅程', header: '缺少欄位', empty: '檔案是空的', amountRule: '金額不合法' }
const money = (n, c) => `${c} ${n.toLocaleString('en-US', { minimumFractionDigits: getCurrency(c).decimals, maximumFractionDigits: getCurrency(c).decimals })}`

const OneoffImportPage = () => {
  const { uid, ledger, accounts, trips, tripsReady, categories, showToast } = useLedger()
  const navigate = useNavigate()
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState(null) // { hash, records, errors }
  const [tripId, setTripId] = useState('')
  const [mapping, setMapping] = useState({}) // CSV 帳冊名稱 → accountId | NEW
  const [existing, setExisting] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState(null)

  const tripList = useMemo(() => liveTrips(trips), [trips])
  const usable = useMemo(() => accounts.filter((a) => a.kind !== 'group' && !a.archived), [accounts])
  const cards = useMemo(() => [...new Set((parsed?.records ?? []).map((r) => r.card))], [parsed])
  const expenseKeys = useMemo(() => categories.expense.map((c) => c.key), [categories])
  const trip = tripList.find((x) => x.id === tripId)
  const homeCur = trip ? tripHome(trip, ledger.baseCurrency) : ledger.baseCurrency
  const tripCur = trip?.currency

  const pickFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setResult(null)
    setFileName(file.name)
    const p = parseImportCsv(await file.text())
    setParsed(p)
    const names = [...new Set(p.records.map((r) => r.card))]
    setMapping(Object.fromEntries(names.map((n) => [n, usable.find((a) => a.name.trim() === n)?.id ?? NEW])))
    setTripId(tripList.find((x) => x.name.includes('2026') && x.name.includes('大分'))?.id ?? '')
    setExisting(await fetchExistingIds(uid, ledger.id, p.records.map((r) => `imp_${p.hash}_${String(r.rowNo).padStart(3, '0')}`)))
  }

  // 預覽：「新建」的帳戶先用虛擬的台幣帳戶代入（確認時才真正建立）
  const virtual = useMemo(() => cards.filter((c) => mapping[c] === NEW).map((c) => ({ id: `${NEW}:${c}`, name: c, currency: homeCur, kind: 'normal' })), [cards, mapping, homeCur])
  const plan = useMemo(() => {
    if (!parsed) return null
    const map = Object.fromEntries(cards.map((c) => [c, mapping[c] === NEW ? `${NEW}:${c}` : mapping[c]]))
    return buildImportPlan({ records: parsed.records, hash: parsed.hash, tripId, accountMap: map, accounts: [...accounts, ...virtual], baseCurrency: ledger.baseCurrency, homeCurrency: homeCur, tripCurrency: tripCur, expenseKeys, existingIds: existing })
  }, [parsed, cards, mapping, tripId, accounts, virtual, ledger.baseCurrency, homeCur, tripCur, expenseKeys, existing])
  const summary = plan ? summarizePlan(plan.items) : null
  const problems = [...(parsed?.errors ?? []), ...(plan?.errors ?? [])]
  const canRun = !!plan && !busy && problems.length === 0 && summary.fresh > 0 && !!trip && !result

  const run = async () => {
    setBusy(true)
    try {
      const ids = { ...mapping }
      for (const c of cards) {
        if (ids[c] === NEW) ids[c] = await createAccount(uid, ledger.id, { name: c, type: 'credit', currency: homeCur, initialBalance: 0 })
      }
      const real = buildImportPlan({ records: parsed.records, hash: parsed.hash, tripId, accountMap: ids, accounts: [...accounts, ...virtual.map((v) => ({ ...v, id: ids[v.name] }))], baseCurrency: ledger.baseCurrency, homeCurrency: homeCur, tripCurrency: tripCur, expenseKeys, existingIds: new Set() })
      if (real.errors.length > 0) throw new Error('plan changed')
      const r = await writeImport(uid, ledger.id, real.items, (d, n) => setProgress(`${d} / ${n}`))
      setResult(r)
      showToast?.(`匯入完成：新增 ${r.written} 筆，略過 ${r.skipped} 筆`)
    } catch (e) {
      console.error('oneoff import failed', e)
      showToast?.('匯入失敗，可重新執行（已寫入的不會重複）')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 40 }}>
      <UserHeader right={<HomeButton />} />
      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--cs-text)' }}>匯入旅程明細 CSV（一次性）</div>
        <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }}>目前帳本：{ledger.name}（統計幣別 {ledger.baseCurrency}）。寫入前一定先預覽；同一個檔案重複匯入不會重複新增。</div>

        <div style={card}>
          <input type="file" accept=".csv,text/csv" onChange={pickFile} aria-label="選擇 CSV 檔" />
          {fileName && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{fileName}：{parsed?.records.length ?? 0} 筆可用</div>}
        </div>

        {parsed && (
          <>
            <div style={card}>
              <div style={{ fontSize: 13, color: 'var(--cs-text-sub)' }}>匯入到哪一趟旅程（CSV 的母國欄 = 旅程母國貨幣，旅行的國家欄 = 旅行地貨幣）</div>
              <select value={tripId} onChange={(e) => setTripId(e.target.value)} style={select} aria-label="旅程" disabled={!tripsReady}>
                <option value="">請選擇旅程</option>
                {tripList.map((x) => <option key={x.id} value={x.id}>{x.name}（{x.currency}）</option>)}
              </select>
              {trip && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{trip.currency} → {homeCur}</div>}
            </div>

            <div style={card}>
              <div style={{ fontSize: 13, color: 'var(--cs-text-sub)' }}>帳冊對應到哪個帳戶</div>
              {cards.map((c) => (
                <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--cs-text)' }}>
                  <span style={{ width: 90, flexShrink: 0 }}>{c}</span>
                  <select value={mapping[c] ?? NEW} onChange={(e) => setMapping({ ...mapping, [c]: e.target.value })} style={select} aria-label={`帳冊 ${c}`}>
                    <option value={NEW}>新建 {homeCur} 信用卡帳戶「{c}」</option>
                    {usable.map((a) => <option key={a.id} value={a.id}>{a.name}（{a.currency}）</option>)}
                  </select>
                </label>
              ))}
            </div>

            {problems.length > 0 && (
              <div style={{ ...card, borderColor: 'var(--cs-danger)' }} role="alert">
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cs-danger)' }}>有 {problems.length} 個問題，解決前不能寫入</div>
                {problems.map((p, i) => <div key={i} style={{ fontSize: 12.5, color: 'var(--cs-text)' }}>{p.rowNo ? `第 ${p.rowNo} 列：` : ''}{REASONS[p.reason] ?? p.reason}{p.detail ? `（${p.detail}）` : ''}</div>)}
              </div>
            )}

            {summary && summary.total > 0 && (
              <div style={card}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>預覽</div>
                <div style={{ fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.7 }}>
                  將新增 <b>{summary.fresh}</b> 筆，已存在略過 {summary.skipped} 筆<br />
                  日期 {summary.from} ～ {summary.to}<br />
                  合計 {money(summary.jpy, tripCur)} ／ {money(summary.twd, ledger.baseCurrency)}（統計幣別 {ledger.baseCurrency}）
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--cs-text-sub)', lineHeight: 1.7 }}>
                  {cards.map((c) => {
                    const id = mapping[c] === NEW ? `${NEW}:${c}` : mapping[c]
                    const s = summary.byAccount[id]
                    const label = mapping[c] === NEW ? `${c}（新建）` : (accounts.find((a) => a.id === id)?.name ?? c)
                    return <div key={c}>{label}：{s?.count ?? 0} 筆 {s ? money(s.base, ledger.baseCurrency) : ''}</div>
                  })}
                  {Object.keys(TAG_TO_CATEGORY).map((tag) => { const s = summary.byCategory[TAG_TO_CATEGORY[tag]]; return s ? <div key={tag}>{tag}：{s.count} 筆 {money(s.base, ledger.baseCurrency)}</div> : null })}
                </div>
                <div style={{ fontSize: 12, color: 'var(--cs-text-mute)' }}>前 5 筆：{plan.items.slice(0, 5).map((x) => `${x.data.date} ${x.data.note || x.data.category} ${money(x.data.amount, tripCur)}`).join('；')}</div>
                <button onClick={run} disabled={!canRun} style={btn(!canRun)}>{busy ? `寫入中 ${progress}` : `確認匯入 ${summary.fresh} 筆`}</button>
              </div>
            )}

            {result && (
              <div style={card}>
                <div style={{ fontSize: 14, color: 'var(--cs-text)' }}>完成：新增 {result.written} 筆，略過 {result.skipped} 筆。</div>
                <button onClick={() => navigate(`${ROUTES.fx}/trips/${tripId}`)} style={btn(false)}>到旅程明細查看</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default OneoffImportPage
