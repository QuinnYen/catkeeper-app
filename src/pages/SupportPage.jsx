// /support — 贊助與付費方案：說明付費用戶得到什麼、贊助入口（網頁版：Buy Me a Coffee 連結；Google Play 版：原生付款，尚未開放）、
// 以及邀請碼兌換。入口在頭像選單（components/useAccountMenu.js）。權限與額度見 docs/guides/permissions.md。
import { useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import usePlan from '../hooks/usePlan'
import InviteCodeCard from '../components/InviteCodeCard'
import { SUPPORT_URL } from '../config/support'
import { isTwa } from '../utils/twa'
import { ROUTES } from '../routes'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
const heading = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }

const SupportPage = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const navigate = useNavigate()
  const role = usePlan(user?.uid, !!user && !user.guest)
  const twa = isTwa()
  const supporter = role !== 'free'

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 40 }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '16px 16px 20px', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(ROUTES.settings))}
            aria-label={t('support.back')}
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', fontSize: 26, cursor: 'pointer', lineHeight: 1, padding: 0 }}
          >‹</button>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{t('support.title')}</div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={card}>
          <div style={heading}>{t('support.currentPlan')}</div>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t(`plan.role.${role}`)}</div>
          {supporter && <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', marginTop: 4 }}>{t('support.thanks')}</div>}
        </div>

        <div style={card}>
          <div style={heading}>{t('support.benefitsTitle')}</div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {['support.benefit.scan', 'support.benefit.csv', 'support.benefit.more'].map((key) => (
              <li key={key} style={{ display: 'flex', gap: 8, fontSize: 14, color: 'var(--cs-text)', lineHeight: 1.5 }}>
                <Check size={16} color="var(--cs-success)" strokeWidth={3} aria-hidden="true" style={{ flexShrink: 0, marginTop: 3 }} />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
          <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', marginTop: 10 }}>{t('support.coreFree')}</div>
        </div>

        <div style={card}>
          <div style={heading}>{t('support.web.title')}</div>
          {twa || !SUPPORT_URL ? (
            <div style={{ fontSize: 13, color: 'var(--cs-text-sub)' }}>{t(twa ? 'support.twa' : 'support.soon')}</div>
          ) : (
            <>
              <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', lineHeight: 1.6, marginBottom: 10 }}>{t('support.web.hint')}</div>
              <a
                href={SUPPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                translate="no"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px 0', borderRadius: 8, background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', border: '1.5px solid var(--cs-rc-ink)', fontSize: 16, fontWeight: 700, textDecoration: 'none' }}
              >
                <span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>🍗</span>
                {t('support.web.button')}
              </a>
            </>
          )}
        </div>

        <InviteCodeCard />
      </div>
    </div>
  )
}

export default SupportPage
