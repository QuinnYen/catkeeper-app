// P28 匯入：CSV 文字 → 標準紀錄（純函式）。只接受本系統匯出的固定格式（export.js，表頭是英文欄位名，欄位順序不拘），
// 其他格式（含舊的一次性匯入格式）一律回 format 錯誤，不嘗試轉換。
// 回傳 { hash, records, errors }；errors 的 reason 對應畫面文字（tripCsv.err.*）。
import { parseCsv, hashText } from './csv.ts'
import { isValidDate } from '../../ledger/entryDraft.ts'
import type { CsvRecord, ImportError, ParsedCsv } from '../../../types/tripCsv.ts'

const NEW_REQUIRED = ['date', 'type', 'account', 'amount', 'currency']

// 空字串 → null；合法數字 → Number；其他 → NaN（呼叫端視為格式錯誤）
const parseNum = (s: unknown): number | null => {
  const x = String(s ?? '').trim()
  if (x === '') return null
  return /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : NaN
}
const code = (s: unknown) => String(s ?? '').trim().toUpperCase()

const parseNew = (table: string[][], head: string[], hash: string): ParsedCsv => {
  const missing = [...NEW_REQUIRED.filter((h) => !head.includes(h)), ...(head.includes('category') || head.includes('categoryName') ? [] : ['categoryName'])]
  if (missing.length > 0) return { hash, records: [], errors: [{ rowNo: 0, reason: 'header', detail: missing.join(', ') }] }
  const idx = Object.fromEntries(head.map((h, i) => [h, i]))
  const records: CsvRecord[] = []
  const errors: ImportError[] = []
  table.slice(1).forEach((cells, i) => {
    const rowNo = i + 1
    const get = (k: string) => (idx[k] >= 0 && idx[k] != null ? (cells[idx[k]] ?? '').trim() : '')
    const type = get('type').toLowerCase()
    if (type !== 'expense' && type !== 'income') return errors.push({ rowNo, reason: 'type', detail: get('type') })
    if (!isValidDate(get('date'))) return errors.push({ rowNo, reason: 'date' })
    const amount = parseNum(get('amount'))
    if (amount === null || !(amount > 0)) return errors.push({ rowNo, reason: 'amount' })
    const currency = code(get('currency'))
    if (!/^[A-Z]{3}$/.test(currency)) return errors.push({ rowNo, reason: 'currency', detail: get('currency') })
    const num = (k: string) => { const n = parseNum(get(k)); return n !== null && n > 0 ? n : null }
    if (['baseAmount', 'accountAmount', 'exchangeRate', 'accountRate'].some((k) => Number.isNaN(parseNum(get(k))))) return errors.push({ rowNo, reason: 'amount' })
    if (!get('account')) return errors.push({ rowNo, reason: 'account', detail: '' })
    // 類別以 key 為主；沒有 key（手寫的檔案）就用名稱，預設對應會依名稱找同名類別
    if (!get('category') && !get('categoryName')) return errors.push({ rowNo, reason: 'category', detail: '' })
    records.push({
      rowNo, id: get('id'), date: get('date'), type, category: get('category') || get('categoryName'), categoryName: get('categoryName'), title: get('title'), note: get('note'),
      account: get('account'), accountCurrency: code(get('accountCurrency')), amount, currency,
      exchangeRate: num('exchangeRate'), baseAmount: num('baseAmount'), baseCurrency: code(get('baseCurrency')), accountAmount: num('accountAmount'), accountRate: num('accountRate'),
      tripId: get('tripId'), trip: get('trip'), tripCurrency: code(get('tripCurrency')), tripHomeCurrency: code(get('tripHomeCurrency')),
    })
  })
  return { hash, records, errors }
}

export const parseImportCsv = (text: string): ParsedCsv => {
  const table = parseCsv(text)
  const hash = hashText(text)
  if (table.length === 0) return { hash, records: [], errors: [{ rowNo: 0, reason: 'empty' }] }
  const head = table[0].map((h) => h.trim())
  if (head.includes('date') && head.includes('amount')) return parseNew(table, head, hash)
  return { hash, records: [], errors: [{ rowNo: 0, reason: 'format' }] }
}
