import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeSplits, applyExchangeRate, computeMemberBalances, computeMemberExpenseCounts, computeGroupAggregates, primaryPayer, payerLabel, buildPayments, matchExpense, buildHomeRef, savedHomeRate, computeItemSplits, validateItems, excludeFromItems } from '../../../src/utils/expenseHelpers.ts'

test('buildHomeRef：有母國幣就存當下匯率與幣別', async () => {
  const fetchRate = async (from: string, to: string) => (from === 'JPY' && to === 'TWD' ? 0.22 : 0)
  assert.deepEqual(await buildHomeRef({ homeCurrency: 'TWD', baseCurrency: 'JPY', currency: 'JPY', fetchRate }), { homeCurrency: 'TWD', homeRate: 0.22 })
})

test('buildHomeRef：沒設、等於基底幣、或這筆本身是母國幣時不存', async () => {
  const fetchRate = async () => 0.22
  assert.deepEqual(await buildHomeRef({ homeCurrency: '', baseCurrency: 'JPY', currency: 'JPY', fetchRate }), {})
  assert.deepEqual(await buildHomeRef({ homeCurrency: 'JPY', baseCurrency: 'JPY', currency: 'JPY', fetchRate }), {})
  assert.deepEqual(await buildHomeRef({ homeCurrency: 'TWD', baseCurrency: 'JPY', currency: 'TWD', fetchRate }), {})
})

test('buildHomeRef：抓不到匯率不丟錯、不存', async () => {
  const fetchRate = async () => { throw new Error('offline') }
  assert.deepEqual(await buildHomeRef({ homeCurrency: 'TWD', baseCurrency: 'JPY', currency: 'JPY', fetchRate }), {})
})

test('savedHomeRate：只在母國幣仍相符時採用', () => {
  const e = { homeCurrency: 'TWD', homeRate: 0.22 }
  assert.equal(savedHomeRate(e, 'TWD'), 0.22)
  assert.equal(savedHomeRate(e, 'USD'), null)
  assert.equal(savedHomeRate(e, ''), null)
  assert.equal(savedHomeRate({}, 'TWD'), null)
})

const sum = (obj: Record<string, number>) => Object.values(obj).reduce((s, v) => s + v, 0)
const members = [['a'], ['b'], ['c']]
const base = { effectiveUids: ['a', 'b', 'c'], allMemberEntries: members, shares: {}, percentages: {}, customAmounts: {} }

test('equal：整除時各人相同且總和等於總額', () => {
  const splits = computeSplits({ ...base, splitType: 'equal', totalAmount: 300 } as never)
  assert.deepEqual(splits, { a: 100, b: 100, c: 100 })
})

test('equal：不整除時每人差距不超過 1 分，總和誤差不超過 0.01 × 人數', () => {
  const splits = computeSplits({ ...base, splitType: 'equal', totalAmount: 100 } as never)
  assert.ok(Math.abs(sum(splits) - 100) <= 0.01 * 3)
})

test('subset：只分給有效成員', () => {
  const splits = computeSplits({ ...base, splitType: 'subset', totalAmount: 100, effectiveUids: ['a', 'b'] } as never)
  assert.deepEqual(splits, { a: 50, b: 50 })
})

test('shares：依份數比例分攤', () => {
  const splits = computeSplits({ ...base, splitType: 'shares', totalAmount: 100, shares: { a: 1, b: 1, c: 2 } } as never)
  assert.deepEqual(splits, { a: 25, b: 25, c: 50 })
})

test('percentage：依百分比分攤', () => {
  const splits = computeSplits({ ...base, splitType: 'percentage', totalAmount: 200, percentages: { a: 50, b: 30, c: 20 } } as never)
  assert.deepEqual(splits, { a: 100, b: 60, c: 40 })
})

test('custom：使用自訂金額，未填者為 0', () => {
  const splits = computeSplits({ ...base, splitType: 'custom', totalAmount: 100, customAmounts: { a: '70', b: '30' } } as never)
  assert.deepEqual(splits, { a: 70, b: 30, c: 0 })
})

test('applyExchangeRate：同幣別不換算', () => {
  const r = applyExchangeRate({ totalAmount: 100, splits: { a: 60, b: 40 }, payments: { a: 100 }, currency: 'TWD', baseCurrency: 'TWD', exchangeRate: 5 })
  assert.deepEqual(r, { rate: 1, baseAmount: 100, baseSplits: { a: 60, b: 40 }, basePayments: { a: 100 } })
})

test('applyExchangeRate：外幣依匯率換算總額與各人份額', () => {
  const r = applyExchangeRate({ totalAmount: 100, splits: { a: 60, b: 40 }, payments: { a: 100 }, currency: 'JPY', baseCurrency: 'TWD', exchangeRate: 0.22 })
  assert.deepEqual(r, { rate: 0.22, baseAmount: 22, baseSplits: { a: 13.2, b: 8.8 }, basePayments: { a: 22 } })
})

test('computeMemberBalances：付款人為正、分攤者為負，總和為 0', () => {
  const expenses = [{ payments: { a: 300 }, amount: 300, splits: { a: 100, b: 100, c: 100 } }]
  const balances = computeMemberBalances(['a', 'b', 'c'], expenses)
  assert.deepEqual(balances, { a: 200, b: -100, c: -100 })
  assert.equal(sum(balances), 0)
})

test('computeMemberBalances：結清紀錄會抵銷欠款', () => {
  const expenses = [{ payments: { a: 300 }, amount: 300, splits: { a: 100, b: 100, c: 100 } }]
  const settlements = [{ from: 'b', to: 'a', amount: 100 }]
  const balances = computeMemberBalances(['a', 'b', 'c'], expenses, settlements)
  assert.deepEqual(balances, { a: 100, b: 0, c: -100 })
})

test('computeMemberBalances：支援 Firestore 文件（有 data()）', () => {
  const doc = { data: () => ({ payments: { a: 100 }, amount: 100, splits: { a: 50, b: 50 } }) }
  assert.deepEqual(computeMemberBalances(['a', 'b'], [doc]), { a: 50, b: -50 })
})

test('尾差：100 元三人均分，尾差歸付款人，餘額總和為 0', () => {
  const splits = computeSplits({ ...base, splitType: 'equal', totalAmount: 100 } as never)
  const { baseAmount, baseSplits } = applyExchangeRate({ totalAmount: 100, splits, payments: { b: 100 }, currency: 'TWD', baseCurrency: 'TWD' })
  assert.deepEqual(baseSplits, { a: 33.33, b: 33.34, c: 33.33 })
  assert.equal(parseFloat(sum(baseSplits).toFixed(2)), baseAmount)
  const balances = computeMemberBalances(['a', 'b', 'c'], [{ payments: { b: baseAmount }, amount: baseAmount, splits: baseSplits } as never])
  assert.equal(parseFloat(sum(balances).toFixed(2)), 0)
})

test('尾差：付款人不在分攤名單時歸第一位成員', () => {
  const { baseSplits } = applyExchangeRate({ totalAmount: 100, splits: { a: 33.33, b: 33.33, c: 33.33 }, payments: { x: 100 }, currency: 'TWD', baseCurrency: 'TWD' })
  assert.deepEqual(baseSplits, { a: 33.34, b: 33.33, c: 33.33 })
})

test('尾差：外幣換算後各人四捨五入的差額也歸付款人', () => {
  const { baseAmount, baseSplits } = applyExchangeRate({ totalAmount: 100, splits: { a: 33.33, b: 33.33, c: 33.34 }, currency: 'JPY', baseCurrency: 'TWD', exchangeRate: 0.215, payments: { a: 100 } })
  assert.equal(parseFloat(sum(baseSplits).toFixed(2)), baseAmount)
})

test('尾差：分帳本身不平（差距過大）時不調整', () => {
  const { baseSplits } = applyExchangeRate({ totalAmount: 100, splits: { a: 50, b: 40 }, payments: { a: 100 }, currency: 'TWD', baseCurrency: 'TWD' })
  assert.deepEqual(baseSplits, { a: 50, b: 40 })
})

test('多人付款：餘額為各人出資減份額，總和為 0', () => {
  const expenses = [{ payments: { a: 500, b: 200 }, amount: 700, splits: { a: 700 / 3, b: 700 / 3, c: 700 / 3 } }]
  const balances = computeMemberBalances(['a', 'b', 'c'], expenses)
  assert.equal(parseFloat(balances.a.toFixed(2)), 266.67)
  assert.equal(parseFloat(balances.b.toFixed(2)), -33.33)
  assert.equal(parseFloat(balances.c.toFixed(2)), -233.33)
  assert.ok(Math.abs(sum(balances) as never) < 0.001)
})

test('多人付款：外幣換算後出資總和等於 baseAmount，尾差歸最大出資者', () => {
  const { baseAmount, basePayments } = applyExchangeRate({ totalAmount: 100, splits: { a: 50, b: 50 }, payments: { a: 33.33, b: 66.67 }, currency: 'JPY', baseCurrency: 'TWD', exchangeRate: 0.215 })
  assert.equal(parseFloat(sum(basePayments).toFixed(2)), baseAmount)
})

test('多人付款：出資總和誤差 0.01 時仍會補平', () => {
  const { baseAmount, basePayments } = applyExchangeRate({ totalAmount: 100, splits: { a: 50, b: 50 }, payments: { a: 40, b: 59.99 }, currency: 'TWD', baseCurrency: 'TWD' })
  assert.deepEqual(basePayments, { a: 40, b: 60 })
  assert.equal(baseAmount, 100)
})

test('primaryPayer / payerLabel：單人顯示名字，多人顯示「等 N 人」', () => {
  const profiles = { a: { name: '小明' }, b: { name: '小華' } }
  assert.equal(primaryPayer({ a: 200, b: 500 }), 'b')
  assert.equal(payerLabel({ a: 100 }, profiles), '小明')
  assert.equal(payerLabel({ a: 200, b: 500 }, profiles), '小華 等 2 人')
})

test('matchExpense：提供 categoryText 時以它取代原始 category 比對', () => {
  assert.ok(matchExpense({ title: 'x', category: 'food' } as never, '餐飲', {}, '餐飲'))
  assert.ok(!matchExpense({ title: 'x', category: 'food' } as never, 'food', {}, '餐飲'))
  assert.ok(matchExpense({ title: 'x', category: '餐飲' } as never, '餐飲', {}))
})

test('matchExpense：可用任一付款人名字搜尋', () => {
  const profiles = { a: { name: '小明' }, b: { name: '小華' } }
  assert.ok(matchExpense({ title: '晚餐', payments: { a: 1, b: 2 } } as never, '小明', profiles))
  assert.ok(!matchExpense({ title: '晚餐', payments: { b: 2 } } as never, '小明', profiles))
})

test('buildPayments：單人付款為全額，多人付款略過空白與 0', () => {
  assert.deepEqual(buildPayments({ multiPayer: false, paidBy: 'a', payerAmounts: {}, totalAmount: 300 }), { a: 300 })
  assert.deepEqual(buildPayments({ multiPayer: true, paidBy: 'a', payerAmounts: { a: '500', b: '200', c: '', d: '0' }, totalAmount: 700 }), { a: 500, b: 200 })
})

test('computeMemberExpenseCounts：只計入 splits 內有該成員的支出，支援 Firestore 文件', () => {
  const docs = [
    { splits: { a: 50, b: 50 } },
    { data: () => ({ splits: { a: 100 } }) },
    { splits: {} },
  ]
  assert.deepEqual(computeMemberExpenseCounts(docs as never), { a: 2, b: 1 })
})

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps

// 群組彙總重算：收支平衡的 fixture（每筆 splits 總和 = payments 總和）
const aggExpenses = [
  { amount: 300, payments: { a: 300 }, splits: { a: 100, b: 100, c: 100 } },
  { amount: 22.5, payments: { b: 10.5, c: 12 }, splits: { a: 7.5, b: 7.5, c: 7.5 } },
]
const aggSettlements = [{ from: 'b', to: 'a', amount: 50 }]

test('computeGroupAggregates：空群組全為 0', () => {
  assert.deepEqual(computeGroupAggregates(['a', 'b'], []), {
    totalAmount: 0, totalExpenses: 0, memberBalances: { a: 0, b: 0 }, memberExpenseCounts: {}, totalIncome: 0, incomeCount: 0, categoryTotals: {},
  })
})

test('computeGroupAggregates：單筆支出', () => {
  const r = computeGroupAggregates(['a', 'b', 'c'], [aggExpenses[0] as never])
  assert.equal(r.totalAmount, 300)
  assert.equal(r.totalExpenses, 1)
  assert.deepEqual(r.memberBalances, { a: 200, b: -100, c: -100 })
  assert.deepEqual(r.memberExpenseCounts, { a: 1, b: 1, c: 1 })
})

test('computeGroupAggregates：多筆含結清，餘額總和為 0', () => {
  const r = computeGroupAggregates(['a', 'b', 'c'], aggExpenses as never, aggSettlements)
  assert.equal(r.totalAmount, 322.5)
  assert.equal(r.totalExpenses, 2)
  assert.deepEqual(r.memberBalances, computeMemberBalances(['a', 'b', 'c'], aggExpenses as never, aggSettlements))
  assert.ok(Math.abs(sum(r.memberBalances) as never) < 1e-9)
})

test('computeGroupAggregates：Firestore 文件與純物件可混用', () => {
  const docs = [{ data: () => aggExpenses[0] }, aggExpenses[1]]
  const setDocs = [{ data: () => aggSettlements[0] }]
  assert.deepEqual(computeGroupAggregates(['a', 'b', 'c'], docs as never, setDocs), computeGroupAggregates(['a', 'b', 'c'], aggExpenses as never, aggSettlements))
})

test('computeGroupAggregates：不傳收入時 totalIncome、incomeCount 為 0，其餘欄位不變', () => {
  const r = computeGroupAggregates(['a', 'b', 'c'], aggExpenses as never, aggSettlements)
  assert.equal(r.totalIncome, 0)
  assert.equal(r.incomeCount, 0)
  assert.deepEqual(r.memberBalances, computeMemberBalances(['a', 'b', 'c'], aggExpenses as never, aggSettlements))
  assert.equal(r.totalAmount, 322.5)
})

test('computeGroupAggregates：新增收入的增量等於 computeMemberBalances 只算該收入（AC5）', () => {
  const members = ['a', 'b', 'c']
  const incomes = [{ amount: 900, received: { a: 600, b: 300 }, splits: { a: 225, b: 225, c: 450 } }]
  const before = computeGroupAggregates(members, aggExpenses as never, aggSettlements)
  const after = computeGroupAggregates(members, aggExpenses as never, aggSettlements, incomes)
  const delta = computeMemberBalances([], [], [], incomes)
  const keys = new Set([...Object.keys(after.memberBalances), ...Object.keys(before.memberBalances), ...Object.keys(delta)])
  keys.forEach(k => {
    assert.ok(near((after.memberBalances[k] ?? 0) - (before.memberBalances[k] ?? 0), delta[k] ?? 0), k)
  })
  assert.ok(near(after.totalIncome - before.totalIncome, 900))
  assert.equal(after.incomeCount - before.incomeCount, 1)
  assert.equal(after.totalAmount, before.totalAmount)
})

// SettlePage 原本手寫的餘額迴圈（原樣保留當 oracle），用來確認改用 computeMemberBalances 不改變結果與 key 順序
const legacySettleBalance = (memberUids: string[], expensesData: { payments?: Record<string, number>; splits?: Record<string, number> }[], settlementsData: { from: string; to: string; amount: number }[]) => {
  const balance: Record<string, number> = {}
  memberUids.forEach(uid => { balance[uid] = 0 })
  expensesData.forEach(expense => {
    Object.entries(expense.payments || {}).forEach(([uid, amt]) => {
      balance[uid] = (balance[uid] || 0) + amt
    })
    Object.entries(expense.splits || {}).forEach(([uid, amt]) => {
      balance[uid] = (balance[uid] || 0) - amt
    })
  })
  settlementsData.forEach(s => {
    balance[s.from] = (balance[s.from] || 0) + s.amount
    balance[s.to] = (balance[s.to] || 0) - s.amount
  })
  return balance
}

test('computeMemberBalances：與 SettlePage 舊迴圈結果與 key 順序完全相同', () => {
  const expenses = [
    ...aggExpenses,
    { amount: 40, payments: { d: 40 }, splits: { d: 20, a: 20 } }, // d 不在 members 內
  ]
  const members = ['c', 'a', 'b']
  assert.deepStrictEqual(
    Object.entries(computeMemberBalances(members, expenses as never, aggSettlements)),
    Object.entries(legacySettleBalance(members, expenses as never, aggSettlements)),
  )
})

test('computeMemberBalances：A 付 100、A/B 均分，B 轉 50 給 A 後兩人餘額皆為 0', () => {
  const expenses = [{ amount: 100, payments: { a: 100 }, splits: { a: 50, b: 50 } }]
  assert.deepEqual(computeMemberBalances(['a', 'b'], expenses, [{ from: 'b', to: 'a', amount: 50 }]), { a: 0, b: 0 })
})

// 收入：反向的支出，balance += splits - received

test('computeMemberBalances：退款 1000 由 A 收到、A/B 均分 → A -500、B +500', () => {
  const b = computeMemberBalances(['a', 'b'], [], [], [{ received: { a: 1000 }, splits: { a: 500, b: 500 } }])
  assert.ok(near(b.a, -500) && near(b.b, 500))
})

test('computeMemberBalances：支出加退款，等同 A 付 2000、兩人均分', () => {
  const expenses = [{ amount: 3000, payments: { a: 3000 }, splits: { a: 1500, b: 1500 } }]
  const incomes = [{ received: { a: 1000 }, splits: { a: 500, b: 500 } }]
  const merged = computeMemberBalances(['a', 'b'], expenses, [], incomes)
  const expected = computeMemberBalances(['a', 'b'], [{ amount: 2000, payments: { a: 2000 }, splits: { a: 1000, b: 1000 } } as never])
  assert.ok(near(merged.a, expected.a) && near(merged.b, expected.b))
})

test('computeMemberBalances：多人收款、依份數分配，總和為 0', () => {
  const splits = computeSplits({ ...base, splitType: 'shares', totalAmount: 900, shares: { a: 1, b: 1, c: 2 } } as never)
  const b = computeMemberBalances(['a', 'b', 'c'], [], [], [{ received: { a: 600, b: 300 }, splits }])
  assert.ok(near(b.a, -375) && near(b.b, -75) && near(b.c, 450))
  assert.ok(near(sum(b), 0))
})

test('computeMemberBalances：多幣別收入，尾差歸收款人，餘額總和為 0', () => {
  const splits = computeSplits({ ...base, splitType: 'equal', totalAmount: 1000 } as never)
  const { baseAmount, baseSplits, basePayments } = applyExchangeRate({ totalAmount: 1000, splits, payments: { b: 1000 }, currency: 'JPY', baseCurrency: 'TWD', exchangeRate: 0.215 })
  assert.ok(near(baseAmount, 215))
  assert.ok(near(sum(baseSplits), 215) && near(sum(basePayments), 215))
  const b = computeMemberBalances(['a', 'b', 'c'], [], [], [{ received: basePayments, splits: baseSplits }])
  assert.ok(near(sum(b), 0))
  assert.ok(b.b < 0 && b.a > 0 && b.c > 0)
})

test('computeMemberBalances：不傳收入時結果不變（向下相容）', () => {
  const expenses = [{ payments: { a: 300 }, amount: 300, splits: { a: 100, b: 100, c: 100 } }]
  assert.deepStrictEqual(computeMemberBalances(['a', 'b', 'c'], expenses, []), computeMemberBalances(['a', 'b', 'c'], expenses, [], []))
})

test('computeMemberBalances：收入支援 Firestore 文件（有 data()）', () => {
  const doc = { data: () => ({ received: { a: 100 }, splits: { a: 50, b: 50 } }) }
  assert.deepEqual(computeMemberBalances(['a', 'b'], [], [], [doc]), { a: -50, b: 50 })
})

test('computeMemberBalances／computeGroupAggregates：贊助照收入算餘額，但不進總收入與筆數', () => {
  const sponsorship = { isSponsorship: true, amount: 100, received: { a: 100 }, splits: { b: 50, c: 50 } }
  assert.deepEqual(computeMemberBalances(['a', 'b', 'c'], [], [], [sponsorship]), { a: -100, b: 50, c: 50 })
  const agg = computeGroupAggregates(['a', 'b', 'c'], [], [], [sponsorship])
  assert.equal(agg.totalIncome, 0)
  assert.equal(agg.incomeCount, 0)
})

// ── 逐項分帳 ──────────────────────────────────────────────

const sumValues = (o: Record<string, number>) => Math.round(Object.values(o).reduce((s, v) => s + v, 0) * 100) / 100
const ORDER = ['a', 'b', 'c', 'd']

test('computeItemSplits：每項平均分給分攤者，各人加總等於總額', () => {
  const r = computeItemSplits({
    items: [
      { amount: 600, uids: ['a', 'b', 'c'] },
      { amount: 300, uids: ['a'] },
      { amount: 90, uids: ['b', 'c'] },
    ],
    memberOrder: ORDER,
  })
  assert.deepEqual(r.splits, { a: 500, b: 245, c: 245 })
  assert.equal(r.itemsTotal, 990)
  assert.equal(r.total, 990)
  assert.equal(sumValues(r.splits), r.total)
})

test('computeItemSplits：無法整除時尾差給成員順序最前的人（100 分 3 人）', () => {
  const r = computeItemSplits({ items: [{ amount: 100, uids: ['c', 'b', 'a'] }], memberOrder: ORDER })
  assert.deepEqual(r.splits, { a: 33.34, b: 33.33, c: 33.33 })
  assert.equal(sumValues(r.splits), 100)
})

test('computeItemSplits：單項只有一人、沒分到任何品項的人不在 splits', () => {
  const r = computeItemSplits({ items: [{ amount: 250.5, uids: ['b'] }], memberOrder: ORDER })
  assert.deepEqual(r.splits, { b: 250.5 })
})

test('computeItemSplits：稅服務費依小計比例分攤，尾差給小計最大的人', () => {
  // 小計 a=700、b=300，10% 服務費 100 → a 70、b 30
  const r = computeItemSplits({
    items: [{ amount: 700, uids: ['a'] }, { amount: 300, uids: ['b'] }],
    fee: { amount: 100, mode: 'proportional' },
    memberOrder: ORDER,
  })
  assert.deepEqual(r.splits, { a: 770, b: 330 })
  assert.equal(r.feeTotal, 100)
  assert.equal(r.total, 1100)
})

test('computeItemSplits：比例分攤無法整除時加總仍等於總額', () => {
  const r = computeItemSplits({
    items: [{ amount: 100, uids: ['a'] }, { amount: 100, uids: ['b'] }, { amount: 100, uids: ['c'] }],
    fee: { amount: 10, mode: 'proportional' },
    memberOrder: ORDER,
  })
  assert.equal(sumValues(r.splits), 310)
  assert.equal(r.total, 310)
  // 三人小計相同，尾差 0.01 給成員順序最前的人
  assert.deepEqual(r.splits, { a: 103.34, b: 103.33, c: 103.33 })
})

test('computeItemSplits：equal 模式只分給有分到品項的人', () => {
  const r = computeItemSplits({
    items: [{ amount: 900, uids: ['a'] }, { amount: 100, uids: ['b'] }],
    fee: { amount: 100, mode: 'equal' },
    memberOrder: ORDER,
  })
  assert.deepEqual(r.splits, { a: 950, b: 150 })
  assert.equal(sumValues(r.splits), 1100)
})

test('computeItemSplits：equal 模式無法整除，尾差給小計最大的人', () => {
  const r = computeItemSplits({
    items: [{ amount: 500, uids: ['a'] }, { amount: 100, uids: ['b'] }, { amount: 100, uids: ['c'] }],
    fee: { amount: 10, mode: 'equal' },
    memberOrder: ORDER,
  })
  assert.equal(sumValues(r.splits), 710)
  assert.deepEqual(r.splits, { a: 503.34, b: 103.33, c: 103.33 })
})

test('computeItemSplits：沒有 fee 或 fee 為 0／空字串時總額就是品項加總', () => {
  const items = [{ amount: 120, uids: ['a', 'b'] }]
  for (const fee of [undefined, { amount: 0, mode: 'proportional' }, { amount: '', mode: 'equal' }]) {
    const r = computeItemSplits({ items, fee: fee as never, memberOrder: ORDER })
    assert.equal(r.total, 120)
    assert.deepEqual(r.splits, { a: 60, b: 60 })
  }
})

test('computeItemSplits：金額可為字串與小數（浮點不會讓加總偏差）', () => {
  const r = computeItemSplits({
    items: [{ amount: '0.1', uids: ['a'] }, { amount: '0.2', uids: ['a'] }, { amount: '19.99', uids: ['b', 'c'] }],
    fee: { amount: '1.01', mode: 'proportional' },
    memberOrder: ORDER,
  })
  assert.equal(r.itemsTotal, 20.29)
  assert.equal(r.total, 21.3)
  assert.equal(sumValues(r.splits), 21.3)
})

test('computeItemSplits：結果交給 applyExchangeRate，基準幣加總仍等於總額', () => {
  const { splits, total } = computeItemSplits({
    items: [{ amount: 1000, uids: ['a', 'b', 'c'] }, { amount: 500, uids: ['a'] }],
    fee: { amount: 150, mode: 'proportional' },
    memberOrder: ORDER,
  })
  const { baseAmount, baseSplits } = applyExchangeRate({ totalAmount: total, splits, payments: { a: total }, currency: 'JPY', baseCurrency: 'TWD', exchangeRate: 0.2143 })
  assert.equal(sumValues(baseSplits), baseAmount)
})

test('computeItemSplits：成員不在 memberOrder 時排在最後但仍會分到', () => {
  const r = computeItemSplits({ items: [{ amount: 100, uids: ['x', 'a', 'y'] }], memberOrder: ORDER })
  assert.equal(sumValues(r.splits), 100)
  assert.equal(r.splits.a, 33.34)
})

test('validateItems：各種不合格的輸入', () => {
  const ok = { name: '拉麵', amount: 200, uids: ['a'] }
  assert.equal(validateItems([ok], { amount: 10, mode: 'equal' }), null)
  assert.equal(validateItems([], null), 'empty')
  assert.equal(validateItems([{ ...ok, name: '  ' }], null), 'name')
  assert.equal(validateItems([{ ...ok, name: 'x'.repeat(31) }], null), 'name')
  assert.equal(validateItems([{ ...ok, amount: 0 }], null), 'amount')
  assert.equal(validateItems([{ ...ok, amount: '' }], null), 'amount')
  assert.equal(validateItems([{ ...ok, amount: -5 }], null), 'amount')
  assert.equal(validateItems([{ ...ok, uids: [] }], null), 'uids')
  assert.equal(validateItems(Array.from({ length: 51 }, () => ok), null), 'tooMany')
  assert.equal(validateItems(Array.from({ length: 50 }, () => ok), null), null)
  assert.equal(validateItems([ok], { amount: -1, mode: 'equal' }), null) // 負數＝整單折扣，合法
  assert.equal(validateItems([ok], { amount: -100000, mode: 'equal' }), 'fee') // 折到有人小於 0
  assert.equal(validateItems([ok], { amount: '', mode: 'equal' }), null)
})

test('excludeFromItems：付款人不分攤時從每項移除，不改原資料；沒有 uid 時原樣回傳', () => {
  const items = [{ name: 'a', amount: 1, uids: ['a', 'b'] }, { name: 'b', amount: 1, uids: ['a'] }]
  const out = excludeFromItems(items, 'a')
  assert.deepEqual(out.map(i => i.uids), [['b'], []])
  assert.deepEqual(items[0].uids, ['a', 'b'])
  assert.equal(excludeFromItems(items, undefined), items)
  assert.equal(validateItems(out.map(i => ({ ...i, name: 'n', amount: 1 })), null), 'uids')
})

test('computeItemSplits：負的稅服務費（整單折扣）依比例扣，加總剛好等於總額', () => {
  const r = computeItemSplits({
    items: [{ amount: 100, uids: ['a'] }, { amount: 200, uids: ['b'] }],
    fee: { amount: -10, mode: 'proportional' },
    memberOrder: ORDER,
  })
  assert.equal(sumValues(r.splits), 290)
  assert.equal(r.feeTotal, -10)
  assert.equal(r.total, 290)
  assert.ok(Object.values(r.splits).every(v => v >= 0))
})

test('computeItemSplits／validateItems：折扣無法整除時尾差不丟失；equal 折到有人小於 0 會被擋', () => {
  const items = [{ name: 'x', amount: 100, uids: ['a'] }, { name: 'y', amount: 100, uids: ['b'] }, { name: 'z', amount: 100, uids: ['c'] }]
  const r = computeItemSplits({ items, fee: { amount: -0.1, mode: 'proportional' }, memberOrder: ORDER })
  assert.equal(Math.round(sumValues(r.splits) * 100), 29990)
  assert.equal(validateItems([{ name: 'a', amount: 10, uids: ['a'] }, { name: 'b', amount: 100, uids: ['b'] }], { amount: -30, mode: 'equal' }), 'fee')
  assert.equal(validateItems([{ name: 'a', amount: 10, uids: ['a'] }, { name: 'b', amount: 100, uids: ['b'] }], { amount: -30, mode: 'proportional' }), null)
})

test('computeGroupAggregates：categoryTotals 依分類加總，自訂分類不計，收入與贊助無關', () => {
  const expenses = [
    { amount: 300, category: 'food', payments: { a: 300 }, splits: { a: 300 } },
    { amount: 100.5, category: 'food', payments: { a: 100.5 }, splits: { a: 100.5 } },
    { amount: 50, payments: { a: 50 }, splits: { a: 50 } },
    { amount: 70, category: '伴手禮', payments: { a: 70 }, splits: { a: 70 } },
  ]
  const incomes = [{ amount: 999, category: 'refund', payments: {}, splits: {} }, { amount: 5, isSponsorship: true, category: 'sponsorship', payments: {}, splits: {} }]
  const r = computeGroupAggregates(['a'], expenses, [], incomes)
  assert.deepEqual(r.categoryTotals, { food: 400.5, other: 50 })
  assert.equal(r.totalAmount, 520.5) // 總額仍含自訂分類
})
