// P26 舊格式（日期, 母國(NT$), 旅行的國家(¥), 帳冊, 標籤, 描述, 註解）的解析與轉換。沒有旅程與幣別資訊，匯入時一定要先指定旅程。
// 這個檔案有中文表頭與標籤，是 scripts/check-cjk.mjs 的例外。
import { roundToCurrency } from '../../../config/currencies.js'
import { isValidDate } from '../../ledger/entryDraft.js'

// P26 舊格式的標籤 → 標準支出類別 key
export const TAG_TO_CATEGORY = { 交通: 'transport', 住宿: 'lodging', 食物: 'food', 購物: 'shopping', 娛樂: 'entertainment' }

const HOME_PREFIX = '母國('
const TRIP_PREFIX = '旅行的國家('
const LEGACY_HEADERS = ['日期', '帳冊', '標籤', '註解']

export const isLegacyHeader = (head) => head.includes('日期') && head.includes('帳冊')

export const parseLegacy = (table, head, hash, parseNum) => {
  const idx = Object.fromEntries(['日期', '帳冊', '標籤', '描述', '註解'].map((h) => [h, head.indexOf(h)]))
  idx.home = head.findIndex((h) => h.startsWith(HOME_PREFIX))
  idx.trip = head.findIndex((h) => h.startsWith(TRIP_PREFIX))
  const missing = [...LEGACY_HEADERS.filter((h) => idx[h] < 0), idx.home < 0 && '母國(幣別)', idx.trip < 0 && '旅行的國家(幣別)'].filter(Boolean)
  if (missing.length > 0) return { hash, format: 'legacy', records: [], errors: [{ rowNo: 0, reason: 'header', detail: missing.join('、') }] }
  const records = []
  const errors = []
  table.slice(1).forEach((cells, i) => {
    const rowNo = i + 1
    const get = (k) => (idx[k] >= 0 ? (cells[idx[k]] ?? '').trim() : '')
    const home = parseNum(get('home'))
    const trip = parseNum(get('trip'))
    if (!isValidDate(get('日期'))) return errors.push({ rowNo, reason: 'date' })
    if (!(home > 0) || !(trip > 0)) return errors.push({ rowNo, reason: 'amount' })
    records.push({ rowNo, date: get('日期'), home, trip, card: get('帳冊'), tag: get('標籤'), note: [get('描述'), get('註解')].filter(Boolean).join(' ') })
  })
  return { hash, format: 'legacy', records, errors }
}


const exact = (v, cur) => Math.abs(roundToCurrency(v, cur) - v) < 1e-9

/**
 * P26 舊格式 → 標準紀錄。要先知道旅程的旅行地貨幣與母國貨幣。
 * 原始輸入判斷：只有母國金額帶多餘小數（旅行地金額是該幣別的合法金額）→ 原始輸入是旅行地貨幣，母國金額四捨五入；
 * 其餘（兩欄都有多餘小數、兩欄都合法）→ 原始輸入是母國貨幣，旅行地金額四捨五入。
 */
export const legacyToRecords = (records, { tripCurrency, homeCurrency }) => {
  const out = []
  const errors = []
  for (const r of records) {
    const category = TAG_TO_CATEGORY[r.tag]
    if (!category) { errors.push({ rowNo: r.rowNo, reason: 'category', detail: r.tag }); continue }
    const tripOrigin = !exact(r.home, homeCurrency) && exact(r.trip, tripCurrency)
    const amount = tripOrigin ? r.trip : roundToCurrency(r.trip, tripCurrency)
    const baseAmount = roundToCurrency(r.home, homeCurrency)
    if (!(amount > 0) || !(baseAmount > 0)) { errors.push({ rowNo: r.rowNo, reason: 'amount' }); continue }
    out.push({
      rowNo: r.rowNo, id: '', date: r.date, type: 'expense', category, categoryName: '', title: '', note: r.note, account: r.card, accountCurrency: '',
      amount, currency: tripCurrency, exchangeRate: null, baseAmount, baseCurrency: homeCurrency, accountAmount: null, accountRate: null,
      tripId: '', trip: '', tripCurrency: '', tripHomeCurrency: '',
    })
  }
  return { records: out, errors }
}

