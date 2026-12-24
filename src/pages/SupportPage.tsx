// /support — 贊助與付費方案：說明付費用戶得到什麼、贊助入口（網頁版：Ko-fi 連結；Google Play 版：Play 內購，見 utils/playBilling.ts）、
// 以及邀請碼兌換（Play 版不顯示）。入口在頭像選單（components/useAccountMenu.ts）。權限與額度見 私有文件（project-notes）。
import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Minus } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import usePlan from '../hooks/usePlan'
import InviteCodeCard from '../components/InviteCodeCard'
import PlayPurchaseCard from '../components/PlayPurchaseCard'
import { SUPPORT_URL } from '../config/support'
import { isTwa } from '../utils/twa'
import { ROUTES } from '../routes'
import { CAT_LOGO } from '../utils/brand'
import kofiButton from '../assets/kofi-support-button.webp'

const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
const heading: CSSProperties = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 10 }

// 免費與付費的比較表：[標籤 key, 免費, 付費]；true＝有、false＝沒有，字串＝直接顯示
type CellValue = boolean | { day: number; month: number }
const COMPARE: [string, CellValue, CellValue][] = [
  ['support.cmp.scan', { day: 10, month: 100 }, { day: 50, month: 500 }],
  ['support.cmp.csv', false, true],
  ['support.cmp.core', true, true],
]

const Cell = ({ v, strong }: { v: CellValue; strong?: boolean }) => {
  const { t } = useI18n()
  if (v === true) return <Check size={18} strokeWidth={3} color="var(--cs-success)" aria-label={t('support.cmp.yes')} />
  if (v === false) return <Minus size={18} color="var(--cs-text-mute)" aria-label={t('support.cmp.no')} />
  // 每日與每月合成一格：每日（大字）加每月（小字）
  return (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, whiteSpace: 'nowrap' }}>
      <span style={{ fontSize: 15, fontWeight: strong ? 800 : 500, color: strong ? 'var(--cs-rc-stamp)' : 'var(--cs-text-sub)' }}>{t('support.cmp.perDay', { n: v.day })}</span>
      <span style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>{t('support.cmp.perMonth', { n: v.month })}</span>
    </span>
  )
}

const STEPS = ['support.step1', 'support.step2', 'support.step3']

const SupportPage = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const navigate = useNavigate()
  const role = usePlan(user?.uid, !!user && !user.guest)
  const twa = isTwa()
  const supporter = role !== 'free'
  // Play 購買區：已經是 paid／vip 就不再買；admin 仍顯示，方便維運者驗證付款流程（admin 買了不會降級，只會記錄購買）
  const paidByPurchase = role === 'paid' || role === 'vip'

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
        {/* 開場：貓咪、一句話說明贊助是什麼，已贊助的人顯示感謝與目前身分 */}
        <section style={{ ...card, textAlign: 'center', padding: '22px 16px 18px' }}>
          <img src={CAT_LOGO} alt="" width="64" height="64" style={{ borderRadius: 16, display: 'block', margin: '0 auto 12px' }} />
          <h1 style={{ fontSize: 20, fontWeight: 800, color: 'var(--cs-text)', margin: 0, lineHeight: 1.3 }}>{t('support.hero.title')}</h1>
          <p style={{ fontSize: 14, color: 'var(--cs-text-sub)', lineHeight: 1.7, margin: '8px 0 0' }}>{t('support.hero.body')}</p>
          <div style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderRadius: 999, background: supporter ? 'var(--cs-success-bg)' : 'var(--cs-soft)', border: `0.5px solid ${supporter ? 'var(--cs-success-border)' : 'var(--cs-border)'}`, fontSize: 12, color: supporter ? 'var(--cs-success)' : 'var(--cs-text-sub)', fontWeight: 600 }}>
            {t('support.currentPlan')} · {t(`plan.role.${role}`)}{supporter ? ` · ${t('support.thanks')}` : ''}
          </div>
        </section>

        {/* 免費與贊助的差異：一眼看懂多了什麼 */}
        <section style={card} aria-label={t('support.benefitsTitle')}>
          <div style={heading}>{t('support.benefitsTitle')}</div>
          {/* 真正的 table：每一列的框線是同一條，欄位對齊；贊助欄用底色與橘色標頭突顯 */}
          <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
            <thead>
              <tr>
                <td aria-hidden="true" />
                <th scope="col" style={{ width: 96, textAlign: 'center', fontSize: 12, fontWeight: 500, color: 'var(--cs-text-mute)', padding: '0 0 6px' }}>{t('support.cmp.free')}</th>
                <th scope="col" style={{ width: 96, textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--cs-rc-stamp-text)', background: 'var(--cs-rc-stamp)', borderRadius: '6px 6px 0 0', padding: '5px 0' }}>{t('support.cmp.paid')}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map(([key, free, paid], i) => {
                const last = i === COMPARE.length - 1
                const line = last ? 'none' : '1px solid var(--cs-border)'
                return (
                  <tr key={key} style={{ borderBottom: line }}>
                    <th scope="row" style={{ textAlign: 'left', fontWeight: 400, fontSize: 14, color: 'var(--cs-text)', padding: '13px 8px 13px 0' }}>{t(key)}</th>
                    <td style={{ textAlign: 'center', verticalAlign: 'middle', padding: '13px 0' }}><span style={{ display: 'inline-flex' }}><Cell v={free} /></span></td>
                    <td style={{ textAlign: 'center', verticalAlign: 'middle', padding: '13px 0', background: 'var(--cs-soft)', borderRadius: last ? '0 0 6px 6px' : 0 }}><span style={{ display: 'inline-flex' }}><Cell v={paid} strong /></span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', marginTop: 12, lineHeight: 1.6 }}>{t('support.coreFree')} {t('support.benefit.more')}</div>
        </section>

        {/* 贊助入口與流程。Google Play 版（TWA）只能用 Play 內購，不能出現 Ko-fi 與邀請碼（Play 付款政策，見 私有文件（project-notes））；已是贊助用戶就不再顯示購買 */}
        {twa ? (
          !paidByPurchase && <PlayPurchaseCard />
        ) : (
          <section style={{ ...card, textAlign: 'center' }}>
            {!SUPPORT_URL ? (
              <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', padding: '6px 0' }}>{t('support.soon')}</div>
            ) : (
              <>
                <a
                  href={SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  translate="no"
                  aria-label={`${t('support.web.button')} (Ko-fi)`}
                  className="cs-row-btn"
                  style={{ display: 'inline-block', borderRadius: 14, lineHeight: 0 }}
                >
                  <img src={kofiButton} alt="Support me on Ko-fi" width="244" height="49" style={{ display: 'block', maxWidth: '100%', height: 'auto' }} />
                </a>
                <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', margin: '8px 0 14px' }}>{t('support.web.note')}</div>
                <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
                  {STEPS.map((key, i) => (
                    <li key={key} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.6 }}>
                      <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, borderRadius: '50%', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700 }}>{i + 1}</span>
                      <span>{t(key)}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        )}

        {!twa && <InviteCodeCard />}

        {/* 管理員入口：只有 admin 看得到（真正的權限檢查在雲端函式） */}
        {role === 'admin' && (
          <button onClick={() => navigate(ROUTES.adminInvites)} style={{ ...card, width: '100%', textAlign: 'left', fontSize: 14, color: 'var(--cs-text)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {t('admin.entry')}<span style={{ color: 'var(--cs-text-sub)' }}>›</span>
          </button>
        )}
      </div>
    </div>
  )
}

export default SupportPage
