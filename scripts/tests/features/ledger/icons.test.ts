import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ICON_KEYS, DEFAULT_ICON, CATEGORY_DEFAULT_ICONS, ACCOUNT_TYPE_DEFAULT_ICONS, isIconKey, categoryIconKey, accountIconKey } from '../../../../src/features/ledger/iconKeys.ts'
import { ICON_COMPONENTS } from '../../../../src/features/ledger/iconComponents.ts'
import { resolveCategories, planCategoryChange, DEFAULT_EXPENSE_KEYS, DEFAULT_INCOME_KEYS } from '../../../../src/features/ledger/categories.ts'
import { ACCOUNT_TYPES } from '../../../../src/features/ledger/constants.ts'
import zhTW from '../../../../src/i18n/zh-TW.ts'
import { loose } from '../../helpers/loose.ts'

test('精選清單：10~20 個、不重複、每個都有 lucide 元件', () => {
  assert.ok(ICON_KEYS.length >= 10 && ICON_KEYS.length <= 20)
  assert.equal(new Set(ICON_KEYS).size, ICON_KEYS.length)
  assert.deepEqual(Object.keys(ICON_COMPONENTS).sort(), [...ICON_KEYS].sort())
  assert.ok(isIconKey(DEFAULT_ICON))
})

test('預設圖示：每個標準類別與帳戶種類都有，而且都在精選清單裡', () => {
  for (const k of [...DEFAULT_EXPENSE_KEYS, ...DEFAULT_INCOME_KEYS]) assert.ok(isIconKey(CATEGORY_DEFAULT_ICONS[k]), k)
  for (const k of ACCOUNT_TYPES) assert.ok(isIconKey(ACCOUNT_TYPE_DEFAULT_ICONS[k]), k)
})

test('firestore.rules 的白名單與精選清單一致（改清單時兩邊要一起改）', () => {
  const rules = readFileSync(new URL('../../../../firestore.rules', import.meta.url), 'utf8')
  const body = rules!.match(/function validIcon\(v\) \{([\s\S]*?)\}/)![1]
  const inRules = [...body.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1])
  assert.deepEqual([...inRules].sort(), [...ICON_KEYS].sort())
})

test('每個圖示都有中文名稱（給螢幕閱讀器）', () => {
  for (const k of ICON_KEYS) assert.ok((zhTW as Record<string, string>)[`ledger.icon.${k}`], k)
})

test('類別圖示：自己存的優先、標準類別用預設、自訂與未知用通用', () => {
  const r = resolveCategories([
    { id: 'e_food', kind: 'expense', key: 'food', order: 0, icon: 'coffee' },
    { id: 'e_c_x', kind: 'expense', key: 'c_x', name: '貓', order: 1 },
    { id: 'e_daily', kind: 'expense', key: 'daily', order: 2, icon: 'not-an-icon' },
  ])
  assert.equal(categoryIconKey(r, 'expense', 'food'), 'coffee')
  assert.equal(categoryIconKey(r, 'expense', 'daily'), 'shopping-basket') // 壞掉的 key 退回預設
  assert.equal(categoryIconKey(r, 'expense', 'c_x'), DEFAULT_ICON)
  assert.equal(categoryIconKey(r, 'expense', 'c_gone'), DEFAULT_ICON)
  assert.equal(categoryIconKey(r, 'expense', '拿鐵'), DEFAULT_ICON)
  assert.equal(categoryIconKey(resolveCategories([]), 'income', 'salary'), 'wallet')
})

test('帳戶圖示：自己存的優先，沒有就依種類', () => {
  assert.equal(accountIconKey({ type: 'bank', icon: 'wallet' }), 'wallet')
  assert.equal(accountIconKey({ type: 'credit' }), 'credit-card')
  assert.equal(accountIconKey({ type: 'group' }), DEFAULT_ICON)
  assert.equal(accountIconKey({ type: 'cash', icon: 'bogus' }), 'banknote')
  assert.equal(accountIconKey(undefined), DEFAULT_ICON)
})

test('類別改圖示與新增時帶圖示的寫入計畫', () => {
  const stored = [{ id: 'e_food', kind: 'expense', key: 'food', order: 0 }, { id: 'e_other', kind: 'expense', key: 'other', order: 1 }]
  const nameOf = () => ''
  const r = planCategoryChange(stored as never, { type: 'icon', kind: 'expense', key: 'food', icon: 'coffee' }, nameOf)
  assert.deepEqual(loose(r).sets, [{ id: 'e_food', data: { kind: 'expense', key: 'food', order: 0, icon: 'coffee' } }])
  assert.deepEqual(planCategoryChange(stored as never, { type: 'icon', kind: 'expense', key: 'food', icon: '🍜' }, nameOf), { error: 'icon' })
  assert.deepEqual(planCategoryChange(stored as never, { type: 'icon', kind: 'expense', key: 'nope', icon: 'coffee' }, nameOf), { error: 'notFound' })
  const added = planCategoryChange(stored as never, { type: 'add', kind: 'expense', name: '貓', key: 'c_k', icon: 'paw-print' }, nameOf)
  assert.deepEqual(loose(added)!.sets!.find((s) => s.id === 'e_c_k')!.data, { kind: 'expense', key: 'c_k', name: '貓', order: 2, icon: 'paw-print' })
  assert.deepEqual(planCategoryChange(stored as never, { type: 'add', kind: 'expense', name: '貓', icon: 'bogus' }, nameOf), { error: 'icon' })
  assert.equal(loose(planCategoryChange(stored as never, { type: 'add', kind: 'expense', name: '貓', key: 'c_k', icon: null }, nameOf))!.sets![0].data!.icon, undefined)
})
