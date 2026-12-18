import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAppMode, wantsOfflineShell, isLineBrowser, OFFLINE_SHELL_FLAG } from '../../../src/utils/swRegister.ts'

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}
const mm = (...on: string[]) => (q: string) => ({ matches: on.some((m) => q.includes(m)) })

test('App 模式：display-mode、iOS 主畫面、TWA referrer', () => {
  assert.equal(isAppMode({ matchMedia: mm('standalone') }), true)
  assert.equal(isAppMode({ matchMedia: mm('minimal-ui') }), true)
  assert.equal(isAppMode({ matchMedia: mm(), navigatorStandalone: true }), true)
  assert.equal(isAppMode({ matchMedia: mm(), referrer: 'android-app://org.catkeeper.app/', session: store() }), true)
  assert.equal(isAppMode({ matchMedia: mm(), referrer: 'https://google.com/', session: store() }), false)
  assert.equal(isAppMode({ matchMedia: mm() }), false)
})

test('TWA：第一次載入看 referrer，之後的頁面靠 sessionStorage 記得', () => {
  const session = store()
  isAppMode({ matchMedia: mm(), referrer: 'android-app://org.catkeeper.app', session })
  assert.equal(isAppMode({ matchMedia: mm(), referrer: '', session }), true)
})

test('離線外殼：App 模式或手動旗標才啟用；LINE 內建瀏覽器永遠不', () => {
  assert.equal(wantsOfflineShell({ matchMedia: mm(), storage: store() }), false)
  assert.equal(wantsOfflineShell({ matchMedia: mm('standalone') }), true)
  assert.equal(wantsOfflineShell({ matchMedia: mm(), storage: store({ [OFFLINE_SHELL_FLAG]: '1' }) }), true)
  assert.equal(wantsOfflineShell({ matchMedia: mm(), storage: store({ [OFFLINE_SHELL_FLAG]: '0' }) }), false)
  const line = 'Mozilla/5.0 (Linux; Android 14) Line/14.0.0 LIFF'
  assert.equal(isLineBrowser(line), true)
  assert.equal(wantsOfflineShell({ matchMedia: mm('standalone'), userAgent: line }), false)
  assert.equal(wantsOfflineShell({ matchMedia: mm(), storage: store({ [OFFLINE_SHELL_FLAG]: '1' }), userAgent: line }), false)
})
