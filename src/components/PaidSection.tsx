// 付費功能的區塊外框，可摺疊（預設收合）。status：
//   'locked'   免費用戶／訪客：淺橘底（--cs-paid-*，深色模式有對應色）、標題旁「付費」標籤
//   'unlocked' 已付費：一般中性底色、低調的「已解鎖」標籤
//   'free'     免費功能：一般中性底色、沒有標籤，只借用可摺疊的外框（例如雲端備份）
//   'loading'（預設）：中性底色、沒有標籤。方案是非同步載入的，先用中性樣式，避免橘色閃一下再變掉
// 只負責外觀與摺疊；裡面的按鈕自己決定免費用戶按了怎麼辦（例如 useCsvGate 會導向贊助頁）。
// 離線時一律收起。children 收合時仍保持掛載（只是隱藏），裡面的狀態不會因為摺疊而消失。
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import useOnlineStatus from '../hooks/useOnlineStatus'
import type { ReactNode } from 'react'

const PaidSection = ({ title, status = 'loading', defaultOpen = false, children }: { title: ReactNode; status?: 'loading' | 'locked' | 'unlocked' | 'free'; defaultOpen?: boolean; children: ReactNode }) => {
  const { t } = useI18n()
  const [openState, setOpen] = useState(defaultOpen)
  const online = useOnlineStatus()
  const open = openState && online // 離線時強制收起（上面會蓋離線遮罩，見 OfflineMask），連線後回到原本的展開／收合
  const locked = status === 'locked'
  return (
    <div style={{ background: locked ? 'var(--cs-paid-bg)' : 'var(--cs-card)', borderRadius: 6, border: `0.5px solid ${locked ? 'var(--cs-paid-border)' : 'var(--cs-border)'}`, padding: 14 }}>
      <button
        type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>{title}</span>
        {(status === 'locked' || status === 'unlocked') && (
          <span style={{ fontSize: 11, fontWeight: locked ? 600 : 400, color: locked ? 'var(--cs-paid-text)' : 'var(--cs-text-mute)', border: `1px solid ${locked ? 'var(--cs-paid-border)' : 'var(--cs-border)'}`, borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap' }}>{t(locked ? 'paid.badge' : 'paid.unlocked')}</span>
        )}
        <ChevronDown size={16} color={locked ? 'var(--cs-paid-text)' : 'var(--cs-text-sub)'} style={{ marginLeft: 'auto', flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
      </button>
      <div style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 10, marginTop: 10 }}>{children}</div>
    </div>
  )
}

export default PaidSection
