import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KEYPAD_LAYOUTS } from './keypadLayouts.js'

const VALID = new Set([...'0123456789'.split(''), '00', '.', '⌫', 'C', '=', '+', '−', '×', '÷', 'lead'])

test('鍵盤排列：每列 4 格、只用認得的按鍵、每個數字都有', () => {
  for (const [name, rows] of Object.entries(KEYPAD_LAYOUTS)) {
    for (const row of rows) assert.equal(row.length, 4, `${name} 每列 4 格`)
    const keys = rows.flat()
    assert.ok(keys.every((k) => VALID.has(k)), `${name} 只含認得的按鍵`)
    assert.equal(new Set(keys).size, keys.length, `${name} 沒有重複的鍵`)
    for (const d of '0123456789') assert.ok(keys.includes(d), `${name} 有 ${d}`)
  }
})

test('鍵盤排列：記帳面板沒有 C 與＝，匯率計算機都有', () => {
  assert.ok(!KEYPAD_LAYOUTS.entry.flat().some((k) => k === 'C' || k === '='))
  assert.ok(KEYPAD_LAYOUTS.calc.flat().includes('C') && KEYPAD_LAYOUTS.calc.flat().includes('='))
})
