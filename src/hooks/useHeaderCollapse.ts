// 往下捲時，header 只固定最上面那一列：頂列以下的內容（收支結餘、月份列、旅程選擇…）隨捲動一起收掉。
// 做法：header 本身是 sticky（index.css），這裡依捲動量縮短它的高度（overflow: clip，底部鋸齒跟著上移），
// 同時加等量的 margin-bottom，下方內容在文件流裡的位置不變，所以捲動不會跳動。群組各頁（.cs-header-static）不處理。
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// 收合後剩下的高度：上內距 20 ＋ 頂列 52 ＋ 下內距 22（見 index.css 的 .cs-header 與 .cs-header-row）
const COLLAPSED_H = 94
const SELECTOR = '.cs-header:not(.cs-header-static)'

// 頂列以外的內容（caption、收支結餘…）：收合時淡出，收完全透明且點不到（不然會露在 94px 的範圍內）
const belowRow = (el: HTMLElement) => [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.classList.contains('cs-header-row'))

const clear = (el: HTMLElement) => {
  el.style.height = ''
  el.style.marginBottom = ''
  el.style.overflow = ''
  belowRow(el).forEach((c) => { c.style.opacity = ''; c.style.pointerEvents = '' })
}

export const useHeaderCollapse = () => {
  const { pathname } = useLocation()
  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const y = Math.max(0, window.scrollY)
      document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
        // 自然高度只在沒收合時量（頁面在最上方，或這個元素還沒量過）
        if (y === 0 || !el.dataset.naturalH) {
          clear(el)
          el.dataset.naturalH = String(el.offsetHeight)
        }
        const natural = Number(el.dataset.naturalH)
        const extra = natural - COLLAPSED_H
        if (y === 0 || extra <= 0) { clear(el); return }
        const c = Math.min(y, extra)
        el.style.overflow = 'clip'
        el.style.height = `${natural - c}px`
        el.style.marginBottom = `${c}px`
        const fade = 1 - c / extra
        belowRow(el).forEach((child) => { child.style.opacity = String(fade); child.style.pointerEvents = fade < 0.5 ? 'none' : '' })
      })
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update) }
    // 換頁後元素是新的（或內容變了）：清掉量過的高度重量
    document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => { delete el.dataset.naturalH })
    const mo = new MutationObserver(schedule)
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    schedule()
    return () => {
      mo.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [pathname])
}
