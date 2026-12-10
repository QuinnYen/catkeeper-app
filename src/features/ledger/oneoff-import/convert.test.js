import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, parseImportCsv, buildImportPlan, summarizePlan, importTxId, hashText } from './convert.js'

const HEAD = '日期,母國(NT$),旅行的國家(¥),帳冊,標籤,描述,註解'
const csv = (...lines) => '﻿' + [HEAD, ...lines].join('\r\n') + '\r\n'
const accounts = [
  { id: 'a1', name: 'Cube 卡', currency: 'TWD' },
  { id: 'a2', name: '熊本熊 卡', currency: 'TWD' },
  { id: 'a3', name: '日圓卡', currency: 'JPY' },
  { id: 'a4', name: '美元卡', currency: 'USD' },
]
const map = { 'Cube 卡': 'a1', '熊本熊 卡': 'a2' }
const plan = (text, extra = {}) => {
  const { hash, records } = parseImportCsv(text)
  return buildImportPlan({ records, hash, tripId: 't1', accountMap: map, accounts, baseCurrency: 'TWD', ...extra })
}

test('parseCsv：BOM、CRLF、引號內的逗號與換行', () => {
  assert.deepEqual(parseCsv('﻿a,"b,1","c\nd"\r\n1,2,3\r\n'), [['a', 'b,1', 'c\nd'], ['1', '2', '3']])
})

test('hashText：同內容同結果，8 碼', () => {
  assert.equal(hashText('abc'), hashText('abc'))
  assert.notEqual(hashText('abc'), hashText('abd'))
  assert.match(hashText('x'), /^[0-9a-f]{8}$/)
})

test('原始輸入判斷：NT$ 帶小數是日圓輸入，¥ 帶小數是台幣輸入，兩欄都整數視為台幣', () => {
  const { records, errors } = parseImportCsv(csv(
    '2026-11-01,8104.0578,39249,熊本熊 卡,交通,,租車',
    '2026-11-02,14327,69387.51,Cube 卡,住宿,,博多 二人飯店',
    '2026-11-05,102,494,熊本熊 卡,購物,,',
  ))
  assert.deepEqual(errors, [])
  assert.deepEqual(records.map((r) => [r.origin, r.twd, r.jpy]), [['jpy', 8104, 39249], ['twd', 14327, 69388], ['twd', 102, 494]])
  assert.equal(records[0].note, '租車')
  assert.equal(records[2].note, '')
})

test('兩欄都有小數、日期錯誤、金額缺漏、缺欄位都列為錯誤', () => {
  const { records, errors } = parseImportCsv(csv('2026-11-01,10.5,20.5,Cube 卡,食物,,', '2026/11/01,10,20,Cube 卡,食物,,', '2026-11-01,,20,Cube 卡,食物,,'))
  assert.equal(records.length, 0)
  assert.deepEqual(errors.map((e) => e.reason), ['ambiguous', 'date', 'amount'])
  assert.equal(parseImportCsv('a,b\n1,2').errors[0].reason, 'header')
  assert.equal(parseImportCsv('').errors[0].reason, 'empty')
})

test('台幣帳戶：日圓金額、台幣扣款與統計金額和 CSV 完全一致', () => {
  const { items, errors } = plan(csv('2026-11-02,14327,69387.51,Cube 卡,住宿,,博多 二人飯店'))
  assert.deepEqual(errors, [])
  const d = items[0].data
  assert.equal(d.currency, 'JPY')
  assert.equal(d.amount, 69388)
  assert.equal(d.accountAmount, 14327)
  assert.equal(d.baseAmount, 14327)
  assert.equal(d.category, 'lodging')
  assert.equal(d.tripId, 't1')
  assert.equal(d.date, '2026-11-02')
  assert.equal(d.note, '博多 二人飯店')
  assert.equal(d.accountId, 'a1')
  assert.deepEqual(d.source, { type: 'manual' })
})

test('日圓輸入的列：¥ 為準，NT$ 四捨五入到整數', () => {
  const d = plan(csv('2026-11-01,8104.0578,39249,熊本熊 卡,交通,,租車')).items[0].data
  assert.equal(d.amount, 39249)
  assert.equal(d.baseAmount, 8104)
  assert.equal(d.accountAmount, 8104)
})

test('日圓帳戶：不帶 accountAmount；其他幣別的帳戶是錯誤', () => {
  const ok = plan(csv('2026-11-01,100,484,Cube 卡,食物,,'), { accountMap: { 'Cube 卡': 'a3' } })
  assert.equal(ok.items[0].data.accountAmount, undefined)
  assert.equal(ok.items[0].data.baseAmount, 100)
  const bad = plan(csv('2026-11-01,100,484,Cube 卡,食物,,'), { accountMap: { 'Cube 卡': 'a4' } })
  assert.deepEqual(bad.errors.map((e) => e.reason), ['accountCurrency'])
})

test('標籤、帳戶對不上、帳本類別不存在、統計幣別不是 TWD、沒有旅程都擋下來', () => {
  const t = csv('2026-11-01,100,484,Cube 卡,醫療,,', '2026-11-01,100,484,黑狗 卡,食物,,', '2026-11-01,100,484,Cube 卡,食物,,')
  assert.deepEqual(plan(t).errors.map((e) => e.reason), ['category', 'account'])
  assert.deepEqual(plan(csv('2026-11-01,100,484,Cube 卡,食物,,'), { expenseKeys: ['transport'] }).errors.map((e) => e.reason), ['category'])
  assert.equal(plan(csv('2026-11-01,100,484,Cube 卡,食物,,'), { baseCurrency: 'USD' }).errors[0].reason, 'base')
  const { records, hash } = parseImportCsv(csv('2026-11-01,100,484,Cube 卡,食物,,'))
  assert.equal(buildImportPlan({ records, hash, tripId: '', accountMap: map, accounts, baseCurrency: 'TWD' }).errors[0].reason, 'trip')
})

test('同日同金額的列 id 不同，不會被當成重複；已存在的 id 標記略過', () => {
  const text = csv('2026-11-06,212,1026.74,Cube 卡,交通,,JR', '2026-11-06,212,1026.74,Cube 卡,購物,,郵票')
  const { hash } = parseImportCsv(text)
  const first = plan(text)
  assert.deepEqual(first.items.map((x) => x.id), [importTxId(hash, 1), importTxId(hash, 2)])
  assert.equal(importTxId(hash, 2), `imp_${hash}_002`)
  const again = plan(text, { existingIds: new Set([importTxId(hash, 1)]) })
  assert.deepEqual(again.items.map((x) => x.skip), [true, false])
  const s = summarizePlan(again.items)
  assert.equal(s.total, 2); assert.equal(s.fresh, 1); assert.equal(s.skipped, 1)
})

test('summarizePlan：日期範圍、日圓與台幣合計、依帳戶與類別小計', () => {
  const s = summarizePlan(plan(csv('2026-11-08,100,484.31,Cube 卡,食物,,', '2026-11-01,200,968.62,熊本熊 卡,交通,,', '2026-11-01,300,1452.93,Cube 卡,食物,,')).items)
  assert.equal(s.from, '2026-11-01'); assert.equal(s.to, '2026-11-08')
  assert.equal(s.twd, 600)
  assert.equal(s.jpy, 2906)
  assert.deepEqual(s.byAccount.a1, { count: 2, base: 400 })
  assert.deepEqual(s.byCategory.transport, { count: 1, base: 200 })
})
