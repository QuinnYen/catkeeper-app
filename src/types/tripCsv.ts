// P28 CSV 匯出入的資料型別（features/fx/tripCsv/）。

/** CSV 一列解析後的標準紀錄 */
export interface CsvRecord {
  rowNo: number
  id: string
  date: string
  type: 'expense' | 'income'
  category: string
  categoryName: string
  title: string
  note: string
  account: string
  accountCurrency: string
  amount: number
  currency: string
  exchangeRate: number | null
  baseAmount: number | null
  baseCurrency: string
  accountAmount: number | null
  accountRate: number | null
  tripId: string
  trip: string
  tripCurrency: string
  tripHomeCurrency: string
}

export interface ImportError {
  rowNo: number
  reason: string
  detail?: string
}

export interface ParsedCsv {
  hash: string
  records: CsvRecord[]
  errors: ImportError[]
}

/** 預覽的三張對應表與期初餘額（值是既有 id、NEW 或 NONE） */
export interface ImportMapping {
  trips: Record<string, string>
  accounts: Record<string, string>
  categories: Record<string, string>
  opening: Record<string, string>
}

/** 日期範圍（含頭含尾）；null 是全部 */
export interface DateRange {
  start: string
  end: string
}
