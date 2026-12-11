import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveCategories, planCategoryChange } from '../../../src/features/ledger/categories.js'

test('類別拖曳排序的寫入計畫：移到指定位置、重排 order，只寫有變的', () => {
  const stored = ['a', 'b', 'c', 'd'].map((key, order) => ({ id: `e_${key}`, kind: 'expense', key, order }))
  const nameOf = () => ''
  const r = planCategoryChange(stored, { type: 'reorder', kind: 'expense', key: 'a', to: 2 }, nameOf)
  assert.deepEqual(resolveCategories(stored.map((d) => ({ ...d, ...(r.sets.find((s) => s.id === d.id)?.data ?? {}) }))).expense.map((c) => c.key), ['b', 'c', 'a', 'd'])
  assert.deepEqual(r.sets.map((s) => s.id).sort(), ['e_a', 'e_b', 'e_c']) // d 沒變不用寫
  const up = planCategoryChange(stored, { type: 'reorder', kind: 'expense', key: 'd', to: 0 }, nameOf)
  assert.deepEqual(up.sets.map((s) => [s.id, s.data.order]).sort(), [['e_a', 1], ['e_b', 2], ['e_c', 3], ['e_d', 0]])
  assert.deepEqual(planCategoryChange(stored, { type: 'reorder', kind: 'expense', key: 'b', to: 1 }, nameOf), { sets: [], deletes: [] })
  assert.deepEqual(planCategoryChange(stored, { type: 'reorder', kind: 'expense', key: 'b', to: 4 }, nameOf), { error: 'notFound' })
  assert.deepEqual(planCategoryChange(stored, { type: 'reorder', kind: 'expense', key: 'b', to: 1.5 }, nameOf), { error: 'notFound' })
  assert.deepEqual(planCategoryChange(stored, { type: 'reorder', kind: 'expense', key: 'zz', to: 1 }, nameOf), { error: 'notFound' })
  // 第一次編輯（沒有類別文件）會把預設清單整份寫入再套用
  const first = planCategoryChange([], { type: 'reorder', kind: 'expense', key: 'medical', to: 0 }, nameOf)
  assert.equal(first.sets.length, 13)
  assert.equal(first.sets.find((s) => s.id === 'e_medical').data.order, 0)
})
