// 匯率頁（P11 之後的旅程與計算機）的資料型別：設定文件 users/{uid}/settings/fx 與換算相關的小型別。

/** 匯率表：以 USD 為 1，{ USD: 1, JPY: 156.2 } */
export type Rates = Record<string, number>

/** 自訂匯率：{ 'JPY_TWD': 0.2 } 表示 1 JPY = 0.2 TWD */
export type CustomRates = Record<string, number>

export type BuiltinShortcutId = 'card' | 'taxFree' | 'service' | 'addTax' | 'tip'

export interface CustomShortcut {
  id: string
  name: string
  percent: number
  kind: 'add' | 'deduct'
  visible?: boolean
}

/** 內建捷徑要不要出現在計算機的捷徑列 */
export type ShowShortcuts = Record<BuiltinShortcutId, boolean>

export interface FxSettings {
  rows: string[]
  decimals: number
  defaultAmount: number
  showSymbol: boolean
  keepAmountOnSwitch: boolean
  showCurrencyName: boolean
  taxFreePercent: number
  cardFeePercent: number
  serviceFeePercent: number
  addTaxPercent: number
  tipPercent: number
  showShortcuts: ShowShortcuts
  customShortcuts: CustomShortcut[]
  customRates: CustomRates
  rowsByBase: Record<string, string[]>
  /** 每個帳本目前選的旅程：{ [帳本 id]: 旅程 id }（匯率頁的「目前旅程」，跨裝置同步） */
  currentTripByLedger: Record<string, string>
  /** 舊版全域的換算列（沒存過是 null） */
  legacyRows: string[] | null
}

export type SettingField = Exclude<keyof FxSettings, 'rows' | 'showShortcuts' | 'customShortcuts' | 'customRates' | 'rowsByBase' | 'currentTripByLedger' | 'legacyRows'>

/** 計算機捷徑清單的一項 */
export interface ShortcutItem {
  id: string
  kind: 'taxFree' | 'card' | 'extra'
  labelKey?: string
  name?: string
  percent: number
  sign: 1 | -1
  visible: boolean
}
