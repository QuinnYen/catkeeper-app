// P26 一次性 CSV 匯入的轉換器（純函式）：CSV 文字 → 旅程帳目。用完整個資料夾連同入口一起刪除。
// 來源格式：日期, 母國(NT$), 旅行的國家(¥), 帳冊, 標籤, 描述, 註解。
import { buildTransactionData } from '../entryDraft.js'
import { roundToCurrency } from '../../../config/currencies.js'

// CSV 標籤 → 本專案的標準支出類別 key
export const TAG_TO_CATEGORY = { 交通: 'transport', 住宿: 'lodging', 食物: 'food', 購物: 'shopping', 娛樂: 'entertainment' }

// 金額欄的表頭帶貨幣符號（例如「母國(NT$)」「旅行的國家(¥)」），符號依旅程而變，所以只比對前綴
const HOME_PREFIX = '母國('
const TRIP_PREFIX = '旅行的國家('
const HEADERS = ['日期', '帳冊', '標籤', '描述', '註解']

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

const parseNum = (s) => {
  const t = String(s ?? '').trim()
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null
}

/**
 * CSV 文字 → 紀錄。回傳 { hash, records, errors }
 * record：{ rowNo（資料列序號，從 1 起）, date, home（母國金額）, trip（旅行地金額）, card, tag, note }
 * 兩個金額維持原值；哪一欄是原始輸入、怎麼取整，要知道幣別的小數位數，留到 buildImportPlan 判斷。
 */
export const parseImportCsv = (text) => {
  const table = parseCsv(text)
  const hash = hashText(text)
  if (table.length === 0) return { hash, records: [], errors: [{ rowNo: 0, reason: 'empty' }] }
  const head = table[0].map((h) => h.trim())
  const idx = Object.fromEntries(HEADERS.map((h) => [h, head.indexOf(h)]))
  idx.home = head.findIndex((h) => h.startsWith(HOME_PREFIX))
  idx.trip = head.findIndex((h) => h.startsWith(TRIP_PREFIX))
  const missing = [...HEADERS.filter((h) => h !== '描述' && idx[h] < 0), idx.home < 0 && '母國(幣別)', idx.trip < 0 && '旅行的國家(幣別)'].filter(Boolean)
  if (missing.length > 0) return { hash, records: [], errors: [{ rowNo: 0, reason: 'header', detail: missing.join('、') }] }
  const records = []
  const errors = []
  table.slice(1).forEach((cells, i) => {
    const rowNo = i + 1
    const get = (k) => (idx[k] >= 0 ? (cells[idx[k]] ?? '').trim() : '')
    const home = parseNum(get('home'))
    const trip = parseNum(get('trip'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(get('日期'))) return errors.push({ rowNo, reason: 'date' })
    if (!(home > 0) || !(trip > 0)) return errors.push({ rowNo, reason: 'amount' })
    records.push({ rowNo, date: get('日期'), home, trip, card: get('帳冊'), tag: get('標籤'), note: [get('描述'), get('註解')].filter(Boolean).join(' ') })
  })
  return { hash, records, errors }
}

// 這個金額在該幣別本身就是合法的（沒有多出來的小數），代表它可能是原始輸入
const exact = (v, cur) => Math.abs(roundToCurrency(v, cur) - v) < 1e-9

export const importTxId = (hash, rowNo) => `imp_${hash}_${String(rowNo).padStart(3, '0')}`

/**
 * 紀錄 → 帳目計畫。
 * accountMap：{ [CSV 帳冊名稱]: accountId }；accounts：帳本帳戶；baseCurrency：帳本統計幣別。CSV 的母國幣別 homeCurrency 可以和統計幣別不同：
 * 母國 = 統計幣別時用每列的母國金額換算；旅行地貨幣 = 統計幣別時統計金額就是旅行地金額（匯率 1）；兩者都不是就沒有可用的匯率，列為錯誤；
 * tripCurrency：旅程的旅行地貨幣（任何幣別，不等於母國幣別）；expenseKeys：帳本現有的支出類別 key（沒給就不檢查）；
 * existingIds：已存在的帳目 id（略過，不重複寫）；tripId：目標旅程。
 * 原始輸入判斷：只有母國金額帶多餘小數（旅行地金額是該幣別的合法金額）→ 原始輸入是旅行地貨幣，母國金額四捨五入；
 * 其餘（包含兩欄都有多餘小數、兩欄都合法）→ 原始輸入是母國貨幣，旅行地金額四捨五入。兩欄都有小數時兩邊本來就各自四捨五入過，誰為準差不到一個單位。
 * 回傳 { items: [{ id, rowNo, record, data, skip }], errors: [{ rowNo, reason }] }
 * data 是 buildTransactionData 的結果（不含 createdAt）。帳戶幣別限母國或旅行地貨幣，其他視為錯誤。
 */
export const buildImportPlan = ({ records, hash, tripId, tripCurrency, homeCurrency, accountMap, accounts, baseCurrency, expenseKeys, existingIds = new Set() }) => {
  const items = []
  const errors = []
  const home = homeCurrency ?? baseCurrency
  if (!tripId || !tripCurrency) return { items, errors: [{ rowNo: 0, reason: 'trip' }] }
  if (home !== baseCurrency && tripCurrency !== baseCurrency) return { items, errors: [{ rowNo: 0, reason: 'base', detail: `${tripCurrency}／${home} ≠ ${baseCurrency}` }] }
  if (tripCurrency === home) return { items, errors: [{ rowNo: 0, reason: 'sameCurrency' }] }
  for (const r of records) {
    const category = TAG_TO_CATEGORY[r.tag]
    if (!category || (expenseKeys && !expenseKeys.includes(category))) { errors.push({ rowNo: r.rowNo, reason: 'category', detail: r.tag }); continue }
    const account = accounts.find((a) => a.id === accountMap[r.card] && a.kind !== 'group')
    if (!account) { errors.push({ rowNo: r.rowNo, reason: 'account', detail: r.card }); continue }
    if (account.currency !== home && account.currency !== tripCurrency) { errors.push({ rowNo: r.rowNo, reason: 'accountCurrency', detail: r.card }); continue }
    const tripOrigin = !exact(r.home, home) && exact(r.trip, tripCurrency)
    const amount = tripOrigin ? r.trip : roundToCurrency(r.trip, tripCurrency)
    const homeAmt = roundToCurrency(r.home, home)
    if (!(amount > 0) || !(homeAmt > 0)) { errors.push({ rowNo: r.rowNo, reason: 'amount' }); continue }
    const built = buildTransactionData({
      draft: {
        kind: 'expense', amount, currency: tripCurrency, date: r.date, note: r.note, accountId: account.id, category, tripId,
        ...(home === baseCurrency && { baseRate: homeAmt / amount }), // 每列各自的匯率，換算後的母國金額與 CSV 一致（旅行地貨幣 = 統計幣別時不需要）
        ...(account.currency === home && { accountAmount: homeAmt }),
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
