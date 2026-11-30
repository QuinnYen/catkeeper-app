// 右上角的「首頁」圓鈕（回入口頁 /home）：匯率、記帳各頁用它當離開功能區的唯一出口，底部列不放首頁，不會誤點跳出去。
// 樣式和記帳頁頂部的圓鈕一致。用 useGoRoot 換掉整個瀏覽記錄，返回鍵不會繞回原本的功能。
import { House } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import { ROUTES } from '../routes'

const HomeButton = () => {
  const goRoot = useGoRoot()
  const { t } = useI18n()
  return (
    <button
      onClick={() => goRoot(ROUTES.home)} aria-label={t('tab.home')}
      style={{ width: 36, height: 36, borderRadius: '50%', border: '1.5px solid rgba(255,255,255,0.65)', background: 'none', color: 'var(--cs-rc-head-text)', display: 'grid', placeItems: 'center', cursor: 'pointer', flexShrink: 0 }}
    ><House size={18} /></button>
  )
}

export default HomeButton
