// 群組固定項目補入（runGroupRecurring）對模擬器的整合測試：同時補入只入帳一次、彙總與重算一致、取不到匯率不補
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, getDocs, collection } from 'firebase/firestore'
import { runGroupRecurring, loadGroupRules } from '../../src/utils/groupRecurringRun.ts'
import { computeGroupAggregates } from '../../src/utils/expenseHelpers.ts'
import type { Doc } from '../tests/helpers/loose.ts'
import type { Firestore } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

let env: ModularEnv
before(async () => {
  env = asModular(await initializeTestEnvironment({ projectId: 'demo-catsplit-grouprun', firestore: { rules: readFileSync('firestore.rules', 'utf8') } }))
})
beforeEach(async () => { await env.clearFirestore() })
after(async () => { await env?.cleanup() })

const members = ['u1', 'u2', 'u3']
const baseGroup = { name: '合租', members, createdBy: 'u1', baseCurrency: 'TWD', totalAmount: 0, totalExpenses: 0, totalIncome: 0, incomeCount: 0, memberBalances: { u1: 0, u2: 0, u3: 0 }, memberExpenseCounts: { u1: 0, u2: 0, u3: 0 }, categoryTotals: {} }
const rule = (extra: Doc = {}) => ({ kind: 'expense', title: '房租', category: 'housing', currency: 'TWD', amount: 9000, paidBy: { u1: 9000 }, splitType: 'equal', frequency: 'monthly', startDate: '2026-09-05', monthDay: 5, endMode: 'never', enabled: true, createdBy: 'u1', ...extra })

const seed = async (rules: Record<string, Doc>) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'groups', 'g1'), baseGroup)
    for (const [id, r] of Object.entries(rules)) await setDoc(doc(db, 'groups', 'g1', 'recurring', id), r)
  })
}
const run = async (uid: string, fetchRate: (from: string) => Promise<number> = async () => 1) => {
  const db = env.authenticatedContext(uid).firestore()
  const group = (await getDoc(doc(db, 'groups', 'g1'))).data() as never
  const rules = await loadGroupRules(db, 'g1')
  return runGroupRecurring({ db, groupId: 'g1', group, rules, today: '2026-12-08', fetchRate })
}

test('補入後帳目、彙總、generatedThrough 正確，彙總等於重算', async () => {
  await seed({ r1: rule(), r2: rule({ kind: 'income', title: '分租', amount: 600, paidBy: { u2: 600 } }) })
  const r = await run('u2')
  assert.equal(r.added, 8)
  const db = env.authenticatedContext('u1').firestore()
  const g = (await getDoc(doc(db, 'groups', 'g1'))).data()!
  const exp = (await getDocs(collection(db, 'groups', 'g1', 'expenses'))).docs.map((d) => d.data()) as never[]
  const inc = (await getDocs(collection(db, 'groups', 'g1', 'incomes'))).docs.map((d) => d.data()) as never[]
  assert.equal(exp.length, 4)
  assert.equal(inc.length, 4)
  const agg = computeGroupAggregates(members, exp, [], inc)
  assert.equal(g.totalAmount, agg.totalAmount)
  assert.equal(g.totalExpenses, agg.totalExpenses)
  assert.equal(g.totalIncome, agg.totalIncome)
  assert.equal(g.incomeCount, agg.incomeCount)
  members.forEach((u) => assert.equal(g.memberBalances[u], agg.memberBalances[u]))
  assert.equal(g.categoryTotals.housing, agg.categoryTotals.housing)
  assert.equal((await getDoc(doc(db, 'groups', 'g1', 'recurring', 'r1'))).data()!.generatedThrough, '2026-12-05')
  assert.ok((await getDoc(doc(db, 'groups', 'g1', 'expenses', 'r_r1_2026-12-05'))).exists())
})

test('兩個連線同時補入，只入帳一次；之後再開不重複', async () => {
  await seed({ r1: rule() })
  const [a, b] = await Promise.all([run('u1'), run('u2')])
  assert.equal(a.added + b.added, 4)
  const again = await run('u3')
  assert.equal(again.added, 0)
  const db = env.authenticatedContext('u1').firestore()
  assert.equal((await getDocs(collection(db, 'groups', 'g1', 'expenses'))).size, 4)
  const g = (await getDoc(doc(db, 'groups', 'g1'))).data()!
  assert.equal(g.totalAmount, 36000)
  assert.equal(g.totalExpenses, 4)
})

test('外幣取不到匯率：整條規則不補、不寫入，其他規則照補', async () => {
  await seed({ r1: rule(), r2: rule({ currency: 'JPY', amount: 30000 }) })
  const r = await run('u1', async (from) => { if (from === 'JPY') throw new Error('no rate'); return 1 })
  assert.equal(r.added, 4)
  assert.equal(r.skipped, 1)
  const db = env.authenticatedContext('u1').firestore()
  assert.equal((await getDoc(doc(db, 'groups', 'g1', 'recurring', 'r2'))).data()!.generatedThrough, undefined)
})

test('外幣用補入當下匯率並凍結在帳目上', async () => {
  await seed({ r2: rule({ currency: 'JPY', amount: 30000, startDate: '2026-12-01', monthDay: 1 }) })
  await run('u1', async () => 0.2)
  const db = env.authenticatedContext('u1').firestore()
  const e = (await getDoc(doc(db, 'groups', 'g1', 'expenses', 'r_r2_2026-12-01'))).data()!
  assert.equal(e.amount, 6000)
  assert.equal(e.exchangeRate, 0.2)
  assert.equal(e.originalAmount, 30000)
})

test('非成員補入被 rules 拒絕', async () => {
  await seed({ r1: rule() })
  await assert.rejects(run('u9'))
})
