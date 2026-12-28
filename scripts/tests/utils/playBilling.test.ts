import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePlayReturn, playErrorKey, PURCHASE_URL } from '../../../src/utils/playBilling.ts'

test('PURCHASE_URL：指定套件，只叫起貓掌櫃 App', () => {
  assert.match(PURCHASE_URL, /^intent:\/\/purchase#Intent;scheme=catkeeper;package=org\.catkeeper\.app;end$/)
})

test('parsePlayReturn：購買代碼（含編碼字元）、錯誤代碼、其他網址', () => {
  assert.deepEqual(parsePlayReturn(`#playToken=${encodeURIComponent('a.b-c_d+e=f')}`), { token: 'a.b-c_d+e=f' })
  assert.deepEqual(parsePlayReturn('#playError=billing_3'), { error: 'billing_3' })
  assert.equal(parsePlayReturn(''), null)
  assert.equal(parsePlayReturn('#section'), null)
  assert.equal(parsePlayReturn('#playToken='), null)
})

test('playErrorKey：伺服器與原生畫面的代碼對應訊息', () => {
  assert.equal(playErrorKey('purchase_pending'), 'support.play.err.pending')
  assert.equal(playErrorKey('purchase_already_used'), 'support.play.err.used')
  assert.equal(playErrorKey('timeout'), 'support.play.err.network')
  assert.equal(playErrorKey('billing_3'), 'support.play.err.billing')
  assert.equal(playErrorKey('no_product'), 'support.play.err.billing')
  assert.equal(playErrorKey('anything'), 'support.play.err.generic')
})
