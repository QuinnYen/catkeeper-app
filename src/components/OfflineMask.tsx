// 離線時蓋在一組需要網路的區塊（設定→帳號的登入方式、雲端備份、匯入／匯出 CSV）上的半透明灰色遮罩，寫「離線中」，擋掉所有點擊。
// 裡面的內容保持原樣（卡片由 PaidSection 在離線時自動收起）；content 加 inert，連鍵盤與讀屏都不能操作被遮住的東西。
import type { ReactNode } from 'react'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { useI18n } from '../i18n/I18nProvider'

const OfflineMask = ({ children }: { children: ReactNode }) => {
  const online = useOnlineStatus()
  const { t } = useI18n()
  return (
    <div style={{ position: 'relative' }}>
      <div inert={!online} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{children}</div>
      {!online && (
        <div
          role="status"
          style={{ position: 'absolute', inset: 0, zIndex: 2, borderRadius: 6, background: 'var(--cs-offline-mask)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 16, fontWeight: 600, letterSpacing: 2, textShadow: '0 1px 2px rgba(0,0,0,0.35)' }}
        >
          {t('offline.maskLabel')}
        </div>
      )}
    </div>
  )
}

export default OfflineMask
