// 群組預算的 rules 測試；需要 firestore emulator，用 npm run test:rules 執行（會占用 8080 埠）
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, updateDoc, increment, deleteField, arrayUnion } from 'firebase/firestore'
import type { Doc } from '../tests/helpers/loose.ts'
import type { Firestore } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

const GID = 'g1'
let env: ModularEnv

const baseGroup = () => ({
  name: 'Trip',
  createdBy: 'owner',
  members: ['owner', 'mem', 'p_guest'],
  memberProfiles: { owner: { name: 'Owner' }, mem: { name: 'Mem' }, p_guest: { name: 'Guest', placeholder: true } },
  baseCurrency: 'TWD',
  totalAmount: 0,
  totalExpenses: 0,
  memberBalances: {},
})

const seed = (extra: Doc = {}) =>
  env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'groups', GID), { ...baseGroup(), ...extra }))

const groupAs = (uid: string, claims?: Record<string, unknown>) => doc(env.authenticatedContext(uid, claims).firestore(), 'groups', GID)

// 與 AddExpensePage 新增支出時對群組文件的更新相同形狀
const accountingUpdate = (uid: string) => ({
  totalAmount: increment(300),
  totalExpenses: increment(1),
  [`memberBalances.${uid}`]: increment(200),
})

const tripBudget = (amount: number) => ({ amount, period: { type: 'trip' } })

before(async () => {
  env = asModular(await initializeTestEnvironment({
    projectId: 'demo-catsplit',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  }))
})

beforeEach(async () => {
  await env.clearFirestore()
  await seed()
})

after(async () => {
  await env?.cleanup()
})

test('成員的一般記帳更新允許', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), accountingUpdate('mem')))
})

test('已有預算時，成員的一般記帳更新仍允許', async () => {
  await seed({ budget: tripBudget(1000) })
  await assertSucceeds(updateDoc(groupAs('mem'), accountingUpdate('mem')))
})

test('訪客 token 的一般記帳更新允許', async () => {
  await assertSucceeds(updateDoc(groupAs('p_guest', { guest: true }), accountingUpdate('p_guest')))
})

test('成員只改群組名稱允許', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), { name: 'New name' }))
})

test('成員（非建立者）寫 budget 允許', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), { budget: tripBudget(1000) }))
})

test('訪客成員寫 budget 允許', async () => {
  await assertSucceeds(updateDoc(groupAs('p_guest', { guest: true }), { budget: tripBudget(1000) }))
})

test('成員在同一次更新夾帶 budget 與彙總欄位允許', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), { ...accountingUpdate('mem'), budget: tripBudget(1000) }))
})

test('成員修改、清除 budget 允許', async () => {
  await seed({ budget: tripBudget(1000) })
  const ref = groupAs('mem')
  await assertSucceeds(updateDoc(ref, { budget: tripBudget(2000) }))
  await assertSucceeds(updateDoc(ref, { budget: deleteField() }))
})

test('成員寫格式不合的 budget 仍被拒', async () => {
  await assertFails(updateDoc(groupAs('mem'), { budget: tripBudget(0) }))
  await assertFails(updateDoc(groupAs('mem'), { budget: { ...tripBudget(1000), warnAt: 0.5 } }))
})

test('非成員（已登入但不在群組）寫 budget 被拒', async () => {
  await assertFails(updateDoc(groupAs('stranger'), { budget: tripBudget(1000) }))
})

test('建立者設定、修改、清除 budget 允許', async () => {
  const ref = groupAs('owner')
  await assertSucceeds(updateDoc(ref, { budget: tripBudget(1000) }))
  await assertSucceeds(updateDoc(ref, { budget: tripBudget(2500.5) }))
  await assertSucceeds(updateDoc(ref, { budget: deleteField() }))
})

test('建立者寫 amount <= 0 被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: tripBudget(0) }))
  await assertFails(updateDoc(groupAs('owner'), { budget: tripBudget(-5) }))
})

test('建立者寫非數字 amount 被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: tripBudget('1000' as never) }))
})

test('建立者寫超過上限的 amount 被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: tripBudget(1e12) }))
})

test('建立者寫多出未知欄位被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: { ...tripBudget(1000), warnAt: 0.5 } }))
})

test('建立者寫 period 非 map 被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: { amount: 1000, period: 'trip' } }))
})

test('建立者可設每月預算（period.type = monthly）', async () => {
  await assertSucceeds(updateDoc(groupAs('owner'), { budget: { amount: 1000, period: { type: 'monthly' } } }))
})

test('建立者寫不認得的 period.type 被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: { amount: 1000, period: { type: 'weekly' } } }))
})

test('建立者在 period 多寫欄位被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: { amount: 1000, period: { type: 'monthly', startDay: 5 } } }))
})

test('建立者寫缺少 period.type 被拒', async () => {
  await assertFails(updateDoc(groupAs('owner'), { budget: { amount: 1000, period: {} } }))
})

test('非成員加入群組仍允許', async () => {
  await assertSucceeds(updateDoc(groupAs('newbie'), {
    members: arrayUnion('newbie'),
    'memberProfiles.newbie': { name: 'Newbie' },
  }))
})

test('非成員加入時夾帶 budget 被拒', async () => {
  await assertFails(updateDoc(groupAs('newbie'), {
    members: arrayUnion('newbie'),
    'memberProfiles.newbie': { name: 'Newbie' },
    budget: tripBudget(1000),
  }))
})

test('成員新增虛擬成員仍允許', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), {
    members: arrayUnion('p_new'),
    'memberProfiles.p_new': { name: 'New', placeholder: true },
  }))
})

// ── 分類預算 byCategory 與彙總欄位 categoryTotals ──
const catBudget = (byCategory: Doc) => ({ ...tripBudget(5000), byCategory })

test('建立者設定分類上限允許（單一分類、全部 8 個、空 map）', async () => {
  const ref = groupAs('owner')
  await assertSucceeds(updateDoc(ref, { budget: catBudget({ food: 1000 }) }))
  await assertSucceeds(updateDoc(ref, { budget: catBudget({ food: 1, transport: 2, lodging: 3, shopping: 4, entertainment: 5, daily: 6, medical: 7, other: 8.5 }) }))
  await assertSucceeds(updateDoc(ref, { budget: catBudget({}) }))
})

test('成員（含訪客）設定分類上限允許；不合法的分類鍵或數值仍被拒', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), { budget: catBudget({ food: 1000 }) }))
  await assertSucceeds(updateDoc(groupAs('p_guest', { guest: true }), { budget: catBudget({ food: 1200 }) }))
  await assertFails(updateDoc(groupAs('mem'), { budget: catBudget({ 伴手禮: 1000 }) }))
  await assertFails(updateDoc(groupAs('mem'), { budget: catBudget({ food: 0 }) }))
})

test('分類上限不合法被拒：0、負數、非數字、超過上限', async () => {
  const ref = groupAs('owner')
  await assertFails(updateDoc(ref, { budget: catBudget({ food: 0 }) }))
  await assertFails(updateDoc(ref, { budget: catBudget({ food: -1 }) }))
  await assertFails(updateDoc(ref, { budget: catBudget({ food: '1000' }) }))
  await assertFails(updateDoc(ref, { budget: catBudget({ food: 1e12 }) }))
  await assertFails(updateDoc(ref, { budget: catBudget({ other: 0 }) }))
})

test('byCategory 不是 map、或有未知分類鍵被拒', async () => {
  const ref = groupAs('owner')
  await assertFails(updateDoc(ref, { budget: catBudget('food' as never) }))
  await assertFails(updateDoc(ref, { budget: catBudget([1000]) }))
  await assertFails(updateDoc(ref, { budget: catBudget({ 伴手禮: 1000 }) }))
  await assertFails(updateDoc(ref, { budget: catBudget({ food: 1000, refund: 500 }) }))
})

test('有 byCategory 時仍不能多出其他未知欄位，總預算規則照舊', async () => {
  const ref = groupAs('owner')
  await assertFails(updateDoc(ref, { budget: { ...catBudget({ food: 1000 }), warnAt: 0.5 } }))
  await assertFails(updateDoc(ref, { budget: { amount: 0, period: { type: 'trip' }, byCategory: { food: 1000 } } }))
  await assertFails(updateDoc(ref, { budget: { period: { type: 'trip' }, byCategory: { food: 1000 } } }))
})

test('有分類上限時，成員的一般記帳更新仍允許；清除 budget 連分類一起清', async () => {
  await seed({ budget: catBudget({ food: 1000 }) })
  await assertSucceeds(updateDoc(groupAs('mem'), accountingUpdate('mem')))
  await assertSucceeds(updateDoc(groupAs('owner'), { budget: deleteField() }))
})

test('成員記帳時以 dot-path 增加 categoryTotals 允許（與 AddExpensePage 新增支出同形狀）', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), { ...accountingUpdate('mem'), 'categoryTotals.food': increment(300) }))
  await assertSucceeds(updateDoc(groupAs('p_guest', { guest: true }), { ...accountingUpdate('p_guest'), 'categoryTotals.other': increment(300) }))
  await seed({ categoryTotals: { food: 100 } })
  await assertSucceeds(updateDoc(groupAs('mem'), { ...accountingUpdate('mem'), 'categoryTotals.food': increment(300) }))
})

test('重算寫回整份 categoryTotals 允許（編輯、刪除支出後）', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), { categoryTotals: { food: 400.5, other: 50 } }))
  await assertSucceeds(updateDoc(groupAs('mem'), { categoryTotals: {} }))
})

test('categoryTotals 不是 map、或有未知分類鍵被拒', async () => {
  await assertFails(updateDoc(groupAs('mem'), { categoryTotals: 5 }))
  await assertFails(updateDoc(groupAs('mem'), { categoryTotals: { 伴手禮: 70 } }))
  await assertFails(updateDoc(groupAs('mem'), { 'categoryTotals.refund': increment(1) }))
})

test('非成員不能改 categoryTotals', async () => {
  await assertFails(updateDoc(groupAs('stranger'), { 'categoryTotals.food': increment(1) }))
})
