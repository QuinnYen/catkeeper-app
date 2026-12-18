import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { signInAnonymously, signInWithCustomToken, signOut, onAuthStateChanged } from 'firebase/auth'
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore'
import { auth, db, wipeLocalCache } from '../config/firebase'
import { initLiff } from '../config/liff'
import { useI18n } from '../i18n/I18nProvider'
import {
  uidFromLoginResponse, buildSessionUser, canReuseCachedSession, canRestoreBeforeLiff, canShowLoginBeforeLiff, isLineUserAgent, isWaitingForNickname, needsNicknameSetup, sessionUserFromProfile,
} from '../utils/authSession'
import identityApi from '../utils/identityApi'
import { ROUTES } from '../routes'
import type { SessionUser } from '../types/session'
import type { Uid } from '../types/group'

type LiffInstance = Awaited<ReturnType<typeof initLiff>>

// 訪客選過的名字
interface GuestName {
  groupId: string
  memberId: string
  name: string
}

// 登入來源的使用者資料（雲端函式回傳的 profile）
type ProfileLike = Parameters<typeof sessionUserFromProfile>[1]

interface OAuthCallbackResult {
  purpose: 'login' | 'bind'
  replayed?: boolean
  result?: unknown
}

export interface AppContextValue {
  user: SessionUser | null
  setUser: (u: SessionUser | null) => void
  nicknameReady: boolean
  needsNickname: boolean
  nicknameLoading: boolean
  saveNickname: (value: string) => Promise<void>
  loading: boolean
  loginWithLine: (redirectPath?: string) => void
  loginWithGoogle: (credential: string) => Promise<SessionUser>
  startLineBind: () => void
  getIdToken: () => Promise<string> | undefined
  completeMerge: (p: { sessionReplaced?: boolean; firebaseToken?: string; profile?: ProfileLike }) => Promise<void>
  completeLinkLogin: (p: { firebaseToken: string; profile: ProfileLike }) => Promise<void>
  loginAsGuest: (groupId: string, memberId: string) => Promise<SessionUser>
  joinAsGuest: (groupId: string, name: string) => Promise<SessionUser>
  forgetGuestName: (groupId: string) => void
  switchGuestGroup: (groupId: string) => Promise<void>
  guestNames: GuestName[]
  claimMember: (groupId: string, placeholderId: string) => Promise<void>
  logout: () => void
  completeOAuthCallback: (p: { code: string; state: string }) => Promise<SessionUser | OAuthCallbackResult>
  liffInstance: LiffInstance | null
}

const AppContext = createContext<AppContextValue | null>(null)

const LINE_CHANNEL_ID = '2010062826'
const STORAGE_KEY = 'catsplit_user'
// 訪客選過的名字 [{ groupId, memberId, name }]，最新的在前；進入群組時自動切換成該群組的名字
const GUEST_NAMES_KEY = 'catsplit_guest_names'
export const MAX_GUEST_NAMES = 3
export const NICKNAME_MAX_LENGTH = 20
// 全域暱稱（LINE 使用者自訂的顯示名稱）存在 users/{uid}/settings/profile，localStorage 只當快取，讓啟動時不用等網路
const nicknameCacheKey = (uid: Uid) => `catsplit_nickname_${uid}`
const nicknameRef = (uid: Uid) => doc(db, 'users', uid, 'settings', 'profile')
const readGuestNames = (): GuestName[] => {
  try {
    const list = JSON.parse(localStorage.getItem(GUEST_NAMES_KEY) as string)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
const writeGuestNames = (list: GuestName[]) => localStorage.setItem(GUEST_NAMES_KEY, JSON.stringify(list))
const OAUTH_STATE_KEY = 'catsplit_oauth_state'
// LINE 授權的用途：'bind' 代表是在設定頁綁定 LINE（回來後呼叫 bindIdentity），沒有就是一般登入
const OAUTH_PURPOSE_KEY = 'catsplit_oauth_purpose'
// localStorage 跨 redirect 保留，sessionStorage 在 LINE OAuth 跳轉後可能遺失
const stateStore = {
  set: (v: string) => localStorage.setItem(OAUTH_STATE_KEY, v),
  get: () => localStorage.getItem(OAUTH_STATE_KEY),
  remove: () => localStorage.removeItem(OAUTH_STATE_KEY),
}
const TOKEN_EXCHANGE_URL = import.meta.env.VITE_TOKEN_EXCHANGE_URL
const VERIFY_LIFF_TOKEN_URL = TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/verifyLiffToken')
const CLAIM_MEMBER_URL = TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/claimMember')
const GUEST_LOGIN_URL = TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/guestLogin')
const AUTH_EXCHANGE_URL = TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/authExchange')

const postJson = (url: string | undefined, idToken: string | null, body: unknown) => fetch(url as string, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(idToken && { Authorization: `Bearer ${idToken}` }) },
  body: JSON.stringify(body),
})

const requestClaim = async (idToken: string, groupId: string, placeholderId: string, avatar?: string | null) => {
  const res = await postJson(CLAIM_MEMBER_URL, idToken, { groupId, placeholderId, avatar: avatar ?? null })
  if (!res.ok) throw new Error(`claim_failed: ${await res.text()}`)
}

// 用雲端函式換發的 custom token 登入 Firebase（LINE、之後的 Google 共用）；
// 若這個瀏覽器選過訪客名字，順便全部認領（綁定身分）。
// 認領失敗不會遺失資料：訪客名字仍在群組裡，之後可再從群組頁認領
const signInWithExchangeToken = async (firebaseToken: string, avatar?: string | null) => {
  const guestNames = readGuestNames()
  const cred = await signInWithCustomToken(auth, firebaseToken)
  localStorage.removeItem(GUEST_NAMES_KEY)
  if (guestNames.length === 0) return
  const lineIdToken = await cred.user.getIdToken()
  for (const g of guestNames) {
    try {
      await requestClaim(lineIdToken, g.groupId, g.memberId, avatar)
    } catch (e) {
      console.error('Failed to bind guest name', g, e)
    }
  }
}

// 取得群組的訪客名字清單（不需登入，持有群組連結即可）
// eslint-disable-next-line react-refresh/only-export-components
export const fetchGuestList = async (groupId: string) => {
  const res = await postJson(GUEST_LOGIN_URL, null, { groupId })
  if (!res.ok) throw new Error(`guest_list_failed: ${res.status}`)
  return res.json()
}

const buildRedirectUri = () => `${window.location.origin}/auth/callback`

const buildAuthorizeUrl = (state: string) => {
  const base = 'https://access.line.me/oauth2/v2.1/authorize'
  const params = [
    `response_type=code`,
    `client_id=${LINE_CHANNEL_ID}`,
    `redirect_uri=${encodeURIComponent(buildRedirectUri())}`,
    `state=${state}`,
    `scope=profile%20openid`,
  ].join('&')
  return `${base}?${params}`
}

const generateState = () => {
  const arr = new Uint8Array(16)
  crypto.getRandomValues(arr)
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('')
}

const isInLineApp = () => isLineUserAgent(navigator.userAgent)

// 邀請連結（群組首頁）；liff.state 已在 main.tsx 換成真正的路徑
const isInvitePath = () => /^\/group\/[^/]+(?:\/add)?\/?$/.test(window.location.pathname)

const readCachedUser = (): SessionUser | null => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) as string)
  } catch {
    return null
  }
}

export const AppProvider = ({ children }: { children: ReactNode }) => {
  const [baseUser, setUser] = useState<SessionUser | null>(null)
  // 雲端讀到的暱稱 { uid, value }；讀到之前先用 localStorage 快取
  const [fetchedNickname, setFetchedNickname] = useState<{ uid: Uid; value: string | null } | null>(null)
  // 讀取暱稱失敗（例如離線）的 uid；Google 使用者等暱稱時用它避免永遠停在載入畫面
  const [nicknameFailedUid, setNicknameFailedUid] = useState<Uid | null>(null)
  const [loading, setLoading] = useState(true)
  const [liffInstance, setLiffInstance] = useState<LiffInstance | null>(null)
  const { applyAutoLanguage } = useI18n()

  const baseUid = baseUser?.uid
  const baseIsGuest = !!baseUser?.guest
  const cachedNickname = useMemo(() => {
    if (!baseUid || baseIsGuest) return null
    try { return localStorage.getItem(nicknameCacheKey(baseUid)) || null } catch { return null }
  }, [baseUid, baseIsGuest])
  const fetchedForMe = !!baseUid && !baseIsGuest && fetchedNickname?.uid === baseUid
  const nickname = !baseUid || baseIsGuest ? null : (fetchedForMe ? fetchedNickname!.value : cachedNickname)
  // 暱稱已從雲端確認過（成功讀到）才為 true；同步名字到群組前要等它，否則會先用 LINE 名字蓋掉暱稱
  const nicknameReady = fetchedForMe
  // Google 帳號沒有 LINE 名字可當預設：還沒有暱稱時要先到設定暱稱頁；雲端暱稱還沒讀完時先等（不能先進首頁）
  const needsNickname = needsNicknameSetup({ provider: baseUser?.provider, isGuest: baseIsGuest, nicknameReady, nickname })
  const nicknameLoading = !!baseUid && isWaitingForNickname({
    provider: baseUser?.provider, isGuest: baseIsGuest, nicknameReady, nicknameFailed: nicknameFailedUid === baseUid, cachedNickname,
  })

  // 對外的 user：有暱稱就以暱稱當 name（LINE 原名在 lineName）
  const user = useMemo(
    () => (baseUser && nickname ? { ...baseUser, name: nickname, lineName: baseUser.name } : baseUser),
    [baseUser, nickname]
  )

  const writeNicknameCache = (uid: Uid, value: string | null) => {
    try { value ? localStorage.setItem(nicknameCacheKey(uid), value) : localStorage.removeItem(nicknameCacheKey(uid)) } catch { /* 存不了就不快取 */ }
  }

  useEffect(() => {
    if (!baseUid || baseIsGuest) return
    let cancelled = false
    auth.authStateReady()
      .then(() => getDoc(nicknameRef(baseUid)))
      .then((snap) => {
        if (cancelled) return
        const value = snap.data()?.nickname || null
        writeNicknameCache(baseUid, value)
        setFetchedNickname({ uid: baseUid, value })
      })
      .catch((e) => {
        console.warn('load nickname failed', (e as { code?: string } | undefined)?.code || e)
        if (!cancelled) setNicknameFailedUid(baseUid)
      })
    return () => { cancelled = true }
  }, [baseUid, baseIsGuest])

  // 空字串代表清除暱稱、回到 LINE 名字；Google 帳號沒有 LINE 名字可退回，暱稱不能留空
  const saveNickname = async (value: string) => {
    const trimmed = value.trim().slice(0, NICKNAME_MAX_LENGTH)
    if (!trimmed && baseUser?.provider === 'google') throw new Error('nickname_required')
    if (trimmed) await setDoc(nicknameRef(baseUid!), { nickname: trimmed })
    else await deleteDoc(nicknameRef(baseUid!))
    writeNicknameCache(baseUid!, trimmed || null)
    setFetchedNickname({ uid: baseUid!, value: trimmed || null })
  }

  useEffect(() => {
    const init = async () => {
      let keepLoading = false
      try {
        // 本機開發模式
        if (import.meta.env.DEV) {
          // 在 Auth Emulator 匿名登入，uid 才會通過 Firestore rules
          await auth.authStateReady()
          const { user: devUser } = auth.currentUser ? { user: auth.currentUser } : await signInAnonymously(auth)
          setUser({
            uid: devUser.uid,
            name: 'Dev Test User',
            avatar: 'https://api.dicebear.com/7.x/adventurer/png?seed=Felix',
          })
          return
        }

        // 在 /auth/callback 路徑時，交給 callback 頁處理，不在這裡初始化
        // callback 頁會呼叫 completeOAuthCallback 設定 user，再 navigate 到 /
        // /link（LINE 內帶過來的一次性連結）同理，由 LinkPage 兌換後呼叫 completeLinkLogin 設定 user
        if (window.location.pathname === ROUTES.authCallback || window.location.pathname === ROUTES.link) {
          return  // finally 仍會執行，setLoading(false) 正常運作
        }

        // 沒有快取使用者代表會走完整流程：先對 verifyLiffToken 發一個 GET 把 Function 喚醒，
        // 冷啟動（約 3 秒）就和 liff.init 同時進行。no-cors：只要請求送達，不需要讀回應（回 405 即可）
        if (VERIFY_LIFF_TOKEN_URL && !readCachedUser()) {
          fetch(VERIFY_LIFF_TOKEN_URL, { mode: 'no-cors' }).catch(() => {})
        }

        // 一般外部瀏覽器第一次來（不是 LINE 內建、沒有快取使用者、網址沒帶 LIFF 授權參數）：
        // 不等 liff.init 就先顯示登入頁（慢速網路下 liff.init 要等好幾秒，逾時上限 5 秒），liff.init 在背景照常跑；
        // LIFF 之後若發現使用者其實已登入，下面的流程照舊 setUser。語言此時不套用 LIFF 的（登入頁已經顯示，避免語言跳動；
        // pickLanguage 本來就會用 navigator.language）
        const startInfo = { userAgent: navigator.userAgent, cachedUser: readCachedUser(), search: window.location.search }
        const loginFirst = canShowLoginBeforeLiff(startInfo)
        if (loginFirst) setLoading(false)

        // 一般外部瀏覽器的回訪者（有快取使用者）同理：外部瀏覽器的 LIFF 只會回報「沒登入」，等它是白等。
        // 直接用快取還原，等 Firebase Auth 恢復登入狀態（讀本機，很快）就進 App；liff.init 一樣在背景跑。
        // LINE 內建瀏覽器、網址帶 LIFF 授權參數的不走這裡（要靠 LIFF 確認使用者沒被換掉）
        const restoreFirst = canRestoreBeforeLiff(startInfo)
        if (restoreFirst) {
          setUser(startInfo.cachedUser)
          keepLoading = true
          const unsubscribe = onAuthStateChanged(auth, () => {
            unsubscribe()
            setLoading(false)
          })
        }

        // 離線時（P19）：上面兩種情況都已經不靠 LIFF 決定畫面，不用白等 liff.init 的 5 秒逾時（也不會連不上而印警告）；
        // 這次沒有 LIFF 實例，頁面對 liffInstance 都是選用的（只在 LINE 內才有用），重新載入後恢復
        if (!navigator.onLine && (loginFirst || restoreFirst)) return

        // 1) 先嘗試 LIFF SDK（一定要等 init 完，避免後續頁面呼叫 liff.isInClient() 等 API 時 SDK 還沒準備好）
        try {
          const liff = await initLiff()
          setLiffInstance(liff)
          if (!loginFirst && !restoreFirst) applyAutoLanguage((liff as LiffInstance & { getAppLanguage?: () => string }).getAppLanguage?.() ?? liff.getLanguage?.())
          if (liff.isLoggedIn()) {
            // 快速路徑：Firebase 已恢復同一個使用者的登入，
            // 就不用每次重跑 verifyLiffToken + signInWithCustomToken（約 1 秒以上）。
            // getDecodedIDToken 是同步的，用來確認目前 LIFF 使用者沒被換掉（比對快取記的 LINE userId）；
            // uid 與 LINE userId 是兩回事，uid 以 Firebase 登入的為準（判斷見 utils/authSession.ts）；
            // 有待認領的訪客名字時要走完整流程（認領在登入時進行）
            const cached = readCachedUser()
            await auth.authStateReady()
            const lineSub = liff.getDecodedIDToken()?.sub
            if (canReuseCachedSession({
              cached, firebaseUid: auth.currentUser?.uid, lineSub, hasPendingGuestNames: readGuestNames().length > 0,
            })) {
              setUser(cached!)
              // 名字或頭像可能改過，背景更新即可
              liff.getProfile().then(p => {
                if (cached!.lineUserId && p.displayName === cached!.name && p.pictureUrl === cached!.avatar) return
                const u = buildSessionUser({ uid: cached!.uid, lineUserId: p.userId, name: p.displayName, avatar: p.pictureUrl })
                setUser(u)
                localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
              }).catch(() => {})
              return
            }
            // getIDToken 是同步的，getProfile 與 verifyLiffToken 兩個請求可同時發出
            const idToken = liff.getIDToken()
            // 逾時（含冷啟動約 4 秒的餘裕）就丟錯，改走下方的備援流程，不會一直卡在載入畫面
            const verifying = idToken && VERIFY_LIFF_TOKEN_URL
              ? fetch(VERIFY_LIFF_TOKEN_URL, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ idToken }),
                  signal: AbortSignal.timeout(15000),
                })
              : null
            const [profile, res] = await Promise.all([liff.getProfile(), verifying])
            // uid 以伺服器回傳為準。沒登入 Firebase 就沒有可用的 uid（不能拿 LINE userId 當 uid），
            // 丟錯讓外層走備援流程（登入畫面），不會進到一個讀不到任何資料的空 App
            if (!res?.ok) {
              console.error('verifyLiffToken failed', res ? await res.text() : 'no request')
              throw new Error('verify_liff_token_failed')
            }
            const data = await res.json()
            const uid = uidFromLoginResponse(data)
            await signInWithExchangeToken(data.firebaseToken, profile.pictureUrl)
            const u = buildSessionUser({
              uid,
              lineUserId: profile.userId,
              name: profile.displayName,
              avatar: profile.pictureUrl,
            })
            setUser(u)
            localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
            return
          }
          // 在 LINE 內建瀏覽器但未登入 → 自動觸發 LIFF 授權。
          // 例外：邀請連結要讓使用者選 LINE 或訪客；已是訪客的人也不強迫登入 LINE
          if (liff.isInClient() && !isInvitePath() && !readCachedUser()?.guest) {
            keepLoading = true
            const currentPath = window.location.pathname + window.location.search
            liff.login({ redirectUri: `${window.location.origin}${currentPath}` })
            return
          }
        } catch (e) {
          console.warn('LIFF init failed, falling back to OAuth flow', (e as { message?: string } | undefined)?.message || e)
        }

        // 2) LIFF 沒拿到使用者（外部瀏覽器或 LIFF init 失敗）→ 從 localStorage 還原 session（回訪者在上面已還原過）
        if (restoreFirst) return
        const cached = localStorage.getItem(STORAGE_KEY)
        if (cached) {
          try {
            setUser(JSON.parse(cached))
          } catch {
            localStorage.removeItem(STORAGE_KEY)
          }
          // 等 Firebase Auth 自動恢復登入狀態完成，避免頁面在 request.auth 還是
          // null 時就發出 Firestore 查詢而被規則拒絕
          keepLoading = true
          const unsubscribe = onAuthStateChanged(auth, () => {
            unsubscribe()
            setLoading(false)
          })
          return
        }
      } finally {
        if (!keepLoading) setLoading(false)
      }
    }

    init()
  }, [applyAutoLanguage])

  const loginWithLine = (redirectPath?: string) => {
    if (redirectPath) localStorage.setItem('catsplit_redirect', redirectPath)
    // LINE 內建瀏覽器：用 LIFF SDK login（才能在 LINE app 內正確授權）
    if (isInLineApp() && liffInstance) {
      const target = redirectPath || (window.location.pathname + window.location.search)
      liffInstance.login({ redirectUri: `${window.location.origin}${target}` })
      return
    }
    // 外部瀏覽器：走標準 OAuth flow
    const state = generateState()
    stateStore.set(state)
    localStorage.removeItem(OAUTH_PURPOSE_KEY)
    window.location.href = buildAuthorizeUrl(state)
  }

  // 設定頁綁定 LINE（只在外部瀏覽器：LINE 內建瀏覽器登入的就是 LINE，沒有可綁的）。
  // 跳到 LINE 授權後回到 /auth/callback，由 completeOAuthCallback 依用途呼叫 bindIdentity
  const startLineBind = () => {
    const state = generateState()
    stateStore.set(state)
    localStorage.setItem(OAUTH_PURPOSE_KEY, 'bind')
    window.location.href = buildAuthorizeUrl(state)
  }

  const getIdToken = () => auth.currentUser?.getIdToken()

  // 合併完成後：若原本的登入帳號被併入而刪除（sessionReplaced），用回傳的 token 重新登入保留帳號並重建本機的使用者資料，
  // 再整頁重新載入，讓所有狀態（暱稱、群組…）都以合併後的帳號為準
  const completeMerge = async ({ sessionReplaced, firebaseToken, profile }: { sessionReplaced?: boolean; firebaseToken?: string; profile?: ProfileLike }) => {
    if (sessionReplaced) {
      await signInWithCustomToken(auth, firebaseToken as string)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessionUserFromProfile(auth.currentUser!.uid, profile)))
    }
    window.location.assign('/settings?merged=1')
  }

  // 外部瀏覽器兌換 LINE 內產生的一次性連結碼後，用回傳的 token 登入同一個帳號（見 LinkPage）。
  // 不整頁重新載入：直接把使用者放進狀態，交給呼叫端導向設定頁
  const completeLinkLogin = async ({ firebaseToken, profile }: { firebaseToken: string; profile: ProfileLike }) => {
    await signInWithCustomToken(auth, firebaseToken)
    const u = sessionUserFromProfile(auth.currentUser!.uid, profile)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
    setUser(u)
  }

  // Google 登入：credential 是 Google Identity Services 給的 ID token，交給 authExchange 驗證並換成內部 uid 的 custom token。
  // 名稱、頭像、provider 由雲端函式決定（LINE 優先，沒有才用 Google，頭像都沒有就是 null，畫面顯示名字首字）：
  // 已綁定 LINE 的帳號用 Google 登入，仍是 LINE 的名字與頭像，也不用重設暱稱；
  // 只有沒有 LINE 名字的 Google 帳號，名字只是預設，首次登入要先設定暱稱（見 needsNickname）
  const loginWithGoogle = async (credential: string) => {
    if (!AUTH_EXCHANGE_URL) throw new Error('token_exchange_url_not_configured')
    const res = await postJson(AUTH_EXCHANGE_URL, null, { provider: 'google', idToken: credential })
    if (!res.ok) throw new Error(`auth_exchange_failed_${res.status}`)
    const data = await res.json()
    const avatar = typeof data.avatar === 'string' ? data.avatar : null
    await signInWithExchangeToken(data.firebaseToken, avatar)
    const u = buildSessionUser({ uid: data.uid, name: data.name ?? data.displayName, avatar, provider: data.provider === 'google' ? 'google' : undefined })
    setUser(u)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
    return u
  }

  const logout = () => {
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(GUEST_NAMES_KEY)
    if (liffInstance?.isLoggedIn()) liffInstance.logout()
    setUser(null)
    // 先登出再清本機快取（清完會重新載入頁面）
    signOut(auth).catch(() => {}).finally(() => { void wipeLocalCache() })
  }

  // 不登入 LINE，以訪客名字使用（uid 即該名字的成員 id，同一時間只代表一個群組）。
  // body 為 { memberId }（選既有名字）或 { name }（自己輸入新名字）。
  // 最多記住 MAX_GUEST_NAMES 個群組的名字，超過要用 LINE 登入（丟出 guest_limit）；
  // 其他失敗丟出 functions 回傳的錯誤碼（name_taken、group_full、guest_not_found…）
  const guestSignIn = async (groupId: string, body: { memberId: string } | { name: string }): Promise<SessionUser> => {
    const others = readGuestNames().filter(g => g.groupId !== groupId)
    if (others.length >= MAX_GUEST_NAMES) throw new Error('guest_limit')
    const res = await postJson(GUEST_LOGIN_URL, null, { groupId, ...body })
    if (!res.ok) {
      // 名字已被認領或移除，從記錄中拿掉
      if (res.status === 404) writeGuestNames(others)
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error || `guest_login_failed_${res.status}`)
    }
    const data = await res.json()
    await signInWithCustomToken(auth, data.firebaseToken)
    writeGuestNames([{ groupId, memberId: data.memberId, name: data.name }, ...others])
    const u: SessionUser = { uid: data.memberId, name: data.name, avatar: null, guest: true, groupId }
    setUser(u)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
    return u
  }
  const loginAsGuest = (groupId: string, memberId: string) => guestSignIn(groupId, { memberId })
  const joinAsGuest = (groupId: string, name: string) => guestSignIn(groupId, { name: name.trim() })

  // 訪客選錯名字：只忘掉這個群組的名字並登出，回到邀請畫面重選；其他群組的名字保留
  const forgetGuestName = (groupId: string) => {
    writeGuestNames(readGuestNames().filter(g => g.groupId !== groupId))
    localStorage.removeItem(STORAGE_KEY)
    setUser(null)
    signOut(auth).catch(() => {}).finally(() => { void wipeLocalCache() })
  }

  // 訪客進入另一個選過名字的群組時，自動切換成該群組的名字。
  // 失敗時（名字已被認領、移除或網路錯誤）忘掉這筆，讓群組頁顯示名單重新選
  const switchGuestGroup = async (groupId: string) => {
    const entry = readGuestNames().find(g => g.groupId === groupId)
    if (!entry) return
    try {
      await loginAsGuest(entry.groupId, entry.memberId)
    } catch (e) {
      console.error('Failed to switch guest name', e)
      writeGuestNames(readGuestNames().filter(g => g.groupId !== groupId))
      setUser(prev => ({ ...prev } as SessionUser))
    }
  }

  // LINE 使用者認領訪客名字，成功後自己就成為該群組成員，這個名字之後只有本人能用
  const claimMember = async (groupId: string, placeholderId: string) =>
    requestClaim(await auth.currentUser!.getIdToken(), groupId, placeholderId, user!.avatar)

  const completeOAuthCallback = async ({ code, state }: { code: string; state: string }): Promise<SessionUser | OAuthCallbackResult> => {
    const savedState = stateStore.get()
    stateStore.remove()
    const purpose = localStorage.getItem(OAUTH_PURPOSE_KEY)
    localStorage.removeItem(OAUTH_PURPOSE_KEY)
    if (!savedState || savedState !== state) {
      // 使用者登入後按返回鍵，退回已經用過的授權頁（授權碼與 state 都用掉了）：已經有登入就視為完成，直接回首頁，不顯示錯誤。
      // 綁定 LINE 要照常檢查（綁定需要這次的授權碼）
      if (purpose !== 'bind') {
        await auth.authStateReady()
        const cached = readCachedUser()
        if (auth.currentUser && cached && !cached.guest) {
          setUser(cached)
          return { purpose: 'login', replayed: true }
        }
      }
      throw new Error(`state_mismatch: saved="${savedState}", received="${state}"`)
    }
    if (!TOKEN_EXCHANGE_URL) {
      throw new Error('token_exchange_url_not_configured')
    }

    // 綁定 LINE：這個頁面一開始就跳過了使用者初始化（見 init），所以要自己確認目前有登入，
    // 用目前的 Firebase 登入加上這次的 LINE 授權碼呼叫 bindIdentity，並把原本的使用者放回狀態
    if (purpose === 'bind') {
      await auth.authStateReady()
      const cached = readCachedUser()
      if (!auth.currentUser || !cached || cached.guest) throw new Error('bind_session_missing')
      const result = await identityApi.bindIdentity(await auth.currentUser.getIdToken(), {
        provider: 'line', code, redirectUri: buildRedirectUri(),
      })
      setUser(cached)
      return { purpose: 'bind', result }
    }

    const res = await fetch(TOKEN_EXCHANGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirectUri: buildRedirectUri() }),
    })

    if (!res.ok) {
      const text = await res.text()
      throw new Error(`token_exchange_failed: ${text}`)
    }

    const data = await res.json()
    await signInWithExchangeToken(data.firebaseToken, data.pictureUrl)
    const u = buildSessionUser({
      uid: uidFromLoginResponse(data),
      lineUserId: data.userId,
      name: data.displayName,
      avatar: data.pictureUrl,
    })
    setUser(u)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
    return u
  }

  return (
    <AppContext.Provider value={{ user, setUser, nicknameReady, needsNickname, nicknameLoading, saveNickname, loading, loginWithLine, loginWithGoogle, startLineBind, getIdToken, completeMerge, completeLinkLogin, loginAsGuest, joinAsGuest, forgetGuestName, switchGuestGroup, guestNames: user?.guest ? readGuestNames() : [], claimMember, logout, completeOAuthCallback, liffInstance }}>
      {children}
    </AppContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useApp = () => {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}

export default AppContext
