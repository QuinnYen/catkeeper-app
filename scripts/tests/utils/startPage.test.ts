import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getStartPage, setStartPage, startPath, takeLaunch, DEFAULT_START_PAGE } from '../../../src/utils/startPage.ts'

const memory = () => { const m = new Map(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: unknown) => m.set(k, v) } }

test('預設是首頁；存過就用存的；不合法的值退回預設', () => {
  const s = memory()
  assert.equal(getStartPage(s), DEFAULT_START_PAGE)
  assert.equal(DEFAULT_START_PAGE, 'home')
  setStartPage('goals', s)
  assert.equal(getStartPage(s), 'goals')
  s.setItem('cs-start-page', 'nope')
  assert.equal(getStartPage(s), 'home')
  setStartPage('nope', s)
  assert.equal(s.getItem('cs-start-page'), 'nope') // 不合法的 id 不寫入，原值不變
})

test('storage 壞掉（拋錯或不存在）時不丟錯', () => {
  const broken = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') } }
  assert.equal(getStartPage(broken), 'home')
  assert.doesNotThrow(() => setStartPage('fx', broken))
  assert.equal(getStartPage(null), 'home')
  assert.equal(takeLaunch(broken), false)
})

test('startPath：各偏好的路徑；訪客的記帳與目標退回分帳', () => {
  assert.equal(startPath('home', false), '/home')
  assert.equal(startPath('ledger', false), '/ledger')
  assert.equal(startPath('split', false), '/split')
  assert.equal(startPath('goals', false), '/savings')
  assert.equal(startPath('fx', false), '/fx')
  assert.equal(startPath('ledger', true), '/split')
  assert.equal(startPath('goals', true), '/split')
  assert.equal(startPath('fx', true), '/fx')
  assert.equal(startPath('???', false), '/home')
})

test('takeLaunch：第一次 true，之後 false', () => {
  const s = memory()
  assert.equal(takeLaunch(s), true)
  assert.equal(takeLaunch(s), false)
  assert.equal(takeLaunch(s), false)
})

test('launchRedirect：第一次進 / 導向入口頁；其他情況不導向；一律記下已開過', async () => {
  const { launchRedirect } = await import('../../../src/utils/startPage.ts')
  const at = (pathname: string, search = '') => ({ pathname, search })
  // 自訂關閉時（預設）：一律入口頁，不看存的偏好
  const local = memory(); setStartPage('fx', local)
  assert.equal(launchRedirect(at('/'), local, memory()), '/home')
  // 自訂開啟時才看偏好
  assert.equal(launchRedirect(at('/'), local, memory(), true), '/fx')
  setStartPage('split', local)
  assert.equal(launchRedirect(at('/'), local, memory(), true), '/split')
  // 第二次（同分頁）不再導向
  const s2 = memory(); assert.equal(launchRedirect(at('/'), local, s2), '/home'); assert.equal(launchRedirect(at('/'), local, s2), null)
  // 從其他網址進來：不導向，但記下已開過，之後點回 / 也不會被導走
  const s3 = memory(); assert.equal(launchRedirect(at('/group/abc'), local, s3), null); assert.equal(launchRedirect(at('/'), local, s3), null)
  // LIFF 參數
  assert.equal(launchRedirect(at('/', '?liff.state=%2Fx'), local, memory()), null)
  // storage 壞掉時不導向、不丟錯
  const broken = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') } }
  assert.equal(launchRedirect(at('/'), local, broken), null)
})
