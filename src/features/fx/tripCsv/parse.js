// P28 匯入：CSV 文字 → 標準紀錄（純函式）。依表頭自動判斷格式（舊格式的細節在 legacy.js）：
//   new    固定格式（export.js 匯出的檔案，表頭是英文欄位名，欄位順序不拘）
//   legacy P26 的舊格式：日期, 母國(NT$), 旅行的國家(¥), 帳冊, 標籤, 描述, 註解（沒有旅程與幣別，一定要先指定旅程）
// 回傳 { hash, format, records, errors }；errors 的 reason 對應畫面文字（tripCsv.err.*）。
import { parseCsv, hashText } from './csv.js'
import { isValidDate } from '../../ledger/entryDraft.js'
import { isLegacyHeader, parseLegacy } from './legacy.js'

const NEW_REQUIRED = ['date', 'type', 'category', 'account', 'amount', 'currency']

// 空字串 → null；合法數字 → Number；其他 → NaN（呼叫端視為格式錯誤）
const parseNum = (s) => {
  const x = String(s ?? '').trim()
  if (x === '') return null
  return /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : NaN
}
const code = (s) => String(s ?? '').trim().toUpperCase()

const parseNew = (table, head, hash) => {
  const missing = NEW_REQUIRED.filter((h) => !head.includes(h))
  if (missing.length > 0) return { hash, format: 'new', records: [], errors: [{ rowNo: 0, reason: 'header', detail: missing.join(', ') }] }
  const idx = Object.fromEntries(head.map((h, i) => [h, i]))
  const records = []
  const errors = []
  table.slice(1).forEach((cells, i) => {
    const rowNo = i + 1
    const get = (k) => (idx[k] >= 0 && idx[k] != null ? (cells[idx[k]] ?? '').trim() : '')
    const type = get('type').toLowerCase()
    if (type !== 'expense' && type !== 'income') return errors.push({ rowNo, reason: 'type', detail: get('type') })
    if (!isValidDate(get('date'))) return errors.push({ rowNo, reason: 'date' })
    const amount = parseNum(get('amount'))
    if (!(amount > 0)) return errors.push({ rowNo, reason: 'amount' })
    const currency = code(get('currency'))
    if (!/^[A-Z]{3}$/.test(currency)) return errors.push({ rowNo, reason: 'currency', detail: get('currency') })
    const num = (k) => { const n = parseNum(get(k)); return n > 0 ? n : null }
    if (['baseAmount', 'accountAmount', 'exchangeRate', 'accountRate'].some((k) => Number.isNaN(parseNum(get(k))))) return errors.push({ rowNo, reason: 'amount' })
    if (!get('account')) return errors.push({ rowNo, reason: 'account', detail: '' })
    records.push({
      rowNo, id: get('id'), date: get('date'), type, category: get('category'), categoryName: get('categoryName'), title: get('title'), note: get('note'),
      account: get('account'), accountCurrency: code(get('accountCurrency')), amount, currency,
      exchangeRate: num('exchangeRate'), baseAmount: num('baseAmount'), baseCurrency: code(get('baseCurrency')), accountAmount: num('accountAmount'), accountRate: num('accountRate'),
      tripId: get('tripId'), trip: get('trip'), tripCurrency: code(get('tripCurrency')), tripHomeCurrency: code(get('tripHomeCurrency')),
    })
  })
  return { hash, format: 'new', records, errors }
}

export const parseImportCsv = (text) => {
  const table = parseCsv(text)
  const hash = hashText(text)
  if (table.length === 0) return { hash, format: 'new', records: [], errors: [{ rowNo: 0, reason: 'empty' }] }
  const head = table[0].map((h) => h.trim())
  if (head.includes('date') && head.includes('amount')) return parseNew(table, head, hash)
  if (isLegacyHeader(head)) return parseLegacy(table, head, hash, parseNum)
  return { hash, format: 'new', records: [], errors: [{ rowNo: 0, reason: 'format' }] }
}
