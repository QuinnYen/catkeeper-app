import { test } from 'node:test'
import assert from 'node:assert/strict'
import zhTW from '../../../src/i18n/zh-TW.ts'
import en from '../../../src/i18n/en.ts'
import { translate } from '../../../src/i18n/core.ts'
import {
  CATEGORY_CODES, PAYMENT_METHOD_CODES,
  normalizeCategory, categoryLabel, normalizePaymentMethod, paymentMethodLabel,
} from '../../../src/i18n/codes.ts'

const DICTS = { 'zh-TW': zhTW, en }
const tz = (key: string, params: Record<string, unknown>) => translate(DICTS, 'zh-TW', key, params as never)
const te = (key: string, params: Record<string, unknown>) => translate(DICTS, 'en', key, params as never)

test('代碼表：每個代碼在兩份字典都有對應的 key', () => {
  for (const code of CATEGORY_CODES) assert.ok(`category.${code}` in zhTW && `category.${code}` in en, code)
  for (const code of PAYMENT_METHOD_CODES) assert.ok(`payMethod.${code}` in zhTW && `payMethod.${code}` in en, code)
})

test('normalizeCategory：空值為 other，自訂分類與代碼原樣保留', () => {
  assert.equal(normalizeCategory(''), 'other')
  assert.equal(normalizeCategory(undefined), 'other')
  assert.equal(normalizeCategory('寵物'), '寵物')
  assert.equal(normalizeCategory('food'), 'food')
})

test('categoryLabel：代碼顯示成目前語言，自訂分類原樣顯示', () => {
  assert.equal(categoryLabel('food', tz as never), '餐飲')
  assert.equal(categoryLabel('food', te as never), 'Food')
  assert.equal(categoryLabel('', te as never), 'Other')
  assert.equal(categoryLabel('寵物', te as never), '寵物')
})

test('付款方式：空值為現金，代碼顯示成目前語言，其他原樣', () => {
  assert.equal(normalizePaymentMethod(undefined), 'cash')
  assert.equal(paymentMethodLabel('jkopay', tz as never), '街口支付')
  assert.equal(paymentMethodLabel('jkopay', te as never), 'JKOPay')
  assert.equal(paymentMethodLabel('cash', te as never), 'Cash')
  assert.equal(paymentMethodLabel('其他來源', te as never), '其他來源')
})
