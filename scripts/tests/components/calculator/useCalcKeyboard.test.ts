import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcKeyFor } from '../../../../src/components/calculator/useCalcKeyboard.ts'

test('calcKeyFor：數字、運算符、Enter、Backspace 轉成計算機的鍵', () => {
  for (const d of '0123456789') assert.equal(calcKeyFor(d), d)
  assert.deepEqual(['+', '-', '*', 'x', 'X', '/'].map((k) => calcKeyFor(k)), ['+', '−', '×', '×', '×', '÷'])
  assert.deepEqual(['=', 'Enter', 'Backspace', '.'].map((k) => calcKeyFor(k)), ['=', '=', '⌫', '.'])
  assert.equal(calcKeyFor('a'), undefined)
  assert.equal(calcKeyFor('Tab'), undefined)
})

test('calcKeyFor：Delete 與 Esc 預設都是清除；clearKeys 可以只留 Delete', () => {
  assert.equal(calcKeyFor('Delete'), 'C')
  assert.equal(calcKeyFor('Escape'), 'C')
  assert.equal(calcKeyFor('Escape', ['Delete']), undefined)
  assert.equal(calcKeyFor('Delete', ['Delete']), 'C')
})
