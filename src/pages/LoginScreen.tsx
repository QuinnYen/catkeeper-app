import { useState, type CSSProperties, type ReactElement } from 'react'
import GoogleSignInButton from '../components/GoogleSignInButton'
import GuestJoin from '../components/GuestJoin'
import { isLineUserAgent } from '../utils/authSession'
import { useI18n } from '../i18n/I18nProvider'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { CAT_LOGO } from '../utils/brand'
import { learnUrl } from '../utils/learnUrl'
import './login.css'

const LINE_PATH = 'M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63h2.386c.349 0 .63.285.63.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314'

const ITEMS = [
  { n: 1, img: 'group-light', rot: -1.2 },
  { n: 2, img: 'ledger-light', rot: 0.8 },
  { n: 3, img: 'savings-light', rot: -0.6 },
  { n: 4, img: 'fx-light', rot: 1 },
]
const SUBS = [1, 2, 3]

// Google 官方按鈕寬度是像素值：卡片內寬 = 螢幕 − 頁面左右 40 − 卡片左右 32，上限 388（卡片 420 − 32）
const googleWidth = () => Math.max(200, Math.min(388, window.innerWidth - 72))

/**
 * 登入前畫面（整頁是一張收據）。登入卡固定在最上方，手機第一屏就能登入。
 * 登入方式放在 methods 清單裡，要新增只要多放一項。
 * 邀請連結進來時（guestGroupId）不顯示收據，只留標題、登入卡與訪客加入。
 */
const LoginScreen = ({ onLogin, onGoogleLogin, guestGroupId }: { onLogin: () => void; onGoogleLogin: (credential: string) => Promise<unknown>; guestGroupId?: string | null }) => {
  const { t, lang } = useI18n()
  const online = useOnlineStatus()
  const [googleError, setGoogleError] = useState(false)
  // 登入進行中（按下 LINE 要跳轉、Google 已取得憑證在換 token）：登入卡蓋上轉圈圈，避免使用者以為沒反應
  const [busy, setBusy] = useState(false)
  const [gWidth] = useState(googleWidth)
  // LINE 內建瀏覽器常擋 Google 登入，不顯示按鈕（要用 Google 的話，之後可在外部瀏覽器登入）
  const showGoogle = !isLineUserAgent(navigator.userAgent)
  const handleGoogleCredential = async (credential: string) => {
    setGoogleError(false)
    setBusy(true)
    try {
      await onGoogleLogin(credential)
    } catch (e) {
      console.error('Google login failed', e)
      setGoogleError(true)
      setBusy(false)
    }
  }
  const today = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const dateText = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())} ${pad(today.getHours())}:${pad(today.getMinutes())}`
  const isEn = lang === 'en'

  const methods = [
    {
      id: 'line',
      node: (
        <button type="button" className="lg-btn line" onClick={() => { setBusy(true); onLogin() }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={LINE_PATH} /></svg>
          {t('login.button')}
        </button>
      ),
    },
    showGoogle && {
      id: 'google',
      node: (
        <div className="lg-google">
          <GoogleSignInButton onCredential={handleGoogleCredential} width={gWidth} />
          {googleError && <div role="alert" className="lg-error">{t('login.googleFailed')}</div>}
        </div>
      ),
    },
  ].filter((m): m is { id: string; node: ReactElement } => !!m)
  // 離線時不支援登入（LINE、Google 都要跳到外部網站換 token）：不顯示登入按鈕，只說明原因
  const shown = online ? methods : [{ id: 'offline', node: <div role="status" className="lg-error">{t('login.offline')}</div> }]

  return (
    <div className={`lg${guestGroupId ? ' invite' : ''}${isEn ? ' en' : ''}`}>
      <div className="lg-stage">
        <header className="lg-mast">
          <div className="lg-brand"><img src={CAT_LOGO} alt={t('login.logoAlt')} width="40" height="40" />CATKEEPER</div>
          <h1 className="lg-h1" aria-label={t('app.title')}>{t('login.h1.pre')}<span className="o">{t('login.h1.accent')}</span></h1>
          {guestGroupId ? (
            <p className="lg-slogan">{t('login.invited')}</p>
          ) : (
            <>
              <p className="lg-slogan">{t('login.hero.slogan')}</p>
              <p className="lg-lede">{t('login.hero.lede')}</p>
            </>
          )}

          <div className="lg-login-wrap"><div className="lg-login" aria-busy={busy}>
            <div className="lg-login-h"><b>{t('login.title')}</b>{!isEn && <span>SIGN IN</span>}</div>
            <div className="lg-methods">
              {shown.map((m) => <div key={m.id}>{m.node}</div>)}
            </div>
            {/* 登入即同意條款：連結同底部的條款與隱私權（英文版是另一份靜態頁） */}
            <p className="lg-consent">
              {t('login.consent.pre')}{' '}
              <a href={isEn ? '/terms.html#english' : '/terms.html'}>{t('home.menu.terms')}</a>
              {' '}{t('login.consent.and')}{' '}
              <a href={isEn ? '/privacy.html#english' : '/privacy.html'}>{t('home.menu.privacy')}</a>
              {t('login.consent.post')}
            </p>
            {busy && (
              <div className="lg-busy" role="status">
                <span className="lg-spin" aria-hidden="true" />
                <span>{t('login.signingIn')}</span>
              </div>
            )}
          </div></div>

          {guestGroupId && <div className="lg-guest"><GuestJoin groupId={guestGroupId} /></div>}

        </header>

        {!guestGroupId && (
          <main className="lg-paper">
            <article className="lg-receipt" id="lg-receipt" aria-label={t('login.receipt.label')}>
              <div className="lg-rhead">
                <p className="lg-shop">{t('login.receipt.shop')}</p>
                <div className="lg-meta"><span>RECEIPT</span><span>{dateText}</span><span>NO.0001</span></div>
              </div>

              {ITEMS.map(({ n, img, rot }) => (
                <section className="lg-item" key={n}>
                  <div className="lg-row"><span className="lg-no">{String(n).padStart(2, '0')}</span><h2>{t(`login.item${n}.title`)}</h2><span className="lg-qty">{t(`login.item${n}.qty`)}</span></div>
                  <p>{t(`login.item${n}.desc`)}</p>
                  <div className="lg-slip" style={{ '--r': `${rot}deg` } as CSSProperties}>
                    <img src={`/img/landing/${img}.webp`} alt={t(`login.item${n}.alt`)} width="600" height="150" loading="lazy" decoding="async" />
                  </div>
                </section>
              ))}

              <div className="lg-sub">
                {SUBS.map((n) => <div key={n}><span>{t(`login.sub${n}`)}</span><b>{t(`login.sub${n}.v`)}</b></div>)}
              </div>

              <div className="lg-total">
                <span>{t('login.total')}</span>
                <strong>{t('login.total.v')}</strong>
                <div className="lg-stamp" aria-hidden="true"><div>{t('login.stamp')}<small>CATKEEPER</small></div></div>
              </div>

              <div className="lg-barcode" aria-hidden="true" />
              <div className="lg-thanks">{t('login.thanks')} · <a href={learnUrl(lang)} target="_blank" rel="noopener noreferrer">{t('login.about')}</a></div>
            </article>
          </main>
        )}
      </div>
      {guestGroupId && (
        <div style={{ position: 'relative', textAlign: 'center', fontSize: 12, padding: '12px 24px calc(24px + env(safe-area-inset-bottom))' }}>
          <a href={learnUrl(lang)} target="_blank" rel="noopener noreferrer" className="lg-about">{t('login.about')}</a>
        </div>
      )}
    </div>
  )
}

export default LoginScreen
