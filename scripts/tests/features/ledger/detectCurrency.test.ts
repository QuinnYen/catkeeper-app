import test from 'node:test'
import assert from 'node:assert/strict'
import { detectCurrency, regionOf } from '../../../../src/features/ledger/detectCurrency.ts'
import { validCode } from '../../../../src/features/fx/fxMath.ts'

test('regionOf：取出語言標籤的地區碼', () => {
  assert.equal(regionOf('zh-TW'), 'TW')
  assert.equal(regionOf('zh-Hant-HK'), 'HK')
  assert.equal(regionOf('en_US'), 'US')
  assert.equal(regionOf('zh'), null)
  assert.equal(regionOf('zh-Hant'), null)
  assert.equal(regionOf(undefined), null)
})

test('detectCurrency：先看語言的地區', () => {
  assert.equal(detectCurrency({ languages: ['zh-TW'] }), 'TWD')
  assert.equal(detectCurrency({ languages: ['zh-HK', 'en'] }), 'HKD')
  assert.equal(detectCurrency({ languages: ['ja-JP'] }), 'JPY')
  assert.equal(detectCurrency({ languages: ['en-GB'] }), 'GBP')
  assert.equal(detectCurrency({ languages: ['de-DE'] }), 'EUR')
  assert.equal(detectCurrency({ languages: ['en', 'zh-TW'] }), 'TWD') // 第一個沒有地區就看下一個
})

test('detectCurrency：沒有地區就看時區', () => {
  assert.equal(detectCurrency({ languages: ['en'], timeZone: 'Asia/Tokyo' }), 'JPY')
  assert.equal(detectCurrency({ languages: ['zh'], timeZone: 'Asia/Hong_Kong' }), 'HKD')
})

test('detectCurrency：語言地區比時區優先', () => {
  assert.equal(detectCurrency({ languages: ['zh-TW'], timeZone: 'America/New_York' }), 'TWD')
})

test('detectCurrency：都判斷不出來 → 中文 TWD、其他 USD', () => {
  assert.equal(detectCurrency({ languages: ['zh'] }), 'TWD')
  assert.equal(detectCurrency({ languages: ['en'], timeZone: 'Antarctica/Troll' }), 'USD')
  assert.equal(detectCurrency({}), 'USD')
})

test('detectCurrency：對照表的幣別都是 app 支援的', () => {
  for (const tag of ['TW', 'JP', 'US', 'CN', 'HK', 'MO', 'KR', 'GB', 'AU', 'CA', 'SG', 'TH', 'VN', 'MY', 'PH', 'ID', 'IN', 'NZ', 'CH', 'SE', 'NO', 'DK', 'TR', 'AE', 'PL', 'CZ', 'MX', 'BR', 'DE', 'FR']) {
    assert.ok(validCode(detectCurrency({ languages: [`xx-${tag}`] })), tag)
  }
})
