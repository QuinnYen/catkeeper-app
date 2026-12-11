import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeSettleSuggestions, MAX_GROUPING_MEMBERS } from '../../../src/utils/settleSuggestions.ts'
import { computeMemberBalances } from '../../../src/utils/expenseHelpers.ts'

// 照建議轉完後，把轉帳當成結清紀錄重算餘額，應該沒有任何需要再轉的建議
const settleAll = (members: Parameters<typeof computeMemberBalances>[0], expenses: Parameters<typeof computeMemberBalances>[1], base: Parameters<typeof computeSettleSuggestions>[1]) => {
  const first = computeSettleSuggestions(computeMemberBalances(members, expenses), base)
  const after = computeSettleSuggestions(computeMemberBalances(members, expenses, first), base)
  return { first, after }
}

test('美元：12.50 不被取整成 13，轉完後沒有剩餘建議', () => {
  const expenses = [{ payments: { a: 25 }, splits: { a: 12.5, b: 12.5 } }]
  const { first, after } = settleAll(['a', 'b'], expenses, 'USD')
  assert.deepEqual(first, [{ from: 'b', to: 'a', amount: 12.5 }])
  assert.deepEqual(after, [])
})

test('美元：12.30 轉完後不會留下被隱藏的 0.30', () => {
  const expenses = [{ payments: { a: 24.6 }, splits: { a: 12.3, b: 12.3 } }]
  const { first, after } = settleAll(['a', 'b'], expenses, 'USD')
  assert.deepEqual(first, [{ from: 'b', to: 'a', amount: 12.3 }])
  assert.deepEqual(after, [])
})

test('日圓：整數建議，不足 1 圓的零頭不列', () => {
  const expenses = [{ payments: { a: 1000.4 }, splits: { a: 500.2, b: 500.2 } }]
  const { first } = settleAll(['a', 'b'], expenses, 'JPY')
  assert.deepEqual(first, [{ from: 'b', to: 'a', amount: 500 }])
  assert.deepEqual(computeSettleSuggestions({ a: 0.3, b: -0.3 }, 'JPY'), [])
})

test('三人：最少轉帳次數，總額守恆', () => {
  const sug = computeSettleSuggestions({ a: 30, b: -10, c: -20 }, 'USD')
  assert.equal(sug.length, 2)
  assert.equal(sug.reduce((s, x) => s + x.amount, 0), 30)
})

// ── 真正的最少轉帳次數（P23）──

type Suggestion = { from: string; to: string; amount: number }
const apply = (balances: Record<string, number>, sug: Suggestion[]) => {
  const left = { ...balances }
  sug.forEach(({ from, to, amount }) => { left[from] += amount; left[to] -= amount })
  return left
}
const allZero = (balances: Record<string, number>) => Object.values(balances).every((v) => Math.abs(v) < 0.005)

// 舊算法（整批貪婪配對），用來確認新算法不會比它差
const oldGreedy = (balances: Record<string, number>) => {
  const cr: { uid: string; amt: number }[] = [], db: { uid: string; amt: number }[] = []
  Object.entries(balances).forEach(([uid, amt]) => { if (amt > 0.01) cr.push({ uid, amt }); else if (amt < -0.01) db.push({ uid, amt: -amt }) })
  cr.sort((a, b) => b.amt - a.amt); db.sort((a, b) => b.amt - a.amt)
  let i = 0, j = 0, n = 0
  while (i < cr.length && j < db.length) {
    const m = Math.min(cr[i].amt, db[j].amt)
    n++; cr[i].amt -= m; db[j].amt -= m
    if (cr[i].amt < 0.01) i++
    if (db[j].amt < 0.01) j++
  }
  return n
}

// 獨立的暴力解：人數 − 最多的「總和為 0」小組數（遞迴窮舉分組）
const bruteMin = (values: number[]) => {
  const nz = values.filter((v) => v !== 0)
  const n = nz.length
  const memo = new Map<number, number>()
  const maxGroups = (mask: number): number => {
    if (mask === 0) return 0
    if (memo.has(mask)) return memo.get(mask)!
    const low = mask & -mask
    let best = -Infinity
    for (let sub = mask; sub > 0; sub = (sub - 1) & mask) {
      if (!(sub & low)) continue
      let s = 0
      for (let i = 0; i < n; i++) if (sub & (1 << i)) s += nz[i]
      if (s === 0) best = Math.max(best, 1 + maxGroups(mask ^ sub))
    }
    memo.set(mask, best)
    return best
  }
  return n - maxGroups((1 << n) - 1)
}

test('六人反例：現行貪婪要 5 筆，最少是 4 筆', () => {
  const balances = { e: 7000, d: 4000, c: 3000, a: 1000, f: -8000, b: -7000 }
  const sug = computeSettleSuggestions(balances, 'TWD')
  assert.equal(sug.length, 4)
  // 最少解不只一種（例如 b→e 7000 加 f 轉給 a、c、d），只驗證筆數與歸零
  assert.ok(allZero(apply(balances, sug)))
})

test('兩組各自互相抵銷：各一筆', () => {
  const balances = { a: 100, b: -100, c: 50, d: -50 }
  const sug = computeSettleSuggestions(balances, 'TWD')
  assert.equal(sug.length, 2)
  assert.ok(allZero(apply(balances, sug)))
})

test('沒有餘額、餘額很小時不列建議', () => {
  assert.deepEqual(computeSettleSuggestions({}, 'TWD'), [])
  assert.deepEqual(computeSettleSuggestions({ a: 0, b: 0.004, c: -0.004 }, 'USD'), [])
})

test('隨機差額：筆數等於暴力解的最少值、不比舊算法多，且轉完全部歸零', () => {
  let seed = 20261204
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
  for (let round = 0; round < 300; round++) {
    const n = 2 + Math.floor(rnd() * 6)
    const vals = Array.from({ length: n - 1 }, () => Math.round((rnd() * 20 - 10)) * 1000)
    vals.push(-vals.reduce((s, v) => s + v, 0))
    const balances = Object.fromEntries(vals.map((v, i) => [`u${i}`, v]))
    const sug = computeSettleSuggestions(balances, 'TWD')
    assert.equal(sug.length, bruteMin(vals), JSON.stringify(balances))
    assert.ok(sug.length <= oldGreedy(balances), JSON.stringify(balances))
    assert.ok(allZero(apply(balances, sug)), JSON.stringify(balances))
  }
})

test('超過人數上限：退回整批配對，仍然轉完歸零且不超過人數 − 1', () => {
  const n = MAX_GROUPING_MEMBERS + 4
  const vals = Array.from({ length: n - 1 }, (_, i) => ((i * 37) % 11 - 5) * 100)
  vals.push(-vals.reduce((s, v) => s + v, 0))
  const balances = Object.fromEntries(vals.map((v, i) => [`u${i}`, v]))
  const sug = computeSettleSuggestions(balances, 'TWD')
  assert.ok(sug.length <= n - 1)
  assert.ok(allZero(apply(balances, sug)))
})

test('達到人數上限的 DP 也能算完且結果正確', () => {
  const vals = Array.from({ length: MAX_GROUPING_MEMBERS }, (_, i) => (i % 2 === 0 ? 1 : -1) * (i + 1) * 100)
  vals[vals.length - 1] -= vals.reduce((s, v) => s + v, 0)
  const balances = Object.fromEntries(vals.map((v, i) => [`u${i}`, v]))
  const sug = computeSettleSuggestions(balances, 'TWD')
  assert.ok(allZero(apply(balances, sug)))
})
