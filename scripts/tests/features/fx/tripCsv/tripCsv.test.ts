import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, hashText } from '../../../../../src/features/fx/tripCsv/csv.ts'
import { buildTripCsv, EXPORT_HEADERS, READABLE_HEADERS, SYSTEM_HEADERS, tripCsvFileName } from '../../../../../src/features/fx/tripCsv/export.ts'
import { parseImportCsv } from '../../../../../src/features/fx/tripCsv/parse.ts'
import { buildImportPlan, defaultMapping, fileTrips, fileAccounts, fileCategories, planCategoryAdds, summarizePlan, baseRateFor, NEW, NONE } from '../../../../../src/features/fx/tripCsv/plan.ts'
import { resolveCategories } from '../../../../../src/features/ledger/categories.ts'
import { loose } from '../../../helpers/loose.ts'

const t = (k: string) => ({ 'category.food': '餐飲', 'category.salary': '薪資', 'category.transport': '交通', 'category.other': '其他' }[k] ?? k)
const cats = resolveCategories([])
const nameOf = (kind: string, key: string) => ({ food: '餐飲', transport: '交通', other: '其他', salary: '薪資' }[key] ?? key)
const ledger = { baseCurrency: 'TWD' }
const accounts = [{ id: 'a1', name: '現金', currency: 'TWD' }, { id: 'a2', name: '日圓現金', currency: 'JPY' }]
const trips = [{ id: 'tr1', name: '大阪', currency: 'JPY', homeCurrency: 'TWD' }, { id: 'tr2', name: '首爾', currency: 'KRW', homeCurrency: 'TWD' }]
const txs = [
  { id: 'x1', type: 'expense', accountId: 'a2', amount: 1000, currency: 'JPY', exchangeRate: 0.22, baseAmount: 220, category: 'food', date: '2026-11-02', note: '拉麵, 好吃', tripId: 'tr1', source: { type: 'fx' } },
  { id: 'x2', type: 'expense', accountId: 'a1', amount: 50000, currency: 'KRW', exchangeRate: 0.0235, baseAmount: 1175, category: 'c_abc', date: '2026-11-03', tripId: 'tr2', source: { type: 'manual' } },
  { id: 'x3', type: 'income', accountId: 'a1', amount: 100, currency: 'TWD', exchangeRate: 1, baseAmount: 100, category: 'salary', date: '2026-11-04', source: { type: 'manual' } },
  { id: 'x4', type: 'expense', accountId: 'a1', amount: 300, currency: 'JPY', exchangeRate: 0.22, baseAmount: 66, accountAmount: 66, accountRate: 0.22, category: 'food', date: '2026-11-01', tripId: 'tr1', source: { type: 'manual' } },
  { id: 'x5', type: 'transfer', accountId: 'a1', toAccountId: 'a2', amount: 100, toAmount: 450, currency: 'TWD', date: '2026-11-05', source: { type: 'manual' } },
]
const catsWithCustom = resolveCategories([
  ...(resolveCategories([]).expense.map((c, i) => ({ kind: 'expense', key: c.key, order: i })) as never),
  { kind: 'expense' as never, key: 'c_abc', name: '紀念品', order: 99 },
] as never)
const exported = (extra = {}) => buildTripCsv({ ledger, accounts: accounts as never, transactions: txs as never, categories: catsWithCustom, trips, t, ...extra })

test('匯出：固定表頭、依日期排序、不含轉帳、整本帳本含無旅程帳目', () => {
  const { csv, count } = exported()
  assert.equal(count, 4)
  const table = parseCsv(csv)
  assert.deepEqual(table[0], EXPORT_HEADERS)
  assert.deepEqual(table.slice(1).map((r) => r[EXPORT_HEADERS.indexOf('id')]), ['x4', 'x1', 'x2', 'x3'])
  const row = Object.fromEntries(EXPORT_HEADERS.map((h, i) => [h, table[2][i]]))
  assert.equal(row.note, '拉麵, 好吃')
  assert.deepEqual([row.trip, row.tripCurrency, row.tripHomeCurrency, row.accountCurrency, row.baseCurrency], ['大阪', 'JPY', 'TWD', 'JPY', 'TWD'])
})

test('匯出：帶 tripId 只匯該旅程', () => {
  const { csv, count } = exported({ tripId: 'tr1' })
  assert.equal(count, 2)
  assert.ok(!csv.includes('首爾'))
})

test('檔名含日期；有範圍時用範圍', () => {
  assert.equal(tripCsvFileName('大阪', new Date(2026, 10, 5)), '大阪_20261105.csv')
  assert.equal(tripCsvFileName('大阪', new Date(2026, 10, 5), '20261101-20261130'), '大阪_20261101-20261130.csv')
})

test('hashText 穩定', () => assert.equal(hashText('a'), hashText('a')))

test('匯入解析：匯出的檔案原樣讀回，欄位完整', () => {
  const p = parseImportCsv(exported().csv)
    assert.deepEqual(p.errors, [])
  assert.equal(p.records.length, 4)
  const r = p.records.find((x) => x.id === 'x4')
  assert.deepEqual([r!.amount, r!.currency, r!.baseAmount, r!.accountAmount, r!.accountCurrency, r!.tripId], [300, 'JPY', 66, 66, 'TWD', 'tr1'])
})

test('匯入解析：缺欄位、錯誤列；非本系統格式（含舊的一次性格式）一律拒絕', () => {
  assert.equal(parseImportCsv('a,b\n1,2').errors[0].reason, 'format')
  const old = parseImportCsv('日期,母國(NT$),旅行的國家(¥),帳冊,標籤,描述,註解\n2026-11-01,8104,39249,Cube 卡,交通,,租車')
  assert.deepEqual([old.records.length, old.errors[0].reason], [0, 'format'])
  assert.equal(parseImportCsv('date,amount\n2026-01-01,5').errors[0].reason, 'header')
  const bad = parseImportCsv('date,type,category,account,amount,currency\n2026-02-30,expense,food,現金,5,TWD\n2026-01-01,transfer,food,現金,5,TWD\n2026-01-01,expense,food,現金,0,TWD\n2026-01-01,expense,food,現金,5,TW')
  assert.deepEqual(bad.errors.map((e) => e.reason), ['date', 'type', 'amount', 'currency'])
})

// 全新帳號：沒有旅程、只有預設現金帳戶、預設類別
const emptyAccounts = [{ id: 'z1', name: '現金', currency: 'TWD' }]
type PlanOver = { trips?: unknown[]; accounts?: unknown[]; mapping?: ReturnType<typeof defaultMapping>; ledger?: unknown; plan?: Record<string, unknown> }
const planFor = (text: string, over: PlanOver = {}) => {
  const p = parseImportCsv(text)
  const files = { trips: fileTrips(p.records), accounts: fileAccounts(p.records), categories: fileCategories(p.records) }
  const ctx = { liveTrips: over.trips ?? [], accounts: over.accounts ?? emptyAccounts, categories: cats, nameOf }
  const mapping = over.mapping ?? defaultMapping(files, ctx as never)
  return { p, files, mapping, plan: buildImportPlan({ records: p.records, hash: p.hash, ledger: (over.ledger ?? ledger) as never, accounts: (over.accounts ?? emptyAccounts) as never, trips: (over.trips ?? []) as never, categories: cats, mapping, ...over.plan }) }
}

test('空帳號匯入多趟旅程、多幣別：依檔案新建旅程、帳戶、類別，金額與匯率一致', () => {
  const { plan, mapping } = planFor(exported().csv)
  assert.deepEqual(plan.errors, [])
  assert.equal(mapping.trips.tr1, NEW)
  assert.deepEqual(plan.newTrips.map((x) => [x.id, x.data.name, x.data.currency, x.data.homeCurrency]), [['tr1', '大阪', 'JPY', 'TWD'], ['tr2', '首爾', 'KRW', 'TWD']])
  assert.deepEqual(plan.newAccounts.map((a) => [a.name, a.currency]), [['日圓現金', 'JPY']]) // 現金已存在，依名稱對應
  assert.deepEqual(plan.newCategories.map((c) => [c.kind, c.key, c.name]), [['expense', 'c_abc', '紀念品']])
  const byId = Object.fromEntries(plan.items.map((i) => [i.id, i.data]))
  assert.deepEqual([byId.x1.amount, byId.x1.currency, byId.x1.baseAmount, byId.x1.tripId, byId.x1.accountId], [1000, 'JPY', 220, 'tr1', 'new:日圓現金'])
  assert.deepEqual([byId.x4.accountAmount, byId.x4.accountId], [66, 'z1'])
  assert.equal(byId.x2.category, 'c_abc')
  assert.equal(byId.x3.tripId, undefined)
  const s = summarizePlan(plan.items)
  assert.deepEqual([s.fresh, s.incomes, s.byCurrency.JPY, s.byCurrency.KRW, s.base], [3 + 1, 1, 1300, 50000, 1461])
})

test('已有同名旅程與同 id 的帳目：對應既有旅程、已存在的帳目略過', () => {
  const { plan, mapping } = planFor(exported().csv, { trips: [trips[0]], plan: { existingIds: new Set(['x1']) } })
  assert.equal(mapping.trips.tr1, 'tr1')
  assert.deepEqual(plan.newTrips.map((x) => x.id), ['tr2'])
  assert.equal(plan!.items.find((i) => i.id === 'x1')!.skip, true)
  assert.equal(summarizePlan(plan.items).skipped, 1)
})

test('同名旅程不只一個時不猜，預設新建', () => {
  const dup = [{ id: 'q1', name: '大阪', currency: 'JPY' }, { id: 'q2', name: '大阪', currency: 'JPY' }]
  const { mapping } = planFor(exported().csv.replace(/tr1/g, 'zzz'), { trips: dup })
  assert.equal(mapping.trips.zzz, NEW)
})

test('旅程對應可改成「不歸入旅程」或既有旅程；旅程頁匯入時一律歸入該旅程', () => {
  const base = planFor(exported().csv, { trips })
  const none = planFor(exported().csv, { trips, mapping: { ...base.mapping, trips: { tr1: NONE, tr2: 'tr2' } } })
  assert.equal(none!.plan.items.find((i) => i.id === 'x1')!.data!.tripId, undefined)
  assert.equal(none!.plan.items.find((i) => i.id === 'x2')!.data!.tripId, 'tr2')
  const forced = planFor(exported().csv, { trips, plan: { forceTripId: 'tr2' } })
  assert.ok(forced.plan.items.every((i) => i.data.tripId === 'tr2'))
  assert.equal(forced.plan.newTrips.length, 0)
})

test('統計幣別與檔案不同：同幣別直接用、帳戶是統計幣別用扣款比例、其餘要補匯率', () => {
  const usd = { baseCurrency: 'USD' }
  const usdAccounts = [{ id: 'u1', name: '現金', currency: 'USD' }, { id: 'u2', name: '日圓現金', currency: 'JPY' }]
  const first = planFor(exported().csv, { ledger: usd, accounts: usdAccounts })
  const reasons = first.plan.errors.map((e) => [e.rowNo, e.reason, e.detail])
  assert.ok(reasons.some((r) => r[1] === 'baseRate' && r[2] === 'KRW'))
  assert.ok(first.plan.recalc > 0)
  const fixed = planFor(exported().csv, { ledger: usd, accounts: usdAccounts, plan: { fallbackRates: { JPY: 0.0067, KRW: 0.00072, TWD: 0.031 } } })
  assert.deepEqual(fixed.plan.errors, [])
  const d = fixed!.plan.items.find((i) => i.id === 'x1')!.data
  assert.deepEqual([d.baseAmount, d.exchangeRate], [6.7, 0.0067])
  assert.equal(fixed!.plan.items.find((i) => i.id === 'x1')!.estimated, true)
  assert.equal(baseRateFor({ currency: 'USD', amount: 5 } as never, 'USD', 'USD')!.source, 'same')
})

test('多幣別旅程：旅程幣別取最多的，帳目保持原幣別', () => {
  const csv = 'date,type,category,account,amount,currency,trip,baseAmount,baseCurrency\n2026-01-01,expense,food,現金,100,JPY,混合,22,TWD\n2026-01-02,expense,food,現金,200,JPY,混合,44,TWD\n2026-01-03,expense,food,現金,5,USD,混合,150,TWD'
  const { plan, files } = planFor(csv)
  assert.deepEqual(files.trips[0].currencies, ['JPY', 'USD'])
  assert.equal(plan.newTrips[0].data.currency, 'JPY')
  assert.deepEqual(plan.items.map((i) => i.data.currency), ['JPY', 'JPY', 'USD'])
})

test('無法對應的列會列出原因：沒有匯率、帳戶幣別不符；沒有名稱的未知類別改用其他', () => {
  const noRate = planFor('date,type,category,account,amount,currency\n2026-01-01,expense,zzz,現金,5,USD')
  assert.equal(noRate.mapping.categories['expense:zzz'], 'other')
  assert.deepEqual(noRate.plan.errors.map((e) => e.reason), ['baseRate'])
  const usdAcc = [{ id: 'u1', name: '現金', currency: 'USD' }]
  const bad = planFor('date,type,category,account,amount,currency,baseAmount,baseCurrency\n2026-01-01,expense,food,現金,100,JPY,22,TWD', { accounts: usdAcc })
  assert.deepEqual(bad.plan.errors.map((e) => e.reason), ['accountCurrency'])
  assert.equal(bad.plan.items.length, 0)
})

test('新建帳戶的期初餘額與同一個檔案再匯入的 id', () => {
  const csv = 'date,type,category,account,amount,currency\n2026-01-01,expense,food,銀行,100,TWD'
  const a = planFor(csv, { mapping: undefined })
  a.mapping.opening['銀行'] = '5000'
  const again = buildImportPlan({ records: a.p.records, hash: a.p.hash, ledger, accounts: emptyAccounts as never, trips: [], categories: cats, mapping: a.mapping })
  assert.deepEqual(again.newAccounts, [{ name: '銀行', currency: 'TWD', initialBalance: 5000 }])
  assert.match(again.items[0].id, /^imp_[0-9a-f]{8}_001$/)
})

test('新建類別：沿用檔案的 c_ key、名稱重複會擋、沒有類別文件時一併寫入預設清單', () => {
  const ok = planCategoryAdds([], [{ kind: 'expense', key: 'c_abc', name: '紀念品' }], nameOf)
  assert.ok(loose(ok)!.sets!.some((s) => s.id === 'e_c_abc' && s.data.name === '紀念品'))
  assert.ok(loose(ok)!.sets!.length > 1) // 預設清單也一起寫入
  const two = planCategoryAdds([], [{ kind: 'expense', key: 'c_a', name: '甲' }, { kind: 'expense', key: 'c_b', name: '乙' }], nameOf)
  const order = (k: string) => loose(two)!.sets!.find((x) => x.id === `e_c_${k}`)!.data!.order
  assert.equal(order('b'), order('a') + 1)
  const dup = planCategoryAdds([], [{ kind: 'expense', key: 'c_x', name: 'food' }, { kind: 'expense', key: 'c_y', name: 'food' }], nameOf)
  assert.equal(loose(dup).error, 'duplicate')
})


test('欄位順序：人看的在前、系統用的在後，沒有重複或遺漏', () => {
  assert.deepEqual(EXPORT_HEADERS, [...READABLE_HEADERS, ...SYSTEM_HEADERS])
  assert.equal(new Set(EXPORT_HEADERS).size, EXPORT_HEADERS.length)
  assert.deepEqual(EXPORT_HEADERS.slice(0, 3), ['date', 'type', 'categoryName'])
  assert.deepEqual(EXPORT_HEADERS.slice(-5), ['exchangeRate', 'accountRate', 'category', 'tripId', 'id'])
  const table = parseCsv(exported().csv)
  assert.equal(table[1][0], '2026-11-01')
  assert.equal(table[1].at(-1), 'x4')
})

test('舊順序的檔案照樣能匯入（依表頭名稱對應）；沒有類別 key 時用類別名稱', () => {
  const old = 'id,date,type,category,categoryName,title,note,account,accountCurrency,amount,currency,exchangeRate,baseAmount,baseCurrency,accountAmount,accountRate,tripId,trip,tripCurrency,tripHomeCurrency\nq1,2026-01-01,expense,food,餐飲,,,現金,TWD,100,TWD,1,100,TWD,,,,,,'
  const a = parseImportCsv(old)
  assert.deepEqual([a.errors.length, a.records[0].id, a.records[0].category, a.records[0].amount], [0, 'q1', 'food', 100])
  const noKey = parseImportCsv('date,type,categoryName,account,amount,currency\n2026-01-01,expense,餐飲,現金,100,TWD')
  assert.deepEqual([noKey.errors.length, noKey.records[0].category, noKey.records[0].categoryName], [0, '餐飲', '餐飲'])
  const { mapping, plan } = planFor('date,type,categoryName,account,amount,currency\n2026-01-01,expense,餐飲,現金,100,TWD')
  assert.equal(mapping.categories['expense:餐飲'], 'food')
  assert.equal(plan.items[0].data.category, 'food')
  assert.equal(parseImportCsv('date,type,account,amount,currency\n2026-01-01,expense,現金,1,TWD').errors[0].reason, 'header')
})
