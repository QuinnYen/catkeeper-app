// 手機「上一頁」的去向控制（只在 LINE 內建瀏覽器生效，一般瀏覽器維持系統預設）。規則表在 utils/backRules.js。
// 做法和 hooks/useBackClose.js 同一類：到有規則的頁面時，在瀏覽記錄最上面多墊一筆「守門記錄」，
// 使用者按返回只會退掉這一筆，我們趁機決定去向：子頁用 replace 導向上一層；根頁跳「離開本程式」詢問，
// 選留下就把守門記錄推回去，選離開就關閉 LIFF 視窗。
// 彈出頁（useBackClose）開著時，返回由它先處理：守門記錄的 state 會被彈出頁那一筆沿用，這裡看到就略過。
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import { backTarget } from '../utils/backRules'

const pushGuard = () => window.history.pushState({ ...window.history.state, csGuard: true }, '')

const BackGuard = () => {
  const { liffInstance } = useApp()
  const { t } = useI18n()
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const inClient = (() => { try { return !!liffInstance?.isInClient() } catch { return false } })()
  const guarded = inClient && !!backTarget(pathname)

  // 每到一個有規則的頁面，最上面墊一筆守門記錄（已經有就不重複，StrictMode 會跑兩次）
  useEffect(() => {
    if (guarded && !window.history.state?.csGuard) pushGuard()
  }, [guarded, key])

  useEffect(() => {
    if (!inClient) return
    const onPop = () => {
      // 退到守門記錄或彈出頁那一筆：不算使用者離開這一頁
      if (window.history.state?.csGuard || window.history.state?.backSheet) return
      const rule = backTarget(window.location.pathname)
      if (!rule) return
      if (rule.type === 'to') return navigate(rule.path, { replace: true })
      pushGuard()
      setAsking(true)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [inClient, navigate])

  const leave = () => {
    setAsking(false)
    try { liffInstance.closeWindow() } catch (e) { console.error('Failed to close LIFF window', e) }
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
