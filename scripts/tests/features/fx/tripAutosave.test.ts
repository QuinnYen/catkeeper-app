import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planAutoSave } from '../../../../src/features/fx/tripAutosave.ts'

const base = { name: '2026 大分', currency: 'JPY', homeCurrency: 'TWD', budget: '', statsMode: 'show', groupId: '' }

test('planAutoSave：內容有變就寫入，和上次一樣就略過（含剛打開時）', () => {
  const first = planAutoSave(base, null)
  assert.equal(first.action, 'save')
  assert.equal(planAutoSave(base, first.json).action, 'skip')
  const renamed = planAutoSave({ ...base, name: '大分溫泉' }, first.json)
  assert.equal(renamed.action, 'save')
  assert.equal(renamed.data.name, '大分溫泉')
})

test('planAutoSave：名稱前後空白不算變更；改預算、狀態、群組都會寫入', () => {
  const first = planAutoSave(base, null)
  assert.equal(planAutoSave({ ...base, name: ' 2026 大分 ' }, first.json as never).action, 'skip')
  assert.equal(planAutoSave({ ...base, budget: '50000' }, first.json as never)!.data!.budget, 50000)
  assert.equal(planAutoSave({ ...base, statsMode: 'count' }, first.json as never)!.data!.countInStats, true)
  assert.equal(planAutoSave({ ...base, groupId: 'g1' }, first.json as never)!.data!.groupId, 'g1')
})

test('planAutoSave：驗證失敗不寫入並回報原因（名稱空白、幣別相同、預算不合法）', () => {
  assert.deepEqual(planAutoSave({ ...base, name: '  ' }, null), { action: 'invalid', reason: 'name' })
  assert.deepEqual(planAutoSave({ ...base, currency: 'TWD' }, null), { action: 'invalid', reason: 'sameCurrency' })
  assert.deepEqual(planAutoSave({ ...base, budget: '-5' }, null), { action: 'invalid', reason: 'budget' })
})

test('planAutoSave：清空預算與群組後的資料不含這兩個欄位（updateTrip 會把它們從文件移除）', () => {
  const d = planAutoSave(base, null).data
  assert.equal('budget' in d!, false)
  assert.equal('groupId' in d!, false)
})
