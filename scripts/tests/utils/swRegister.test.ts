import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isLineBrowser, applyUpdate } from '../../../src/utils/swRegister.ts'

test('LINE 內建瀏覽器才不啟用離線外殼', () => {
  assert.equal(isLineBrowser('Mozilla/5.0 (Linux; Android 14) Line/14.0.0 LIFF'), true)
  assert.equal(isLineBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36'), false)
  assert.equal(isLineBrowser(''), false)
})

// ── applyUpdate：用假的 navigator / window 驗證流程 ──

type Listener = () => void
const makeWorker = () => {
  const sent: unknown[] = []
  const listeners: Listener[] = []
  const w = {
    state: 'installing',
    postMessage: (m: unknown) => sent.push(m),
    addEventListener: (_: string, fn: Listener) => listeners.push(fn),
    finish: (state: string) => { w.state = state; listeners.forEach(fn => fn()) },
  }
  return { w, sent }
}

const setup = (reg: unknown) => {
  const swListeners: Listener[] = []
  let reloads = 0
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { getRegistration: async () => reg, addEventListener: (_: string, fn: Listener) => swListeners.push(fn) } } })
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { reload: () => { reloads += 1 } } } })
  return { reloads: () => reloads, controllerChange: () => swListeners.forEach(fn => fn()) }
}
const tick = () => new Promise(r => setTimeout(r, 0))

test('applyUpdate：有等待中的新版就叫它接手，接手（controllerchange）後才重新載入', async () => {
  const { w, sent } = makeWorker()
  const env = setup(undefined)
  await applyUpdate(w as never)
  assert.deepEqual(sent, [{ type: 'SKIP_WAITING' }])
  assert.equal(env.reloads(), 0)
  env.controllerChange()
  assert.equal(env.reloads(), 1)
})

test('applyUpdate：沒有等待中的新版時，先檢查更新、等新版裝好再叫它接手（不是直接重新載入）', async () => {
  const { w, sent } = makeWorker()
  const reg: { waiting: unknown; installing: unknown; update: () => Promise<void> } = { waiting: null, installing: null, update: async () => { reg.installing = w } }
  const env = setup(reg)
  const done = applyUpdate(null)
  await tick(); await tick()
  assert.equal(env.reloads(), 0)
  assert.deepEqual(sent, [])
  reg.waiting = w
  w.finish('installed')
  await done
  assert.deepEqual(sent, [{ type: 'SKIP_WAITING' }])
  assert.equal(env.reloads(), 0)
  env.controllerChange()
  assert.equal(env.reloads(), 1)
})

test('applyUpdate：沒有註冊或沒有新版可裝就直接重新載入', async () => {
  const env1 = setup(undefined)
  await applyUpdate(null)
  assert.equal(env1.reloads(), 1)
  const env2 = setup({ waiting: null, installing: null, update: async () => {} })
  await applyUpdate(null)
  assert.equal(env2.reloads(), 1)
})

test('applyUpdate：新版安裝失敗（redundant）也直接重新載入', async () => {
  const { w } = makeWorker()
  const reg: { waiting: unknown; installing: unknown; update: () => Promise<void> } = { waiting: null, installing: null, update: async () => { reg.installing = w } }
  const env = setup(reg)
  const done = applyUpdate(null)
  await tick(); await tick()
  w.finish('redundant')
  await done
  assert.equal(env.reloads(), 1)
})
