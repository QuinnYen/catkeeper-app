// 記帳頁日曆：預設單排（選取日期所在的那一週），右上箭頭展開整月；左邊「今天」鈕在選取日期不是今天時出現。
// 滑動：單排換週（選取日期 ±7 天，跨月時月份自動跟著換），展開時換月。
import { useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { addDays, shiftMonthDate, shortDate, weekdayOf } from './dates'

type Props = {
  selectedDate: string
  today: string
  year: number
  month: number
  monthStartDay: number
  weekStartDay: number
  grid: { leading: number; dates: string[] }
  marked: Set<string>
  isHoliday: (date: string) => boolean
  onSelect: (date: string) => void
  onOpenPicker: () => void
}

const SWIPE_MIN = 50
const SLIDE_MS = 180
const navBtn = { background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 22, lineHeight: 1, padding: '0 14px', cursor: 'pointer' } as const

const LedgerCalendar = ({ selectedDate, today, year, month, monthStartDay, weekStartDay, grid, marked, isHoliday, onSelect, onOpenPicker }: Props) => {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)

  // 單排：選取日期所在的那一週；跨到相鄰期間的日子照常顯示（淡色、不標點，點了月份就跟著換）
  const weekStart = addDays(selectedDate, -((weekdayOf(selectedDate) - weekStartDay + 7) % 7))
  const inPeriod = new Set(grid.dates)
  const cells: (string | null)[] = expanded
    ? [...Array(grid.leading).fill(null), ...grid.dates]
    : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  const step = (dir: 1 | -1) => onSelect(expanded ? shiftMonthDate(selectedDate, dir, today, monthStartDay) : addDays(selectedDate, 7 * dir))

  // 滑動效果：拖動時日期列跟著手指；放開或按 ‹ › 時滑出、換內容、再從另一側滑進來
  const [x, setX] = useState(0)
  const [animated, setAnimated] = useState(false)
  const busy = useRef(false)
  const wrap = useRef<HTMLDivElement>(null)
  const slide = (dir: 1 | -1) => {
    if (busy.current) return
    // 系統關閉動畫時不做滑出滑入，但拖動時 x 已經被拉開，換完內容要歸零，否則會卡在拖到一半
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { step(dir); setAnimated(false); setX(0); return }
    busy.current = true
    const w = wrap.current?.offsetWidth ?? 320
    setAnimated(true)
    setX(-dir * w)
    setTimeout(() => {
      step(dir)
      setAnimated(false)
      setX(dir * w)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setAnimated(true)
        setX(0)
        setTimeout(() => { setAnimated(false); busy.current = false }, SLIDE_MS)
      }))
    }, SLIDE_MS)
  }

  // 手指與滑鼠共用同一套拖動邏輯；滑鼠按下後在 window 上追蹤，拖出日期列也不會中斷
  const dragged = useRef(false)
  const dragStart = (cx: number, cy: number) => { if (!busy.current) { touch.current = { x: cx, y: cy }; dragged.current = false } }
  const dragMove = (cx: number, cy: number) => {
    const s = touch.current
    if (!s) return
    const dx = cx - s.x
    const dy = cy - s.y
    if (Math.abs(dx) > Math.abs(dy) * 1.5) { setX(dx); if (Math.abs(dx) > 5) dragged.current = true }
  }
  const dragEnd = (cx: number, cy: number) => {
    const s = touch.current
    touch.current = null
    if (!s) return
    const dx = cx - s.x
    const dy = cy - s.y
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) {
      // 從目前拖到的位置接著滑出
      setAnimated(true)
      slide(dx < 0 ? 1 : -1)
    } else {
      setAnimated(true)
      setX(0)
      setTimeout(() => setAnimated(false), SLIDE_MS)
    }
  }
  const onTouchStart = (e: React.TouchEvent) => dragStart(e.touches[0].clientX, e.touches[0].clientY)
  const onTouchMove = (e: React.TouchEvent) => dragMove(e.touches[0].clientX, e.touches[0].clientY)
  const onTouchEnd = (e: React.TouchEvent) => dragEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY)
  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return
    dragStart(e.clientX, e.clientY)
    // 放開滑鼠的事件有可能收不到（在視窗外放開、切到別的視窗），所以再用「滑鼠沒按著了」「游標離開頁面」「視窗失焦」當結束訊號，否則日期列會卡在拖到一半
    const finish = (cx: number, cy: number) => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('mouseleave', cancel)
      dragEnd(cx, cy)
      // 拖動結束後緊接著的 click 要忽略，下一輪事件再清掉旗標
      setTimeout(() => { dragged.current = false }, 0)
    }
    const move = (ev: MouseEvent) => { if (ev.buttons === 0) finish(ev.clientX, ev.clientY); else dragMove(ev.clientX, ev.clientY) }
    const up = (ev: MouseEvent) => finish(ev.clientX, ev.clientY)
    // 取消（收不到放開事件時）一律彈回原位
    const cancel = () => { const s = touch.current; finish(s ? s.x : 0, s ? s.y : 0) }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('blur', cancel)
    document.addEventListener('mouseleave', cancel)
  }

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', padding: '4px 0 8px' }}>
        <div>
          {selectedDate !== today && (
            <button onClick={() => onSelect(today)} style={{ border: 'none', background: 'var(--cs-rc-head)', color: 'var(--cs-rc-head-text)', borderRadius: 8, fontSize: 12.5, fontWeight: 600, padding: '3px 10px', cursor: 'pointer' }}>{t('ledger.cal.today')}</button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <button onClick={() => slide(-1)} aria-label={t(expanded ? 'month.prev' : 'ledger.cal.prevWeek')} style={navBtn}>‹</button>
          <button onClick={onOpenPicker} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 16, fontWeight: 600, padding: '4px 6px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {t('ledger.month.label', { year, month })} ▾
          </button>
          <button onClick={() => slide(1)} aria-label={t(expanded ? 'month.next' : 'ledger.cal.nextWeek')} style={navBtn}>›</button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} aria-label={t(expanded ? 'ledger.cal.collapse' : 'ledger.cal.expand')} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', padding: '4px 6px', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
            <ChevronDown size={22} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
          </button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} style={{ textAlign: 'center', fontSize: 11, color: 'var(--cs-text-mute)', padding: '2px 0 4px' }}>{t(`date.weekday.${(weekStartDay + i) % 7}`)}</span>)}
      </div>
      <div ref={wrap} style={{ overflow: 'hidden' }}>
      <div onMouseDown={onMouseDown} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', touchAction: 'pan-y', userSelect: 'none', transform: `translateX(${x}px)`, transition: animated ? `transform ${SLIDE_MS}ms ease-out` : 'none' }}>
        {cells.map((date, i) => {
          if (!date) return <span key={`b${i}`} />
          const selected = date === selectedDate
          const isToday = date === today
          // 單排時今天的數字放大一點
          const big = !expanded && isToday
          return (
            <button
              key={date} onClick={() => { if (!dragged.current) onSelect(date) }} aria-pressed={selected}
              style={{ border: 'none', background: 'none', padding: '3px 0 4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, minHeight: 40, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
            >
              <span style={{ width: big ? 30 : 26, height: big ? 30 : 26, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: big ? 16 : 13, fontVariantNumeric: 'tabular-nums', background: selected ? 'var(--cs-rc-stamp)' : 'transparent', color: selected ? 'var(--cs-rc-stamp-text)' : isHoliday(date) ? 'var(--cs-danger)' : 'var(--cs-text)', fontWeight: selected || big ? 700 : 400, opacity: inPeriod.has(date) ? 1 : 0.45, boxShadow: isToday && !selected ? 'inset 0 0 0 1.5px var(--cs-rc-stamp)' : 'none' }}>
                {date.endsWith('-01') && date !== grid.dates[0] ? shortDate(date) : Number(date.slice(8))}
              </span>
              <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', marginTop: 1, background: inPeriod.has(date) && marked.has(date) ? 'var(--cs-rc-stamp)' : 'transparent' }} />
            </button>
          )
        })}
      </div>
      </div>
    </div>
  )
}

export default LedgerCalendar
