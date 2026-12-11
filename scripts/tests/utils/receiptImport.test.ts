import test from 'node:test'
import assert from 'node:assert/strict'
import { receiptToForm, planScanFields } from '../../../src/utils/receiptImport.ts'

const base = { merchant: 'X', date: null, currency: 'JPY', subtotal: null, tax: null, serviceFee: null }

test('優先使用中文翻譯，稅與服務費合併成 feeAmount', () => {
  const r = receiptToForm({ ...base, items: [{ name: 'Onigiri', nameLocal: '飯糰', amount: 150 }, { name: 'Tea', nameZh: '', amount: 130 }], tax: 22, serviceFee: 5, total: 307 })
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

test('整單折扣算成負的稅服務費；舊版回傳的負數行也算整單折扣', () => {
  const r = receiptToForm({ ...base, items: [{ name: 'A', nameLocal: 'A', amount: 100 }], discount: 10, tax: 5, total: 95 })
  assert.equal(r.feeAmount, '-5')
  assert.equal(r.discount, 10)
  assert.equal(r.mismatch, false)
  const old = receiptToForm({ ...base, items: [{ name: 'A', amount: 100 }, { name: 'Disc', amount: -20 }], total: 80 })
  assert.equal(old.items.length, 1)
  assert.equal(old.feeAmount, '-20')
  assert.equal(old.mismatch, false)
})

test('對不上收據總計時差額併進稅服務費，合計等於收據總計；收據沒有總計不調整', () => {
  // 免稅收據：香菸含稅價 18,000 與其他品項混印，優惠券 607，收據合計 27,897
  const r = receiptToForm({ ...base, items: [{ name: 'A', amount: 18000 }, { name: 'B', amount: 12140 }], discount: 607, total: 27897 })
  assert.equal(r.feeAmount, '-2243')
  assert.equal(r.adjusted, -1636)
  assert.equal(r.mismatch, false)
  const small = receiptToForm({ ...base, items: [{ name: 'A', amount: 100.5 }], total: 100 })
  assert.equal(small.adjusted, 0)
  assert.equal(small.feeAmount, '')
  const none = receiptToForm({ ...base, items: [{ name: 'A', amount: 100 }], total: null })
  assert.equal(none.adjusted, 0)
  assert.equal(none.mismatch, false)
})

test('超過品項上限時截斷並標記', () => {
  const items = Array.from({ length: 55 }, (_, i) => ({ name: `i${i}`, nameZh: `i${i}`, amount: 1 }))
  const r = receiptToForm({ ...base, items, total: 55 })
  assert.equal(r.items.length, 50)
  assert.equal(r.truncated, true)
})

const ctx = { title: '', expenseDate: '2026-12-03T09:30', currency: 'TWD', supportedCurrencies: ['TWD', 'JPY'], today: '2026-12-03' }

test('planScanFields：店名只填空白標題，日期保留時間，幣別切換', () => {
  const plan = planScanFields({ merchant: '全家便利商店', date: '2026-12-01', currency: 'JPY' }, ctx)
  assert.deepEqual(plan, { title: '全家便利商店', expenseDate: '2026-12-01T09:30', currency: 'JPY' })
})

test('planScanFields：已有標題不蓋掉，店名截到上限', () => {
  assert.equal(planScanFields({ merchant: '店', date: null, currency: null }, { ...ctx, title: '午餐' }).title, undefined)
  assert.equal(planScanFields({ merchant: 'x'.repeat(40), date: null, currency: null }, ctx)!.title!.length, 20)
})

test('planScanFields：未來日期、同一天、不支援的幣別都不改', () => {
  assert.deepEqual(planScanFields({ merchant: null, date: '2027-01-01', currency: 'XXX' }, ctx), {})
  assert.deepEqual(planScanFields({ merchant: null, date: '2026-12-03', currency: 'TWD' }, ctx), {})
})

test('planScanFields：overwriteDateCurrency 為 false（編輯）時只填空白標題', () => {
  const plan = planScanFields({ merchant: 'A', date: '2026-12-01', currency: 'JPY' }, { ...ctx, overwriteDateCurrency: false })
  assert.deepEqual(plan, { title: 'A' })
})

test('receiptToForm：舊欄位 nameZh 仍可讀；回傳辨識出的類別', () => {
  const r = receiptToForm({ ...base, category: 'food', items: [{ name: 'X', nameZh: '甲', amount: 5 }], total: 5 })
  assert.equal(r.items[0].name, '甲')
  assert.equal(r.category, 'food')
})

test('planScanFields：類別只在清單內、與目前不同、非自訂時填入；編輯不動', () => {
  const c = { ...ctx, category: 'food', categories: ['food', 'transport'] }
  assert.equal(planScanFields({ category: 'transport' }, c).category, 'transport')
  assert.equal(planScanFields({ category: 'food' }, c).category, undefined)
  assert.equal(planScanFields({ category: 'medical' }, c).category, undefined)
  assert.equal(planScanFields({ category: 'transport' }, { ...c, customCategory: true }).category, undefined)
  assert.equal(planScanFields({ category: 'transport' }, { ...c, overwriteDateCurrency: false }).category, undefined)
})
