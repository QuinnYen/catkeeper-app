import { test } from 'node:test'
import assert from 'node:assert/strict'
import { entryScriptOf, currentEntryScript, findNewVersion, buildCommitOf, isSameBuild } from '../../../src/utils/versionCheck.ts'

const html = (hash: string, commit = 'abc1234') => `<html><head><meta name="build" content="${commit}"><script type="module" crossorigin src="/assets/index-${hash}.js"></script><link rel="stylesheet" href="/assets/index-xyz.css"></head></html>`
const res = (body: string, ok = true) => ({ ok, text: async () => body })

test('entryScriptOf：從 HTML 找入口 JS；找不到回 null', () => {
  assert.equal(entryScriptOf(html('Cof0EgaN')), '/assets/index-Cof0EgaN.js')
  assert.equal(entryScriptOf('<html></html>'), null)
  assert.equal(entryScriptOf(undefined), null)
  assert.equal(entryScriptOf('<script src="/assets/react-BbfU3ZlQ.js"></script>'), null)
})

test('currentEntryScript：讀目前載入的入口 JS；開發模式（沒有雜湊檔名）回 null', () => {
  assert.equal(currentEntryScript({ scripts: [{ src: 'https://x.web.app/assets/react-1.js' }, { src: 'https://x.web.app/assets/index-AbC_1-2.js' }] }), '/assets/index-AbC_1-2.js')
  assert.equal(currentEntryScript({ scripts: [{ src: 'http://127.0.0.1:5173/src/main.tsx' }] }), null)
  assert.equal(currentEntryScript({ scripts: [] }), null)
  assert.equal(currentEntryScript(undefined), null)
})

test('findNewVersion：不同回新路徑；相同、失敗、非 200、沒有入口、沒有目前版本都回 null', async () => {
  const cur = '/assets/index-OLD.js'
  assert.deepEqual(await findNewVersion(cur, (async () => res(html('NEW', 'def5678')) as never)), { entry: '/assets/index-NEW.js', commit: 'def5678' })
  assert.equal(await findNewVersion(cur, (async () => res(html('OLD')) as never)), null)
  assert.equal(await findNewVersion(cur, async () => { throw new Error('offline') }), null)
  assert.equal(await findNewVersion(cur, (async () => res('', false) as never)), null)
  assert.equal(await findNewVersion(cur, (async () => res('<html></html>') as never)), null)
  assert.equal(await findNewVersion(null, (async () => res(html('NEW')) as never)), null)
  let url, opts
  await findNewVersion(cur, ((async (u: string, o: RequestInit) => { url = u; opts = o; return res(html('OLD')) }) as never))
  assert.equal(url, '/'); assert.equal(opts!.cache, 'no-store')
})

test('buildCommitOf：讀 meta 裡的提交代碼；沒有或是空的回 null', () => {
  assert.equal(buildCommitOf(html('X', 'abc1234')), 'abc1234')
  assert.equal(buildCommitOf(html('X', '')), null)
  assert.equal(buildCommitOf('<html></html>'), null)
  assert.equal(buildCommitOf(undefined), null)
})

test('isSameBuild：兩邊代碼都有且相同才算同一版；任一邊拿不到都回 false', () => {
  assert.equal(isSameBuild('abc1234', 'abc1234'), true)
  assert.equal(isSameBuild('abc1234', 'def5678'), false)
  assert.equal(isSameBuild('', 'abc1234'), false)
  assert.equal(isSameBuild('abc1234', null), false)
  assert.equal(isSameBuild(undefined, undefined), false)
})
