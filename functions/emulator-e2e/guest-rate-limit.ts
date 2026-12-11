// 訪客入口 guestLogin 的端到端測試：列名單、新增訪客、選既有名字照常運作，以及頻率限制（同一個 IP、同一個群組）。
// 做法同 identity-flow.ts（需要 auth、firestore、functions 模擬器），用 npm run test:e2e 執行（不屬於 npm test）。
// X-Forwarded-For 最後一個是「實際 IP」，測試靠它模擬不同來源。
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import type { Firestore } from 'firebase-admin/firestore'

const FN = 'http://127.0.0.1:5001/demo-catsplit/asia-east1'
let db: Firestore
let ipCounter = 0
const newIp = () => `203.0.113.${++ipCounter}`

before(async () => {
  initializeApp({ projectId: 'demo-catsplit' })
  db = getFirestore()
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-catsplit/databases/(default)/documents', { method: 'DELETE' })
})

const seedGroup = (id: string, members: string[] = ['U' + '1'.repeat(32)]) =>
  db.doc(`groups/${id}`).set({ name: `Group ${id}`, createdBy: members[0], members, memberProfiles: Object.fromEntries(members.map((m) => [m, { name: m.slice(0, 4) }])) })

const guestLogin = async (body: Record<string, unknown>, ip = newIp()) => {
  const res = await fetch(`${FN}/guestLogin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `6.6.6.6, ${ip}` }, // 前面是偽造的，只有最後一個算
    body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json().catch(() => null), retryAfter: res.headers.get('retry-after') }
}

test('一般流程不受影響：列名單、新增訪客、用既有名字登入', async () => {
  await seedGroup('gflow')
  const ip = newIp()
  const list = await guestLogin({ groupId: 'gflow' }, ip)
  assert.equal(list.status, 200)
  assert.deepEqual(list.body.guests, [])
  const created = await guestLogin({ groupId: 'gflow', name: '小明' }, ip)
  assert.equal(created.status, 200, JSON.stringify(created.body))
  assert.ok(created.body.firebaseToken && created.body.memberId.startsWith('p_'))
  const again = await guestLogin({ groupId: 'gflow', memberId: created.body.memberId }, ip)
  assert.equal(again.status, 200)
})

test('同一個 IP 新增訪客名字超過每小時 20 次會被擋（429、帶 Retry-After），換 IP 不受影響', async () => {
  await seedGroup('gip')
  const ip = newIp()
  let denied = null
  for (let i = 0; i < 22; i++) {
    const r = await guestLogin({ groupId: 'gip', name: `ip${i}` }, ip)
    if (r.status === 429) { denied = { i, r }; break }
    assert.equal(r.status, 200, `第 ${i} 次：${JSON.stringify(r.body)}`)
  }
  assert.ok(denied, '應該被擋')
  assert.equal(denied.i, 20)
  assert.equal(denied.r.body.error, 'rate_limited')
  assert.ok(Number(denied.r.retryAfter) >= 1)
  // 換一個 IP 還是可以（同一個群組的每小時 30 次還沒用完）
  assert.equal((await guestLogin({ groupId: 'gip', name: 'other-ip' }, newIp())).status, 200)
})

test('同一個群組新增訪客名字超過每小時 30 次會被擋，不管 IP；其他群組不受影響', async () => {
  await seedGroup('ggroup')
  await seedGroup('gother')
  let denied = null
  for (let i = 0; i < 32; i++) {
    const r = await guestLogin({ groupId: 'ggroup', name: `g${i}` }, newIp()) // 每次換 IP，只剩群組的限制在起作用
    if (r.status === 429) { denied = i; break }
    if (r.status === 409 && r.body.error === 'group_full') break
    assert.equal(r.status, 200, `第 ${i} 次：${JSON.stringify(r.body)}`)
  }
  assert.equal(denied, 30)
  assert.equal((await guestLogin({ groupId: 'gother', name: 'ok' }, newIp())).status, 200)
})

test('偽造 X-Forwarded-For 前面的值沒有用：只看最後一個', async () => {
  await seedGroup('gspoof')
  const ip = newIp()
  let denied = false
  for (let i = 0; i < 125 && !denied; i++) {
    const res = await fetch(`${FN}/guestLogin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.${i}.1, ${ip}` }, // 每次前面都不一樣
      body: JSON.stringify({ groupId: 'gspoof' }),
    })
    denied = res.status === 429
  }
  assert.equal(denied, true, '同一個實際 IP 每 10 分鐘 120 次的上限要生效')
})
