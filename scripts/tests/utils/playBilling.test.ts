import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capturePlayPrice, getPlayPrice, parsePlayReturn, playErrorKey, PURCHASE_URL, RESTORE_URL } from '../../../src/utils/playBilling.ts'

test('PURCHASE_URL：指定套件，只叫起貓掌櫃 App', () => {
  assert.match(PURCHASE_URL, /^intent:\/\/purchase#Intent;scheme=catkeeper;package=org\.catkeeper\.app;end$/)
  assert.match(RESTORE_URL, /^intent:\/\/restore#Intent;scheme=catkeeper;package=org\.catkeeper\.app;end$/)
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
  assert.equal(playErrorKey('not_owned'), 'support.play.err.notOwned')
  assert.equal(playErrorKey('purchase_already_used'), 'support.play.err.used')
  assert.equal(playErrorKey('timeout'), 'support.play.err.network')
  assert.equal(playErrorKey('billing_3'), 'support.play.err.billing')
  assert.equal(playErrorKey('no_product'), 'support.play.err.billing')
  assert.equal(playErrorKey('anything'), 'support.play.err.generic')
})

test('Play 價格：從啟動網址收下（含幣別符號與空白），沒帶參數時保留上次的', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  assert.equal(getPlayPrice(storage), null)
  capturePlayPrice(`?playPrice=${encodeURIComponent('US$ 3.19')}`, storage)
  assert.equal(getPlayPrice(storage), 'US$ 3.19')
  capturePlayPrice('?other=1', storage)
  assert.equal(getPlayPrice(storage), 'US$ 3.19')
})
