// P26 一次性 CSV 匯入的轉換器（純函式）：CSV 文字 → 旅程帳目。用完整個資料夾連同入口一起刪除。
// 來源格式：日期, 母國(NT$), 旅行的國家(¥), 帳冊, 標籤, 描述, 註解。
import { buildTransactionData } from '../entryDraft.js'

export const HOME_CURRENCY = 'TWD'
export const TRIP_CURRENCY = 'JPY'
// CSV 標籤 → 本專案的標準支出類別 key
export const TAG_TO_CATEGORY = { 交通: 'transport', 住宿: 'lodging', 食物: 'food', 購物: 'shopping', 娛樂: 'entertainment' }

const HEADERS = ['日期', '母國(NT$)', '旅行的國家(¥)', '帳冊', '標籤', '描述', '註解']

// 簡單 CSV 解析：支援 BOM、雙引號、引號內的逗號與換行、CRLF
export const parseCsv = (text) => {
  const src = String(text ?? '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); cell = ''
      rows.push(row); row = []
    } else cell += c
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim() !== ''))
}

// 檔案內容雜湊（FNV-1a 32 位元，8 碼十六進位）：同一個檔案永遠得到同一組 id 前綴
export const hashText = (text) => {
  let h = 0x811c9dc5
  const s = String(text)
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

const isInt = (n) => Math.abs(n - Math.round(n)) < 1e-9
const parseNum = (s) => {
  const t = String(s ?? '').trim()
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null
}

/**
 * CSV 文字 → 紀錄。回傳 { hash, records, errors }
 * record：{ rowNo（資料列序號，從 1 起）, date, twd, jpy, origin: 'twd' | 'jpy', card, tag, note }
 * 原始輸入判斷：只有 NT$ 帶小數 → 原始輸入是日圓（¥ 為準，NT$ 四捨五入）；
 * 其餘 → 原始輸入是台幣（NT$ 為準，¥ 四捨五入）。兩欄都有小數無法判斷，列為錯誤。
 */
export const parseImportCsv = (text) => {
  const table = parseCsv(text)
  const errors = []
  if (table.length === 0) return { hash: hashText(text), records: [], errors: [{ rowNo: 0, reason: 'empty' }] }
  const head = table[0].map((h) => h.trim())
  const idx = Object.fromEntries(HEADERS.map((h) => [h, head.indexOf(h)]))
  const missing = HEADERS.filter((h) => h !== '描述' && idx[h] < 0)
  if (missing.length > 0) return { hash: hashText(text), records: [], errors: [{ rowNo: 0, reason: 'header', detail: missing.join('、') }] }
  const records = []
  table.slice(1).forEach((cells, i) => {
    const rowNo = i + 1
    const get = (h) => (idx[h] >= 0 ? (cells[idx[h]] ?? '').trim() : '')
    const twd = parseNum(get('母國(NT$)'))
    const jpy = parseNum(get('旅行的國家(¥)'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(get('日期'))) return errors.push({ rowNo, reason: 'date' })
    if (!(twd > 0) || !(jpy > 0)) return errors.push({ rowNo, reason: 'amount' })
    if (!isInt(twd) && !isInt(jpy)) return errors.push({ rowNo, reason: 'ambiguous' })
    const origin = !isInt(twd) && isInt(jpy) ? 'jpy' : 'twd'
    records.push({
      rowNo, date: get('日期'),
      twd: origin === 'twd' ? twd : Math.round(twd),
      jpy: origin === 'jpy' ? jpy : Math.round(jpy),
      origin, card: get('帳冊'), tag: get('標籤'), note: [get('描述'), get('註解')].filter(Boolean).join(' '),
    })
  })
  return { hash: hashText(text), records, errors }
}

export const importTxId = (hash, rowNo) => `imp_${hash}_${String(rowNo).padStart(3, '0')}`

/**
 * 紀錄 → 帳目計畫。
 * accountMap：{ [CSV 帳冊名稱]: accountId }；accounts：帳本帳戶；baseCurrency：帳本統計幣別（必須是 TWD）；
 * expenseKeys：帳本現有的支出類別 key（沒給就不檢查）；existingIds：已存在的帳目 id（略過，不重複寫）；tripId：目標旅程。
 * 回傳 { items: [{ id, rowNo, record, data, skip }], errors: [{ rowNo, reason }] }
 * data 是 buildTransactionData 的結果（不含 createdAt）。台幣與日圓帳戶都支援，其他幣別的帳戶視為錯誤。
 */
export const buildImportPlan = ({ records, hash, tripId, accountMap, accounts, baseCurrency, expenseKeys, existingIds = new Set() }) => {
  const items = []
  const errors = []
  if (baseCurrency !== HOME_CURRENCY) return { items, errors: [{ rowNo: 0, reason: 'base' }] }
  if (!tripId) return { items, errors: [{ rowNo: 0, reason: 'trip' }] }
  for (const r of records) {
    const category = TAG_TO_CATEGORY[r.tag]
    if (!category || (expenseKeys && !expenseKeys.includes(category))) { errors.push({ rowNo: r.rowNo, reason: 'category', detail: r.tag }); continue }
    const account = accounts.find((a) => a.id === accountMap[r.card] && a.kind !== 'group')
    if (!account) { errors.push({ rowNo: r.rowNo, reason: 'account', detail: r.card }); continue }
    if (account.currency !== HOME_CURRENCY && account.currency !== TRIP_CURRENCY) { errors.push({ rowNo: r.rowNo, reason: 'accountCurrency', detail: r.card }); continue }
    const built = buildTransactionData({
      draft: {
        kind: 'expense', amount: r.jpy, currency: TRIP_CURRENCY, date: r.date, note: r.note, accountId: account.id, category, tripId,
        baseRate: r.twd / r.jpy, // 每列各自的匯率，換算後的 NT$ 與 CSV 一致
        ...(account.currency === HOME_CURRENCY && { accountAmount: r.twd }),
      },
      accounts, ledgerBaseCurrency: baseCurrency,
    })
    if (!built.ok) { errors.push({ rowNo: r.rowNo, reason: built.reason }); continue }
    const id = importTxId(hash, r.rowNo)
    items.push({ id, rowNo: r.rowNo, record: r, data: built.data, skip: existingIds.has(id) })
  }
  return { items, errors }
}

// 預覽用的彙總：筆數（新增／已存在略過）、日期範圍、各帳戶與各類別的筆數與台幣合計、日圓與台幣總額
export const summarizePlan = (items) => {
  const fresh = items.filter((x) => !x.skip)
  const sum = (list, f) => list.reduce((a, x) => a + f(x), 0)
  const group = (key) => {
    const m = {}
    for (const x of fresh) {
      const k = key(x)
      m[k] = m[k] ?? { count: 0, base: 0 }
      m[k].count += 1
      m[k].base += x.data.baseAmount
    }
    return m
  }
  const dates = items.map((x) => x.data.date).sort()
  return {
    total: items.length, fresh: fresh.length, skipped: items.length - fresh.length,
    from: dates[0] ?? null, to: dates[dates.length - 1] ?? null,
    jpy: sum(fresh, (x) => x.data.amount), twd: sum(fresh, (x) => x.data.baseAmount),
    byAccount: group((x) => x.data.accountId), byCategory: group((x) => x.data.category),
  }
}
