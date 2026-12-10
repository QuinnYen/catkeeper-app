// 付費功能的區塊外框：淺橘底（--cs-paid-*，深色模式有對應色）、標題旁「付費」標籤、可摺疊（預設收合）。
// 只負責外觀與摺疊；裡面的按鈕自己決定免費用戶按了怎麼辦（例如 useCsvGate 會導向贊助頁）。
// children 收合時仍保持掛載（只是隱藏），裡面的狀態不會因為摺疊而消失。標籤不依使用者的方案切換：方案是非同步載入的，條件顯示會閃一下。
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'

const PaidSection = ({ title, defaultOpen = false, children }) => {
  const { t } = useI18n()
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div style={{ background: 'var(--cs-paid-bg)', borderRadius: 6, border: '0.5px solid var(--cs-paid-border)', padding: 14 }}>
      <button
        type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--cs-paid-text)', border: '1px solid var(--cs-paid-border)', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap' }}>{t('paid.badge')}</span>
        <ChevronDown size={16} color="var(--cs-paid-text)" style={{ marginLeft: 'auto', flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
      </button>
      <div style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 10, marginTop: 10 }}>{children}</div>
    </div>
  )
}

export default PaidSection
