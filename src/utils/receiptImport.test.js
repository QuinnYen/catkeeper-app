import test from 'node:test'
import assert from 'node:assert/strict'
import { receiptToForm } from './receiptImport.js'

const base = { merchant: 'X', date: null, currency: 'JPY', subtotal: null, tax: null, serviceFee: null }

test('優先使用中文翻譯，稅與服務費合併成 feeAmount', () => {
  const r = receiptToForm({ ...base, items: [{ name: 'Onigiri', nameZh: '飯糰', amount: 150 }, { name: 'Tea', nameZh: '', amount: 130 }], tax: 22, serviceFee: 5, total: 307 })
  assert.deepEqual(r.items, [{ name: '飯糰', amount: '150' }, { name: 'Tea', amount: '130' }])
  assert.equal(r.feeAmount, '27')
  assert.equal(r.mismatch, false)
  assert.equal(r.currency, 'JPY')
})

test('名稱截到 30 字、沒有稅服務費時 feeAmount 為空字串', () => {
  const r = receiptToForm({ ...base, items: [{ name: 'a'.repeat(60), nameZh: 'b'.repeat(40), amount: 10 }], total: 10 })
  assert.equal(r.items[0].name.length, 30)
  assert.equal(r.feeAmount, '')
})

test('負數行略過並造成不符提示', () => {
  const r = receiptToForm({ ...base, items: [{ name: 'A', nameZh: 'A', amount: 100 }, { name: 'Disc', nameZh: '折扣', amount: -20 }], total: 80 })
  assert.equal(r.items.length, 1)
  assert.equal(r.droppedNegative, 1)
  assert.equal(r.mismatch, true)
})

test('總計差距在 1% 或 1 元內不算不符；收據沒有總計不比對', () => {
  assert.equal(receiptToForm({ ...base, items: [{ name: 'A', nameZh: 'A', amount: 100.5 }], total: 100 }).mismatch, false)
  assert.equal(receiptToForm({ ...base, items: [{ name: 'A', nameZh: 'A', amount: 100 }], total: null }).mismatch, false)
  assert.equal(receiptToForm({ ...base, items: [{ name: 'A', nameZh: 'A', amount: 100 }], total: 130 }).mismatch, true)
})

test('超過品項上限時截斷並標記', () => {
  const items = Array.from({ length: 55 }, (_, i) => ({ name: `i${i}`, nameZh: `i${i}`, amount: 1 }))
  const r = receiptToForm({ ...base, items, total: 55 })
  assert.equal(r.items.length, 50)
  assert.equal(r.truncated, true)
})
