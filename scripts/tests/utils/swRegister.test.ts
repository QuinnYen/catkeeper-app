import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isLineBrowser } from '../../../src/utils/swRegister.ts'

test('LINE 內建瀏覽器才不啟用離線外殼', () => {
  assert.equal(isLineBrowser('Mozilla/5.0 (Linux; Android 14) Line/14.0.0 LIFF'), true)
  assert.equal(isLineBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36'), false)
  assert.equal(isLineBrowser(''), false)
})
