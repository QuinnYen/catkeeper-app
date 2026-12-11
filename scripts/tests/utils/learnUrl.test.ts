import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { learnUrl } from '../../../src/utils/learnUrl.ts'

describe('learnUrl', () => {
  it('中文介面進預設語言的說明首頁', () => {
    assert.equal(learnUrl('zh-TW'), '/learn/')
  })
  it('英文介面進英文版', () => {
    assert.equal(learnUrl('en'), '/learn/en/')
  })
  it('沒有對應語言版本時退回預設語言', () => {
    assert.equal(learnUrl('ja'), '/learn/')
    assert.equal(learnUrl(undefined as never), '/learn/')
  })
})
