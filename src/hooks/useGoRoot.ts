// 「切到另一個功能的根頁」（入口 /home、分帳 /split、記帳 /ledger、目標 /savings、匯率 /fx）或「回到目前功能的根頁」。
// 目標：不管怎麼走，瀏覽記錄的最底層就是目前的功能根頁，返回鍵不會繞回上一個功能或首頁。
// 做法：記錄裡還有往回的記錄時（react-router 存在 history.state.idx，起點是 0），先退回起點再用 replace 換成目標，記錄就只剩一筆；
// 已經在起點就直接 replace。LINE 內建瀏覽器由 components/BackGuard.jsx 的守門記錄與規則表接手，這裡只做 replace。
// PWA 的守門記錄 idx 有 +1（見 BackGuard），所以 idx 仍等於記錄的實際位置。
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { suppressBackGuard } from '../utils/backGuardSuppress'

export const useGoRoot = () => {
  const navigate = useNavigate()
  const { liffInstance } = useApp()
  return useCallback((path: string) => {
    const inClient = (() => { try { return !!liffInstance?.isInClient() } catch { return false } })()
    const idx = window.history.state?.idx ?? 0
    if (inClient || !(idx > 0)) return navigate(path, { replace: true })
    suppressBackGuard() // 退記錄那一下 popstate 不是使用者按返回，BackGuard 要略過
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.removeEventListener('popstate', finish)
      navigate(path, { replace: true })
    }
    window.addEventListener('popstate', finish)
    setTimeout(finish, 600) // 沒等到 popstate（例如被其他攔截擋下）也要換頁，不要卡住
    window.history.go(-idx)
  }, [navigate, liffInstance])
}
