// 右上角的「首頁」鈕（回入口頁 /home）：貓掌櫃圖標加「首頁」字樣，和入口頁右上角的圖示一致。
// 匯率、記帳各頁用它當離開功能區的唯一出口，底部列不放首頁，不會誤點跳出去。
// 用 useGoRoot 換掉整個瀏覽記錄，返回鍵不會繞回原本的功能。
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import { ROUTES } from '../routes'

const HomeButton = () => {
  const goRoot = useGoRoot()
  const { t } = useI18n()
  return (
    <button
      onClick={() => goRoot(ROUTES.home)} aria-label={t('tab.home')}
      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--cs-rc-head-text)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', flexShrink: 0, WebkitTapHighlightColor: 'transparent' }}
    >
      <img src="/icon-192.png" alt="" width={32} height={32} style={{ borderRadius: 7, display: 'block' }} />
      <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{t('tab.home')}</span>
    </button>
  )
}

export default HomeButton
