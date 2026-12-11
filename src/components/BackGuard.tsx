// 手機「上一頁」的去向控制，規則表在 utils/backRules.js。
// 做法和 hooks/useBackClose.js 同一類：到有規則的頁面時，在瀏覽記錄最上面多墊一筆「守門記錄」，
// 使用者按返回只會退掉這一筆，我們趁機決定去向。彈出頁（useBackClose）開著時，返回由它先處理：
// 守門記錄的 state 會被彈出頁那一筆沿用，這裡看到就略過。
//
// - LINE 內建瀏覽器：根頁與子頁都有守門記錄。子頁返回導向上一層（replace）；根頁跳「離開本程式」詢問，
//   選留下就把守門記錄推回去，選離開呼叫 liff.closeWindow。
// - PWA（standalone，不含 iOS：iOS 沒有返回鍵，離開是回主畫面）：只有根頁有守門記錄，子頁用正常的記錄返回即可。
//   網頁沒辦法主動關閉 PWA，所以用「再按一次返回離開」：第一次返回只跳提示，提示期間守門記錄先拿掉，
//   2 秒內再按一次，因為根頁已是記錄第一筆（useGoRoot 讓記錄只剩一筆），系統會原生離開；超過 2 秒再把守門記錄墊回去。
// - 一般瀏覽器：不處理，維持系統預設。
// 守門記錄的 idx 比原本那一筆多 1，這樣 react-router 的 idx 仍等於記錄的實際位置，useGoRoot 才退得準。
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import { backTarget } from '../utils/backRules'
import { isBackGuardSuppressed } from '../utils/backGuardSuppress'

const HINT_MS = 2000

const pushGuard = () => {
  const s = window.history.state
  window.history.pushState({ ...s, csGuard: true, idx: (s?.idx ?? 0) + 1 }, '')
}

const isStandalonePwa = () => {
  try { return window.matchMedia('(display-mode: standalone)').matches && navigator.standalone === undefined } catch { return false }
}

const BackGuard = () => {
  const { liffInstance } = useApp()
  const { t } = useI18n()
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  // 提示記著是在哪一頁出現的：換了頁就自然不顯示，不用另外收起
  const [hintPath, setHintPath] = useState<string | null>(null)
  const hint = hintPath === pathname
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // useNavigate 的函式每換頁就是新的：放進 ref，popstate 的監聽與計時器才不會跟著重建（重建會把提示的計時器清掉，提示就關不掉）
  const navigateRef = useRef(navigate)
  useEffect(() => { navigateRef.current = navigate })
  const inClient = (() => { try { return !!liffInstance?.isInClient() } catch { return false } })()
  const pwa = !inClient && isStandalonePwa()
  const rule = backTarget(pathname)
  const guarded = (inClient || pwa) && !!rule && (inClient || rule.type === 'exit')

  // 每到一個要守門的頁面，最上面墊一筆守門記錄（已經有就不重複，StrictMode 會跑兩次）
  useEffect(() => {
    if (guarded && !window.history.state?.csGuard) pushGuard()
  }, [guarded, key])

  useEffect(() => {
    if (!inClient && !pwa) return
    const onPop = () => {
      // 退到守門記錄或彈出頁那一筆、或 useGoRoot 自己退記錄：不算使用者離開這一頁
      if (window.history.state?.csGuard || window.history.state?.backSheet || isBackGuardSuppressed()) return
      const r = backTarget(window.location.pathname)
      if (!r) return
      if (r.type === 'to') {
        if (inClient) navigateRef.current(r.path, { replace: true })
        return
      }
      if (inClient) {
        pushGuard()
        setAsking(true)
        return
      }
      // PWA：只提示，不墊守門記錄，讓下一次返回直接離開；時間到再墊回去
      setHintPath(window.location.pathname)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        setHintPath(null)
        if (!window.history.state?.csGuard && backTarget(window.location.pathname)?.type === 'exit') pushGuard()
      }, HINT_MS)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [inClient, pwa])

  useEffect(() => () => clearTimeout(timer.current), [])

  const leave = () => {
    setAsking(false)
    try { liffInstance!.closeWindow() } catch (e) { console.error('Failed to close LIFF window', e) }
  }

  if (hint) {
    return (
      <div role="status" style={{ position: 'fixed', left: 'calc(var(--sidenav-w, 0px) + 16px)', right: 16, bottom: 'calc(var(--tabbar-h) + 16px + env(safe-area-inset-bottom, 0px))', zIndex: 500, margin: '0 auto', maxWidth: 360, background: 'var(--cs-rc-ink)', color: 'var(--cs-rc-bg)', borderRadius: 6, padding: '10px 14px', fontSize: 13, lineHeight: 1.5, textAlign: 'center', boxShadow: '0 4px 16px rgba(0,0,0,0.25)' }}>
        {t('backGuard.pressAgain')}
      </div>
    )
  }
  if (!asking) return null
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, display: 'grid', placeItems: 'center', padding: 24, background: 'rgba(0,0,0,0.45)' }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="back-guard-title" style={{ width: '100%', maxWidth: 320, background: 'var(--cs-card)', borderRadius: 10, padding: '20px 18px 14px', boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
        <div id="back-guard-title" style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)', textAlign: 'center', padding: '4px 0 18px' }}>{t('backGuard.title')}</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => setAsking(false)} autoFocus style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer' }}>{t('backGuard.stay')}</button>
          <button onClick={leave} style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>{t('backGuard.leave')}</button>
        </div>
      </div>
    </div>
  )
}

export default BackGuard
