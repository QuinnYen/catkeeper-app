import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  uidFromLoginResponse, buildSessionUser, cachedLineUserId, canReuseCachedSession, isLineUserAgent, needsNicknameSetup,
  sessionUserFromProfile, readLinkCode, canShowLoginBeforeLiff,
} from './authSession.js'

const LINE = 'U' + 'a'.repeat(32)
const INTERNAL = 'u_00000000000000000001'

test('uidFromLoginResponse：用伺服器回傳的 uid，不拿 LINE userId 當 uid', () => {
  assert.equal(uidFromLoginResponse({ uid: INTERNAL, userId: LINE }), INTERNAL)
  assert.equal(uidFromLoginResponse({ userId: LINE }), undefined)
})

test('buildSessionUser：uid 與 lineUserId 分開存', () => {
  assert.deepEqual(
    buildSessionUser({ uid: INTERNAL, lineUserId: LINE, name: 'A', avatar: 'https://a/b.png' }),
    { uid: INTERNAL, lineUserId: LINE, name: 'A', avatar: 'https://a/b.png' },
  )
})

test('cachedLineUserId：只認快取裡記的 lineUserId，沒有就是 null（不再拿 uid 代替）', () => {
  assert.equal(cachedLineUserId({ uid: INTERNAL, lineUserId: LINE }), LINE)
  assert.equal(cachedLineUserId({ uid: INTERNAL }), null)
  assert.equal(cachedLineUserId(null), null)
})

const base = () => ({ cached: { uid: INTERNAL, lineUserId: LINE }, firebaseUid: INTERNAL, lineSub: LINE, hasPendingGuestNames: false })

test('快速路徑：uid 與 LINE userId 分別比對，都相符才沿用', () => {
  assert.equal(canReuseCachedSession(base()), true)
})

test('快速路徑：快取沒有記 lineUserId 就不沿用（重新登入一次後會補上）', () => {
  assert.equal(canReuseCachedSession({ ...base(), cached: { uid: INTERNAL } }), false)
})

test('快速路徑：LIFF 使用者被換掉就不沿用', () => {
  assert.equal(canReuseCachedSession({ ...base(), lineSub: 'U' + 'b'.repeat(32) }), false)
})

test('快速路徑：Firebase 沒恢復登入或 uid 不同就不沿用', () => {
  assert.equal(canReuseCachedSession({ ...base(), firebaseUid: undefined }), false)
  assert.equal(canReuseCachedSession({ ...base(), firebaseUid: 'u_00000000000000000002' }), false)
})

test('快速路徑：有待認領的訪客名字、沒有快取、快取是訪客、沒有 LIFF 使用者都不沿用', () => {
  assert.equal(canReuseCachedSession({ ...base(), hasPendingGuestNames: true }), false)
  assert.equal(canReuseCachedSession({ ...base(), cached: null }), false)
  assert.equal(canReuseCachedSession({ ...base(), cached: { uid: 'p_abc', guest: true } , firebaseUid: 'p_abc' }), false)
  assert.equal(canReuseCachedSession({ ...base(), lineSub: undefined }), false)
})

test('buildSessionUser：Google 使用者帶 provider，沒有 LINE userId', () => {
  const u = buildSessionUser({ uid: INTERNAL, name: 'Amy', avatar: null, provider: 'google' })
  assert.equal(u.provider, 'google')
  assert.equal(u.lineUserId, undefined)
  assert.equal('provider' in buildSessionUser({ uid: LINE, lineUserId: LINE, name: 'A', avatar: null }), false)
})

test('快速路徑：Google 使用者的快取在 LINE 內不會被當成同一個 LINE 使用者', () => {
  assert.equal(canReuseCachedSession({
    cached: { uid: INTERNAL, provider: 'google' }, firebaseUid: INTERNAL, lineSub: LINE, hasPendingGuestNames: false,
  }), false)
})

test('isLineUserAgent：LINE 內建瀏覽器與一般瀏覽器', () => {
  assert.equal(isLineUserAgent('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Line/14.0.0'), true)
  assert.equal(isLineUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36'), false)
  assert.equal(isLineUserAgent(undefined), false)
})

test('needsNicknameSetup：只有讀完雲端暱稱、仍沒有暱稱的 Google 使用者才需要設定', () => {
  const base = { provider: 'google', isGuest: false, nicknameReady: true, nickname: null }
  assert.equal(needsNicknameSetup(base), true)
  assert.equal(needsNicknameSetup({ ...base, nicknameReady: false }), false) // 還沒讀完，不能先判定
  assert.equal(needsNicknameSetup({ ...base, nickname: '小明' }), false)
  assert.equal(needsNicknameSetup({ ...base, provider: undefined }), false) // LINE 使用者有 LINE 名字可用
  assert.equal(needsNicknameSetup({ ...base, isGuest: true }), false)
})

test('sessionUserFromProfile：Google 帳號帶 provider，其他沒有 provider，缺欄位有預設', () => {
  assert.deepEqual(
    sessionUserFromProfile(INTERNAL, { name: 'Amy', avatar: 'https://a/b.png', provider: null }),
    { uid: INTERNAL, lineUserId: undefined, name: 'Amy', avatar: 'https://a/b.png' },
  )
  const g = sessionUserFromProfile(INTERNAL, { name: 'Bob', avatar: null, provider: 'google' })
  assert.deepEqual([g.uid, g.provider, g.lineUserId, g.avatar], [INTERNAL, 'google', undefined, null])
  assert.deepEqual(sessionUserFromProfile(INTERNAL, undefined), { uid: INTERNAL, lineUserId: undefined, name: '', avatar: null })
  assert.equal(sessionUserFromProfile(INTERNAL, { avatar: 123 }).avatar, null)
})

test('readLinkCode：優先讀 # 後面，其次 ?code=，都沒有回 null', () => {
  assert.equal(readLinkCode({ hash: '#code=abc_-' }), 'abc_-')
  assert.equal(readLinkCode({ hash: '#code=fromHash', search: '?code=fromQuery' }), 'fromHash')
  assert.equal(readLinkCode({ hash: '', search: '?code=fromQuery' }), 'fromQuery')
  assert.equal(readLinkCode({ hash: '#other=1', search: '?x=1' }), null)
  assert.equal(readLinkCode({}), null)
})

test('canShowLoginBeforeLiff：一般外部瀏覽器、沒快取、沒帶 LIFF 參數才先顯示登入頁', () => {
  const chrome = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'
  const line = 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Line/14.0.0'
  assert.equal(canShowLoginBeforeLiff({ userAgent: chrome, cachedUser: null, search: '' }), true)
  assert.equal(canShowLoginBeforeLiff({ userAgent: chrome, cachedUser: null, search: '?lang=en&x=1' }), true)
  // LINE 內建瀏覽器要走 LIFF（自動授權、isInClient）
  assert.equal(canShowLoginBeforeLiff({ userAgent: line, cachedUser: null, search: '' }), false)
  // 有快取使用者：維持原本流程（要還原登入狀態）
  assert.equal(canShowLoginBeforeLiff({ userAgent: chrome, cachedUser: { uid: INTERNAL }, search: '' }), false)
  // liff.login 導回來的授權參數，LIFF 要處理
  for (const search of ['?code=abc&state=x', '?liffClientId=123&liffRedirectUri=x', '?liff.state=%2Fgroup%2Fa']) {
    assert.equal(canShowLoginBeforeLiff({ userAgent: chrome, cachedUser: null, search }), false, search)
  }
  assert.equal(canShowLoginBeforeLiff({ userAgent: undefined, cachedUser: null, search: undefined }), true)
})
