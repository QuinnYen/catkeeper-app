import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectTwa } from '../../../src/utils/twa.ts'

test('detectTwa：referrer 是 android-app:// 才算 TWA；之後靠記錄', () => {
  assert.equal(detectTwa({ referrer: 'android-app://tw.example.app' }), true)
  assert.equal(detectTwa({ referrer: '', stored: '1' }), true)
  assert.equal(detectTwa({ referrer: 'https://line.me/', stored: null }), false)
  assert.equal(detectTwa({}), false)
  assert.equal(detectTwa({ referrer: undefined, stored: '0' }), false)
})
