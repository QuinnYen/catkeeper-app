import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inviteErrorKey } from '../../../src/utils/inviteUi.ts'

test('inviteErrorKey：不存在與不合法都是「不正確」，其他對應各自的訊息，未知代碼是 generic', () => {
  assert.equal(inviteErrorKey('code_not_found'), 'inviteCode.err.invalid')
  assert.equal(inviteErrorKey('code_invalid'), 'inviteCode.err.invalid')
  assert.equal(inviteErrorKey('code_expired'), 'inviteCode.err.expired')
  assert.equal(inviteErrorKey('code_used_up'), 'inviteCode.err.usedUp')
  assert.equal(inviteErrorKey('already_redeemed'), 'inviteCode.err.already')
  assert.equal(inviteErrorKey('not_an_upgrade'), 'inviteCode.err.notUpgrade')
  assert.equal(inviteErrorKey('rate_limited'), 'inviteCode.err.rate')
  assert.equal(inviteErrorKey('timeout'), 'inviteCode.err.network')
  assert.equal(inviteErrorKey('http_500'), 'inviteCode.err.generic')
  assert.equal(inviteErrorKey(undefined as never), 'inviteCode.err.generic')
})
