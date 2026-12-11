// 登入後的使用者物件、本機快取與啟動快速路徑的判斷（純函式，方便用 node:test 直接測）
//
// 背景（P14）：uid 不再等於 LINE userId。uid 一律以伺服器回傳為準；
// LINE userId 另存成 lineUserId，只用來確認「目前的 LIFF 使用者沒被換掉」。

// 登入回應裡的 uid（內部 uid，與 LINE userId 無關）
import type { SessionUser } from '../types/session.ts'

export const uidFromLoginResponse = (data: { uid: string }) => data.uid

// provider 只有「沒有 LINE 名字可退回」的 Google 帳號才會帶（'google'）；沒有就代表有 LINE 名字
export const buildSessionUser = ({ uid, lineUserId, name, avatar, provider }: { uid: string; lineUserId?: string | null; name?: string; avatar?: string | null; provider?: string }): SessionUser => ({
  uid, lineUserId, name, avatar, ...(provider && { provider: provider as 'google' }),
})

// 是不是在 LINE App 內建瀏覽器（user agent 帶 Line）；LINE 內建瀏覽器常擋 Google 登入，登入畫面不顯示 Google 按鈕
export const isLineUserAgent = (userAgent: string | null | undefined) => /Line/i.test(userAgent || '')

// 網址帶 LIFF 授權回來的參數（liff.login 導回時的 code、liffClientId、liffRedirectUri，或還沒換掉的 liff.state）
const LIFF_PARAMS = ['code', 'liffClientId', 'liffRedirectUri', 'liff.state']

// 登入頁可不可以不等 liff.init 就先顯示：一般外部瀏覽器（不是 LINE 內建）、沒有快取使用者、網址沒帶 LIFF 授權參數。
// liff.init 在慢速網路要等好幾秒（逾時上限 5 秒），而外部瀏覽器的 LINE 登入走自己的 OAuth，登入頁用不到 LIFF，
// 不必讓第一次來的人先看著載入畫面。LINE 內建瀏覽器與有快取的回訪者維持原本流程
export const canShowLoginBeforeLiff = ({ userAgent, cachedUser, search }: { userAgent?: string; cachedUser?: unknown; search?: string }) => {
  if (isLineUserAgent(userAgent) || cachedUser) return false
  const params = new URLSearchParams(search || '')
  return !LIFF_PARAMS.some((k) => params.has(k))
}

// 有快取使用者的回訪者：一般外部瀏覽器（不是 LINE 內建、網址沒帶 LIFF 授權參數）可以直接用快取還原登入，不必等 liff.init
// （外部瀏覽器的 LIFF 只會回報「沒登入」，等它是白等）。LINE 內建瀏覽器要走 LIFF（驗證 LIFF 使用者有沒有被換掉）
export const canRestoreBeforeLiff = ({ userAgent, cachedUser, search }: { userAgent?: string; cachedUser?: unknown; search?: string }) => {
  if (!cachedUser || isLineUserAgent(userAgent)) return false
  const params = new URLSearchParams(search || '')
  return !LIFF_PARAMS.some((k) => params.has(k))
}

// Google 帳號要不要停在載入畫面等雲端暱稱：本機已有暱稱快取就不用等（有暱稱就不會要求設定暱稱，雲端值回來再更新顯示）；
// 沒有快取（第一次、清過資料）才等，要知道該不該進設定暱稱頁。讀取失敗（離線等）也不再等
export const isWaitingForNickname = ({ provider, isGuest, nicknameReady, nicknameFailed, cachedNickname }: { provider?: string; isGuest?: boolean; nicknameReady?: boolean; nicknameFailed?: boolean; cachedNickname?: string | null }) =>
  provider === 'google' && !isGuest && !nicknameReady && !nicknameFailed && !cachedNickname

// Google 帳號沒有 LINE 名字可當預設，首次登入必須先設定顯示名稱（暱稱）：
// 是 Google 使用者、暱稱已從雲端確認讀取完、而且還沒有暱稱
export const needsNicknameSetup = ({ provider, isGuest, nicknameReady, nickname }: { provider?: string; isGuest?: boolean; nicknameReady?: boolean; nickname?: string | null }) =>
  provider === 'google' && !isGuest && !!nicknameReady && !nickname

// 快取使用者對應的 LINE userId；沒有（例如不是 LINE 登入的快取）就不能走快速路徑，會重新登入一次
export const cachedLineUserId = (cached: Pick<SessionUser, 'lineUserId'> | null | undefined) => cached?.lineUserId ?? null

/**
 * 啟動快速路徑能不能沿用快取使用者（不呼叫 verifyLiffToken、不重新換 token）：
 * - 有快取、不是訪客
 * - 快取記的 LINE userId 與目前 LIFF 使用者（getDecodedIDToken().sub）相同，沒被換人
 * - Firebase 已恢復登入，而且 uid 與快取使用者相同
 * - 沒有待認領的訪客名字（認領在完整登入流程裡進行）
 */
export const canReuseCachedSession = ({ cached, firebaseUid, lineSub, hasPendingGuestNames }: { cached?: SessionUser | null; firebaseUid?: string | null; lineSub?: string | null; hasPendingGuestNames?: boolean }) =>
  !!cached
  && !cached.guest
  && !!lineSub
  && !!firebaseUid
  && !hasPendingGuestNames
  && cachedLineUserId(cached) === lineSub
  && cached.uid === firebaseUid

// 由雲端函式回傳的 profile（users/{uid} 的名稱、頭像、登入方式）重建本機的使用者資料。
// 合併完成換 session、外部瀏覽器兌換連結碼登入時用：users 文件客戶端讀不到，名稱與頭像要靠回應帶過來
export const sessionUserFromProfile = (uid: string, profile: { name?: string; avatar?: unknown; provider?: string } | null | undefined) => buildSessionUser({
  uid,
  name: profile?.name ?? '',
  avatar: typeof profile?.avatar === 'string' ? profile.avatar : null,
  provider: profile?.provider === 'google' ? 'google' : undefined,
})

// 從 /link 的網址讀一次性連結碼：優先放在 # 後面（不會被送到伺服器，也不會出現在 Referer），沒有再看 ?code=
export const readLinkCode = ({ hash = '', search = '' }: { hash?: string; search?: string }) =>
  new URLSearchParams(hash.replace(/^#/, '')).get('code') || new URLSearchParams(search).get('code') || null
