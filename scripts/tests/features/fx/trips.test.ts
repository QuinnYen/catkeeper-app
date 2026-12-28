import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTripData, liveTrips, tripHome, selectableTrips, sortTrips, normalizeTripSort, pageCount, clampPage, pageOfId, pageSlice, TRIP_NAME_MAX } from '../../../../src/features/fx/trips.ts'
import { loose } from '../../helpers/loose.ts'

test('buildTripData：名稱去空白、字數上限；預算選填，沒填就不放欄位', () => {
  assert.deepEqual(buildTripData({ name: '  大分溫泉 ', currency: 'JPY', homeCurrency: 'TWD' }), { ok: true, data: { name: '大分溫泉', currency: 'JPY', homeCurrency: 'TWD', statsMode: 'show', countInStats: false } })
  const long = buildTripData({ name: 'a'.repeat(TRIP_NAME_MAX + 5), currency: 'JPY', homeCurrency: 'TWD' })
  assert.equal(loose(long)!.data!.name!.length, TRIP_NAME_MAX)
  const full = buildTripData({ name: '旅', currency: 'USD', homeCurrency: 'TWD', budget: '30,000.456', statsMode: 'count' })
  assert.deepEqual(loose(full).data, { name: '旅', currency: 'USD', homeCurrency: 'TWD', statsMode: 'count', countInStats: true, budget: 30000.46 })
  assert.ok(!('budget' in loose(buildTripData({ name: '旅', currency: 'USD', homeCurrency: 'TWD', budget: '  ' }))!.data!))
})

test('buildTripData：名稱、兩種幣別、預算的錯誤', () => {
  const ok = { name: '旅', currency: 'JPY', homeCurrency: 'TWD' }
  assert.equal(loose(buildTripData({ ...ok, name: '   ' })).reason, 'name')
  assert.equal(loose(buildTripData({ ...ok, currency: '' })).reason, 'currency')
  assert.equal(loose(buildTripData({ ...ok, currency: 'JP' })).reason, 'currency')
  assert.equal(loose(buildTripData({ ...ok, homeCurrency: '' })).reason, 'homeCurrency')
  assert.equal(loose(buildTripData({ ...ok, homeCurrency: 'JPY' })).reason, 'sameCurrency')
  for (const bad of ['0', '-5', 'abc', '1000000000']) assert.equal(loose(buildTripData({ ...ok, budget: bad })).reason, 'budget', bad)
})

test('tripHome：沒存母國貨幣的舊旅程用帳本統計幣別', () => {
  assert.equal(tripHome({ homeCurrency: 'USD' }, 'TWD'), 'USD')
  assert.equal(tripHome({}, 'TWD'), 'TWD')
  assert.equal(tripHome(undefined, 'TWD'), 'TWD')
  assert.equal(tripHome({ homeCurrency: 'XX' }, 'TWD'), 'TWD')
})

const ts = (ms: number) => ({ toMillis: () => ms })

test('liveTrips：新到舊，垃圾桶中的不列出，剛寫入的排最前', () => {
  const trips = [
    { id: 'old', createdAt: ts(1) },
    { id: 'new', createdAt: ts(5) },
    { id: 'pending' }, // createdAt 還沒回填
    { id: 'trash', createdAt: ts(9), deletedAt: ts(10) },
  ]
  assert.deepEqual(liveTrips(trips as never).map((t) => t.id), ['pending', 'new', 'old'])
  assert.deepEqual(liveTrips([]), [])
})

test('buildTripData：statsMode 只認 hidden、show、count，其他一律 show；countInStats 只有 count 才是 true', () => {
  const mode = (statsMode: string) => loose(buildTripData({ name: '旅', currency: 'USD', homeCurrency: 'TWD', statsMode })).data
  assert.deepEqual([mode('hidden')!.statsMode, mode('hidden')!.countInStats], ['hidden', false])
  assert.deepEqual([mode('count')!.statsMode, mode('count')!.countInStats], ['count', true])
  assert.deepEqual([mode('x')!.statsMode, mode(undefined as never)!.countInStats], ['show', false])
})

test('buildTripData：groupId 選填，空字串或太長不放進欄位', () => {
  const g = (groupId: string) => loose(buildTripData({ name: '旅', currency: 'USD', homeCurrency: 'TWD', groupId })).data
  assert.equal(g('grp1')!.groupId, 'grp1')
  assert.ok(!('groupId' in g('')!))
  assert.ok(!('groupId' in g(undefined as never)!))
  assert.ok(!('groupId' in g('x'.repeat(129))!))
})

test('selectableTrips：排除垃圾桶；目前的旅程不在清單時標 missingCurrent', () => {
  const trips = [
    { id: 'a', name: 'A', createdAt: { toMillis: () => 1 } },
    { id: 'b', name: 'B', createdAt: { toMillis: () => 2 } },
    { id: 't', name: 'T', deletedAt: { toMillis: () => 9 }, createdAt: { toMillis: () => 3 } },
  ]
  assert.deepEqual(selectableTrips(trips as never, undefined), { list: [trips[1], trips[0]], missingCurrent: false })
  assert.equal(selectableTrips(trips as never, 'a').missingCurrent, false)
  assert.equal(selectableTrips(trips as never, 't').missingCurrent, true) // 在垃圾桶
  assert.equal(selectableTrips(trips as never, 'ghost').missingCurrent, true) // 找不到
})

test('sortTrips：新到舊（預設）、舊到新、名稱；沒有時間的新旅程排最前；不認得的排序用預設', () => {
  const at = (ms: number) => ({ toMillis: () => ms })
  const trips = [{ id: 'a', name: 'B 旅行', createdAt: at(2) }, { id: 'b', name: 'A 旅行', createdAt: at(1) }, { id: 'c', name: 'C 旅行', createdAt: at(3) }, { id: 'n', name: 'D 旅行', createdAt: null }]
  const ids = (s: string) => sortTrips(trips as never, s).map((x) => x.id).join('')
  assert.equal(ids('newest'), 'ncab')
  assert.equal(ids('oldest'), 'bacn')
  assert.equal(ids('name'), 'bacn')
  assert.deepEqual(sortTrips(trips as never, 'name').slice(0, 3).map((x) => x.id), ['b', 'a', 'c'])
  assert.equal(ids('bogus'), 'ncab')
  assert.equal(normalizeTripSort('name'), 'name')
  assert.equal(normalizeTripSort('x'), 'newest')
  assert.equal(trips[0].id, 'a') // 不改動原陣列
})

test('分頁：每頁 5 趟，頁數至少 1、頁碼夾在範圍內、找得到目前旅程所在頁、切片不改原陣列', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].map((id) => ({ id }))
  assert.equal(pageCount(0), 1)
  assert.equal(pageCount(5), 1)
  assert.equal(pageCount(6), 2)
  assert.equal(pageCount(12), 3)
  assert.equal(clampPage(5, 12), 2)
  assert.equal(clampPage(-1, 12), 0)
  assert.equal(clampPage(null as never, 12), 0)
  assert.equal(pageOfId(list, 'e'), 0)
  assert.equal(pageOfId(list, 'f'), 1)
  assert.equal(pageOfId(list, 'l'), 2)
  assert.equal(pageOfId(list, 'nope'), 0)
  assert.deepEqual(pageSlice(list, 1).map((x) => x.id), ['f', 'g', 'h', 'i', 'j'])
  assert.deepEqual(pageSlice(list, 9).map((x) => x.id), ['k', 'l']) // 超出範圍停在最後一頁
  assert.equal(list.length, 12)
})

test('旅程已結束：buildTripData 只在 ended 為 true 時寫欄位；記帳下拉不列已結束的旅程（原本歸的那個除外）', () => {
  const ok = { name: '旅', currency: 'JPY', homeCurrency: 'TWD' }
  assert.ok(!('ended' in loose(buildTripData({ ...ok, ended: false }))!.data!))
  assert.equal(loose(buildTripData({ ...ok, ended: true }))!.data!.ended, true)
  const trips = [{ id: 'a', name: 'A', currency: 'JPY' }, { id: 'b', name: 'B', currency: 'JPY', ended: true }, { id: 'c', name: 'C', currency: 'JPY', ended: true, deletedAt: {} }] as never[]
  assert.deepEqual(selectableTrips(trips, null).list.map((t) => t.id).sort(), ['a'])
  assert.deepEqual(selectableTrips(trips, 'b').list.map((t) => t.id).sort(), ['a', 'b'])
  assert.equal(selectableTrips(trips, 'b').missingCurrent, false)
  assert.equal(selectableTrips(trips, 'c').missingCurrent, true)
})
