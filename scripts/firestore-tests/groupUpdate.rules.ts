// 群組文件的更新規則（成員的結構檢查 memberUpdateOk）；需要 firestore emulator，用 npm run test:rules 執行。
// 群組帳目（expenses、incomes、settlements）本身不驗證欄位，是已知的信任模型，這裡不測。
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, updateDoc, increment, deleteField, arrayRemove } from 'firebase/firestore'
import type { Doc } from '../tests/helpers/loose.ts'
import type { Firestore } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

const GID = 'g1'
let env: ModularEnv

const baseGroup = () => ({
  name: 'Trip',
  createdBy: 'owner',
  members: ['owner', 'mem', 'p_guest'],
  memberProfiles: { owner: { name: 'Owner', avatar: null }, mem: { name: 'Mem', avatar: 'https://example.com/a.png' }, p_guest: { name: 'Guest', avatar: null, placeholder: true } },
  baseCurrency: 'TWD',
  totalAmount: 0,
  totalExpenses: 0,
  memberBalances: {},
  memberExpenseCounts: {},
})

before(async () => {
  env = asModular(await initializeTestEnvironment({
    projectId: 'demo-catsplit-groupupdate',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  }))
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'groups', GID), baseGroup()))
})

after(async () => {
  await env?.cleanup()
})

const groupAs = (uid: string, claims?: Record<string, unknown>) => doc(env.authenticatedContext(uid, claims).firestore(), 'groups', GID)

test('新增帳目時的彙總更新（成員與訪客都可以）', async () => {
  const update = { totalAmount: increment(300), totalExpenses: increment(1), 'memberBalances.mem': increment(200), 'memberExpenseCounts.mem': increment(1) }
  await assertSucceeds(updateDoc(groupAs('mem'), update))
  await assertSucceeds(updateDoc(groupAs('p_guest', { guest: true }), update))
  await assertSucceeds(updateDoc(groupAs('mem'), { totalIncome: increment(100), incomeCount: increment(1) }))
})

test('成員可以改名稱、圖示、顏色、封存、母國貨幣、封面（https）', async () => {
  const g = groupAs('mem')
  await assertSucceeds(updateDoc(g, { name: '新名稱' }))
  await assertSucceeds(updateDoc(g, { icon: 'plane', color: 'blue' }))
  await assertSucceeds(updateDoc(g, { archived: true }))
  await assertSucceeds(updateDoc(g, { homeCurrency: 'JPY' }))
  await assertSucceeds(updateDoc(g, { homeCurrency: deleteField() }))
  await assertSucceeds(updateDoc(g, { coverUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/y?alt=media' }))
  await assertSucceeds(updateDoc(g, { coverUrl: null }))
})

test('名稱要是 1～50 字的字串', async () => {
  const g = groupAs('mem')
  await assertFails(updateDoc(g, { name: '' }))
  await assertFails(updateDoc(g, { name: 'a'.repeat(51) }))
  await assertFails(updateDoc(g, { name: 123 }))
})

test('基準幣、建立時間不能改，也不能憑空加欄位', async () => {
  const g = groupAs('mem')
  await assertFails(updateDoc(g, { baseCurrency: 'USD' }))
  await assertFails(updateDoc(g, { createdAt: new Date() }))
  await assertFails(updateDoc(g, { junk: 'x'.repeat(1000) }))
  await assertFails(updateDoc(g, { createdBy: 'mem' })) // 原本就不行
})

test('封面網址只收 https、其他欄位型別要對', async () => {
  const g = groupAs('mem')
  await assertFails(updateDoc(g, { coverUrl: 'http://example.com/a.png' }))
  await assertFails(updateDoc(g, { coverUrl: 'javascript:alert(1)' }))
  await assertFails(updateDoc(g, { coverUrl: 123 }))
  await assertFails(updateDoc(g, { archived: 'yes' }))
  await assertFails(updateDoc(g, { homeCurrency: 'JP' }))
  await assertFails(updateDoc(g, { totalAmount: 'many' }))
  await assertFails(updateDoc(g, { memberBalances: 'x' }))
  await assertFails(updateDoc(g, { memberProfiles: 'x' }))
})

test('其他成員只能改自己的 memberProfiles，不能改別人的', async () => {
  await assertSucceeds(updateDoc(groupAs('mem'), { 'memberProfiles.mem.avatar': 'https://example.com/b.png' }))
  await assertSucceeds(updateDoc(groupAs('mem'), { 'memberProfiles.mem.name': '小明' }))
  await assertFails(updateDoc(groupAs('mem'), { 'memberProfiles.owner.name': '被改名' }))
  await assertFails(updateDoc(groupAs('mem'), { 'memberProfiles.p_guest.name': '被改名' }))
  await assertFails(updateDoc(groupAs('mem'), { 'memberProfiles.owner.avatar': 'https://tracker.example/pixel.png' }))
})

test('自己那一筆的名稱與頭像要合理', async () => {
  const g = groupAs('mem')
  await assertFails(updateDoc(g, { 'memberProfiles.mem.name': '' }))
  await assertFails(updateDoc(g, { 'memberProfiles.mem.name': 'a'.repeat(51) }))
  await assertFails(updateDoc(g, { 'memberProfiles.mem.avatar': 'http://example.com/a.png' }))
  await assertSucceeds(updateDoc(g, { 'memberProfiles.mem.avatar': null }))
})

test('建立者可以改別人的名稱，也可以移除成員（連同 memberProfiles）', async () => {
  await assertSucceeds(updateDoc(groupAs('owner'), { 'memberProfiles.p_guest.name': '新訪客名' }))
  await assertSucceeds(updateDoc(groupAs('owner'), { members: arrayRemove('mem'), memberProfiles: { owner: baseGroup().memberProfiles.owner, p_guest: baseGroup().memberProfiles.p_guest } }))
})

test('非成員不能更新（加入群組的規則照舊）', async () => {
  await assertFails(updateDoc(groupAs('stranger'), { name: 'x' }))
  await assertSucceeds(updateDoc(groupAs('stranger'), { members: [...baseGroup().members, 'stranger'], 'memberProfiles.stranger': { name: 'S', avatar: null } }))
})
